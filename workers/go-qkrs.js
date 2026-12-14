// The existing root redirect rule sends / to go-qkrs.workers.dev/<name>-.
// Nested paths arrive at this Worker directly with the original Host header.
import { pageKey, legacyLocation, legacyContent } from '../src/lib/notes.js';
import { subdomainTarget, destination } from '../src/lib/subdomain.js';

const database = 'https://fwdng-1d5f9.firebaseio.com';
const dedicated = new Set(['note','s','t','x']);

async function read(location, legacyKey) {
    const path = legacyKey === undefined ? location.split('/').map(encodeURIComponent).join('/') : 'notes/' + encodeURIComponent(legacyKey);
    const response = await fetch(database + '/' + path + '.json', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Note unavailable');
    return legacyContent(await response.json());
}

async function publicNote(path) {
    const current = await read('qkrsPages/' + pageKey(path));
    const old = legacyLocation(path);
    return current === null && old ? read(old) : current;
}

export async function handle(request, lookup = publicNote, forward = fetch) {
    const url = new URL(request.url);
    const name = url.hostname.match(/^([a-z0-9-]+)\.qk\.rs$/)?.[1];
    if (name) {
        if (dedicated.has(name) || !['GET', 'HEAD'].includes(request.method)) return forward(request);
        const target = await subdomainTarget(url, name, lookup);
        return Response.redirect(target, 302);
    }
    if (url.hostname === 'qk.rs' || url.hostname.endsWith('.qk.rs')) return forward(request);

    // Keep the original workers.dev endpoint, including trailing-hyphen redirects.
    let path = url.pathname.slice(1).trim();
    if (path.endsWith('-')) {
        path = path.slice(0, -1);
        try {
            const target = destination(await read('notes', path.toLowerCase()));
            if (target) return Response.redirect(target, 302);
        } catch {
            // An unavailable legacy note still has a canonical page.
        }
    }
    return Response.redirect('https://qk.rs/' + path, 302);
}

if (typeof addEventListener === 'function') {
    addEventListener('fetch', event => event.respondWith(handle(event.request)));
}
