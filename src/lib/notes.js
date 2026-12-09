export const MAX_NOTE_SIZE = 500_000;
const appPaths = new Set(['about', 'shortcuts', 'home', 'pages', 'hashtags', 'variables', 'mcp', 'approve', 'connections']);

export function normalizePath(input) {
    if (typeof input !== 'string' || input.length > 500 || input.startsWith('//')) return null;
    const path = '/' + input.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (/[%?#\\\u0000-\u001f\u007f]/.test(path)) return null;
    if (path !== '/' && path.slice(1).split('/').some(part => !part || /^\.{1,2}$/.test(part))) return null;
    if (path === '/x' || path.startsWith('/x/') && (appPaths.has(path.slice(3)) ||
        path === '/x/hashtag' || path.startsWith('/x/hashtag/') || path.startsWith('/x/oauth/'))) return null;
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

export function shorthandPath(path, shorthand) {
    if (path === '/' || !/^\/[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(shorthand)) return shorthand;
    return pageHref(path) + pageHref(shorthand);
}

export function shorthandForPage(path, target) {
    const parent = path === '/' ? '' : path;
    const suffix = target.startsWith(parent + '/') ? target.slice(parent.length) : '';
    if (/^\/[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(suffix)) return suffix;
    return target.slice(1).includes('/') ? target : null;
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

export function pageLabel(segment) {
    return segment.replace(/[-_]+/g, ' ').replace(/(^|\s)\p{L}/gu, letter => letter.toUpperCase());
}

export function getCompletion(text, caret) {
    const match = text.slice(0, caret).match(/(?:^|\s)(\/[\p{L}][\p{L}\p{N}_/-]*|\$[A-Za-z][\w-]*)$/u);
    if (!match) return null;
    return { start: caret - match[1].length, end: caret, token: match[1] };
}
