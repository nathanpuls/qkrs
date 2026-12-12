export const draftKey = path => 'qkrs:draft:v1:' + path;

export function getDraft(storage, path) {
    try {
        const value = JSON.parse(storage().getItem(draftKey(path)));
        if (value && typeof value.content === 'string' &&
            (value.base === null || typeof value.base === 'string')) return value;
    } catch { /* storage may be disabled */ }
    return null;
}

export function setDraft(storage, path, draft) {
    try {
        storage().setItem(draftKey(path), JSON.stringify(draft));
        return true;
    } catch {
        return false;
    }
}

export function clearDraft(storage, path, expected) {
    const current = getDraft(storage, path);
    if (current?.content !== expected?.content || current?.base !== expected?.base) return;
    try { storage().removeItem(draftKey(path)); } catch { /* leave a recoverable copy */ }
}
