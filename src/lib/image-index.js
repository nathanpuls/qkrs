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

export function bindImageIndexes(root, owner, path, load) {
    const blocks = [...root.querySelectorAll('[data-note-image-index]')];
    if (blocks.length === 0) return () => {};
    if (!owner) {
        for (const block of blocks) block.textContent = 'Sign in to view the image list.';
        return () => {};
    }
    const manual = new Set([...root.querySelectorAll('a[href]')].map(link => hrefForImage(link.getAttribute('href'), path)));
    let disposed = false;
    load().then(entries => {
        if (disposed) return;
        const rows = entries.filter(entry => !manual.has(entry.url));
        for (const block of blocks) {
            if (!rows.length) {
                block.textContent = entries.length ? '' : 'No images yet.';
                continue;
            }
            const list = root.ownerDocument.createElement('ul');
            list.style.cssText = 'list-style:none;padding:0;margin:0';
            for (const entry of rows) {
                const row = root.ownerDocument.createElement('li');
                const link = root.ownerDocument.createElement('a');
                link.href = entry.url;
                link.textContent = entry.text;
                link.setAttribute('data-sveltekit-reload', '');
                row.append(link);
                list.append(row);
            }
            block.replaceChildren(list);
        }
    }).catch(() => {
        if (!disposed) for (const block of blocks) block.textContent = 'Could not load images.';
    });
    return () => { disposed = true; };
}
