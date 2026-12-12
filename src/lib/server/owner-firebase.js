import { env } from '$env/dynamic/public';
import { firebaseConfig } from '../firebase-config.js';
import { databaseUrl } from './public-note.js';
import { noteChanges } from '../note-write.js';
import { readHistoryFlag, savePageWithHistory } from '../page-history.js';

const connectionPath = 'qkrsConfig/mcpConnection';
const options = () => ({ signal: AbortSignal.timeout(8000), cache: 'no-store', referrerPolicy: 'no-referrer' });

export async function ownerIdToken(refreshToken, fetch) {
    if (typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 4096) return null;
    const origin = env.PUBLIC_QKRS_EMULATORS === '1'
        ? 'http://127.0.0.1:9099/securetoken.googleapis.com' : 'https://securetoken.googleapis.com';
    const url = new URL(origin + '/v1/token');
    url.searchParams.set('key', firebaseConfig.apiKey);
    const response = await fetch(url, {
        ...options(),
        method: 'POST',
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken })
    });
    if (!response.ok) return null;
    const { id_token: token } = await response.json();
    return typeof token === 'string' && await isFirebaseOwner(token, fetch) ? token : null;
}

export async function isFirebaseOwner(token, fetch) {
    if (typeof token !== 'string' || !token || token.length > 4096) return false;
    const response = await fetch(databaseUrl('qkrsConfig/ownerAccess', token), options());
    return response.ok && await response.json() === true;
}

export async function activeConnection(token, fetch) {
    const response = await fetch(databaseUrl(connectionPath, token), options());
    if (!response.ok) throw new Error('Could not verify this connection.');
    return response.json();
}

export async function setConnection(token, id, fetch) {
    const response = await fetch(databaseUrl(connectionPath, token), {
        ...options(), method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(id)
    });
    if (!response.ok) throw new Error('Could not save the connection.');
}

export async function saveOwnerPage(token, connection, path, content, fetch) {
    const urlFor = location => databaseUrl(location, token);
    if (await readHistoryFlag(urlFor, fetch)) {
        if (await activeConnection(token, fetch) !== connection) throw new Error('This connection has been revoked.');
        await savePageWithHistory({ path, content, urlFor, fetch, extra: { 'qkrsConfig/mcpLastWrite': connection } });
        return { path, content, saved: true };
    }
    const changes = noteChanges(path, content, { '.sv': 'timestamp' });
    changes['qkrsConfig/mcpLastWrite'] = connection;
    const response = await fetch(databaseUrl('', token), {
        ...options(), method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes)
    });
    if (!response.ok) throw new Error('Could not save this page.');
    return { path, content, saved: true };
}
