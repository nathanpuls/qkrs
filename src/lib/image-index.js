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
        if (node.tagName === 'img' || node.tagName === 'a') {
            const attr = node.tagName === 'img' ? 'src' : 'href';
            const url = hrefForImage(node.attrs.find(value => value.name === attr)?.value, path);
            // Some notes deliberately link to the file rather than embedding it.
            const isStored = url?.startsWith(origin + '/x/images/') && installedImage.test(new URL(url).pathname);
            const isPageImage = url?.startsWith(origin + '/x/page-images/');
            if (url && (attr === 'src' || isStored || isPageImage)) urls.add(url);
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
        entries.set(url, { url, paths: new Set() });
    }
    for (const { path, content } of pages) {
        if (path === '/x/images') continue;
        for (const url of urlsInNote(content, path)) {
            const entry = entries.get(url) ?? { url, paths: new Set() };
            entry.paths.add(path);
            entries.set(url, entry);
        }
    }
    return [...entries.values()].map(({ url, paths }) => ({
        url, sources: [...paths].map(path => ({ path, label: path === '/' ? 'Home' : path.slice(1) }))
            .sort((a, b) => a.label.localeCompare(b.label))
    })).sort((a, b) => {
        const aLabel = a.sources[0]?.label;
        const bLabel = b.sources[0]?.label;
        return (aLabel && bLabel ? aLabel.localeCompare(bLabel) : Number(!aLabel) - Number(!bLabel))
            || a.url.localeCompare(b.url);
    });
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
            let unlinked = 0;
            for (const entry of rows) {
                const row = root.ownerDocument.createElement('li');
                for (const source of entry.sources) {
                    const pageLink = root.ownerDocument.createElement('a');
                    pageLink.setAttribute('href', pageHref(source.path));
                    pageLink.textContent = source.label;
                    row.append(pageLink, ' · ');
                }
                const link = root.ownerDocument.createElement('a');
                link.href = entry.url;
                link.textContent = entry.sources.length ? 'Image' : 'Unlinked image ' + ++unlinked;
                if (entry.sources.length) {
                    link.setAttribute('aria-label', 'Open image for ' + entry.sources.map(({ label }) => label).join(', '));
                }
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
