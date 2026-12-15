// The Cloudflare root rule sends / to the workers.dev endpoint as /<name>-.
// Nested paths arrive directly with the original Host header.
import { firebaseConfig } from '../src/lib/firebase-config.js';
import { pageKey, legacyLocation, legacyContent } from '../src/lib/notes.js';
import { subdomainTarget } from '../src/lib/subdomain.js';

const dedicated = new Set(['note', 's', 't', 'x']);
const validMethod = method => method === 'GET' || method === 'HEAD';

async function read(location) {
    const path = location.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(firebaseConfig.databaseURL + '/' + path + '.json', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Note unavailable');
    return legacyContent(await response.json());
}

async function publicNote(path) {
    const current = await read('qkrsPages/' + pageKey(path));
    const old = legacyLocation(path);
    return current === null && old ? read(old) : current;
}

function route(target) {
    return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store' } });
}

export async function handle(request, lookup = publicNote, forward = fetch) {
    const url = new URL(request.url);
    const name = url.hostname.match(/^([a-z0-9-]+)\.qk\.rs$/)?.[1];
    if (name) {
        if (dedicated.has(name) || !validMethod(request.method)) return forward(request);
        return route(await subdomainTarget(url, name, lookup));
    }
    if (url.hostname === 'qk.rs' || url.hostname.endsWith('.qk.rs')) return forward(request);
    const root = url.pathname.match(/^\/([a-z0-9-]+)-$/i)?.[1]?.toLowerCase();
    if (root && validMethod(request.method)) {
        if (dedicated.has(root)) return route('https://qk.rs/' + root + url.search);
        return route(await subdomainTarget(new URL('https://' + root + '.qk.rs/' + url.search), root, lookup));
    }
    return route('https://qk.rs' + url.pathname + url.search);
}

export default { fetch: request => handle(request) };
