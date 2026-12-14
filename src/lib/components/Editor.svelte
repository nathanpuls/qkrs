<script>
    import { mount, onMount, tick, unmount } from 'svelte';
    import { GripVertical } from '@lucide/svelte';
    import { getOwnerPages, listenToNote, saveNote } from '$lib/firebase.js';
    import { clearDraft, getDraft, setDraft } from '$lib/local-draft.js';
    import { getCompletion, normalizePath, pageHref, shorthandForPage } from '$lib/notes.js';
    import { isolatedDocument, moveMarkdownTask, noteReferences, renderNote, standaloneHtml, toggleMarkdownTask } from '$lib/render-note.js';
    import { hideVariableSearch, setupVariableLinks } from '$lib/variablelinks.js';
    import { setupVariables } from '$lib/variables.js';
    import { tokenPosition } from '$lib/textarea-position.js';
    import Breadcrumbs from './Breadcrumbs.svelte';
    import NoteAudio from './NoteAudio.svelte';
    import NotebookToolbar from './NotebookToolbar.svelte';

    import { loadHistory, pageHistory, storeHistory } from '$lib/page-history.js';
    export let path;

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
    let active = false;
    let viewUndo = null;
    let viewNotice = '';
    let drag = null;
    let recovery = null;
    let editingBase = null;
    let writtenDraft = null;
    let reviewDraft = false;
    let saveConflict = false;
    const storage = () => window.localStorage;

    $: if (active && loaded && owner) findRecovery(saved);
    $: if (active && loaded && owner && editablePath) prepareHistory();
    $: draftConflict = recovery && recovery.base !== saved;


    $: editablePath = normalizePath(path) !== null;
    $: htmlPage = !editing && standaloneHtml(content);
    $: rendered = !editing && !htmlPage ? renderNote(content, path, owner) : '';
    $: if (!owner) editing = false;
    $: if (!owner || editing || (viewUndo && viewUndo.after !== content)) clearPasteNotice();
    $: choices = findChoices(catalog, completion, path);
    $: if (menu && completion && choices.length) placeMenu(completion);

    onMount(() => {
        active = true;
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
        step(event.shiftKey ? 1 : -1);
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

    function findChoices(pages, match, parent) {
        if (!match) return [];
        const query = match.token.toLowerCase();
        if (query.startsWith('$')) {
            return pages.filter(value => value.startsWith(query))
                .map(value => ({ key: value, label: value.slice(1), insertion: value }));
        }

        const paths = pages.filter(value => value.startsWith('/'));
        const topLevel = new Set(paths.filter(value => !value.slice(1).includes('/')));
        return paths.map(target => {
            const shorthand = shorthandForPage(parent, target);
            const label = shorthand && (target === shorthand || !topLevel.has(shorthand)) ? shorthand : target;
            const destination = pageHref(target).replaceAll('(', '%28').replaceAll(')', '%29');
            const linkText = target.slice(1).replace(/[\\\[\]*_`]/g, '\\$&');
            return { key: target, label: label.slice(1), shorthand, insertion: shorthand ?? '[' + linkText + '](' + destination + ')' };
        }).filter(choice => choice.key.includes(query) || choice.shorthand?.includes(query))
            .sort((a, b) => Number(a.label.includes('/')) - Number(b.label.includes('/')));
    }

    async function openEditor() {
        if (!owner || !loaded || !editablePath || saving || recovery) return;
        await prepareHistory();
        if (!active || !owner || editing || saving || recovery) return;
        timeline.record(content);
        timeline.endGroup();
        beforeEdit = null;
        editingBase = saved;
        editing = true;
        await tick();
        rememberEditorViewport();
        editor?.focus({ preventScroll: true });
        resizeEditor();
        getOwnerPages().then(pages => {
            const variables = new Set(pages.flatMap(page =>
                [...noteReferences(page.content).variables].map(name => '$' + name)));
            // A valid top-level page can be expanded before any note references it.
            for (const { path } of pages) {
                if (/^\/[a-z][\w-]*$/.test(path)) variables.add('$' + path.slice(1));
            }
            catalog = [...pages.map(page => page.path).filter(path => path !== '/'), ...[...variables].sort()];
        }).catch(() => {});
    }

    function resizeEditor() {
        if (!editor) return;
        const y = window.scrollY;
        editor.style.height = 'auto';
        editor.style.height = editor.scrollHeight + 'px';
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

    function finishEditorFocus() {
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
        menu.style.maxWidth = Math.max(0, width - 2 * gap) + 'px';
        const below = Math.max(0, bottom - anchor.bottom - 2 * gap);
        const above = Math.max(0, anchor.top - top - 2 * gap);
        const fullHeight = menu.scrollHeight + 2;
        const flip = fullHeight > below && above > below;
        menu.style.maxHeight = (flip ? above : below) + 'px';
        menu.style.left = Math.max(left + gap, Math.min(anchor.left, left + width - gap - menu.offsetWidth)) + 'px';
        menu.style.top = (flip ? anchor.top - gap - menu.offsetHeight : anchor.bottom + gap) + 'px';
        menu.style.visibility = 'visible';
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

    async function choose(choice) {
        if (!completion || !editor) return;
        const { start, end, token } = completion;
        const suffix = content.slice(end).match(token[0] === '/' ? /^[\p{L}\p{N}_/-]*/u : /^[\w-]*/)?.[0] ?? '';
        content = content.slice(0, start) + choice.insertion + content.slice(end + suffix.length);
        await tick();
        editor?.focus({ preventScroll: true });
        editor?.setSelectionRange(start + choice.insertion.length, start + choice.insertion.length);
        onInput();
        completion = null;
    }

    function editorKey(event) {
        const key = event.key;
        if (event.isComposing) return;
        if (!choices.length || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(key)) return;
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

    function renderViewer(node, markup) {
        let cleanup = () => {};
        function update(markup) {
            cleanup();
            cancelTaskDrag();
            node.innerHTML = markup;
            const icons = Array.from(node.querySelectorAll('.task-grip'), target =>
                mount(GripVertical, { target, props: { size: 16, 'aria-hidden': 'true' } }));
            const players = Array.from(node.querySelectorAll('.note-audio'), target =>
                mount(NoteAudio, { target, props: { audio: target.querySelector('audio') } }));
            setupVariableLinks(node, () => editing ? 'edit' : 'view');
            const stopVariables = setupVariables(node);
            cleanup = () => { stopVariables(); [...icons, ...players].forEach(component => unmount(component)); };
        }
        function pauseOtherTracks(event) {
            if (!event.target.matches('.note-audio audio')) return;
            for (const player of node.querySelectorAll('.note-audio audio')) {
                if (player !== event.target && !player.paused) player.pause();
            }
        }
        function resizeNoteSnippet(event) {
            const height = event.data?.height;
            if (event.origin !== 'null' || event.data?.type !== 'qkrs:snippet-height' ||
                !Number.isInteger(height) || height < 32 || height > 4096) return;
            for (const frame of node.querySelectorAll('iframe[data-note-snippet]')) {
                if (frame.contentWindow === event.source) {
                    frame.style.height = height + 'px';
                    break;
                }
            }
        }
        window.addEventListener('message', resizeNoteSnippet);
        node.addEventListener('play', pauseOtherTracks, true);
        update(markup);
        return { update, destroy: () => {
            window.removeEventListener('message', resizeNoteSnippet);
            node.removeEventListener('play', pauseOtherTracks, true);
            cancelTaskDrag();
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

    function viewClick(event) {
        playAudioCue(event);
        if (searchOpen || event.target.closest('a, audio, summary, .note-audio, button, input, label.task-label') || event.ctrlKey || event.metaKey || event.altKey ||
            window.getSelection()?.toString()) return;
        const item = event.target.closest('li');
        if (item?.classList.contains('task-list-item')) {
            item.querySelector(':scope > .task-checkbox, :scope > p > .task-checkbox')?.click();
            return;
        }
        openEditor();
    }

    function clearPasteNotice() {
        viewUndo = null;
        viewNotice = '';
    }

    function viewTaskChange(event) {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || !input.matches('input.task-checkbox')) return;
        const checked = input.checked;
        input.checked = !checked;
        if (!owner || !loaded || !editablePath || editing || dirty || saving) return;
        const next = toggleMarkdownTask(content, Number(input.dataset.taskLine), checked);
        if (next !== content) saveFromView(next, false, true);
    }

    function taskGrips(grip) {
        return Array.from(grip.closest('ul').querySelectorAll('.task-grip'))
            .filter(other => other.dataset.taskGroup === grip.dataset.taskGroup);
    }

    function canMoveTask() {
        return owner && loaded && editablePath && !editing && !searchOpen && !dirty && !saving;
    }

    function moveTask(grips, from, to, keepFocus = false) {
        if (!canMoveTask() || !grips[to]) return;
        const group = grips.map(grip => Number(grip.dataset.taskLine));
        const next = moveMarkdownTask(content, group, group[from], group[to]);
        if (next !== content) {
            const viewer = grips[from].closest('.note-view');
            saveFromView(next, false, 'reorder').then(async () => {
                if (!keepFocus || content !== next) return;
                await tick();
                viewer.querySelector('.task-grip[data-task-line="' + group[to] + '"]')?.focus({ preventScroll: true });
            });
        }
    }

    function cancelTaskDrag() {
        if (!drag) return;
        const { grip, rows, id } = drag;
        drag = null;
        rows.forEach(row => row.classList.remove('task-dragging', 'task-drop-before', 'task-drop-after'));
        if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    }

    function taskPointerDown(event) {
        const grip = event.target.closest('.task-grip');
        if (!grip || !canMoveTask() || event.button !== 0 || !event.isPrimary) return;
        cancelTaskDrag();
        const grips = taskGrips(grip);
        const from = grips.indexOf(grip);
        const rows = grips.map(item => item.closest('li'));
        drag = { grip, grips, rows, from, to: from, id: event.pointerId, y: event.clientY };
        grip.setPointerCapture(event.pointerId);
        rows[from].classList.add('task-dragging');
    }

    function taskPointerMove(event) {
        if (!drag || drag.id !== event.pointerId) return;
        const { rows, from, y } = drag;
        let to = from;
        if (Math.abs(y - event.clientY) >= 4) {
            rows.forEach((row, i) => {
                const bounds = row.getBoundingClientRect();
                const center = (bounds.top + bounds.bottom) / 2;
                if (i < from && event.clientY <= center) to = Math.min(to, i);
                if (i > from && event.clientY >= center) to = Math.max(to, i);
            });
        }
        if (to === drag.to) return;
        rows[drag.to].classList.remove('task-drop-before', 'task-drop-after');
        drag.to = to;
        if (to !== from) rows[to].classList.add(to < from ? 'task-drop-before' : 'task-drop-after');
    }

    function taskPointerEnd(event) {
        if (!drag || drag.id !== event.pointerId) return;
        if (event.type === 'pointerup') taskPointerMove(event);
        const { grips, from, to } = drag;
        cancelTaskDrag();
        if (event.type === 'pointerup') moveTask(grips, from, to);
    }

    function taskKey(event) {
        const grip = event.target.closest('.task-grip');
        if (!grip || !['ArrowUp', 'ArrowDown'].includes(event.key) || event.metaKey ||
            event.altKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        const grips = taskGrips(grip);
        const from = grips.indexOf(grip);
        moveTask(grips, from, from + (event.key === 'ArrowDown' ? 1 : -1), true);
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

    async function saveFromView(next, undo, task = false) {
        if (!owner || !loaded || !editablePath || editing || dirty || saving) return;
        const before = content;
        if (!timeline) await prepareHistory();
        if (!active || !owner || editing || dirty || saving || content !== before) return;
        if (undo && viewUndo?.after !== before) return;
        saving = true;
        problem = '';
        viewNotice = '';
        const pending = saveNote(path, next);
        writePromise = pending;
        try {
            await pending;
            if (!active) return;
            content = saved ?? next;
            if (content !== next) return;
            timeline.record(before);
            if (undo && timeline.entries[timeline.index - 1]?.text === next) timeline.move(-1);
            else timeline.record(next);
            persist();
            viewUndo = undo || task ? null : { before, after: next };
            viewNotice = task ? '' : undo ? 'Previous page restored.' : 'Page replaced.';
        } catch {
            if (!active) return;
            content = before;
            problem = task === 'reorder' ? 'Could not reorder this checklist. Your page was not changed.' :
                task ? 'Could not update this checkbox. Your page was not changed.' :
                undo ? 'Could not restore the previous page. Your current page was not changed.' :
                'Could not replace the page. Your previous text was not changed.';
        } finally {
            saving = false;
            if (writePromise === pending) writePromise = Promise.resolve();
        }
    }

    function beforeUnload(event) {
        if ((!dirty && !saving) || (writtenDraft && getDraft(storage, path)?.content === content)) return;
        event.preventDefault();
        event.returnValue = true;
    }
</script>

<svelte:window on:keydown={historyKey} on:resize={resizeEditor} on:scroll={scheduleMenu} on:paste={viewPaste} on:beforeunload={beforeUnload} />

<main id="editorWrapper" class:standalone={htmlPage} class:html-home={htmlPage && path === '/'} data-note-loading={!loaded && !problem ? '' : undefined}>
    {#if path !== '/'}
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
    {#if editing}
        <textarea id="editor" aria-label="Page source" bind:this={editor} bind:value={content}
            on:beforeinput={beforeInput} on:input={onInput} on:click={checkCompletion} on:keydown={editorKey} on:keyup={editorKeyUp}
            on:blur={finishEditorFocus}></textarea>
        {#if choices.length && completion}
            <div class="suggestions" bind:this={menu} role="group" aria-label="Page and variable suggestions">
                {#each choices as choice, index (choice.key)}
                    <button type="button" class:selected={index === selected} aria-current={index === selected}
                        on:pointerdown|preventDefault
                        on:click={() => choose(choice)}>{choice.label}</button>
                {/each}
            </div>
        {/if}
    {:else if htmlPage}
        <iframe title="Standalone HTML page" sandbox={path === '/' ? 'allow-scripts allow-top-navigation-by-user-activation' : 'allow-scripts'} referrerpolicy="no-referrer"
            srcdoc={isolatedDocument(content)}></iframe>
    {:else}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div id="staticContentViewer" class="note-view" use:renderViewer={rendered} on:click={viewClick} on:change={viewTaskChange}
            on:pointerdown={taskPointerDown} on:pointermove={taskPointerMove} on:pointerup={taskPointerEnd}
            on:pointercancel={taskPointerEnd} on:lostpointercapture={taskPointerEnd} on:keydown={taskKey}></div>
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

<NotebookToolbar historyAction={owner && loaded && editablePath ? showHistory : null} bind:owner bind:ready bind:searchOpen {editing} compact={htmlPage && path !== '/'}
    editPending={!ready || (owner && editablePath && !loaded && !problem)}
    edit={owner && loaded && editablePath ? toggleEditor : null}
    copySource={() => content} beforeSignOut={flush} />
    {#if owner && !editing && (viewUndo || viewNotice)}
        <div class="paste-notice">
            <span role="status">{viewNotice}</span>
            {#if viewUndo}
                <button type="button" disabled={saving} on:click={() => saveFromView(viewUndo.before, true)}>Undo</button>
            {/if}
            <button type="button" aria-label="Dismiss paste notice" on:click={clearPasteNotice}>×</button>
        </div>
    {/if}
</main>

<style>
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
    .note-view { display: block; overflow-wrap: anywhere; }
    .note-view :global(.note-variable[data-note-loading]) { visibility: hidden; }
    .note-view > :global(p) { margin: 0; }
    .note-view > :global(p + p) { margin-top: 1.5em; }
    .note-view :global(pre) { white-space: pre-wrap; }
    .note-view :global(img) { max-width: 100%; }
    .note-view :global(.task-list-item) { list-style: none; }
    .note-view :global(.task-grip) {
        display: inline-flex; align-items: center; justify-content: center; vertical-align: middle;
        width: 24px; min-height: 24px; margin-left: -24px; padding: 0;
        color: #727272; background: transparent; border: 0; border-radius: 4px;
        cursor: grab; touch-action: none; user-select: none;
    }
    .note-view :global(.task-grip:hover) { background: #f2f2f2; }
    .note-view :global(.task-grip:focus-visible) { outline: 2px solid #888; }
    .note-view :global(.task-dragging) { opacity: .55; }
    .note-view :global(.task-dragging .task-grip) { cursor: grabbing; }
    .note-view :global(.task-drop-before) { box-shadow: 0 -2px #888; }
    .note-view :global(.task-drop-after) { box-shadow: 0 2px #888; }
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
    .note-view :global(.task-checkbox:enabled + .task-label) { cursor: pointer; }
    .note-view :global(.task-checkbox:focus-visible) { outline: 2px solid #888; outline-offset: 2px; }
    .note-view :global(.task-done) { color: #666; text-decoration: line-through; }
    :global(body:has(#editorWrapper.standalone)) { padding-bottom: 0; }
    #editorWrapper.standalone {
        width: 100%; max-width: none; height: 100dvh; margin: 0; padding: 0;
        display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(0, 1fr);
    }
    .standalone > .page-heading { grid-area: 1 / 1 / 2 / -1; padding-top: var(--notebook-top); width: var(--notebook-width); margin-inline: auto; }
    #editorWrapper.html-home { height: calc(100dvh - 65px - env(safe-area-inset-bottom)); }
    iframe { grid-area: 2 / 1 / 3 / -1; display: block; width: 100%; height: 100%; min-height: 0; border: 0; }

    .error { margin-inline: 10px; }
    .paste-notice {
        position: fixed; z-index: 10000; right: 12px; bottom: calc(70px + env(safe-area-inset-bottom));
        display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 12px; max-width: calc(100vw - 24px);
        background: #fff; border: 1px solid #ddd; border-radius: 8px; font-size: 14px;
    }
    .paste-notice button { background: none; border: none; color: inherit; cursor: pointer; font: inherit; min-height: 32px; }
    .paste-notice button:first-of-type:not(:last-of-type) { text-decoration: underline; }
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
    .suggestions button {
        border: 0; background: white; cursor: pointer; color: inherit; font: inherit;
        min-width: 0; font-size: 14px; text-align: left; padding: 6px 10px; overflow-wrap: anywhere;
    }
    .suggestions button.selected, .suggestions button:hover { background: #f3f3f3; font-weight: 600; }
</style>
