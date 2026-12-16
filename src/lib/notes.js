import { canonicalImagePath } from './image-path.js';
export const pageCommands = [
    { key: 'command:ai-news', insertion: '@ai-news',
        terms: ['ai-news', 'headlines', 'news'] },
    { key: 'command:hide-breadcrumbs', insertion: '@hide-breadcrumbs',
        terms: ['hide-breadcrumbs'] },
    { key: 'command:dark', insertion: '@dark',
        terms: ['dark mode'] },
    { key: 'command:grid', insertion: '@grid',
        terms: ['grid'] },
    { key: 'command:earthquake', insertion: '@earthquake',
        terms: ['earthquake'] }
];

// Page directives are allowed in groups at either end, outside fenced code.
const directive = /^ {0,3}@(dark|hide-breadcrumbs|grid|earthquake)[ \t]*$/;
export function noteAppearance(source) {
    const result = { dark: false, hideBreadcrumbs: false, grid: false, earthquake: false, source, directiveLines: [] };
    if (!/^ {0,3}@(dark|hide-breadcrumbs|grid|earthquake)[ \t]*$/m.test(source)) return result;
    const lines = source.split(/\r\n|\n|\r/);
    const picked = new Set();
    const first = lines.findIndex(line => line.trim());
    const last = lines.findLastIndex(line => line.trim());
    for (let i = first; i <= last; i++) {
        if (!lines[i].trim()) continue;
        if (!directive.test(lines[i])) break;
        picked.add(i);
    }
    const inFence = new Set();
    let fence = null;
    for (let i = first; i <= last; i++) {
        if (fence) inFence.add(i);
        const token = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
        if (!token) continue;
        if (fence) {
            if (token[1][0] === fence[0] && token[1].length >= fence.length && !token[2].trim()) fence = null;
        } else if (token[1][0] !== '`' || !token[2].includes('`')) fence = token[1];
    }
    for (let i = last; i >= first; i--) {
        if (!lines[i].trim()) continue;
        if (inFence.has(i) || !directive.test(lines[i])) break;
        picked.add(i);
    }
    if (!picked.size) return result;
    result.directiveLines = [...picked].sort((a, b) => a - b);
    const flags = { dark: 'dark', 'hide-breadcrumbs': 'hideBreadcrumbs', grid: 'grid', earthquake: 'earthquake' };
    for (const i of picked) result[flags[directive.exec(lines[i])[1]]] = true;
    result.source = lines.filter((_, i) => !picked.has(i)).join('\n');
    return result;
}

export const MAX_NOTE_SIZE = 500_000;
export const isAppPath = path => path !== '/x' && path !== '/x/shortcuts' && path !== '/x/images' && /^\/x(?:\/|$)/i.test(path);
const appPages = new Set(['/x/about', '/x/home', '/x/pages', '/x/hashtags',
    '/x/variables', '/x/tooltips', '/x/commands', '/x/settings', '/x/mcp', '/x/approve', '/x/connections', '/x/oauth/authorize']);

export function isVirtualAppPage(path) {
    return ['/x/pages', '/x/hashtags', '/x/variables', '/x/tooltips'].includes(path) ||
        /^\/x\/hashtag(?:\/[^/]+)?$/.test(path);
}

// Static files and server endpoints cannot be opened as client-router notes.
export function needsDocumentNavigation(href) {
    try {
        const url = new URL(href, 'https://qk.rs');
        if (url.origin !== 'https://qk.rs') return false;
        const path = readablePath(url.pathname).toLowerCase().replace(/\/$/, '');
        return canonicalImagePath(path) !== null || (isAppPath(path) && !appPages.has(path) && !isVirtualAppPage(path));
    } catch {
        return false;
    }
}

export function normalizePath(input) {
    if (typeof input !== 'string' || input.length > 500 || input.startsWith('//')) return null;
    const path = '/' + input.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (/[%?#\\\u0000-\u001f\u007f]/.test(path)) return null;
    if (path !== '/' && path.slice(1).split('/').some(part => !part || /^\.{1,2}$/.test(part))) return null;
    if (isAppPath(path) || canonicalImagePath(path)) return null;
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
    return path.split('/').map(part => encodeURIComponent(part).replaceAll('%40', '@')).join('/');
}

// Only an apex URL with a single DNS-safe note name has a subdomain share form.
export function sharePageUrl(href) {
    const url = new URL(href);
    const slug = /^\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\/?$/i.exec(url.pathname)?.[1]?.toLowerCase();
    if (url.origin !== 'https://qk.rs' || !slug || slug === 'x' || isAppPath('/' + slug)) return href;
    return 'https://' + slug + '.qk.rs' + (url.search || url.hash ? '/' + url.search + url.hash : '');
}

export function readablePath(path) {
    try { return decodeURI(path).replace(/%40/gi, '@'); } catch { return path; }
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

// The navigation arrow follows the complete reference at the caret, not
// the incomplete prefix the editor uses for autocomplete.
export function pageReferenceAt(text, caret) {
    const lineStart = caret === 0 ? 0 : text.lastIndexOf('\n', caret - 1) + 1;
    const nextLine = text.indexOf('\n', caret);
    const line = text.slice(lineStart, nextLine < 0 ? text.length : nextLine);
    for (const match of pageReferences(line, lineStart)) {
        if (caret >= match.start && caret <= match.end) return match;
    }
    return null;
}

// Reuse the editor's navigation reference boundaries and only select directives
// where they actually affect the note (not addresses or fenced examples).
export function editableReferenceAt(text, caret) {
    const ref = pageReferenceAt(text, caret);
    if (ref) return ref;
    const lineStart = caret === 0 ? 0 : text.lastIndexOf('\n', caret - 1) + 1;
    const rest = text.slice(lineStart);
    const match = /^ {0,3}(@(?:dark|hide-breadcrumbs|grid|earthquake))[ \t]*(?=\r?$)/m.exec(rest);
    if (!match || match.index !== 0) return null;
    const start = lineStart + match[0].indexOf('@');
    const end = start + match[1].length;
    if (caret < start || caret > end) return null;
    const line = text.slice(0, lineStart).split('\n').length - 1;
    return noteAppearance(text).directiveLines.includes(line) ? { start, end } : null;
}

// Variable names keep their original top-level spelling rules, and can now
// continue through any number of slash-separated notebook child segments.
export const variableNamePattern = String.raw`[A-Za-z][\w-]*(?:/[\p{L}\p{N}\p{M}\p{Extended_Pictographic}\u200d_-]+)*`;
const variableNoteName = new RegExp('^(?:' + variableNamePattern + ')$', 'u');
export function variableNotePath(name) {
    return typeof name === 'string' && variableNoteName.test(name) ? normalizePath('/' + name) : null;
}

// Pasting a notebook URL after a reference marker is shorthand for its path.
export function pastedPageReference(prefix, pasted) {
    const value = pasted.trim();
    const before = /(?:^|\s)([+=])$/.exec(prefix)?.[1];
    const included = /^[+=]/.exec(value)?.[0];
    if (!before && !included || before && included) return null;
    const urlText = value.slice(included?.length ?? 0);
    if (!/^https?:\/\//i.test(urlText) || /[\s\\]/.test(urlText)) return null;
    try {
        const url = new URL(urlText);
        if (url.host !== 'qk.rs' || url.username || url.password) return null;
        const path = variableNotePath(decodeURI(url.pathname).replace(/^\/|\/$/g, ''));
        return path ? (included ?? '') + path.slice(1) : null;
    } catch {
        return null;
    }
}

export function* pageReferences(line, lineStart = 0) {
    const pattern = new RegExp(String.raw`(^|\s)([+=](${variableNamePattern})(?::[1-9]\d{0,3})?|/[\p{L}\p{N}\p{M}\p{S}\u200d_-]+(?:/[\p{L}\p{N}\p{M}\p{S}\u200d_-]+)*)(?=$|\s|[.,!?;:)])`, 'gu');
    for (const match of line.matchAll(pattern)) {
        const start = lineStart + match.index + match[1].length;
        const end = start + match[2].length;
        const variable = Boolean(match[3]);
        const path = variable ? variableNotePath(match[3]) : normalizePath(match[2]);
        if (path) yield { start, end, path, variable };
    }
}

export function getCompletion(text, caret) {
    const prefix = text.slice(0, caret);
    const command = /(?:^|\r?\n) {0,3}(@[A-Za-z-]*)$/.exec(prefix);
    if (command) return { start: caret - command[1].length, end: caret, token: command[1] };
    const match = prefix.match(new RegExp(String.raw`(?:^|\s)(/[\p{L}\p{N}\p{M}\p{S}\u200d_/-]*|[+=](?:${variableNamePattern}/?)?|\.[\p{L}\p{N}\p{M}\p{S}\u200d_/-]*)$`, 'u'));
    if (!match) return null;
    const start = caret - match[1].length;
    if (match[1].startsWith('.') && !allowsSnippet(prefix.slice(0, start))) return null;
    return { start, end: caret, token: match[1] };
}

// Dot is a picker in ordinary Markdown, not a shortcut inside code or comments.
function allowsSnippet(before) {
    const lines = before.split('\n');
    const line = lines.pop();
    let fence = null;
    for (const text of lines) {
        const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
        if (!marker) continue;
        if (fence) {
            if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
        } else if (marker[1][0] !== '`' || !marker[2].includes('`')) fence = marker[1];
    }
    return !fence && !/^(?: {4}|\t|\s*\/\/)/.test(line) &&
        (line.match(/`+/g)?.length ?? 0) % 2 === 0 &&
        line.lastIndexOf('[') <= line.lastIndexOf(']') &&
        before.lastIndexOf('/*') <= before.lastIndexOf('*/') &&
        !/^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(before);
}


export function newPageLinkChoices(token, currentPath, paths) {
    if (!token.startsWith('/')) return [];
    const parent = normalizePath(currentPath);
    const canNest = parent && parent !== '/';
    if (token === '/') {
        return canNest ? [{ key: 'new:child', label: 'New child of ' + parent + '…',
            insertion: parent + '/', keepOpen: true }] : [];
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
