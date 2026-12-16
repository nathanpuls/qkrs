import { canonicalImagePath, uploadedImagePath } from './image-path.js';
import { parseFragment } from 'parse5';
import { noteAppearance, pageHref } from './notes.js';
import { renderNote, standaloneHtml } from './render-note.js';

const origin = 'https://qk.rs';
const imageId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;


function hrefForImage(src, path) {
    if (!src) return null;
    try {
        const url = new URL(src, origin + pageHref(path));
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
        const stored = canonicalImagePath(url.pathname);
        if ((url.origin === origin || /^http:\/\/127\.0\.0\.1:\d+$/.test(url.origin)) && stored) {
            return origin + stored;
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
            const isStored = url?.startsWith(origin + '/images/') && canonicalImagePath(new URL(url).pathname);
            if (url && (attr === 'src' || isStored)) urls.add(url);
        }
        if (node.childNodes) nodes.push(...node.childNodes);
    }
    return urls;
}

export function imageIndexEntries(pages, uploads, names = {}, catalogPath = '/images') {
    const entries = new Map();
    for (const id of uploads) {
        if (!imageId.test(id)) continue;
        const url = origin + uploadedImagePath(id);
        const name = typeof names?.[id] === 'string' ? names[id].trim().slice(0, 120) : '';
        entries.set(url, { url, name, paths: new Set() });
    }
    for (const { path, content } of pages) {
        if (path === catalogPath) continue;
        for (const url of urlsInNote(content, path)) {
            const entry = entries.get(url) ?? { url, paths: new Set() };
            entry.paths.add(path);
            entries.set(url, entry);
        }
    }
    return [...entries.values()].map(({ url, name, paths }) => ({
        url, name, sources: [...paths].map(path => ({ path, label: path === '/' ? 'Home' : path.slice(1) }))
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

            for (const entry of rows) {
                const row = root.ownerDocument.createElement('li');
                row.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:.125rem .7rem';
                for (const source of entry.sources) {
                    const pageLink = root.ownerDocument.createElement('a');
                    pageLink.setAttribute('href', pageHref(source.path));
                    pageLink.textContent = source.label;
                    row.append(pageLink);
                }
                const link = root.ownerDocument.createElement('a');
                // Avoid edge caches that may still hold the old notebook response for this file URL.
                link.href = entry.url.startsWith(origin + '/images/') && canonicalImagePath(new URL(entry.url).pathname)
                    ? entry.url + '?raw=1' : entry.url;
                const name = entry.name || 'Untitled';
                if (!entry.sources.length) row.append(root.ownerDocument.createTextNode(name));
                const label = entry.sources.length
                    ? 'Open image for ' + entry.sources.map(({ label }) => label).join(', ')
                    : 'Open ' + name;
                link.setAttribute('aria-label', label);
                link.title = label;
                link.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;min-width:1.5rem;min-height:1.5rem';
                // Lucide Image (ISC), from the pinned @lucide/svelte package.
                link.innerHTML = '<svg class="lucide lucide-image" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';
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
