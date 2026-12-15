import { parseFragment } from 'parse5';
import { noteAppearance, pageHref } from './notes.js';
import { renderNote, standaloneHtml } from './render-note.js';

const origin = 'https://qk.rs';
const imageId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const installedImage = /^\/x\/images\/([a-f0-9-]+)\.png$/;

function hrefForImage(src, path) {
    if (!src) return null;
    try {
        const url = new URL(src, origin + pageHref(path));
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
        const stored = installedImage.exec(url.pathname)?.[1];
        if ((url.origin === origin || /^http:\/\/127\.0\.0\.1:\d+$/.test(url.origin)) && imageId.test(stored ?? '')) {
            return origin + url.pathname;
        }
        return url.href;
    } catch {
        return null;
    }
}

function urlsInNote(content, path) {
    const source = noteAppearance(content).source;
    const doc = parseFragment(standaloneHtml(source) ? source : renderNote(content, path));
    const urls = new Set();
    const nodes = [...doc.childNodes];
    while (nodes.length) {
        const node = nodes.pop();
        if (node.tagName === 'img') {
            const url = hrefForImage(node.attrs.find(attr => attr.name === 'src')?.value, path);
            if (url) urls.add(url);
        }
        if (node.childNodes) nodes.push(...node.childNodes);
    }
    return urls;
}

export function imageIndexEntries(pages, uploads) {
    const entries = new Map();
    for (const id of uploads) {
        if (!imageId.test(id)) continue;
        const url = origin + '/x/images/' + id + '.png';
        entries.set(url, { url, paths: new Set(), fallback: 'Image ' + id.slice(0, 8) });
    }
    for (const { path, content } of pages) {
        for (const url of urlsInNote(content, path)) {
            const entry = entries.get(url) ?? { url, paths: new Set() };
            entry.paths.add(path === '/' ? 'Home' : path.slice(1));
            entries.set(url, entry);
        }
    }
    return [...entries.values()].map(({ url, paths, fallback }) => ({
        key: url, url, text: [...paths].sort((a, b) => a.localeCompare(b)).join(' · ') || fallback
    })).sort((a, b) => a.text.localeCompare(b.text) || a.url.localeCompare(b.url));
}
