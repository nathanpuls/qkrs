import { pageHref, normalizePath } from './notes.js';
import { listenToNote } from './firebase.js';
import { renderVariable, standaloneHtml } from './render-note.js';

let nextPopover = 0;

export function setupVariables(container) {
    const subscriptions = new Set();

    // Preserve discoverability of former child links without rewriting shared source.
    function oldChildren(root) {
        return [...root.querySelectorAll('a[data-prior-child]')].map(anchor => {
            const path = normalizePath(anchor.dataset.priorChild);
            if (!path) return;
            const alternative = document.createElement('a');
            alternative.href = pageHref(path);
            alternative.textContent = ' (previously ' + path + ')';
            return listenToNote(path, value => {
                if (value === null) alternative.remove();
                else anchor.after(alternative);
            }, () => {});
        });
    }
    oldChildren(container).forEach(stop => subscriptions.add(stop));

    function attachPopovers(root, ancestry) {
        return [...root.querySelectorAll('button[data-note-popover]')].map(trigger => {
            const name = trigger.dataset.notePopover;
            if (ancestry.has(name) || ancestry.size >= 12) {
                trigger.disabled = true;
                return () => {};
            }
            const panel = document.createElement('div');
            panel.id = 'note-variable-popover-' + ++nextPopover;
            panel.className = 'variable-popover';
            panel.setAttribute('popover', 'auto');
            panel.setAttribute('role', 'region');
            panel.setAttribute('aria-label', trigger.firstChild.textContent.trim());
            panel.dataset.variable = name;
            panel.setAttribute('data-variable-block', '');
            trigger.setAttribute('popovertarget', panel.id);
            trigger.setAttribute('aria-controls', panel.id);
            container.append(panel);

            let stop;
            const position = () => {
                if (!panel.matches(':popover-open')) return;
                const anchor = trigger.getBoundingClientRect();
                const gap = 6;
                const width = document.documentElement.clientWidth;
                const height = document.documentElement.clientHeight;
                const x = Math.max(gap, Math.min(anchor.left, width - panel.offsetWidth - gap));
                const below = height - anchor.bottom;
                const y = below < panel.offsetHeight + gap && anchor.top > below
                    ? anchor.top - panel.offsetHeight - gap : anchor.bottom + gap;
                panel.style.left = x + 'px';
                panel.style.top = Math.max(gap, Math.min(y, height - panel.offsetHeight - gap)) + 'px';
            };
            const observer = new ResizeObserver(position);
            const stopOpen = () => {
                stop?.();
                stop = null;
                observer.disconnect();
                window.removeEventListener('resize', position);
                window.removeEventListener('scroll', position, true);
            };
            panel.addEventListener('toggle', event => {
                const open = event.newState === 'open';
                trigger.setAttribute('aria-expanded', String(open));
                stopOpen();
                if (!open) return;
                panel.textContent = 'Loading…';
                stop = hydrate(panel, ancestry, 'No content yet');
                observer.observe(panel);
                window.addEventListener('resize', position);
                window.addEventListener('scroll', position, true);
                position();
            });
            return () => { stopOpen(); panel.remove(); };
        });
    }

    function hydrate(element, ancestry, emptyText) {
        const name = element.dataset.variable;
        if (ancestry.has(name) || ancestry.size >= 12) return;
        const nextAncestry = new Set([...ancestry, name]);
        const literal = element.textContent;
        // Variable expansions can change the note's height after its source arrives.
        element.setAttribute('data-note-loading', '');
        const ready = () => element.removeAttribute('data-note-loading');
        let descendants = [];
        const unsubscribe = listenToNote('/' + name, content => {
            descendants.forEach(stop => stop?.());
            descendants = [];
            if (!content?.trim()) {
                element.textContent = emptyText ?? literal;
            } else if (standaloneHtml(content)) {
                element.textContent = content;
            } else {
                element.innerHTML = renderVariable(content, '/' + name, element.hasAttribute('data-variable-block'));
                descendants = [...element.querySelectorAll('.note-variable')].map(child => hydrate(child, nextAncestry));
            }
            descendants.push(...oldChildren(element), ...attachPopovers(element, nextAncestry));
            ready();
        }, ready);
        return () => {
            unsubscribe();
            descendants.forEach(stop => stop?.());
        };
    }

    for (const node of container.querySelectorAll('.note-variable')) {
        subscriptions.add(hydrate(node, new Set()));
    }
    attachPopovers(container, new Set()).forEach(stop => subscriptions.add(stop));
    return () => subscriptions.forEach(stop => stop?.());
}
