import { env } from '$env/dynamic/public';
import { activeConnection, isFirebaseOwner, ownerIdToken, setConnection } from './owner-firebase.js';

export const WRITE_SCOPE = 'notes:write';
export const OWNER = 'qkrs-owner';
const consentPath = '/x/oauth/authorize';
const metadataPath = '/.well-known/oauth-protected-resource';
const authMetadataPath = '/.well-known/oauth-authorization-server';
export const mcpResource = origin => origin + '/x/mcp';
const noStore = { 'Cache-Control': 'no-store' };
const json = (value, status = 200) => Response.json(value, { status, headers: noStore });
const local = () => env.PUBLIC_QKRS_EMULATORS === '1';

function trustedRedirect(value) {
    try {
        const url = new URL(value);
        if (url.username || url.password || url.hash) return false;
        if (local() && url.origin === 'http://127.0.0.1:5173' && url.pathname === '/test-oauth-callback') return true;
        return url.origin === 'https://chatgpt.com' &&
            (url.pathname === '/connector_platform_oauth_redirect' || /^\/connector\/oauth\/[a-zA-Z0-9_-]+$/.test(url.pathname));
    } catch {
        return false;
    }
}

async function authorizationServer(origin) {
    const { OAuthAuthorizationServer } = await import('@cloudflare/workers-oauth-provider');
    const resource = mcpResource(origin);
    return new OAuthAuthorizationServer({
        issuer: origin,
        authorizeEndpoint: consentPath,
        tokenEndpoint: '/x/oauth/token',
        clientRegistrationEndpoint: '/x/oauth/register',
        resources: [resource],
        defaultResource: resource,
        scopesSupported: [WRITE_SCOPE, 'offline_access'],
        accessTokenTTL: 900,
        refreshTokenTTL: undefined,
        clientRegistrationTTL: undefined,
        cookiePrefix: '__Host-qkrs-',
        clientIdMetadataDocumentEnabled: true,
        clientRegistrationCallback: ({ clientMetadata }) => {
            if (!Array.isArray(clientMetadata.redirect_uris) || !clientMetadata.redirect_uris.length ||
                !clientMetadata.redirect_uris.every(trustedRedirect)) {
                return { description: 'Use the redirect URL supplied by the ChatGPT connector.' };
            }
        }
    });
}

export function bearer(request) {
    return request.headers.get('authorization')?.match(/^Bearer ([^\s,]+)$/i)?.[1] ?? null;
}

export async function verifyConnection(event) {
    const token = bearer(event.request);
    const bindings = event.platform?.env;
    if (!token || token.length > 4096 || !bindings?.OAUTH_KV) return null;
    const origin = event.url.origin;
    const server = await authorizationServer(origin);
    const grant = await server.validateToken(mcpResource(origin), token, bindings);
    if (!grant || grant.userId !== OWNER || !grant.scope.includes(WRITE_SCOPE) ||
        typeof grant.props?.id !== 'string') return null;
    const firebaseToken = await ownerIdToken(grant.props.refreshToken, event.fetch);
    if (!firebaseToken || await activeConnection(firebaseToken, event.fetch) !== grant.props.id) return null;
    return { token: firebaseToken, id: grant.props.id };
}

export function authChallenge(origin, invalidToken = false) {
    return 'Bearer resource_metadata="' + origin + metadataPath + '/x/mcp", scope="' + WRITE_SCOPE + '"' +
        (invalidToken ? ', error="invalid_token"' : '');
}

async function revokePrevious(api, id) {
    if (!id) return;
    let cursor;
    do {
        const result = await api.listUserGrants(OWNER, cursor ? { cursor } : undefined);
        for (const grant of result.items) {
            if (grant.metadata?.connectionId === id) await api.revokeGrant(grant.id, OWNER);
        }
        cursor = result.cursor;
    } while (cursor);
}

async function startConsent(event, api) {
    const url = new URL(consentPath + event.url.search, event.url.origin);
    const client = url.searchParams.get('client_id') ?? '';
    const callback = url.searchParams.get('redirect_uri') ?? '';
    if (!trustedRedirect(callback) || /^https?:/i.test(client) &&
        !/^https:\/\/chatgpt\.com\/oauth\/(?:[a-zA-Z0-9_-]+\/)?client\.json$/.test(client)) {
        return json({ error: 'Start the connection from ChatGPT.' }, 400);
    }
    const requested = await api.parseAuthRequest(new Request(url));
    if (requested.responseType !== 'code' || requested.codeChallengeMethod !== 'S256' || !requested.codeChallenge) {
        return json({ error: 'This connection requires authorization code and PKCE.' }, 400);
    }
    const details = await api.describeConsent(requested);
    const consent = await api.beginConsent(requested);
    return Response.json({ handle: consent.handle, client: details.clientName, host: details.redirectHost },
        { headers: consent.headers });
}

async function connect(event, api) {
    if (event.request.headers.get('origin') !== event.url.origin) return json({ error: 'Origin not allowed.' }, 403);
    const { handle, refreshToken } = await event.request.json();
    if (typeof handle !== 'string' || handle.length > 128) return json({ error: 'Invalid authorization request.' }, 400);
    const firebaseToken = await ownerIdToken(refreshToken, event.fetch);
    if (!firebaseToken) return json({ error: 'Sign in with the QK.rs owner’s Google account.' }, 403);
    const approved = await api.approveConsent(event.request, handle, { scope: [WRITE_SCOPE] });
    const previous = await activeConnection(firebaseToken, event.fetch);
    const id = crypto.randomUUID();
    const output = await api.completeAuthorization({
        request: approved.request,
        userId: OWNER,
        scope: [WRITE_SCOPE],
        metadata: { label: 'Dot', connectionId: id },
        props: { id, refreshToken }
    });
    await setConnection(firebaseToken, id, event.fetch);
    await revokePrevious(api, previous).catch(() => {});
    return Response.json({ redirectTo: output.redirectTo }, { headers: approved.headers });
}

async function manageConnection(event, api) {
    const token = bearer(event.request);
    if (!await isFirebaseOwner(token, event.fetch)) return json({ error: 'Owner sign-in required.' }, 403);
    const id = await activeConnection(token, event.fetch);
    if (event.request.method === 'GET') return json({ active: Boolean(id) });
    if (event.request.method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405);
    if (event.request.headers.get('origin') !== event.url.origin) return json({ error: 'Origin not allowed.' }, 403);
    await setConnection(token, null, event.fetch);
    // Firebase blocks all subsequent writes even while KV invalidation propagates.
    await revokePrevious(api, id).catch(() => {});
    return json({ active: false });
}

export async function handleMcpOAuth(event) {
    const { pathname, origin } = event.url;
    if (pathname === metadataPath || pathname === metadataPath + '/x/mcp') {
        if (event.request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
        return json({
            resource: mcpResource(origin),
            authorization_servers: [origin],
            scopes_supported: [WRITE_SCOPE],
            bearer_methods_supported: ['header']
        });
    }
    if (![authMetadataPath, '/x/oauth/token', '/x/oauth/register', '/x/oauth/consent',
        '/x/oauth/connect', '/x/oauth/connection'].includes(pathname)) return null;
    const bindings = event.platform?.env;
    if (!bindings?.OAUTH_KV) return json({ error: 'OAuth storage is unavailable.' }, 503);
    const server = await authorizationServer(origin);
    const method = event.request.method;
    if ([authMetadataPath, '/x/oauth/token', '/x/oauth/register'].includes(pathname)) {
        return server.fetch(event.request, bindings, event.platform.context);
    }
    const api = server.getOAuthApi(bindings);
    try {
        if (pathname === '/x/oauth/consent' && method === 'GET') return await startConsent(event, api);
        if (pathname === '/x/oauth/connect' && method === 'POST') return await connect(event, api);
        if (pathname === '/x/oauth/connection') return await manageConnection(event, api);
        return json({ error: 'Method not allowed.' }, 405);
    } catch {
        return json({ error: 'Could not complete the QK.rs connection. Restart authorization from ChatGPT.' }, 400);
    }
}
