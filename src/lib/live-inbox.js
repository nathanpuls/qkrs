import { inboxHtml } from './note-html.js';

export const liveInboxMarker = '@trigger-inbox';
export const liveInboxMarkup = '<div data-trigger-inbox style="white-space:pre-wrap" aria-live="polite"></div>';

export function bindLiveInboxes(root) {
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
            const html = inboxHtml(content);
            for (const node of targets) {
                node.style.whiteSpace = html === null ? 'pre-wrap' : 'normal';
                if (html === null) node.textContent = content;
                else node.innerHTML = html;
            }
        } catch {
            if (controller.signal.aborted) return;
            last = undefined;
            for (const node of targets) node.textContent = 'Inbox temporarily unavailable.';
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
