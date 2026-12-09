import { env } from '$env/dynamic/public';
import { firebaseConfig } from '../firebase-config.js';
import { legacyContent, legacyLocation, pageKey } from '../notes.js';

export function databaseUrl(location, token) {
    const local = env.PUBLIC_QKRS_EMULATORS === '1';
    const base = local ? 'http://127.0.0.1:9000' : firebaseConfig.databaseURL;
    const key = location.split('/').map(encodeURIComponent).join('/');
    const url = new URL(base + '/' + key + '.json');
    if (local) url.searchParams.set('ns', 'demo-qkrs-default-rtdb');
    if (token) url.searchParams.set('auth', token);
    return url;
}

async function read(location, fetch) {
    const url = databaseUrl(location);
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Could not read this page.');
    return response.json();
}

export async function readPublicNote(path, fetch) {
    const current = legacyContent(await read('qkrsPages/' + pageKey(path), fetch));
    if (current !== null) return current;
    const legacy = legacyLocation(path);
    return legacy ? legacyContent(await read(legacy, fetch)) : null;
}
