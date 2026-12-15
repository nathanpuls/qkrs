import { bindLiveInboxes } from './live-inbox.js';
import { pageHref, normalizePath, noteAppearance } from './notes.js';
import { listenToNote } from './firebase.js';
import { renderVariable, standaloneHtml } from './render-note.js';

let nextPopover = 0;

export function setupVariables(container) {
    const subscriptions = new Set([bindLiveInboxes(container)]);
    const previewTriggers = new WeakMap();
    let dismissPointer = null;

    // Native light-dismiss runs before click; remember what the gesture began on
    // so the same gesture cannot also activate the underlying note or toolbar.
    const rememberDismissal = event => {
        dismissPointer = null;
        if (event.button !== 0 || !event.isPrimary) return;
        if (event.target.closest?.('.variable-popover, button[data-note-popover]')) return;
        if (container.querySelector('.variable-popover:popover-open')) dismissPointer = event.pointerId;
    };
    const consumeDismissal = event => {
        if (dismissPointer === null || event.detail === 0 ||
            (event.pointerId > 0 && event.pointerId !== dismissPointer)) return;
        dismissPointer = null;
        event.preventDefault();
        event.stopImmediatePropagation();
    };
    const cancelDismissal = event => {
        if (event.pointerId === dismissPointer) dismissPointer = null;
    };
    window.addEventListener('pointerdown', rememberDismissal, true);
    window.addEventListener('pointercancel', cancelDismissal, true);
    window.addEventListener('click', consumeDismissal, true);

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
            const label = trigger.firstChild.textContent.trim();
            panel.setAttribute('aria-label', label);
            const pageLink = document.createElement('a');
            pageLink.className = 'variable-popover-link';
            pageLink.href = pageHref('/' + name);
            pageLink.setAttribute('aria-label', 'Open ' + label + ' page');
            pageLink.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';
            const body = document.createElement('div');
            body.className = 'variable-popover-body';
            body.dataset.variable = name;
            const imageWidth = Number(trigger.dataset.previewImageWidth);
            if (Number.isInteger(imageWidth) && imageWidth > 0 && imageWidth <= 8192) {
                body.dataset.previewImageWidth = String(imageWidth);
                body.style.setProperty('--preview-image-width', imageWidth + 'px');
            }
            body.setAttribute('data-variable-block', '');
            panel.append(pageLink, body);
            trigger.setAttribute('popovertarget', panel.id);
            trigger.setAttribute('aria-controls', panel.id);
            container.append(panel);
            previewTriggers.set(panel, trigger);

            let openingOnHover = false;
            let leaveTimer;
            const hoverOpen = event => {
                // Use the native trigger so focus order, Escape and nested previews
                // still work. Touch and keyboard keep the normal click toggle.
                if (event.pointerType !== 'mouse' || panel.matches(':popover-open')) return;
                openingOnHover = true;
                trigger.click();
                openingOnHover = false;
            };
            const containsHover = target => {
                // Native popovers are siblings in the viewer DOM, even when
                // one opened from inside another. Follow the invokers as well.
                while (target instanceof Node) {
                    if (trigger.contains(target) || panel.contains(target)) return true;
                    target = previewTriggers.get(target.closest?.('.variable-popover'));
                }
                return false;
            };
            const trackHover = event => {
                if (event.pointerType !== 'mouse') return;
                const target = event.type === 'pointerout' ? event.relatedTarget : event.target;
                if (containsHover(target)) {
                    clearTimeout(leaveTimer);
                    leaveTimer = undefined;
                } else if (leaveTimer === undefined) {
                    // Cross the small gap between the trigger and the panel.
                    leaveTimer = setTimeout(() => {
                        leaveTimer = undefined;
                        if (!panel.contains(document.activeElement)) panel.hidePopover();
                    }, 200);
                }
            };
            const stopHover = () => {
                clearTimeout(leaveTimer);
                leaveTimer = undefined;
                window.removeEventListener('pointerout', trackHover, true);
                window.removeEventListener('pointerover', trackHover, true);
            };
            trigger.addEventListener('pointerenter', hoverOpen);
            panel.addEventListener('beforetoggle', event => {
                if (event.newState === 'open') {
                    panel.removeAttribute('data-preview-ready');
                    if (openingOnHover) {
                        window.addEventListener('pointerout', trackHover, true);
                        window.addEventListener('pointerover', trackHover, true);
                    }
                } else stopHover();
            });

            let stop;
            let openVersion = 0;
            const position = () => {
                if (!panel.matches(':popover-open')) return;
                const anchor = trigger.getBoundingClientRect();
                const gap = 6;
                const width = document.documentElement.clientWidth;
                const height = document.documentElement.clientHeight;
                // The page link hangs off the corner, so keep it inside the viewport too.
                const corner = 12;
                const x = Math.max(gap, Math.min(anchor.left, width - panel.offsetWidth - gap - corner));
                const below = height - anchor.bottom;
                const y = below < panel.offsetHeight + gap && anchor.top > below
                    ? anchor.top - panel.offsetHeight - gap : anchor.bottom + gap;
                panel.style.left = x + 'px';
                panel.style.top = Math.max(gap + corner, Math.min(y, height - panel.offsetHeight - gap)) + 'px';
            };
            const observer = new ResizeObserver(position);
            const stopOpen = () => {
                ++openVersion;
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
                body.textContent = 'No content yet';
                body.scrollTop = 0;
                const version = openVersion;
                const reveal = () => {
                    if (version !== openVersion || !panel.matches(':popover-open')) return;
                    position();
                    panel.setAttribute('data-preview-ready', '');
                };
                stop = hydrate(body, ancestry, 'No content yet', () => {
                    if (panel.hasAttribute('data-preview-ready')) return;
                    const image = body.querySelector(':scope > img[data-note-image]:only-child');
                    if (image && !image.complete) {
                        image.loading = 'eager';
                        // Do not paint the small placeholder and then jump to the image size.
                        image.decode().then(reveal, reveal);
                    } else reveal();
                });
                observer.observe(panel);
                window.addEventListener('resize', position);
                window.addEventListener('scroll', position, true);
                position();
            });
            return () => {
                trigger.removeEventListener('pointerenter', hoverOpen);
                stopHover();
                stopOpen();
                panel.remove();
            };
        });
    }

    function hydrate(element, ancestry, emptyText, onReady) {
        const name = element.dataset.variable;
        if (ancestry.has(name) || ancestry.size >= 12) return;
        const nextAncestry = new Set([...ancestry, name]);
        // Variable expansions can change the note's height after its source arrives.
        element.setAttribute('data-note-loading', '');
        const ready = () => {
            element.removeAttribute('data-note-loading');
            onReady?.();
        };
        let descendants = [];
        const unsubscribe = listenToNote('/' + name, content => {
            descendants.forEach(stop => stop?.());
            descendants = [];
            const blank = !noteAppearance(content ?? '').source.trim();
            // Keep listening so a previously blank variable appears if it is filled later.
            element.hidden = blank && emptyText === undefined;
            if (blank) {
                element.textContent = emptyText ?? '';
            } else if (standaloneHtml(content)) {
                element.textContent = content;
            } else {
                element.innerHTML = renderVariable(content, '/' + name, element.hasAttribute('data-variable-block'),
                    element.hasAttribute('data-variable-width'));
                descendants = [...element.querySelectorAll('.note-variable')].map(child => hydrate(child, nextAncestry));
            }
            descendants.push(bindLiveInboxes(element), ...oldChildren(element), ...attachPopovers(element, nextAncestry));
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
    return () => {
        window.removeEventListener('pointerdown', rememberDismissal, true);
        window.removeEventListener('pointercancel', cancelDismissal, true);
        window.removeEventListener('click', consumeDismissal, true);
        subscriptions.forEach(stop => stop?.());
    };
}
