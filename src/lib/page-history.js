import { legacyContent, legacyLocation, pageKey } from './notes.js';
import { noteChanges } from './note-write.js';

export const HISTORY_SIZE = 20;
export const historyPath = path => 'qkrsPageVersions/' + pageKey(path);
export const historyFlag = 'qkrsConfig/versionHistoryEnabled';

const request = () => ({ cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });

export async function readHistoryFlag(urlFor, fetch) {
    const response = await fetch(urlFor(historyFlag), request());
    // This location is not readable until the owner-only rules have been deployed.
    if (response.status === 401 || response.status === 403) return false;
    if (!response.ok) throw new Error('Could not check whether page history is available.');
    return await response.json() === true;
}

async function read(location, urlFor, fetch) {
    const response = await fetch(urlFor(location), request());
    if (!response.ok) throw new Error('Could not read the saved page history.');
    return response.json();
}

export async function readPageHistory(path, urlFor, fetch) {
    const data = await read(historyPath(path), urlFor, fetch);
    return Array.isArray(data) ? data.filter(row => row && typeof row.content === 'string' &&
        typeof row.updatedAt === 'number').slice(-HISTORY_SIZE) : [];
}

export function nextPageHistory(previous, current, content, updatedAt) {
    const versions = previous.slice();
    if (current && versions.at(-1)?.content !== current.content) versions.push(current);
    versions.push({ content, updatedAt });
    return versions.slice(-HISTORY_SIZE);
}

export async function savePageWithHistory({ path, content, expected, urlFor, fetch, extra = {} }) {
    const key = pageKey(path);
    const pageLocation = 'qkrsPages/' + key;
    // Read the page first. If anything else writes before our atomic update,
    // the database rule will reject our base revision and the whole update.
    const current = await read(pageLocation, urlFor, fetch);
    const legacy = !current && legacyLocation(path);
    const old = legacy ? await read(legacy, urlFor, fetch) : null;
    const currentContent = legacyContent(current ?? old);
    const conflict = () => Object.assign(new Error('This page changed elsewhere. Your draft has not replaced it.'), { code: 'DRAFT_CONFLICT' });
    if (currentContent === content) {
        if (Object.keys(extra).length) {
            const checked = await fetch(urlFor(''), { ...request(), method: 'PATCH', body: JSON.stringify(extra) });
            if (!checked.ok) throw new Error('Could not verify permission to save this page.');
        }
        return;
    }
    if (expected !== undefined && currentContent !== expected) throw conflict();

    const previous = await readPageHistory(path, urlFor, fetch);
    const timestamp = { '.sv': 'timestamp' };
    const changes = noteChanges(path, content, timestamp);
    changes[pageLocation].revision = crypto.randomUUID();
    if (current?.revision) changes[pageLocation].baseRevision = current.revision;
    else changes[pageLocation].baseUpdatedAt = current?.updatedAt ?? -1;
    const prior = currentContent === null ? null : { content: currentContent,
        updatedAt: Number((current ?? old)?.updatedAt) || 0 };
    changes[historyPath(path)] = nextPageHistory(previous, prior, content, timestamp);
    Object.assign(changes, extra);
    const response = await fetch(urlFor(''), { ...request(), method: 'PATCH', body: JSON.stringify(changes) });
    if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
            const latest = await read(pageLocation, urlFor, fetch);
            if ((latest?.revision ?? latest?.updatedAt) !== (current?.revision ?? current?.updatedAt)) throw conflict();
        }
        throw new Error('Could not save this page and its history.');
    }
}
