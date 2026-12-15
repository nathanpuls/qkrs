import { bindCodeCopies } from './note-code.js';
import { bindLiveInboxes, embeddedDocument, liveInboxMarker, liveInboxSource } from './live-inbox.js';
import { pageHref, normalizePath, noteAppearance } from './notes.js';
import { listenToNote } from './firebase.js';
import { renderVariable, standaloneHtml, standaloneVariable } from './render-note.js';

let nextPopover = 0;
const previewSources = new WeakMap();
function singleBlockVariable(node) {
    const children = [...node.children];
    return children.length === 1 && children[0].matches('.note-variable[data-variable-block]') ? children[0] : null;
}

function tooltipCopySource(element) {
    // Follow only a whole-page alias. A note with its own content must retain
    // its exact Markdown/HTML and any references it contains.
    while (element) {
        const source = previewSources.get(element);
        if (typeof source !== 'string') return undefined;
        if (noteAppearance(source).source.trim() === liveInboxMarker) {
            const live = element.querySelector(':scope > [data-trigger-inbox]');
            return live ? liveInboxSource(live) : undefined;
        }
        if (!standaloneVariable(source)) return source;
        element = singleBlockVariable(element);
    }
}

export function setupVariables(container, onDirectInbox, onAlias) {
    const subscriptions = new Set([bindCodeCopies(container), bindLiveInboxes(container, onDirectInbox, { renderFull: !onDirectInbox })]);
    const previewTriggers = new WeakMap();
    const openPreviews = new Map();
    const keyPreview = event => {
        const action = event.key === 'ArrowRight' ? 'o' : event.key;
        if (!['c', 'o'].includes(action) || event.defaultPrevented || event.isComposing ||
            event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
            event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])') ||
            document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') ||
            document.getSelection()?.toString()) return;
        const active = [...openPreviews.entries()].reverse().find(([panel]) =>
            panel.matches(':popover-open[data-preview-ready]'));
        if (!active) return;
        event.preventDefault();
        if (!event.repeat) active[1][action]();
    };
    // Run before the page toolbar handles C at the window bubble phase.
    window.addEventListener('keydown', keyPreview, true);
    let dismissPointer = null;

    // Native light-dismiss runs before click; remember what the gesture began on
    // so the same gesture cannot also activate the underlying note or toolbar.
    const rememberDismissal = event => {
        dismissPointer = null;
        if (event.button !== 0 || !event.isPrimary) return;
        if (event.target.closest?.('.variable-popover, a[data-note-popover]')) return;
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
        return [...root.querySelectorAll('a[data-note-popover]')].map(trigger => {
            const name = trigger.dataset.notePopover;
            if (ancestry.has(name) || ancestry.size >= 12) {
                return () => {};
            }
            const panel = document.createElement('div');
            panel.id = 'note-variable-popover-' + ++nextPopover;
            panel.className = 'variable-popover';
            panel.setAttribute('popover', 'auto');
            panel.setAttribute('role', 'region');
            const label = trigger.firstChild.textContent.trim();
            panel.setAttribute('aria-label', label);
            const body = document.createElement('div');
            const copyStatus = document.createElement('span');
            copyStatus.className = 'variable-popover-copy-status';
            copyStatus.setAttribute('role', 'status');
            let copyTimer;
            let feedback = 0;
            const resetCopy = () => {
                clearTimeout(copyTimer);
                feedback++;
                copyStatus.textContent = '';
            };
            const copySource = async () => {
                const value = tooltipCopySource(body);
                const attempt = ++feedback;
                let ok = false;
                try {
                    if (typeof value !== 'string') throw new Error('No content');
                    await navigator.clipboard.writeText(value);
                    ok = true;
                } catch {}
                if (attempt !== feedback) return;
                copyStatus.textContent = ok ? 'Copied' : 'Nothing copied';
                clearTimeout(copyTimer);
                copyTimer = setTimeout(resetCopy, 1600);
            };
            body.className = 'variable-popover-body';
            body.dataset.variable = name;
            const imageWidth = Number(trigger.dataset.previewImageWidth);
            if (Number.isInteger(imageWidth) && imageWidth > 0 && imageWidth <= 8192) {
                body.dataset.previewImageWidth = String(imageWidth);
                body.style.setProperty('--preview-image-width', imageWidth + 'px');
            }
            body.setAttribute('data-variable-block', '');
            panel.append(body, copyStatus);
            trigger.setAttribute('aria-expanded', 'false');
            trigger.setAttribute('aria-controls', panel.id);
            container.append(panel);
            previewTriggers.set(panel, trigger);

            let openingOnHover = false;
            let leaveTimer;
            const hoverOpen = event => {
                // Open the preview without activating the link. Click, tap and Enter
                // retain ordinary link navigation.
                if (event.pointerType !== 'mouse' || panel.matches(':popover-open')) return;
                openingOnHover = true;
                panel.showPopover({ source: trigger });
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
                const bounds = panel.getBoundingClientRect();
                const ready = panel.hasAttribute('data-preview-ready');
                const anchor = trigger.getBoundingClientRect();
                // Keep the short bridge between the label and its preview hoverable.
                const beside = ready && panel.dataset.previewPlacement === 'side' &&
                    event.clientX >= anchor.left - 4 && event.clientX <= bounds.left + 6 &&
                    event.clientY >= anchor.top - 4 && event.clientY <= anchor.bottom + 4;
                const acrossTop = ready && bounds.top >= anchor.bottom &&
                    event.clientX >= Math.min(anchor.left, bounds.left) - 4 &&
                    event.clientX <= bounds.right + 4 &&
                    event.clientY >= anchor.top - 4 && event.clientY <= bounds.top + 6;
                if (containsHover(target) || beside || acrossTop) {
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
                window.removeEventListener('pointermove', trackHover, true);
            };
            const focusOpen = () => {
                if (trigger.matches(':focus-visible') && !panel.matches(':popover-open')) {
                    panel.showPopover({ source: trigger });
                }
            };
            const leaveFocus = event => {
                if (!containsHover(event.relatedTarget) && panel.matches(':popover-open') &&
                    !trigger.matches(':hover') && !panel.matches(':hover')) panel.hidePopover();
            };
            trigger.addEventListener('pointerenter', hoverOpen);
            trigger.addEventListener('focus', focusOpen);
            trigger.addEventListener('focusout', leaveFocus);
            panel.addEventListener('focusout', leaveFocus);
            panel.addEventListener('beforetoggle', event => {
                if (event.newState === 'open') {
                    panel.removeAttribute('data-preview-ready');
                    if (openingOnHover) {
                        window.addEventListener('pointerout', trackHover, true);
                        window.addEventListener('pointerover', trackHover, true);
                        window.addEventListener('pointermove', trackHover, true);
                    }
                } else stopHover();
            });

            let stop;
            let openVersion = 0;
            let pendingObserver;
            let pendingTimer;
            const position = () => {
                if (!panel.matches(':popover-open')) return;
                const anchor = trigger.getBoundingClientRect();
                const gap = 6;
                const sideGap = 10;
                const width = document.documentElement.clientWidth;
                const height = document.documentElement.clientHeight;
                const panelWidth = panel.offsetWidth;
                const panelHeight = panel.offsetHeight;
                const list = trigger.closest('.variable-popover-body') ?? container;
                const parentPreview = trigger.closest('.variable-popover');
                let columnRight = anchor.right;
                for (const link of list.querySelectorAll('a[href]')) {
                    if (link.closest('.variable-popover') !== parentPreview) continue;
                    const box = link.getBoundingClientRect();
                    if (box.width && Math.abs(anchor.left - box.left) <= 3 &&
                        Math.abs(anchor.top - box.top) <= panelHeight + 2 * anchor.height) {
                        columnRight = Math.max(columnRight, box.right);
                    }
                }
                // Keep it tied to the hovered word rather than all the way
                // past the widest nearby link; their left edges stay exposed.
                const sideX = anchor.right + Math.max(gap, (columnRight + sideGap - anchor.right) / 3);
                const side = sideX + panelWidth + gap <= width;
                const x = side ? sideX : Math.max(gap, Math.min(anchor.left, width - panelWidth - gap));
                const below = height - anchor.bottom;
                const y = side ? anchor.top : below < panelHeight + gap && anchor.top > below
                    ? anchor.top - panelHeight - gap : anchor.bottom + gap;
                panel.dataset.previewPlacement = side ? 'side' : 'stacked';
                panel.style.left = x + 'px';
                panel.style.top = Math.max(gap, Math.min(y, height - panelHeight - gap)) + 'px';
            };
            const observer = new ResizeObserver(position);
            const stopOpen = () => {
                ++openVersion;
                pendingObserver?.disconnect();
                clearTimeout(pendingTimer);
                previewSources.delete(body);
                resetCopy();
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
                openPreviews.delete(panel);
                if (!open) return;
                openPreviews.set(panel, { c: copySource, o: () => trigger.click() });
                panel.removeAttribute('data-preview-dark');
                body.textContent = 'No content yet';
                body.scrollTop = 0;
                const version = openVersion;
                const current = () => version === openVersion && panel.matches(':popover-open');
                const reveal = () => {
                    if (!current()) return;
                    pendingObserver?.disconnect();
                    clearTimeout(pendingTimer);
                    position();
                    panel.setAttribute('data-preview-ready', '');
                };
                let decoding;
                const decoded = new WeakSet();
                const checkReady = () => {
                    if (!current() || panel.hasAttribute('data-preview-ready')) return;
                    if (body.hasAttribute('data-note-loading') ||
                        body.querySelector('[data-note-loading], [data-embedded-loading], iframe[data-note-snippet]:not([data-snippet-ready])')) return;
                    const image = body.querySelector(':scope > img[data-note-image]:only-child');
                    if (image && !image.complete && !decoded.has(image)) {
                        image.loading = 'eager';
                        if (decoding === image) return;
                        decoding = image;
                        const settled = () => { decoded.add(image); checkReady(); };
                        image.decode().then(settled, settled);
                    } else reveal();
                };
                pendingObserver = new MutationObserver(checkReady);
                pendingObserver.observe(body, { subtree: true, childList: true, attributes: true,
                    attributeFilter: ['data-note-loading', 'data-embedded-loading', 'data-snippet-ready'] });
                pendingTimer = setTimeout(() => {
                    if (!current()) return;
                    // An unresolved network load should not leave an unusable popup.
                    stop?.();
                    stop = null;
                    previewSources.delete(body);
                    body.textContent = 'Preview temporarily unavailable.';
                    reveal();
                }, 10000);
                stop = hydrate(body, ancestry, 'No content yet', checkReady);
                observer.observe(panel);
                window.addEventListener('resize', position);
                window.addEventListener('scroll', position, true);
                position();
            });
            return () => {
                trigger.removeEventListener('pointerenter', hoverOpen);
                trigger.removeEventListener('focus', focusOpen);
                trigger.removeEventListener('focusout', leaveFocus);
                stopHover();
                stopOpen();
                openPreviews.delete(panel);
                panel.remove();
            };
        });
    }

    function hydrate(element, ancestry, emptyText, onReady, onAliasDocument) {
        const name = element.dataset.variable;
        if (ancestry.has(name) || ancestry.size >= 12) {
            onAliasDocument?.(null);
            onReady?.();
            return;
        }
        const nextAncestry = new Set([...ancestry, name]);
        element.setAttribute('data-note-loading', '');
        const ready = () => {
            element.removeAttribute('data-note-loading');
            onReady?.();
        };
        let descendants = [];
        const unsubscribe = listenToNote('/' + name, content => {
            descendants.forEach(stop => stop?.());
            descendants = [];
            const appearance = noteAppearance(content ?? '');
            const blank = !appearance.source.trim();
            if (element.matches('.variable-popover-body')) {
                element.parentElement.toggleAttribute('data-preview-dark', appearance.dark);
            }
            if (blank) previewSources.delete(element);
            else previewSources.set(element, content);
            element.hidden = blank && emptyText === undefined;
            if (blank) {
                element.textContent = emptyText ?? '';
                onAliasDocument?.(null);
            } else if (standaloneHtml(content)) {
                element.replaceChildren(...(onAliasDocument ? [] : [embeddedDocument(content)]));
                onAliasDocument?.(content);
            } else {
                element.innerHTML = renderVariable(content, '/' + name, element.hasAttribute('data-variable-block'),
                    element.hasAttribute('data-variable-width'));
            }
            const nestedAlias = onAliasDocument && !blank && standaloneVariable(content) && singleBlockVariable(element);
            for (const child of element.querySelectorAll('.note-variable')) {
                descendants.push(hydrate(child, nextAncestry, undefined, undefined,
                    child === nestedAlias ? onAliasDocument : undefined));
            }
            const live = element.querySelector(':scope > [data-trigger-inbox]');
            if (live) {
                element.setAttribute('data-note-loading', '');
                descendants.push(bindLiveInboxes(element, value => {
                    if (value === '' && emptyText !== undefined) live.textContent = emptyText;
                    onAliasDocument?.(value === undefined ? undefined : standaloneHtml(value) ? value : null);
                    ready();
                }, { renderFull: !onAliasDocument }));
            } else {
                if (!blank && !standaloneHtml(content) && !nestedAlias) onAliasDocument?.(null);
                ready();
            }
            descendants.push(...oldChildren(element), ...attachPopovers(element, nextAncestry));
        }, () => {
            previewSources.delete(element);
            onAliasDocument?.(null);
            ready();
        });
        return () => {
            unsubscribe();
            descendants.forEach(stop => stop?.());
        };
    }

    const alias = onAlias && singleBlockVariable(container);
    if (onAlias && !alias) onAlias(null);
    for (const node of container.querySelectorAll('.note-variable')) {
        subscriptions.add(hydrate(node, new Set(), undefined, undefined, node === alias ? onAlias : undefined));
    }
    attachPopovers(container, new Set()).forEach(stop => subscriptions.add(stop));
    return () => {
        window.removeEventListener('keydown', keyPreview, true);
        window.removeEventListener('pointerdown', rememberDismissal, true);
        window.removeEventListener('pointercancel', cancelDismissal, true);
        window.removeEventListener('click', consumeDismissal, true);
        subscriptions.forEach(stop => stop?.());
    };
}
