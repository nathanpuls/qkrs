import { pageHref, normalizePath } from './notes.js';
import { listenToNote } from './firebase.js';
import { renderVariable, standaloneHtml } from './render-note.js';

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

    function hydrate(element, ancestry) {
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
                element.textContent = literal;
            } else if (standaloneHtml(content)) {
                element.textContent = content;
            } else {
                element.innerHTML = renderVariable(content, '/' + name, element.hasAttribute('data-variable-block'));
                descendants = [...element.querySelectorAll('.note-variable')].map(child => hydrate(child, nextAncestry));
            }
            descendants.push(...oldChildren(element));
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
    return () => subscriptions.forEach(stop => stop?.());
}
