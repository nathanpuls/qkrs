export const WRITE_SCOPE = 'notes:write';
export const consentPath = '/x/oauth/authorize';
export const authMetadataPath = '/.well-known/oauth-authorization-server';
export const mcpResource = origin => origin + '/x/mcp';
export const json = (value, status = 200) => Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store' }
});

const tokenPath = '/x/oauth/token';
const registrationPath = '/x/oauth/register';

export function trustedRedirect(value, allowLocalCallback) {
    try {
        const url = new URL(value);
        if (url.username || url.password || url.hash) return false;
        if (allowLocalCallback && url.origin === 'http://127.0.0.1:5173' && url.pathname === '/test-oauth-callback') return true;
        return url.origin === 'https://chatgpt.com' &&
            (url.pathname === '/connector_platform_oauth_redirect' || /^\/connector\/oauth\/[a-zA-Z0-9_-]+$/.test(url.pathname));
    } catch {
        return false;
    }
}

export async function authorizationServer(origin, allowLocalCallback = false) {
    const { OAuthAuthorizationServer } = await import('@cloudflare/workers-oauth-provider');
    const resource = mcpResource(origin);
    return new OAuthAuthorizationServer({
        issuer: origin,
        authorizeEndpoint: consentPath,
        tokenEndpoint: tokenPath,
        clientRegistrationEndpoint: registrationPath,
        resources: [resource],
        defaultResource: resource,
        scopesSupported: [WRITE_SCOPE, 'offline_access'],
        accessTokenTTL: 900,
        refreshTokenTTL: undefined,
        clientRegistrationTTL: undefined,
        cookiePrefix: '__Host-qkrs-',
        clientIdMetadataDocumentEnabled: true,
        clientRegistrationCallback: ({ clientMetadata }) => {
            const redirects = clientMetadata.redirect_uris;
            if (!Array.isArray(redirects) || !redirects.length ||
                !redirects.every(uri => trustedRedirect(uri, allowLocalCallback))) {
                return { description: 'Use the redirect URL supplied by the ChatGPT connector.' };
            }
        }
    });
}

export function handleOAuthProtocol(request, bindings, context, allowLocalCallback = false) {
    const { origin, pathname } = new URL(request.url);
    if (![authMetadataPath, tokenPath, registrationPath].includes(pathname)) return null;
    if (!bindings?.OAUTH_KV) return json({ error: 'OAuth storage is unavailable.' }, 503);
    return authorizationServer(origin, allowLocalCallback).then(server => server.fetch(request, bindings, context));
}
