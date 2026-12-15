import { isolatedDocument, noteImageMarkup, standaloneHtml, standaloneMedia } from './render-note.js';
import { inboxHtml } from './note-html.js';

const inboxSources = new WeakMap();
export const liveInboxSource = node => inboxSources.get(node);

export const liveInboxMarker = '@trigger-inbox';
export const liveInboxMarkup = '<div data-trigger-inbox style="white-space:pre-wrap" aria-live="polite"></div>';

export function embeddedDocument(source, { scriptless = false, clipped = false } = {}) {
    const frame = document.createElement('iframe');
    frame.className = 'embedded-note-html';
    if (clipped) frame.setAttribute('data-grid-document', '');
    frame.title = 'Embedded HTML page';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.setAttribute('data-embedded-loading', '');
    // Inline content should remain readable if a browser never reports its
    // size. Hover previews still wait for their content before opening.
    frame.addEventListener('load', () => {
        setTimeout(() => {
            if (frame.isConnected && !frame.closest('.variable-popover-body')) {
                frame.removeAttribute('data-embedded-loading');
            }
        }, 500);
    }, { once: true });
    frame.srcdoc = isolatedDocument(source, { scriptless, clipped, fitNonce: crypto.randomUUID() });
    return frame;
}

export function renderInboxFragment(content) {
    const media = standaloneMedia(content.trim());
    return media?.kind === 'image' ? noteImageMarkup(media.src) : inboxHtml(content);
}

export function bindLiveInboxes(root, onReady, { renderFull = true } = {}) {
    const targets = [...root.querySelectorAll('[data-trigger-inbox]')];
    if (!targets.length) return () => {};
    const controller = new AbortController();
    let last;
    let busy = false;
    const refresh = async () => {
        if (busy || controller.signal.aborted || document.hidden) return;
        busy = true;
        try {
            const response = await fetch('/x/trigger-inbox', { signal: controller.signal, cache: 'no-store' });
            if (!response.ok) throw new Error('Unavailable');
            const { content } = await response.json();
            if (typeof content !== 'string') throw new Error('Invalid response');
            if (last === content || controller.signal.aborted) return;
            last = content;
            const full = standaloneHtml(content);
            const html = full ? null : renderInboxFragment(content);
            for (const node of targets) {
                inboxSources.set(node, content);
                node.style.whiteSpace = html === null && !full ? 'pre-wrap' : 'normal';
                if (full) {
                    const clipped = Boolean(node.closest('.page-grid-content'));
                    node.replaceChildren(...(renderFull ? [embeddedDocument(content, { scriptless: true, clipped })] : []));
                }
                else if (html === null) node.textContent = content;
                else node.innerHTML = html;
            }
            onReady?.(content);
        } catch {
            if (controller.signal.aborted) return;
            last = undefined;
            for (const node of targets) {
                inboxSources.delete(node);
                node.textContent = 'Inbox temporarily unavailable.';
            }
            onReady?.();
        } finally {
            busy = false;
        }
    };
    void refresh();
    const timer = setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
        controller.abort();
        clearInterval(timer);
        document.removeEventListener('visibilitychange', refresh);
    };
}
