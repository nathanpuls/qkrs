export const MAX_NOTE_SIZE = 500_000;
export const isAppPath = path => /^\/x(?:\/|$)/i.test(path);
const appPages = new Set(['/x', '/x/about', '/x/shortcuts', '/x/home', '/x/pages', '/x/hashtags',
    '/x/variables', '/x/mcp', '/x/approve', '/x/connections', '/x/oauth/authorize']);

export function isVirtualAppPage(path) {
    return ['/x/pages', '/x/hashtags', '/x/variables'].includes(path) ||
        /^\/x\/hashtag(?:\/[^/]+)?$/.test(path);
}

// Static files and server endpoints cannot be opened as client-router notes.
export function needsDocumentNavigation(href) {
    try {
        const url = new URL(href, 'https://qk.rs');
        if (url.origin !== 'https://qk.rs') return false;
        const path = readablePath(url.pathname).toLowerCase().replace(/\/$/, '');
        return isAppPath(path) && !appPages.has(path) && !isVirtualAppPage(path);
    } catch {
        return false;
    }
}

export function normalizePath(input) {
    if (typeof input !== 'string' || input.length > 500 || input.startsWith('//')) return null;
    const path = '/' + input.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (/[%?#\\\u0000-\u001f\u007f]/.test(path)) return null;
    if (path !== '/' && path.slice(1).split('/').some(part => !part || /^\.{1,2}$/.test(part))) return null;
    if (isAppPath(path)) return null;
    try {
        return pageKey(path).length <= 768 ? path : null;
    } catch {
        return null;
    }
}

export function pageKey(path) {
    return encodeURIComponent(path).replaceAll('.', '%2E');
}

export function pageHref(path) {
    return path.split('/').map(encodeURIComponent).join('/');
}

export function readablePath(path) {
    try { return decodeURI(path); } catch { return path; }
}

export function shorthandForPage(target) {
    return /^\/[a-zA-Z0-9_\u0080-\u{10FFFF}-]+(?:\/[a-zA-Z0-9_\u0080-\u{10FFFF}-]+)*$/u.test(target)
        && !/\s/.test(target) ? target : null;
}

export function legacyLocation(path) {
    if (path === '/' || /[.#$\[\]]/.test(path)) return null;
    return 'notes' + path;
}

export function legacyContent(value) {
    if (typeof value === 'string') return value;
    return typeof value?.content === 'string' ? value.content : null;
}

export function legacyPages(tree, path = '') {
    if (tree == null) return [];
    const content = legacyContent(tree);
    const pages = content !== null && path && normalizePath(path) === path ? [{ path, content }] : [];
    if (typeof tree === 'object') {
        for (const [key, child] of Object.entries(tree)) {
            if ((key === 'content' && typeof child === 'string') ||
                (key === 'updatedAt' && typeof child === 'number')) continue;
            pages.push(...legacyPages(child, path + '/' + key));
        }
    }
    return pages;
}

export function getCompletion(text, caret) {
    const match = text.slice(0, caret).match(/(?:^|\s)(\/[\p{L}\p{N}\p{M}\p{S}\u200d_/-]*|\$\$?[A-Za-z][\w-]*)$/u);
    if (!match) return null;
    return { start: caret - match[1].length, end: caret, token: match[1] };
}


export function newPageLinkChoices(token, currentPath, paths) {
    if (!token.startsWith('/')) return [];
    const parent = normalizePath(currentPath);
    const canNest = parent && parent !== '/';
    if (token === '/') {
        return [
            { key: 'new:root', label: 'New root page…', insertion: '/', keepOpen: true },
            ...(canNest ? [{ key: 'new:child', label: 'New child of ' + parent + '…',
                insertion: parent + '/', keepOpen: true }] : [])
        ];
    }
    if (token.endsWith('/')) return [];
    const target = normalizePath(token);
    if (!target || !shorthandForPage(target)) return [];
    const known = new Set(paths);
    const choices = [];
    if (!known.has(target)) {
        choices.push({ key: 'new:' + target, label: (target.slice(1).includes('/') ? 'New page ' : 'New root page ') + target,
            insertion: target });
    }
    if (canNest && !target.slice(1).includes('/')) {
        const child = normalizePath(parent + target);
        if (child && shorthandForPage(child) && !known.has(child)) {
            choices.push({ key: 'new:' + child, label: 'New child page ' + child, insertion: child });
        }
    }
    return choices;
}
