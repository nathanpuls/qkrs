import { listenToNote } from './firebase.js';
import { renderVariable, standaloneHtml } from './render-note.js';

export function setupVariables(container) {
    const subscriptions = new Set();

    function hydrate(element, ancestry) {
        const name = element.dataset.variable;
        if (ancestry.has(name) || ancestry.size >= 12) return;
        const nextAncestry = new Set([...ancestry, name]);
        const literal = element.textContent;
        let descendants = [];
        const unsubscribe = listenToNote('/' + name, content => {
            descendants.forEach(stop => stop?.());
            descendants = [];
            if (!content?.trim()) {
                element.textContent = literal;
                return;
            }
            if (standaloneHtml(content)) {
                element.textContent = content;
                return;
            }
            element.innerHTML = renderVariable(content, '/' + name);
            descendants = [...element.querySelectorAll('.note-variable')].map(child => hydrate(child, nextAncestry));
        }, () => {});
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
