// History belongs to this browser. Never put old note contents in public page data.
const limit = 20;
let connection;

async function database() {
    if (!connection) connection = new Promise((resolve, reject) => {
        const request = indexedDB.open('qkrs-page-history', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('pages');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
    return connection;
}

export async function loadHistory(path) {
    const db = await database();
    return new Promise((resolve, reject) => {
        const request = db.transaction('pages').objectStore('pages').get(path);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

export async function storeHistory(path, data) {
    const db = await database();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('pages', 'readwrite');
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.objectStore('pages').put(data, path);
    });
}

export function pageHistory(initial, previous) {
    let entries = previous?.entries ?? [];
    let index = previous?.index ?? -1;
    let group = null;

    function record(text, caret = text.length, input = null, now = Date.now()) {
        const current = entries[index];
        if (current?.text === text) return;
        const type = input?.type;
        const typing = input && input.start === input.end &&
            ['insertText', 'deleteContentBackward', 'deleteContentForward', 'insertCompositionText'].includes(type);
        const merge = typing && group?.type === type && group.caret === input.start &&
            now - group.time < 700 && index === entries.length - 1;
        if (current && input && !merge) current.caret = input.start;
        entries.length = index + (merge ? 0 : 1);
        entries.push({ text, caret, time: now });
        if (entries.length > limit + 1) entries.shift();
        index = entries.length - 1;
        group = typing ? { type, caret, time: now } : null;
    }

    record(initial);
    return {
        record,
        endGroup() { group = null; },
        get current() { return entries[index]; },
        get index() { return index; },
        get entries() { return entries; },
        move(delta) {
            group = null;
            if (!entries[index + delta]) return null;
            index += delta;
            return entries[index];
        },
        snapshot() { return { entries: entries.map(entry => ({ ...entry })), index }; }
    };
}
