<script>
    import { mount, onMount, tick, unmount } from 'svelte';
    import { goto } from '$app/navigation';
    import { ArrowUpRight } from '@lucide/svelte';
    import { getExactSearchPage, getOwnerPages, listenToNote, saveNote, uploadImage, uploadAttachment } from '$lib/firebase.js';
    import { patchTaskList } from '$lib/view-tasks.js';
    import { clearDraft, getDraft, setDraft } from '$lib/local-draft.js';
    import { mayDropImage, droppedImage, checkDroppedImage } from '$lib/image-drop.js';
    import { attachmentLink, MAX_ATTACHMENT_BYTES } from '$lib/attachment.js';
    import { MAX_NOTE_SIZE, editableReferenceAt, getCompletion, newPageLinkChoices, normalizePath, noteAppearance, pageCommands, pageHref, pastedPageReference, shorthandForPage, variableNotePath } from '$lib/notes.js';
    import { isolatedDocument, standaloneMedia, noteReferences, renderNote, standaloneHtml, standaloneVariable, toggleMarkdownTask } from '$lib/render-note.js';
    import { hideVariableSearch, setupVariableLinks } from '$lib/variablelinks.js';
    import { liveInboxMarker } from '$lib/live-inbox.js';
    import { gridTaskSource, setupVariables } from '$lib/variables.js';
    import { rowsFor, reorder } from '$lib/reorder.js';
    import { tokenContainsPoint, tokenPosition, sourceLinePositions } from '$lib/textarea-position.js';
    import Breadcrumbs from './Breadcrumbs.svelte';
    import NoteAudio from './NoteAudio.svelte';
    import NotebookToolbar from './NotebookToolbar.svelte';

    import { loadHistory, pageHistory, storeHistory } from '$lib/page-history.js';
    export let path;
    export let createOnOpen = false;
    let createHandled = false;

    let content = '';
    let saved = null;
    let loaded = false;
    let owner = false;
    let ready = false;
    let editing = false;
    let editor;
    let editorViewport = null;
    let problem = '';
    let dirty = false;
    let saving = false;
    let pendingDraft;
    let saveVersion = 0;
    let saveTimer;
    let writePromise = Promise.resolve();
    let searchOpen = false;
    let catalog = [];
    let completion = null;
    let selected = 0;
    let menu;
    let menuFrame;
    let lastMenuPointer;

    function trackSuggestionPointer(event) {
        if (event.pointerType !== 'mouse') return;
        const { clientX, clientY } = event;
        const moved = !lastMenuPointer || lastMenuPointer.x !== clientX || lastMenuPointer.y !== clientY;
        lastMenuPointer = { x: clientX, y: clientY };
        if (!menu || !moved) return;
        const row = event.target?.closest?.('[data-choice-index]');
        if (row?.parentElement === menu) selected = Number(row.dataset.choiceIndex);
    }
    let active = false;
    let viewUndo = null;
    let clearHistory = false;
    let viewNotice = '';
    let inlineNotice = '';
    let inlineNoticeTimer;
    let noticeTimer;
    let noticeElement;
    $: armViewNotice(Boolean(viewNotice), viewNotice, viewUndo);
    let drag = null;
    let recovery = null;
    let editingBase = null;
    let writtenDraft = null;
    let reviewDraft = false;
    let saveConflict = false;
    const storage = () => window.localStorage;

    $: if (active && loaded && owner) findRecovery(saved);
    $: if (!createOnOpen) createHandled = false;
    $: if (createOnOpen && active && loaded && owner && !createHandled) {
        createHandled = true;
        if (!noteAppearance(saved ?? '').source.trim() && !recovery) openEditor();
    }
    $: if (active && loaded && owner && editablePath) prepareHistory();
    $: draftConflict = recovery && recovery.base !== saved;


    $: editablePath = normalizePath(path) !== null;
    $: appearance = noteAppearance(content);
    let syncedContent;
    let syncedScriptless = false;
    let syncedSettled = false;
    let standaloneFrame;
    let editNonce;
    $: directInbox = appearance.source.trim() === liveInboxMarker;
    $: variablePage = standaloneVariable(content);
    $: inheritedView = directInbox || variablePage;
    function resetInheritedView(_source) {
        syncedContent = undefined;
        syncedScriptless = false;
        syncedSettled = false;
    }
    $: resetInheritedView(content);
    // The notebook shell must not paint before we know which view owns the page.
    $: viewPending = !editing && !problem && (!loaded || (inheritedView && !syncedSettled));
    $: htmlSource = inheritedView ? syncedContent : content;
    $: htmlPage = !editing && typeof htmlSource === 'string' && standaloneHtml(htmlSource);
    $: showBreadcrumbs = path !== '/' && !viewPending && (editing || !appearance.hideBreadcrumbs);
    let rendered = '';
    let noteViewer;
    let preserveViewer = false;
    // Keep the already-rendered preview stable while editing. Re-render once
    // on return to View only if the saved source actually changed.
    $: if (!editing) rendered = inheritedView || !htmlPage ? renderNote(content, path, owner) : '';

    let earthquakePlayed = false;
    $: playEarthquake(active && loaded && !viewPending && !editing && appearance.earthquake,
        htmlPage ? standaloneFrame : noteViewer);

    function playEarthquake(ready, target) {
        if (!ready || !target || earthquakePlayed || typeof target.animate !== 'function') return;
        earthquakePlayed = true;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const shake = target.animate([
            { transform: 'none' },
            { transform: 'translate(-4px, 2px) rotate(-.3deg)' },
            { transform: 'translate(4px, -2px) rotate(.3deg)' },
            { transform: 'translate(-3px, 1px)' },
            { transform: 'translate(2px, -1px)' },
            { transform: 'none' }
        ], { duration: 420, easing: 'ease-out' });
        shake.id = 'qk-earthquake';
    }

    function editFromFrame(event) {
        if (event.origin === 'null' && event.source === standaloneFrame?.contentWindow &&
            event.data === 'qkrs:standalone-edit' && owner && loaded && editablePath && htmlPage) toggleEditor();
    }
    let locationBusy = false;
    function requestFrameLocation(event) {
        if (event.origin !== 'null' || event.source !== standaloneFrame?.contentWindow ||
            event.data?.type !== 'qkrs:frame-location' || !editNonce || event.data.nonce !== editNonce ||
            !htmlPage || inheritedView || !event.ports.length) return;

        const port = event.ports[0];
        const reply = result => { port.postMessage(result); port.close(); };
        const error = (code, message) => reply({ error: { code, message } });
        if (locationBusy || !navigator.geolocation || document.hidden) {
            error(2, 'Location is unavailable.');
            return;
        }
        if (!window.confirm('Share your location with the HTML on ' + path + '? This page may send it to an external service.')) {
            error(1, 'Location permission denied.');
            return;
        }
        locationBusy = true;
        navigator.geolocation.getCurrentPosition(position => {
            locationBusy = false;
            const { latitude, longitude, accuracy, altitude, altitudeAccuracy, heading, speed } = position.coords;
            reply({ position: { coords: { latitude, longitude, accuracy, altitude, altitudeAccuracy, heading, speed },
                timestamp: position.timestamp } });
        }, cause => {
            locationBusy = false;
            error(cause.code, cause.message);
        }, { enableHighAccuracy: event.data.highAccuracy === true, timeout: 15000 });
    }
    // Markdown consumes leading blank lines as syntax. Keep their visual height
    // in View without adding a content node (which would break single-image fit).
    $: leadingLines = rendered.trim() ? (appearance.source.match(/^(?:[ \t]*\r?\n)*/)[0].match(/\n/g)?.length ?? 0) : 0;
    $: if (!owner) editing = false;
    $: if (!owner || editing || (viewUndo && viewUndo.after !== content)) clearPasteNotice();
    $: choices = findChoices(catalog, completion, path, content);
    $: if (menu && completion && choices.length) placeMenu(completion);

    onMount(() => {
        active = true;
        editNonce = crypto.randomUUID();
        const stop = listenToNote(path, value => {
            loaded = true;
            saved = value;
            if (!editing && !dirty && !saving) content = value ?? '';
        }, () => {
            problem = 'Could not load this page. Refresh to try again.';
        });
        const viewport = window.visualViewport;
        viewport?.addEventListener('resize', editorViewportResize);
        viewport?.addEventListener('scroll', scheduleMenu);
        return () => {
            active = false;
            stop();
            viewport?.removeEventListener('resize', editorViewportResize);
            viewport?.removeEventListener('scroll', scheduleMenu);
            cancelAnimationFrame(menuFrame);
            clearTimeout(noticeTimer);
            clearTimeout(inlineNoticeTimer);
            flush().catch(() => {});
        };
    });

    let timeline;
    let opening;
    let beforeEdit;
    let historyDialog;
    let preview;
    let memoryOnly = false;

    function prepareHistory() {
        if (!opening) opening = loadHistory(path).catch(() => {
            memoryOnly = true;
        }).then(previous => {
            timeline = pageHistory(content, previous);
        });
        return opening;
    }

    function persist() {
        if (timeline && !memoryOnly) {
            storeHistory(path, timeline.snapshot()).catch(() => { memoryOnly = true; });
        }
    }

    function beforeInput(event) {
        if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
            if (event.cancelable) {
                event.preventDefault();
                step(event.inputType === 'historyUndo' ? -1 : 1);
            }
            return;
        }
        beforeEdit = { start: editor.selectionStart, end: editor.selectionEnd, type: event.inputType };
    }

    function historyKey(event) {
        if (!owner || !loaded || !editablePath || searchOpen || event.defaultPrevented ||
            event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey) ||
            event.key.toLowerCase() !== 'z' || document.querySelector('dialog[open], [role="dialog"]')) return;
        if (event.target !== editor && event.target?.closest?.('input,textarea,select,[contenteditable],[role="textbox"]')) return;
        event.preventDefault();
        const delta = event.shiftKey ? 1 : -1;
        if (!editing && (appearance.grid || viewUndo || clearHistory || !content)) {
            if (!tilePress) void stepInView(delta);
        } else void step(delta);
    }

    async function stepInView(delta) {
        if (saving) {
            try { await writePromise; } catch { return; }
        }
        if (!active || !owner || editing || saving || recovery || dirty) return;
        await prepareHistory();
        if (!active || !owner || editing || saving || recovery || dirty) return;
        const before = content;
        const quietHistory = appearance.grid || clearHistory || !before;
        timeline.record(before);
        const target = timeline.entries[timeline.index + delta];
        if (!target) return;
        const next = target.text;
        saving = true;
        problem = '';
        viewNotice = '';
        const pending = saveNote(path, next, before);
        writePromise = pending;
        try {
            await pending;
            if (!active) return;
            content = saved === before || saved === next ? next : (saved ?? '');
            if (content !== next) return;
            timeline.move(delta);
            persist();
            viewUndo = null;
            clearHistory ||= !before || !next;
            viewNotice = quietHistory ? '' : delta < 0 ? 'Previous page restored.' : 'Change redone.';
        } catch {
            if (!active) return;
            content = saved ?? before;
            problem = 'Could not restore that version. Try again.';
        } finally {
            saving = false;
            if (writePromise === pending) writePromise = Promise.resolve();
        }
    }

    async function step(delta) {
        if (!editing) {
            if (saving) {
                try { await writePromise; } catch { return; }
            }
            if (saving || recovery || dirty || !active || !owner) return;
            await prepareHistory();
            if (!active || !owner || editing || saving || recovery || dirty) return;
            timeline.record(content);
            if (!timeline.entries[timeline.index + delta]) return;
            await openEditor();
        }
        if (!editing || !owner || !timeline || saveConflict || !editor) return;
        const target = timeline.move(delta);
        if (target) applyEntry(target);
    }

    function applyEntry(target) {
        completion = null;
        beforeEdit = null;
        content = target.text;
        editor.value = content;
        editor.focus({ preventScroll: true });
        editor.setSelectionRange(target.caret, target.caret);
        onInput(null, true);
        completion = null;
    }

    async function showHistory() {
        if (recovery || saveConflict || (!editing && saving)) return;
        await prepareHistory();
        if (!active || !owner || recovery || saveConflict) return;
        timeline.record(content);
        timeline.endGroup();
        preview = timeline.snapshot();
        preview.selected = Math.max(0, preview.index - 1);
        await tick();
        historyDialog?.showModal();
    }

    async function restorePreview() {
        const target = preview.entries[preview.selected];
        const base = preview.entries[preview.index].text;
        historyDialog.close();
        if (!editing) await openEditor();
        if (!editing || !owner || !active || content !== base || saveConflict) return;
        timeline.record(target.text, target.caret);
        applyEntry(target);
    }

    function findRecovery(current) {
        const draft = getDraft(storage, path);
        if (!draft) { recovery = null; return; }
        if (draft.content === (current ?? '') && !saving) {
            clearDraft(storage, path, draft);
            recovery = null;
        } else if (!editing && !dirty && !saving) {
            recovery = draft;
        }
    }

    function rememberDraft() {
        if (content === (saved ?? '') && !saving) {
            if (writtenDraft) clearDraft(storage, path, writtenDraft);
            writtenDraft = null;
            return;
        }
        const draft = { base: editingBase, content };
        if (setDraft(storage, path, draft)) writtenDraft = draft;
        else problem = 'This device could not keep a backup of your unsaved edit.';
    }

    function discardDraft() {
        clearDraft(storage, path, recovery);
        recovery = null;
        reviewDraft = false;
    }

    function showSavedPage() {
        if (saving || !writtenDraft || getDraft(storage, path)?.content !== content) return;
        clearTimeout(saveTimer);
        dirty = false;
        editing = false;
        saveConflict = false;
        problem = '';
        content = saved ?? '';
        findRecovery(saved);
    }

    async function resumeDraft() {
        if (!recovery || recovery.base !== saved || editing || saving) return;
        const draft = recovery;
        recovery = null;
        await openEditor();
        if (!editing) return;
        content = draft.content;
        timeline.record(content);
        dirty = true;
        rememberDraft();
        await tick();
        resizeEditor();
    }

    function findChoices(pages, match, parent, source) {
        if (!match) return [];
        if (match.openReference) {
            const target = match.openReference;
            return [{ key: target, label: target.slice(1), openPath: target }];
        }
        const query = match.token.toLowerCase();
        const atEnd = !/[\p{L}\p{N}\p{M}\p{S}\u200d_/-]/u.test(source[match.end] ?? '');
        if (query.startsWith('@')) {
            const word = query.slice(1);
            return pageCommands.filter(choice => choice.terms.some(term => term.startsWith(word)))
                .map(choice => ({ ...choice, label: choice.insertion }));
        }
        if (/^[$+]/.test(query)) {
            const marker = query.startsWith('$$') ? '$$' : query[0];
            const lookup = '$' + query.slice(marker.length);
            const matches = pages.filter(value => value.startsWith(lookup));
            return matches.map(value => {
                    const target = '/' + value.slice(1);
                    return { key: value, label: value.slice(1), insertion: marker + value.slice(1),
                        openPath: matches.length === 1 && atEnd && value === lookup && pages.includes(target) ? target : undefined };
                });
        }

        const marker = query[0];
        const name = query.slice(1);
        const paths = pages.filter(value => value.startsWith('/'));
        const existing = paths.filter(target => target.slice(1).includes(name) &&
            (marker !== '=' || variableNotePath(target.slice(1))) &&
            (marker !== '.' || target !== parent))
            .map(pagePath => ({ key: pagePath, label: pagePath.slice(1), pagePath }))
            .sort((a, b) => Number(b.label === name) - Number(a.label === name) ||
                Number(b.label.startsWith(name)) - Number(a.label.startsWith(name)) ||
                Number(a.label.includes('/')) - Number(b.label.includes('/')));
        const newLinks = newPageLinkChoices(query, parent, paths);
        return query === '/' ? [...newLinks, ...existing] : [...existing, ...newLinks];
    }

    async function openEditor() {
        if (!owner || !loaded || !editablePath || saving || recovery) return;
        await prepareHistory();
        if (!active || !owner || editing || saving || recovery) return;
        timeline.record(content);
        timeline.endGroup();
        beforeEdit = null;
        editingBase = saved;
        preserveViewer = Boolean(noteViewer?.querySelector('iframe[data-note-snippet]'));
        if (preserveViewer) {
            noteViewer.querySelectorAll('.variable-popover:popover-open').forEach(panel => panel.hidePopover());
            noteViewer.querySelectorAll('audio').forEach(audio => audio.pause());
        }
        editing = true;
        await tick();
        rememberEditorViewport();
        editor?.focus({ preventScroll: true });
        resizeEditor();
        if (lastSelection?.content === content) {
            editor?.setSelectionRange(lastSelection.start, lastSelection.end, lastSelection.direction);
        }
        getOwnerPages().then(pages => {
            const variables = new Set(pages.flatMap(page =>
                [...noteReferences(page.content).variables].map(name => '$' + name)));
            // A valid top-level page can be expanded before any note references it.
            for (const { path } of pages) {
                if (variableNotePath(path.slice(1))) variables.add('$' + path.slice(1));
            }
            catalog = [...pages.map(page => page.path).filter(path => path !== '/'), ...[...variables].sort()];
        }).catch(() => {});
    }

    function resizeEditor() {
        if (!editor) return;
        const y = window.scrollY;
        editor.style.height = 'auto';
        editor.style.height = editor.scrollHeight + 'px';
        positionMarkers();
        if (window.scrollY !== y) window.scrollTo(window.scrollX, y);
        scheduleMenu();
    }

    function rememberEditorViewport() {
        const viewport = window.visualViewport;
        editorViewport = viewport && window.matchMedia('(pointer: coarse)').matches
            ? { height: viewport.height, width: viewport.width, keyboard: false } : null;
    }

    function editorViewportResize() {
        const viewport = window.visualViewport;
        if (editing && document.activeElement === editor && editorViewport && viewport?.scale === 1) {
            // Mobile keyboards can close without a blur event. Ignore orientation and zoom changes.
            if (Math.abs(viewport.width - editorViewport.width) > 10) {
                rememberEditorViewport();
            } else if (editorViewport.height - viewport.height > 120) {
                editorViewport.keyboard = true;
            } else if (editorViewport.keyboard && editorViewport.height - viewport.height < 64) {
                editorViewport.keyboard = false;
                finishEditorFocus();
            } else if (!editorViewport.keyboard) {
                editorViewport.height = Math.max(editorViewport.height, viewport.height);
            }
        }
        scheduleMenu();
    }

    function finishEditorFocus(event) {
        if (event?.relatedTarget?.closest('.suggestions')) return;
        completion = null;
        if (editing && window.matchMedia('(pointer: coarse)').matches) {
            closeEditor();
        } else {
            flush().catch(() => {});
        }
    }

    function scheduleMenu() {
        cancelAnimationFrame(menuFrame);
        if (menu && completion) menuFrame = requestAnimationFrame(() => {
            if (menu && completion) placeMenu(completion);
        });
    }

    function placeMenu(match) {
        if (!editor) return;
        const anchor = tokenPosition(editor, match);
        const viewport = window.visualViewport;
        const top = viewport?.offsetTop ?? 0;
        const left = viewport?.offsetLeft ?? 0;
        const width = viewport?.width ?? document.documentElement.clientWidth;
        const bottom = top + (viewport?.height ?? window.innerHeight);
        const gap = 6;
        if (anchor.bottom < top || anchor.top > bottom) {
            menu.style.visibility = 'hidden';
            return;
        }
        menu.style.maxWidth = Math.min(288, Math.max(0, width - 2 * gap)) + 'px';
        const below = Math.max(0, bottom - anchor.bottom - 2 * gap);
        const above = Math.max(0, anchor.top - top - 2 * gap);
        const fullHeight = Math.min(220, menu.scrollHeight + 2);
        const flip = fullHeight > below && above > below;
        menu.style.maxHeight = Math.min(220, flip ? above : below) + 'px';
        menu.style.left = Math.max(left + gap, Math.min(anchor.left, left + width - gap - menu.offsetWidth)) + 'px';
        menu.style.top = (flip ? anchor.top - gap - menu.offsetHeight : anchor.bottom + gap) + 'px';
        menu.style.visibility = 'visible';
    }

    let editorPointer;
    function editorPointerDown(event) {
        editorPointer = event.isPrimary && event.button === 0 && !event.shiftKey &&
            !event.altKey && !event.ctrlKey && !event.metaKey ? { x: event.clientX, y: event.clientY } : null;
    }

    function editorClick(event) {
        const down = editorPointer;
        editorPointer = null;
        if (down && event.detail === 1 && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey &&
            Math.hypot(event.clientX - down.x, event.clientY - down.y) <= 4 &&
            editor.selectionStart === editor.selectionEnd) {
            const reference = editableReferenceAt(editor.value, editor.selectionStart);
            if (reference && tokenContainsPoint(editor, reference, event.clientX, event.clientY)) {
                editor.setSelectionRange(reference.start, reference.end);
                const token = editor.value.slice(reference.start, reference.end);
                const target = reference.path;
                if (target) {
                    completion = { start: reference.start, end: reference.end, token, openReference: target };
                    selected = 0;
                    return;
                }
            }
        }
        checkCompletion();
    }

    function checkCompletion() {
        completion = editor?.selectionStart === editor?.selectionEnd && editor
            ? getCompletion(editor.value, editor.selectionStart) : null;
        selected = 0;
    }

    function onInput(event, replay = false) {
        if (event) content = event.currentTarget.value;
        if (!replay) timeline.record(content, editor.selectionStart, event ? beforeEdit : null);
        beforeEdit = null;
        dirty = true;
        problem = '';
        saveConflict = false;
        rememberDraft();
        resizeEditor();
        checkCompletion();
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => flush().catch(() => {}), 250);
    }

    function flush() {
        clearTimeout(saveTimer);
        if (!dirty || !owner) return writePromise;
        persist();
        const draft = content;
        const latest = saving ? pendingDraft : saved;
        if (draft === latest || (latest === null && draft === '')) {
            dirty = false;
            if (!saving && writtenDraft) { clearDraft(storage, path, writtenDraft); writtenDraft = null; }
            return writePromise;
        }
        dirty = false;
        saving = true;
        pendingDraft = draft;
        const version = ++saveVersion;
        const backup = writtenDraft;
        writePromise = writePromise.catch(() => {}).then(() => saveNote(path, draft, editingBase)).then(() => {
            editingBase = draft;
            if (backup) clearDraft(storage, path, backup);
            if (writtenDraft === backup) writtenDraft = null;
            else if (writtenDraft && content !== draft) rememberDraft();
            if (version === saveVersion) saving = false;
        }).catch(error => {
            if (version === saveVersion) {
                saving = false;
            }
            if (active && version === saveVersion && content === draft) {
                dirty = true;
                saveConflict = error.code === 'DRAFT_CONFLICT';
                problem = error.code === 'PERMISSION_DENIED' ? 'Sign in again to save your changes.' :
                    error.code === 'DRAFT_CONFLICT' ? error.message :
                    error.code ? 'Could not save. Your edit is still open.' : error.message;
                if (!editing && owner) openEditor();
            }
            throw error;
        });
        return writePromise;
    }

    async function closeEditor() {
        clearGutterPointer();
        if (uploading) return;
        if (editor) lastSelection = { content, start: editor.selectionStart, end: editor.selectionEnd, direction: editor.selectionDirection };
        completion = null;
        try {
            await flush();
            if (!dirty && !saving) {
                editing = false;
                content = saved ?? '';
            }
        } catch {
            // The editor keeps the draft visible after a failed save.
        }
    }

    function toggleEditor() {
        if (editing) closeEditor();
        else if (recovery?.base === saved && recovery) resumeDraft();
        else if (recovery) reviewDraft = true;
        else openEditor();
    }

    async function openSuggestion(event, target) {
        // Modified clicks retain the link's normal browser behavior.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        try {
            await flush();
            if (!active || dirty || saving) return;
            completion = null;
            await goto(pageHref(target));
        } catch {
            // Leave the editor and its draft intact on a failed save.
        }
    }

    async function choose(choice) {
        if (!completion || !editor) return;
        const match = completion;
        const { start, end, token } = match;
        const suffix = content.slice(end).match(token[0] === '/' || token[0] === '.'
            ? /^[\p{L}\p{N}\p{M}\p{S}\u200d_/-]*/u
            : /^[\p{L}\p{N}\p{M}\p{Extended_Pictographic}\u200d_/-]*/u)?.[0] ?? '';
        const rest = content.slice(end + suffix.length);
        if (choice.pagePath && token.startsWith('.')) {
            const input = editor;
            const original = content;
            const caret = editor.selectionStart;
            completion = null;
            try {
                const page = await getExactSearchPage(choice.pagePath);
                if (!active || !editing || !owner || editor !== input || content !== original ||
                    editor.selectionStart !== caret || editor.selectionEnd !== caret || completion) return;
                if (!page?.content.trim()) {
                    problem = 'That page is empty.';
                    return;
                }
                const snippet = page.content;
                const space = !/[\r\n]/.test(snippet) && !/\s$/.test(snippet) && !/^[\s.,!?;:)]/.test(rest) ? ' ' : '';
                const text = original.slice(0, start) + snippet + space + rest;
                if (text.length > MAX_NOTE_SIZE) {
                    problem = 'This snippet would make the page too long.';
                    return;
                }
                const nextCaret = start + snippet.length + space.length;
                timeline.endGroup();
                applyChange({ text, start: nextCaret, end: nextCaret });
            } catch {
                if (active && editing && editor === input && content === original) problem = 'Could not load that snippet.';
            }
            return;
        }
        let insertion = choice.insertion;
        if (choice.pagePath) {
            if (token.startsWith('=')) insertion = '=' + choice.label;
            else {
                const destination = pageHref(choice.pagePath).replaceAll('(', '%28').replaceAll(')', '%29');
                const linkText = choice.label.replace(/[\\\[\]*_`]/g, '\\$&');
                insertion = shorthandForPage(choice.pagePath) ?? '[' + linkText + '](' + destination + ')';
            }
        }
        if (!insertion) return;
        if (token.startsWith('/') && insertion === token) {
            completion = null;
            return;
        }
        content = content.slice(0, start) + insertion + rest;
        await tick();
        editor?.focus({ preventScroll: true });
        editor?.setSelectionRange(start + insertion.length, start + insertion.length);
        onInput();
        if (!choice.keepOpen) completion = null;
    }

    function editorKey(event) {
        const key = event.key;
        if (event.isComposing) return;
        if ((key === 'Backspace' || key === 'Delete') && !event.altKey && !event.ctrlKey &&
            !event.metaKey && !event.shiftKey && deleteFromGutter(event)) return;
        if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && ['ArrowUp', 'ArrowDown'].includes(key)) {
            event.preventDefault();
            applyChange(reorder(content, editor.selectionStart, editor.selectionEnd, key === 'ArrowUp' ? -1 : 1));
            return;
        }
        if (!choices.length || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(key)) return;
        if (key === 'Enter' && (completion.openReference || choices[selected]?.openPath ||
            (completion.token.startsWith('/') && choices[selected]?.pagePath === completion.token) ||
            choices[selected]?.insertion === completion.token)) {
            completion = null;
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (key === 'Enter') choose(choices[selected] ?? choices[0]);
        if (key === 'Escape') completion = null;
        if (key.startsWith('Arrow')) {
            selected = (selected + choices.length + (key === 'ArrowDown' ? 1 : -1)) % choices.length;
            const row = menu?.children[selected];
            if (row) {
                if (row.offsetTop < menu.scrollTop) menu.scrollTop = row.offsetTop;
                const bottom = row.offsetTop + row.offsetHeight;
                if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
            }
            scheduleMenu();
        }
    }

    function editorKeyUp(event) {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) checkCompletion();
    }

    function renderViewer(node, initial) {
        let previousMarkup;
        let previousOwner;
        let cleanup = () => {};
        function fitGridOnly() {
            const grid = node.childElementCount === 1 ? node.firstElementChild : null;
            if (!grid?.matches('.page-grid') || !grid.getClientRects().length) return;
            const rows = Math.ceil(grid.children.length / 3);
            if (!rows) return;
            const style = getComputedStyle(grid);
            const gap = parseFloat(style.rowGap) || 0;
            const bottom = (parseFloat(style.marginBottom) || 0) + (parseFloat(getComputedStyle(document.body).paddingBottom) || 0);
            const height = document.documentElement.clientHeight - grid.getBoundingClientRect().top - window.scrollY - bottom;
            const square = Math.max(48, Math.floor((height - gap * (rows - 1)) / rows));
            const width = (square * 3 + gap * 2) + 'px';
            if (grid.style.maxWidth !== width) grid.style.maxWidth = width;
        }
        const gridPageObserver = new ResizeObserver(fitGridOnly);
        gridPageObserver.observe(node);
        window.addEventListener('resize', fitGridOnly);
        window.visualViewport?.addEventListener('resize', fitGridOnly);
        function fitTileDocument(frame, height) {
            const content = frame.parentElement?.parentElement;
            if (!content?.matches('.page-grid-content') || !height || !content.clientHeight) return;
            const available = content.clientHeight;
            // Shrink compact widgets. Long documents are previews only;
            // open the tile to see the rest at its original size.
            const compact = height <= 340;
            const widthScale = Math.min(1, content.clientWidth / Math.max(1, frame.offsetWidth));
            const frameHeight = compact ? height + 3 : available / widthScale;
            frame.style.setProperty('--grid-frame-height', frameHeight + 'px');
            frame.style.setProperty('--grid-frame-scale', Math.min(widthScale, available / frameHeight));
        }
        const gridObserver = new ResizeObserver(entries => {
            for (const { target } of entries) {
                const frame = target.querySelector(':scope > .note-variable > iframe.embedded-note-html:only-child');
                if (frame) fitTileDocument(frame, Number(frame.dataset.embeddedHeight));
            }
        });
        let originalLink;
        function fitSingleImage() {
            let part = node;
            while (part) {
                const children = Array.from(part.childNodes).filter(child =>
                    (child.nodeType === 1 && !child.matches('.note-variable[hidden]')) ||
                    (child.nodeType === 3 && child.textContent.trim()));
                part = children.length === 1 && children[0].nodeType === 1 ? children[0] : null;
                if (!part?.matches('.note-variable[data-variable-block]')) break;
            }
            const image = originalLink && part === originalLink ? part.firstElementChild : part;
            const fits = Boolean(image?.matches('img[data-note-image]'));
            node.classList.toggle('fit-single-image', fits);
            if (originalLink && part !== originalLink) {
                if (node.contains(originalLink)) originalLink.replaceWith(...originalLink.childNodes);
                originalLink = null;
            }
            if (fits && !originalLink && image.getAttribute('src')) {
                const link = document.createElement('a');
                link.className = 'original-note-image';
                link.href = image.src;
                link.referrerPolicy = 'no-referrer';
                link.setAttribute('aria-label', 'Open original image');
                link.setAttribute('data-sveltekit-reload', '');
                image.replaceWith(link);
                link.append(image);
                originalLink = link;
            }
        }
        const imageObserver = new MutationObserver(fitSingleImage);
        imageObserver.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
        function update({ markup, canToggleGridTasks }) {
            const patchOnly = previousOwner === canToggleGridTasks && patchTaskList(node, previousMarkup, markup);
            previousMarkup = markup;
            previousOwner = canToggleGridTasks;
            if (patchOnly) return;
            cleanup();
            node.innerHTML = markup;
            fitGridOnly();
            for (const tile of node.querySelectorAll('.page-grid-content')) gridObserver.observe(tile);
            const players = Array.from(node.querySelectorAll('.note-audio'), target =>
                mount(NoteAudio, { target, props: { audio: target.querySelector('audio') } }));
            setupVariableLinks(node, () => editing ? 'edit' : 'view');
            const resolveDocument = (value, scriptless = false) => {
                if (value !== undefined) {
                    syncedContent = value;
                    syncedScriptless = scriptless;
                }
                syncedSettled = true;
            };
            const stopVariables = setupVariables(node, directInbox ? value => resolveDocument(value, true) : undefined,
                variablePage ? resolveDocument : undefined, canToggleGridTasks, showInlineNotice);
            fitSingleImage();
            cleanup = () => {
                gridObserver.disconnect();
                stopVariables();
                players.forEach(component => unmount(component));
            };
        }
        function pauseOtherTracks(event) {
            if (!event.target.matches('.note-audio audio')) return;
            for (const player of node.querySelectorAll('.note-audio audio')) {
                if (player !== event.target && !player.paused) player.pause();
            }
        }
        function resizeNoteSnippet(event) {
            if (event.origin === 'null' && event.data?.type === 'qkrs:grid-open') {
                if (editing || searchOpen) return;
                const frame = [...node.querySelectorAll('.page-grid-content iframe[data-grid-document]')]
                    .find(frame => frame.contentWindow === event.source);
                frame?.closest('.page-grid-tile')?.querySelector(':scope > .page-grid-link')?.click();
                return;
            }
            const height = event.data?.height;
            const embedded = event.data?.type === 'qkrs:embedded-height';
            if (event.origin !== 'null' || (!embedded && event.data?.type !== 'qkrs:snippet-height') ||
                !Number.isInteger(height) || height < 32 || height > (embedded ? 32000 : 4096)) return;
            for (const frame of node.querySelectorAll(embedded ? 'iframe.embedded-note-html' : 'iframe[data-note-snippet]')) {
                if (frame.contentWindow !== event.source) continue;
                if (embedded) {
                    frame.dataset.embeddedHeight = height;
                    frame.style.setProperty('--embedded-height', height + 'px');
                    fitTileDocument(frame, height);
                    frame.removeAttribute('data-embedded-loading');
                } else {
                    frame.style.height = height + 'px';
                    frame.setAttribute('data-snippet-ready', '');
                }
                break;
            }
        }
        window.addEventListener('message', resizeNoteSnippet);
        node.addEventListener('play', pauseOtherTracks, true);
        update(initial);
        return { update, destroy: () => {
            gridPageObserver.disconnect();
            window.removeEventListener('resize', fitGridOnly);
            window.visualViewport?.removeEventListener('resize', fitGridOnly);
            window.removeEventListener('message', resizeNoteSnippet);
            node.removeEventListener('play', pauseOtherTracks, true);
            imageObserver.disconnect();
            cleanup();
            hideVariableSearch();
        } };
    }

    function playAudioCue(event) {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const link = event.target.closest('a[href]');
        const cue = link?.hash.match(/^#t=(\d+(?:\.\d+)?)$/);
        if (!cue) return;
        const time = Number(cue[1]);
        if (!Number.isFinite(time)) return;
        const target = link.href.split('#', 1)[0];
        const player = Array.from(event.currentTarget.querySelectorAll('.note-audio audio')).find(audio => audio.src === target);
        if (!player) return;
        event.preventDefault();
        player.currentTime = Math.min(time, Number.isFinite(player.duration) ? player.duration : time);
        player.play().catch(() => {});
    }

    let tilePress = null;
    let blockTileClick = false;

    function startTileDrag(event) {
        blockTileClick = false;
        if (!owner || !appearance.grid || !loaded || editing || dirty || saving || searchOpen || recovery ||
            tilePress || !event.isPrimary || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const anchor = event.target.closest('.grid-drag-zone, .page-grid-link');
        if (!anchor || (event.pointerType === 'touch' && !anchor.matches('.grid-drag-zone'))) return;
        const from = anchor.parentElement;
        const group = from?.parentElement;
        if (!from?.matches('.page-grid-tile') || !group?.matches('.page-grid') || group.parentElement !== noteViewer || group.children.length < 2) return;
        const press = tilePress = {
            from, group, anchor, id: event.pointerId, x: event.clientX, y: event.clientY,
            source: content, active: false, touch: event.pointerType === 'touch'
        };
        anchor.setPointerCapture(event.pointerId);
        if (press.touch) press.timer = setTimeout(() => {
            if (tilePress === press) activateTileDrag(press);
        }, 350);
    }

    function activateTileDrag(press) {
        press.active = true;
        press.from.dataset.gridDragging = '';
    }

    function trackTileDrag(event) {
        const press = tilePress;
        if (!press || event.pointerId !== press.id) return;
        if (!press.active) {
            if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < 7) return;
            if (press.touch) {
                blockTileClick = true;
                clearTileDrag();
                return;
            }
            activateTileDrag(press);
        }
        if (press.to) delete press.to.dataset.gridDrop;
        const to = document.elementFromPoint(event.clientX, event.clientY)?.closest('.page-grid-tile');
        press.to = to?.parentElement === press.group && to !== press.from ? to : null;
        if (press.to) press.to.dataset.gridDrop = '';
    }

    function clearTileDrag() {
        if (!tilePress) return;
        clearTimeout(tilePress.timer);
        delete tilePress.from.dataset.gridDragging;
        if (tilePress.to) delete tilePress.to.dataset.gridDrop;
        tilePress = null;
    }

    function finishTileDrag(event) {
        const press = tilePress;
        if (!press || event.pointerId !== press.id) return;
        if (press.active) trackTileDrag(event);
        clearTileDrag();
        if (!press.active) return;
        blockTileClick = true;
        if (!press.to || press.source !== content || !noteViewer.contains(press.group)) return;

        // Move only the grid's reference lines; comments and other page content stay put.
        const slots = [...press.group.children].map(tile => Number(tile.dataset.gridLine) * 2);
        const lines = content.split(/(\r\n|\n|\r)/);
        if (slots.some(slot => !Number.isInteger(slot) || slot < 0 || slot >= lines.length) ||
            new Set(slots).size !== slots.length) return;
        const from = slots.indexOf(Number(press.from.dataset.gridLine) * 2);
        const to = slots.indexOf(Number(press.to.dataset.gridLine) * 2);
        if (from < 0 || to < 0 || from === to) return;
        const refs = slots.map(slot => lines[slot]);
        refs.splice(to, 0, ...refs.splice(from, 1));
        slots.forEach((slot, index) => { lines[slot] = refs[index]; });
        void saveFromView(lines.join(''), false, 'grid-reorder');
    }

    function blockDragNavigation(event) {
        if (!blockTileClick || !event.detail || !event.target.closest('.page-grid-tile')) return;
        event.preventDefault();
        event.stopPropagation();
        blockTileClick = false;
    }

    function showInlineNotice(message) {
        clearTimeout(inlineNoticeTimer);
        inlineNotice = message;
        inlineNoticeTimer = setTimeout(() => inlineNotice = '', 6000);
    }

    function viewClick(event) {
        if (event.defaultPrevented || event.target.closest('.note-inline-code')) return;
        playAudioCue(event);
        if (searchOpen || event.target.closest('a, img, audio, summary, .note-audio, .variable-popover, button, input, label.task-label') || event.ctrlKey || event.metaKey || event.altKey ||
            window.getSelection()?.toString()) return;
        const item = event.target.closest('li');
        if (item?.classList.contains('task-list-item')) {
            item.querySelector(':scope > .task-checkbox, :scope > p > .task-checkbox')?.click();
            return;
        }
        openEditor();
    }

    function pauseViewNotice() {
        clearTimeout(noticeTimer);
    }

    function armViewNotice(show) {
        pauseViewNotice();
        if (show && typeof window !== 'undefined') noticeTimer = setTimeout(() => {
            if (noticeElement?.matches(':hover, :focus-within')) return;
            hideViewNotice();
        }, 6000);
    }

    function hideViewNotice() {
        pauseViewNotice();
        viewNotice = '';
    }

    function clearPasteNotice() {
        hideViewNotice();
        viewUndo = null;
    }

    const gridTaskWrites = new Set();
    async function saveGridTask(input, target, checked) {
        if (gridTaskWrites.has(target.path)) return;
        const next = toggleMarkdownTask(target.content, Number(input.dataset.taskLine), checked);
        if (next === target.content) return;
        gridTaskWrites.add(target.path);
        input.disabled = true;
        viewNotice = '';
        try {
            await saveNote(target.path, next, target.content);
        } catch (error) {
            if (active) viewNotice = error?.code === 'DRAFT_CONFLICT'
                ? 'The checklist changed. Try again.' : 'Could not save the checklist.';
        } finally {
            gridTaskWrites.delete(target.path);
            input.disabled = false;
        }
    }

    function viewTaskChange(event) {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || !input.matches('input.task-checkbox')) return;
        const checked = input.checked;
        input.checked = !checked;
        if (!owner || !loaded || !editablePath || editing || dirty || saving) return;
        const target = gridTaskSource(input);
        if (target) {
            void saveGridTask(input, target, checked);
            return;
        }
        if (input.closest('.note-variable, .variable-popover')) return;
        const next = toggleMarkdownTask(content, Number(input.dataset.taskLine), checked);
        if (next !== content) saveFromView(next, false, true);
    }

    let lastSelection;
    let markers = [];
    let linePress = null;
    let gutterPoint = null;
    let uploading = false;

    function positionMarkers() {
        // Keep continuation lines attached to their list item.
        markers = editor ? sourceLinePositions(editor, rowsFor(editor.value).filter(row => row.value.trim())).map(row => ({
            ...row, movable: row.list || !row.parent
        })) : [];
        if (linePress && linePress.source !== editor?.value) cancelDrag();
        if (drag) {
            const from = markers.find(row => row.index === drag.from.index);
            const to = markers.find(row => row.index === drag.to.index);
            if (from && to) drag = { ...drag, from, to };
            else cancelDrag();
        }
    }

    const markerAt = y => markers.find(row => y >= row.top - 3 && y < row.top + row.height - 3);

    function rememberGutterPointer(event) {
        if (event.pointerType === 'mouse') gutterPoint = { x: event.clientX, y: event.clientY };
    }

    function clearGutterPointer() {
        gutterPoint = null;
    }

    function deleteFromGutter(event) {
        if (!gutterPoint || linePress || !editor || searchOpen || recovery || saveConflict) return false;
        const { x, y } = gutterPoint;
        const hit = document.elementFromPoint(x, y);
        if (hit?.parentElement !== editor.parentElement || !hit.matches('.edit-gutter:hover')) return false;
        event.preventDefault();
        if (event.repeat) return true;
        const row = markerAt(y + window.scrollY);
        if (!row || editor.value !== content || content.slice(row.start, row.start + row.value.length) !== row.value) return true;
        const end = row.start + row.value.length;
        const start = end === content.length && row.start > 0 ? row.start - 1 : row.start;
        const after = end < content.length ? end + 1 : end;
        applyChange({ text: content.slice(0, start) + content.slice(after), start, end: start });
        return true;
    }

    function trackPointer(event) {
        rememberGutterPointer(event);
        if (!linePress || event.pointerId !== linePress.id) return;
        if (!drag) {
            if (Math.hypot(event.clientX - linePress.x, event.clientY - linePress.y) > 15) cancelDrag();
            return;
        }
        const y = event.pageY;
        const peers = markers.filter(row => row.movable && row.parent === drag.from.parent);
        const distance = row => Math.max(row.top - 3 - y, y - (row.top + row.height - 3), 0);
        drag.to = peers.reduce((nearest, row) => distance(row) < distance(nearest) ? row : nearest, drag.from);
    }

    function startDrag(event) {
        if (!event.isPrimary || event.button !== 0 || linePress) return;
        const hit = event.currentTarget.getBoundingClientRect();
        if (event.clientX < hit.left || event.clientX >= hit.right) return;
        const from = markerAt(event.pageY);
        if (!from?.movable) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const press = linePress = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: null, source: editor.value };
        if (event.pointerType === 'touch') {
            press.timer = setTimeout(() => {
                const current = markers.find(row => row.index === from.index && row.value === from.value);
                if (linePress === press && editing && current) drag = { from: current, to: current, touch: true };
            }, 250);
        } else {
            drag = { from, to: from };
        }
    }

    function cancelDrag() {
        clearTimeout(linePress?.timer);
        linePress = null;
        drag = null;
    }

    function finishDrag(event) {
        if (!linePress || event.pointerId !== linePress.id) return;
        if (drag) trackPointer(event);
        const completed = drag;
        cancelDrag();
        if (!completed || completed.from === completed.to) return;
        const { from, to } = completed;
        applyChange(reorder(content, from.start, from.start, Math.sign(to.index - from.index), to.index));
    }

    function applyChange(change) {
        if (!change || !editing || !owner || !editor) return;
        timeline.current.caret = editor.selectionStart;
        content = editor.value = change.text;
        editor.focus({ preventScroll: true });
        editor.setSelectionRange(change.start, change.end);
        onInput();
        completion = null;
    }

    async function editorPaste(event) {
        const data = event.clipboardData;
        if (!data || !owner || !editing) return;
        const file = [...data.files].find(file => file.type.startsWith('image/'));
        const pasted = (data.getData('text/plain') || data.getData('text/uri-list')).trim();
        const { value, selectionStart: start, selectionEnd: end } = editor;
        const reference = !file && pastedPageReference(value.slice(0, start), pasted);
        if (reference) {
            event.preventDefault();
            const caret = start + reference.length;
            applyChange({ text: value.slice(0, start) + reference + value.slice(end), start: caret, end: caret });
            return;
        }
        const media = standaloneMedia(pasted);
        if (!file && media?.kind !== 'image') return;
        event.preventDefault();
        if (uploading) return;
        const original = content;
        const field = editor;
        try {
            uploading = Boolean(file);
            const url = file ? await uploadImage(file) : media.src;
            if (!active || !owner || editor !== field) return;
            if (original !== content) {
                problem = 'The note changed during upload. Insert the image URL manually: ' + url;
                return;
            }
            const prefix = original.slice(0, start);
            const suffix = original.slice(end);
            const inserted = (prefix && !prefix.endsWith('\n') ? '\n' : '') + url +
                (suffix && !suffix.startsWith('\n') ? '\n' : '');
            const caret = start + inserted.length;
            applyChange({ text: prefix + inserted + suffix, start: caret, end: caret });
        } catch (error) {
            problem = error.code ? 'Could not upload the image. Check owner access and image storage.' : error.message;
        } finally {
            uploading = false;
        }
    }

    let localDrag = false;
    function imageDragOver(event) {
        if (localDrag || !mayDropImage(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = owner && loaded && editablePath && !uploading ? 'copy' : 'none';
    }

    async function imageDrop(event) {
        if (localDrag || !mayDropImage(event.dataTransfer) || event.defaultPrevented) return;
        const files = [...event.dataTransfer.files];
        const source = files.length ? null : droppedImage(event.dataTransfer, document);
        if (!source && !files.length && editing && event.target === editor &&
            ![...event.dataTransfer.types].some(type => type === 'Files' || type === 'text/uri-list' || type.toLowerCase() === 'downloadurl')) return;
        // Never let an external file or link replace the Quackers tab.
        event.preventDefault();
        if (!owner || !loaded || !editablePath || uploading || saving || searchOpen || recovery) return;
        if (!source && !files.length) {
            if ([...event.dataTransfer.types].some(type => type !== 'text/plain'))
                problem = 'No image came through. Try Copy Image and paste in Edit, or drop a downloaded image file.';
            return;
        }
        if (standaloneHtml(content)) {
            problem = 'File drops work on regular notes, not standalone HTML pages.';
            return;
        }
        if (files.length > 5) {
            problem = 'Drop up to five files at a time.';
            return;
        }
        const tooLarge = files.find(file => file.size > MAX_ATTACHMENT_BYTES);
        if (tooLarge) {
            problem = 'That file is ' + (tooLarge.size / 1024 ** 2).toFixed(1) + ' MiB. The limit is 20 MiB per file.';
            return;
        }
        if (files.some(file => !file.size)) {
            problem = 'The drag didn’t contain the file data. Download the file first, then drag it from Finder.';
            return;
        }
        const previous = content;
        const field = editing ? editor : null;
        const start = field?.selectionStart ?? previous.length;
        const end = field?.selectionEnd ?? start;
        uploading = true;
        problem = '';
        try {
            const lines = [];
            let attachment = false;
            let skipped = 0;
            let uploadError;
            if (files.length) {
                for (const file of files) {
                    if (!active || !owner) return;
                    try {
                        if (/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
                            lines.push(await uploadImage(file));
                        } else {
                            const result = await uploadAttachment(file);
                            lines.push(attachmentLink(result.name, result.path));
                            attachment = true;
                        }
                    } catch (error) {
                        uploadError = error;
                        skipped++;
                    }
                }
                if (!lines.length) throw uploadError;
            } else {
                const imageFile = source.file ?? (source.data ? await (await fetch(source.data)).blob() : null);
                lines.push(imageFile ? await uploadImage(imageFile) : await checkDroppedImage(source.url));
            }
            if (!active || !owner) return;
            if (previous !== content || field !== (editing ? editor : null)) {
                problem = 'The note changed before the drop could be added. Drop it again.';
                return;
            }
            const prefix = previous.slice(0, start), suffix = previous.slice(end);
            const inserted = (prefix && !prefix.endsWith('\n') ? '\n' : '') + lines.join('\n') +
                (suffix && !suffix.startsWith('\n') ? '\n' : '');
            const next = prefix + inserted + suffix;
            const caret = start + inserted.length;
            if (field) applyChange({ text: next, start: caret, end: caret });
            else await saveFromView(next, false, attachment ? 'attachment' : 'image');
            if (skipped && !problem) problem = skipped + (skipped === 1 ? ' file could not be uploaded.' : ' files could not be uploaded.');
        } catch (error) {
            if (active) problem = error.code ? 'Could not upload the image. Check owner access and image storage.' : error.message;
        } finally {
            uploading = false;
        }
    }

    function viewPaste(event) {
        if (!owner || !loaded || !editablePath || editing || searchOpen || dirty || saving || event.defaultPrevented) return;
        if (event.composedPath().some(node => node instanceof Element &&
            node.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog, [role="dialog"], [role="textbox"]'))) return;
        const text = event.clipboardData?.getData('text/plain');
        if (!text?.trim() || text === content) return;
        event.preventDefault();
        saveFromView(text, false);
    }

    function clearViewedPage() {
        if (content && !uploading && !recovery && !tilePress) void saveFromView('', false, 'clear');
    }

    async function saveFromView(next, undo, task = false) {
        if (!owner || !loaded || !editablePath || editing || dirty || saving) return;
        const before = content;
        if (!timeline) await prepareHistory();
        if (!active || !owner || editing || dirty || saving || content !== before) return;
        if (undo && viewUndo?.after !== before) return;
        saving = true;
        problem = '';
        viewNotice = '';
        const gridChange = task === 'grid-reorder' || (undo && viewUndo?.grid);
        const clearChange = task === 'clear' || (undo && viewUndo?.clear);
        const protectedChange = gridChange || clearChange;
        const pending = (async () => {
            if (task === 'clear') {
                // Save a private recovery copy before removing any saved text.
                timeline.record(before);
                timeline.endGroup();
                await storeHistory(path, timeline.snapshot());
            }
            await saveNote(path, next, protectedChange ? before : undefined);
        })();
        writePromise = pending;
        try {
            await pending;
            if (!active) return;
            content = protectedChange && saved === before ? next : saved ?? next;
            if (content !== next) return;
            timeline.record(before);
            if (undo && timeline.entries[timeline.index - 1]?.text === next) timeline.move(-1);
            else timeline.record(next);
            persist();
            if (clearChange) clearHistory = true;
            const added = task === 'image' || task === 'attachment';
            viewUndo = undo || (task && !added && !protectedChange) ? null : { before, after: next, grid: gridChange, clear: clearChange };
            viewNotice = added ? (task === 'image' ? 'Image added.' : 'Added to page.') :
                undo ? (protectedChange ? '' : 'Previous page restored.') : clearChange ? 'Page cleared.' : gridChange ? 'Grid reordered.' : task ? '' : 'Page replaced.';
        } catch (error) {
            if (!active) return;
            content = protectedChange ? (saved ?? before) : before;
            problem = clearChange
                ? (error?.code === 'DRAFT_CONFLICT' ? 'The page changed elsewhere. Nothing was cleared.' :
                    'Could not ' + (undo ? 'restore' : 'clear') + ' the page. No changes were saved.')
                : gridChange ? 'Could not save the grid order. Try again.' : task === 'attachment' ? 'Could not add the file. Your page was not changed.' :
                task === 'image' ? 'Could not add the image. Your page was not changed.' :
                task === 'reorder' ? 'Could not reorder this checklist. Your page was not changed.' :
                task ? 'Could not update this checkbox. Your page was not changed.' :
                undo ? 'Could not restore the previous page. Your current page was not changed.' :
                'Could not replace the page. Your previous text was not changed.';
        } finally {
            saving = false;
            if (writePromise === pending) writePromise = Promise.resolve();
        }
    }

    function beforeUnload(event) {
        if (!uploading && ((!dirty && !saving) || (writtenDraft && getDraft(storage, path)?.content === content))) return;
        event.preventDefault();
        event.returnValue = true;
    }
</script>

<svelte:window on:message={editFromFrame} on:message={requestFrameLocation} on:keydown={historyKey} on:resize={resizeEditor} on:scroll={scheduleMenu} on:paste={viewPaste} on:beforeunload={beforeUnload}
    on:dragstart={event => { if (!event.defaultPrevented) localDrag = true; }} on:dragend={() => localDrag = false}
    on:dragover={imageDragOver} on:drop={imageDrop} on:pointermove={trackSuggestionPointer} />

<main id="editorWrapper" class:standalone={htmlPage} class:has-breadcrumbs={htmlPage && showBreadcrumbs} class:view-pending={viewPending} class:dark-note={appearance.dark} data-note-loading={!loaded && !problem ? '' : undefined}>
    {#if showBreadcrumbs}
        <div class="page-heading"><Breadcrumbs {path} /></div>
    {/if}
    {#if problem}<p class="error" role="alert">{problem}</p>{/if}
    {#if owner && editing && saveConflict && writtenDraft}
        <button type="button" on:click={showSavedPage}>Show saved page</button>
    {/if}
    {#if owner && !editing && recovery}
        <aside class="draft-recovery" aria-label="Draft recovery">
            <p>{draftConflict ? 'This page has a newer saved version. Your local draft is still available.' : 'You have an unsaved draft on this device.'}</p>
            {#if draftConflict}
                <button type="button" on:click={() => reviewDraft = !reviewDraft}>{reviewDraft ? 'Hide draft' : 'Review draft'}</button>
                {#if reviewDraft}<textarea aria-label="Recovered draft" readonly value={recovery.content}></textarea>{/if}
            {:else}
                <button type="button" on:click={resumeDraft}>Resume draft</button>
            {/if}
            <button type="button" on:click={discardDraft}>{draftConflict ? 'Use saved version' : 'Discard draft'}</button>
        </aside>
    {/if}
    {#if uploading && !viewNotice}<span class="notebook-toast" role="status">Adding to page…</span>{/if}
    {#if editing}
        <!-- svelte-ignore a11y-no-static-element-interactions -->
        <div class="edit-area">
            <textarea id="editor" aria-label="Page source" bind:this={editor} bind:value={content}
                on:paste={editorPaste} on:beforeinput={beforeInput} on:input={onInput} on:pointerdown={editorPointerDown} on:click={editorClick} on:keydown={editorKey} on:keyup={editorKeyUp}
                on:blur={finishEditorFocus}></textarea>
            {#if markers.length}
                <button type="button" tabindex="-1" class="edit-gutter" class:dragging={drag} aria-hidden="true"
                    style:top={(markers[0].top - 3) + 'px'}
                    style:height={(markers.at(-1).top + markers.at(-1).height - markers[0].top) + 'px'}
                    on:pointerdown={startDrag} on:pointermove={trackPointer} on:pointerup={finishDrag}
                    on:pointerenter={rememberGutterPointer} on:pointerleave={clearGutterPointer}
                    on:pointercancel={cancelDrag} on:lostpointercapture={cancelDrag} on:contextmenu|preventDefault
                    on:click|preventDefault|stopPropagation={() => {}}></button>
            {/if}
            {#if drag?.touch}
                <span class="moving-line" aria-hidden="true" style:top={(drag.from.top - 3) + 'px'}
                    style:height={drag.from.height + 'px'}></span>
            {/if}
            {#if drag && drag.to !== drag.from}
                <span class="drop-line" style:top={(drag.to.top + (drag.to.index > drag.from.index ? drag.to.height : 0)) + 'px'}></span>
            {/if}
        </div>
        {#if choices.length && completion}
            <div class="suggestions" bind:this={menu} role="group" aria-label="Page and variable suggestions">
                {#each choices as choice, index (choice.key)}
                    {#if choice.openPath}
                        <a data-choice-index={index} class:selected={index === selected} aria-current={index === selected}
                            href={pageHref(choice.openPath)} on:pointerdown|preventDefault
                            on:click={event => openSuggestion(event, choice.openPath)}>
                            <span>{choice.label}</span><ArrowUpRight size={14} aria-hidden="true" />
                        </a>
                    {:else}
                        <div class="suggestion-row" data-choice-index={index} class:selected={index === selected}>
                            {#if choice.pagePath}
                                <a href={pageHref(choice.pagePath)} aria-label={'Open ' + choice.label} on:pointerdown|preventDefault
                                    on:click={event => openSuggestion(event, choice.pagePath)}><ArrowUpRight size={13} aria-hidden="true" /></a>
                            {/if}
                            <button type="button" title={choice.label} aria-current={index === selected} on:pointerdown|preventDefault
                                on:click={() => choose(choice)}>{choice.label}</button>
                        </div>
                    {/if}
                {/each}
            </div>
        {/if}
    {:else}
        {#if htmlPage}
            <iframe bind:this={standaloneFrame} title="Standalone HTML page" allow={inheritedView ? undefined : "geolocation"} sandbox={!inheritedView && path === '/' ? 'allow-scripts allow-top-navigation-by-user-activation' : 'allow-scripts'} referrerpolicy="no-referrer"
                srcdoc={isolatedDocument(htmlSource, { editNonce: owner ? editNonce : null, scriptless: inheritedView && syncedScriptless, locationNonce: !inheritedView ? editNonce : null })}></iframe>
            {#if owner}<button class="standalone-edit" type="button" on:click={toggleEditor}>Edit page</button>{/if}
        {/if}
    {/if}
    {#if (!editing || preserveViewer) && (inheritedView || !htmlPage)}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div id="staticContentViewer" bind:this={noteViewer} class="note-view" class:editable-view={owner && loaded && editablePath && !editing && !htmlPage} hidden={editing || htmlPage} style:--leading-lines={leadingLines} use:renderViewer={{ markup: rendered, canToggleGridTasks: owner }} on:click|capture={blockDragNavigation} on:click={viewClick} on:change={viewTaskChange}
            on:pointerdown={startTileDrag} on:pointermove={trackTileDrag} on:pointerup={finishTileDrag}
            on:pointercancel={clearTileDrag} on:lostpointercapture={clearTileDrag} on:dragstart={event => { if (tilePress) event.preventDefault(); }}
            on:contextmenu={event => { if (event.target.closest('.grid-drag-zone')) event.preventDefault(); }}></div>
    {/if}

    {#if owner && preview}
        <dialog class="versions" bind:this={historyDialog} aria-label="Page history"
            on:close={() => preview = null}>
            <div class="version-row">
                <strong>Page history</strong>
                <button type="button" on:click={() => historyDialog.close()}>Close</button>
            </div>
            <p>{memoryOnly ? 'History is only available until you leave this page.' : 'Up to 20 previous edits in this browser.'}</p>
            <select aria-label="Version" bind:value={preview.selected}>
                {#each [...preview.entries].reverse() as entry, offset}
                    {@const i = preview.entries.length - offset - 1}
                    <option value={i}>{i === preview.index ? 'Current' : i < preview.index ? 'Earlier' : 'Redo'} · {new Date(entry.time).toLocaleString()} · {entry.text.slice(0, 40) || 'Empty page'}</option>
                {/each}
            </select>
            <pre>{preview.entries[preview.selected].text || 'Empty page'}</pre>
            <div class="version-row">
                <button type="button" disabled={preview.selected === 0} on:click={() => preview.selected--}>Older</button>
                <button type="button" disabled={preview.selected === preview.entries.length - 1} on:click={() => preview.selected++}>Newer</button>
                <button type="button" disabled={preview.selected === preview.index || content !== preview.entries[preview.index].text || saveConflict}
                    on:click={restorePreview}>Restore</button>
            </div>
        </dialog>
    {/if}

<NotebookToolbar historyAction={owner && loaded && editablePath ? showHistory : null} bind:owner bind:ready bind:searchOpen {editing} compact={htmlPage}
    editPending={!ready || (owner && editablePath && !loaded && !problem)}
    edit={owner && loaded && editablePath ? toggleEditor : null}
    autoSearch={path === '/s' && !viewPending}
    clearPage={owner && loaded && editablePath && !editing ? clearViewedPage : null}
    copySource={() => content} beforeSignOut={flush} />
    {#if inlineNotice && !editing}
        <div class="notebook-toast" role="status">{inlineNotice}</div>
    {:else if owner && !editing && viewNotice}
        <div class="notebook-toast" bind:this={noticeElement}
            on:pointerleave={() => armViewNotice(Boolean(viewNotice))} on:focusout={() => armViewNotice(Boolean(viewNotice))}>
            <span role="status">{viewNotice}</span>
            {#if viewUndo}
                <button type="button" disabled={saving} on:click={() => saveFromView(viewUndo.before, true)}>Undo</button>
            {/if}
            <button type="button" aria-label="Dismiss notice" on:click={hideViewNotice}>×</button>
        </div>
    {/if}
</main>

<style>
    .dark-note #editor { background: var(--bg); color: var(--black); }
    .dark-note .versions, .dark-note .draft-recovery,
    .dark-note .suggestions, .dark-note .suggestions button, .dark-note .suggestions a { background: var(--search); color: var(--black); }
    .dark-note .versions p, .dark-note :global(.task-done) { color: #bbb; }
    .dark-note .versions select, .dark-note .versions button,
    .dark-note .suggestions .selected { background: #333; color: #fff; }
    .dark-note :global(.task-checkbox) { background: #111; border-color: #aaa; }
    .dark-note :global(.variable-popover) { outline: 1px solid #404040; }

    .versions { width: min(600px, 90vw); box-sizing: border-box; border: 0; border-radius: 14px; padding: 20px; font: inherit; }
    .versions::backdrop { background: #0005; }
    .versions p { font-size: 14px; color: #555; margin: 8px 0 14px; }
    .versions pre { white-space: pre-wrap; overflow-wrap: anywhere; overflow: auto; height: 40dvh; font: inherit; }
    .versions select { width: 100%; }
    .versions select, .versions button { font: inherit; font-size: 14px; border: 0; background: #f2f2f2; border-radius: 8px; padding: 8px; cursor: pointer; }
    .version-row { display: flex; align-items: center; gap: 6px; }
    .version-row :last-child { margin-left: auto; }
    .version-row button:disabled { opacity: .45; cursor: default; }

    .draft-recovery { margin: 0 0 1rem; padding: .75rem; border: 1px solid #ddd; border-radius: .4rem; background: white; color: #171717; }
    .draft-recovery p { margin: 0 0 .5rem; }
    .draft-recovery textarea { display: block; width: 100%; box-sizing: border-box; margin: .5rem 0; min-height: 6rem; }
    .draft-recovery button + button { margin-left: .5rem; }
    #staticContentViewer {
        display: block; overflow-wrap: anywhere;
        padding-top: calc(10px + var(--leading-lines, 0) * 1lh);
    }
    #staticContentViewer.editable-view { cursor: text; }
    #staticContentViewer :global(.original-note-image img) { cursor: zoom-in; }
    #staticContentViewer :global(.variable-popover-trigger) {
        font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer;
        text-decoration: underline dotted; text-underline-offset: .16em;
    }
    .note-view :global(.variable-popover) {
        --preview-height: min(75dvh, calc(100dvh - 16px));
        position: fixed; inset: auto; margin: 0; box-sizing: border-box;
        width: max-content; min-width: min(8rem, calc(100vw - 24px));
        max-width: min(30rem, calc(100vw - 24px));
        max-height: var(--preview-height); overflow: visible; overflow-wrap: anywhere;
        font: inherit; color: var(--black); background: var(--bg);
        padding: 0; border: 0; border-radius: 10px; box-shadow: 0 3px 12px #0003;
    }
    .note-view :global(.variable-popover:has(.variable-popover-body > .page-grid)) {
        width: min(28rem, calc(100vw - 24px));
    }
    .note-view :global(.variable-popover-body > .page-grid) { gap: 6px; margin-block: 0; }
    .note-view :global(.variable-popover-body > .page-grid > .page-grid-tile) { padding: 6px; }
    .note-view :global(.variable-popover-body > .page-grid .page-grid-content) {
        font-size: clamp(.72rem, 3.25cqw, .91rem);
    }
    .note-view :global(.variable-popover[data-preview-dark]) {
        color-scheme: dark;
        --bg: #000; --black: #fff; --primary: #fff; --underline: #fff;
        --inline-code-bg: #242424; --quiet-scroll-thumb: #777;
        box-shadow: 0 3px 12px #0006;
    }
    .note-view :global(.variable-popover:popover-open) {
        display: flex; flex-direction: column;
    }
    .note-view :global(.variable-popover:not([data-preview-ready])) { visibility: hidden; }
    .note-view :global(.variable-popover-copy-status:not(:empty)) {
        position: absolute; right: 8px; top: -10px; z-index: 1;
        background: var(--bg); color: var(--black); border-radius: 4px;
        box-shadow: 0 1px 5px #0002; padding: 2px 6px;
        font-size: .75rem; white-space: nowrap; pointer-events: none;
    }
    .note-view :global(.variable-popover-body) {
        min-height: 0; overflow: auto; overscroll-behavior: contain;
        padding: 8px 12px 10px; border-radius: inherit;
        scrollbar-width: thin; scrollbar-color: var(--quiet-scroll-thumb) transparent;
    }
    @supports not (scrollbar-width: thin) {
        .note-view :global(.variable-popover-body::-webkit-scrollbar) { width: 6px; }
        .note-view :global(.variable-popover-body::-webkit-scrollbar-track) { background: transparent; }
        .note-view :global(.variable-popover-body::-webkit-scrollbar-thumb) {
            background: var(--quiet-scroll-thumb); border-radius: 3px;
        }
    }
    .note-view :global(.page-grid) {
        display: grid;
        container-type: inline-size;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        margin-block: .75em;
    }
    #staticContentViewer:has(> :global(.page-grid:only-child)) {
        min-height: 0; padding-bottom: 0; margin-bottom: 0;
    }
    #staticContentViewer > :global(.page-grid:only-child) { margin-inline: auto; }
    .note-view :global(.page-grid-tile) {
        box-sizing: border-box;
        aspect-ratio: 1;
        min-width: 0;
        min-height: 0;
        display: grid;
        position: relative;
        grid-template-rows: minmax(0, 1fr);
        padding: .7rem;
        border: 1px solid color-mix(in srgb, var(--black) 15%, transparent);
        border-radius: 10px;
        overflow: hidden;
    }
    @media (max-width: 560px) {
        .note-view :global(.page-grid) { gap: 6px; }
        .note-view :global(.page-grid-tile) { padding: 5px; border-radius: 7px; }
        .note-view :global(.page-grid-content ul) { padding-inline-start: .55rem; }
        .note-view :global(.page-grid-content > .note-variable > iframe.embedded-note-html:only-child) { width: max(100%, 180px); }
        .note-view :global(.page-grid-content iframe[data-note-snippet]) { zoom: .79; margin-block: 2px !important; }
    }
    @media (max-width: 365px) {
        .note-view :global(.page-grid-content iframe[data-note-snippet]) { zoom: .68; }
    }
    .note-view :global(.page-grid-tile[data-tile-dark]) {
        color-scheme: dark;
        --bg: #000; --black: #fff; --primary: #fff; --underline: #fff;
        --inline-code-bg: #242424; --quiet-scroll-thumb: #777;
        background: var(--bg); color: var(--black);
    }
    .note-view :global(.page-grid-link) {
        position: absolute; inset: 0; z-index: 1;
        cursor: pointer;
    }
    #staticContentViewer :global(.grid-drag-zone) {
        position: absolute; inset: 0 0 auto; height: 16px; z-index: 3;
        cursor: grab; touch-action: none; -webkit-touch-callout: none;
    }
    #staticContentViewer :global([data-grid-dragging] > :is(.grid-drag-zone, .page-grid-link)) { cursor: grabbing; }
    .note-view :global(.page-grid-tile[data-grid-dragging]) { opacity: .55; }
    .note-view :global(.page-grid-tile[data-grid-drop]) { outline: 2px solid currentColor; outline-offset: -3px; }
    .note-view :global(.page-grid-link:focus-visible) { outline: 2px solid currentColor; outline-offset: -3px; }
    .note-view :global(.page-grid-content) {
        position: relative; z-index: 2; pointer-events: none;
        min-width: 0; min-height: 0;
        overflow: clip;
        overflow-wrap: anywhere;
        font-size: clamp(.81rem, 4.05cqw, 1.43rem);
        line-height: 1.22;
    }
    .note-view :global(.page-grid-content :is(a, input, label, button, summary, audio, .note-inline-code, iframe[data-grid-document])) {
        pointer-events: auto;
    }
    .note-view :global(.page-grid-content iframe[data-grid-document]) { cursor: pointer; }
    .note-view :global(.page-grid-content iframe:not([data-grid-document])) { pointer-events: none; }
    .note-view :global(.page-grid-content :is(h1, h2, h3)) { font-size: 1.12em; margin: 0 0 .3em; }
    .note-view :global(.page-grid-content :is(p, ul, ol)) { margin-block: .2em; }
    .note-view :global(.page-grid-content :is(ul, ol):has(> .task-list-item)) {
        padding-inline-start: 0; font-size: .88em;
    }
    .note-view :global(.page-grid-content:has(iframe[data-note-snippet]):not(:has(p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,pre))) {
        display: grid; align-content: center;
    }
    .note-view :global(.page-grid-content:has(.page-grid-play)) { display: grid; place-items: center; }
    .note-view :global(.page-grid-play) {
        display: grid; place-items: center;
        width: clamp(2.5rem, 11cqw, 5rem); aspect-ratio: 1;
        border-radius: 50%; background: var(--black); color: var(--bg);
    }
    .note-view :global(.page-grid-play svg) { width: 45%; height: 45%; }
    .note-view :global(.page-grid-content > .note-variable:has(> :is(iframe.embedded-note-html, img):only-child)) {
        height: 100%;
        position: relative;
        display: grid;
        grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        place-items: center;
        min-width: 0;
        overflow: hidden;
    }
    .note-view :global(.page-grid-content > .note-variable > iframe.embedded-note-html:only-child) {
        position: absolute; top: 50%; left: 50%;
        height: var(--grid-frame-height, 100%);
        transform: translate(-50%, -50%) scale(var(--grid-frame-scale, 1));
    }
    .note-view :global(.page-grid-content > .note-variable > img:only-child) {
        height: 100% !important; width: 100%; min-height: 0;
        object-fit: contain; margin: 0 !important;
    }
    .note-view :global(.embedded-note-html) {
        display: block; width: 100%; height: var(--embedded-height, min(13.75rem, 50dvh)); border: 0;
    }
    .note-view :global(.embedded-note-html[data-embedded-loading]) { opacity: 0; pointer-events: none; }
    .note-view :global(.variable-popover-body .embedded-note-html) {
        width: min(28rem, 68vw);
        height: min(var(--embedded-height, 13.75rem), max(1px, calc(var(--preview-height) - 18px)));
    }
    .note-view :global(.variable-popover-body > :first-child) { margin-top: 0; }
    .note-view :global(.variable-popover-body > :last-child) { margin-bottom: 0; }
    .note-view :global(.variable-popover-body > img[data-note-image]:only-child) {
        max-height: max(1px, calc(var(--preview-height) - 18px));
        width: auto; object-fit: contain; margin: 0 auto !important;
    }

    .note-view :global(.variable-popover-body[data-preview-image-width] img[data-note-image]) {
        width: var(--preview-image-width); height: auto;
    }

    /* A single image gets the space left between the breadcrumbs and toolbar,
       including when an inline page reference supplies the image. */
    #editorWrapper:has(> :global(.fit-single-image:not([hidden]))) {
        display: grid;
        grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        width: 100%; height: calc(100dvh - 65px - env(safe-area-inset-bottom)); margin: 0 auto;
    }
    :global(html:not(.qk-hide-breadcrumbs)) #editorWrapper:has(> .page-heading):has(> :global(.fit-single-image:not([hidden]))) {
        grid-template-rows: auto minmax(0, 1fr);
    }
    #editorWrapper:has(> :global(.fit-single-image:not([hidden]))) > .page-heading {
        width: var(--notebook-width); margin-inline: auto; padding-top: var(--notebook-top);
    }
    #staticContentViewer:global(.fit-single-image) {
        display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr);
        min-height: 0; margin: 0; padding: calc(4px + var(--leading-lines, 0) * 1lh) 10px 4px;
    }
    #staticContentViewer:global(.fit-single-image) :global(.note-variable[data-variable-block]:not([hidden])) { display: contents; }
    #staticContentViewer:global(.fit-single-image) :global(a.original-note-image) {
        display: block; width: min(100%, var(--variable-image-width, 100%)); height: 100%;
        min-height: 0; justify-self: center;
    }
    #staticContentViewer:global(.fit-single-image) :global(img[data-note-image]) {
        width: min(100%, var(--variable-image-width, 100%)); height: 100% !important; margin: 0 !important;
        min-height: 0; justify-self: center; object-fit: contain; object-position: center top;
    }
    .note-view :global(.note-variable[data-variable-width] img) { width: var(--variable-image-width); height: auto; }
    .note-view :global(.note-variable[data-note-loading]) { visibility: hidden; }
    /* Embedded Markdown uses the same paragraph rhythm as its source page. */
    .note-view > :global(p), .note-view :global(.note-variable[data-variable-block] > p) { margin: 0; }
    .note-view > :global(p + p), .note-view :global(.note-variable[data-variable-block] > p + p) { margin-top: 1.5em; }
    .note-view :global(pre) { white-space: pre-wrap; }
    .note-view :global(img) { max-width: 100%; }
    .note-view :global(.task-list-item) { list-style: none; }
    #editorWrapper { --line-inset: 10px; }
    .edit-area { --note-edge: calc((100% - var(--notebook-width)) / 2); }
    .edit-gutter {
        position: absolute; z-index: 1; left: max(0px, calc(var(--note-edge) - 24px));
        width: min(30px, calc(var(--note-edge) + 6px));
        touch-action: none; cursor: grab; appearance: none; background: transparent; border: 0; padding: 0;
    }
    .edit-gutter.dragging { cursor: grabbing; }
    .drop-line, .moving-line {
        position: absolute; left: calc(var(--note-edge) + var(--line-inset));
        width: calc(var(--notebook-width) - var(--line-inset) - 10px);
        pointer-events: none;
    }
    .drop-line { border-top: 2px solid currentColor; font-size: var(--font-size); }
    .moving-line { background: color-mix(in srgb, currentColor 9%, transparent); border-radius: 3px; }
    @media (pointer: coarse) and (max-width: 600px) {
        #editorWrapper { --line-inset: 25px; }
        .edit-area textarea#editor, #staticContentViewer:not(:global(.fit-single-image)):not(:has(> :global(.page-grid))) {
            padding-left: var(--line-inset);
        }
        .edit-gutter {
            left: max(4px, calc(var(--note-edge) + var(--line-inset) - 44px));
            width: min(41px, calc(var(--note-edge) + var(--line-inset) - 7px));
            -webkit-touch-callout: none;
        }
    }
    .note-view :global(.task-checkbox) {
        appearance: none; position: relative; display: inline-block; box-sizing: border-box;
        width: 1em; height: 1em; margin: 0 .36em 0 0; vertical-align: -.1em;
        border: 1px solid #888; border-radius: 3px; background: #fff; font: inherit;
    }
    .note-view :global(.task-checkbox:checked) { background: #454545; border-color: #454545; }
    .note-view :global(.task-checkbox:checked::after) {
        content: ''; position: absolute; left: 21%; top: 26%; width: 50%; height: 28%;
        border: solid white; border-width: 0 0 2px 2px; transform: rotate(-45deg);
    }
    .note-view :global(.task-checkbox:enabled),
    .note-view :global(img) { cursor: default; }
    .note-view :global(a[href] img), .note-view :global(button img) { cursor: pointer; }
    .note-view :global(.task-checkbox:enabled + .task-label) { cursor: pointer; }
    .note-view :global(.task-checkbox:focus-visible) { outline: 2px solid #888; outline-offset: 2px; }
    .note-view :global(.task-done) { color: #666; text-decoration: line-through; }
    :global(html:has(#editorWrapper.standalone)) { scrollbar-gutter: auto; overflow: hidden; }
    :global(body:has(#editorWrapper.standalone)) { padding-bottom: 0; }
    #editorWrapper.standalone {
        width: 100%; max-width: none; height: 100dvh; margin: 0; padding: 0;
        display: block;
    }
    :global(html:not(.qk-hide-breadcrumbs)) #editorWrapper.standalone.has-breadcrumbs {
        display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr);
    }
    .standalone > .page-heading {
        box-sizing: border-box; width: var(--notebook-width); margin-inline: auto;
        padding-block: calc((var(--notebook-top) + 12px) / 2);
    }
    .standalone :global(#htmlTools), .standalone :global(#topSearchContainer),
    .view-pending :global(#bottomBar), .view-pending :global(#topSearchContainer) { display: none !important; }
    #staticContentViewer[hidden] { display: none; }
    .note-view :global(iframe[data-note-snippet]:not([data-snippet-ready])) { visibility: hidden; }
    iframe { display: block; width: 100%; height: 100%; min-height: 0; border: 0; }
    .standalone-edit {
        position: fixed; z-index: 3; bottom: 12px; right: 12px;
        padding: 6px 10px; border: 1px solid #aaa; border-radius: 6px;
        background: #fff; color: #111; font: inherit; cursor: pointer; opacity: 0;
    }
    .standalone-edit:focus-visible { opacity: 1; }
    @media (pointer: coarse) { .standalone-edit { opacity: 1; } }

    .error { margin-inline: 10px; }
    .suggestions {
        position: fixed;
        z-index: 10001;
        visibility: hidden;
        display: grid;
        width: max-content;
        min-width: min(140px, 80vw);
        box-sizing: border-box;
        overflow-y: auto;
        overscroll-behavior: contain;
        border: 1px solid #e0e0e0;
        border-radius: 8px;
        background: white;
        box-shadow: 0 4px 14px #00000015;
    }
    .suggestions :is(button, a) {
        border: 0; background: white; cursor: pointer; color: inherit; font: inherit;
        min-width: 0; font-size: 14px; text-align: left; padding: 6px 10px; overflow-wrap: anywhere;
    }
    .suggestions a {
        display: flex; align-items: center; justify-content: space-between; gap: 14px;
        text-decoration: none; touch-action: manipulation;
        -webkit-user-select: none; user-select: none;
    }
    /* Keep the label, arrow and padding part of a single tap target. */
    .suggestions a > span, .suggestions a > :global(svg) { pointer-events: none; }
    .suggestions a > :global(svg) { flex: none; }
    .suggestion-row { display: flex; min-width: 0; }
    .suggestion-row a + button { padding-left: 3px; }
    .suggestion-row button { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .suggestions .suggestion-row :is(button, a) { background: transparent; color: inherit; font-weight: inherit; }
    .suggestions .suggestion-row a { padding-right: 5px; opacity: .62; }
    .suggestions .suggestion-row.selected a { opacity: 1; }
    .suggestions .selected {
        background: #f3f3f3; font-weight: 600;
    }
</style>
