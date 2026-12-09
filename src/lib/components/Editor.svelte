<script>
    import { onMount, tick } from 'svelte';
    import { goto } from '$app/navigation';
    import { getOwnerPages, listenToNote, saveNote } from '$lib/firebase.js';
    import { getCompletion, normalizePath, pageHref, shorthandForPage } from '$lib/notes.js';
    import { isolatedDocument, noteReferences, renderNote, standaloneHtml } from '$lib/render-note.js';
    import { hideVariableSearch, setupVariableLinks } from '$lib/variablelinks.js';
    import { setupVariables } from '$lib/variables.js';
    import Breadcrumbs from './Breadcrumbs.svelte';
    import OwnerAccess from './OwnerAccess.svelte';

    export let path;

    let content = '';
    let saved = null;
    let loaded = false;
    let owner = false;
    let editing = false;
    let editor;
    let problem = '';
    let dirty = false;
    let saving = false;
    let pendingDraft;
    let saveVersion = 0;
    let saveTimer;
    let writePromise = Promise.resolve();
    let searchOpen = false;
    let search;
    let searchForm;
    let searchButton;
    let searchQuery = '';
    let qrOpen = false;
    let notice = '';
    let noticeTimer;
    let catalog = [];
    let completion = null;
    let selected = 0;
    let active = false;

    $: editablePath = normalizePath(path) !== null;
    $: htmlPage = !editing && standaloneHtml(content);
    $: rendered = !editing && !htmlPage ? renderNote(content, path) : '';
    $: if (!owner) editing = false;
    $: choices = findChoices(catalog, completion, path);

    onMount(() => {
        active = true;
        const stop = listenToNote(path, value => {
            loaded = true;
            saved = value;
            if (!editing && !dirty && !saving) content = value ?? '';
        }, () => {
            problem = 'Could not load this page. Refresh to try again.';
        });
        return () => {
            active = false;
            stop();
            clearTimeout(noticeTimer);
            flush().catch(() => {});
        };
    });

    function findChoices(pages, match, parent) {
        if (!match) return [];
        const query = match.token.toLowerCase();
        const matches = pages.filter(value => value[0] === query[0])
            .map(value => value.startsWith('/') ? shorthandForPage(parent, value) : value)
            .filter(value => value?.toLowerCase().includes(query));
        // Suggest direct children before qualified paths.
        return [...new Set(matches)]
            .sort((a, b) => Number(a.slice(1).includes('/')) - Number(b.slice(1).includes('/')))
            .slice(0, 7);
    }

    async function openEditor() {
        if (!owner || !loaded || !editablePath) return;
        editing = true;
        await tick();
        editor?.focus({ preventScroll: true });
        resizeEditor();
        getOwnerPages().then(pages => {
            const variables = new Set(pages.flatMap(page =>
                [...noteReferences(page.content).variables].map(name => '$' + name)));
            catalog = [...pages.map(page => page.path).filter(path => path !== '/'), ...[...variables].sort()];
        }).catch(() => {});
    }

    function resizeEditor() {
        if (!editor) return;
        editor.style.height = 'auto';
        editor.style.height = editor.scrollHeight + 'px';
    }

    function checkCompletion() {
        completion = editor?.selectionStart === editor?.selectionEnd && editor
            ? getCompletion(editor.value, editor.selectionStart) : null;
        selected = 0;
    }

    function onInput() {
        dirty = true;
        problem = '';
        resizeEditor();
        checkCompletion();
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => flush().catch(() => {}), 250);
    }

    function flush() {
        clearTimeout(saveTimer);
        if (!dirty || !owner) return writePromise;
        const draft = content;
        const latest = saving ? pendingDraft : saved;
        if (draft === latest || (latest === null && draft === '')) {
            dirty = false;
            return writePromise;
        }
        dirty = false;
        saving = true;
        pendingDraft = draft;
        const version = ++saveVersion;
        writePromise = writePromise.catch(() => {}).then(() => saveNote(path, draft)).then(() => {
            if (version === saveVersion) saving = false;
        }).catch(error => {
            if (version === saveVersion) {
                saving = false;
            }
            if (active && version === saveVersion && content === draft) {
                dirty = true;
                problem = error.code === 'PERMISSION_DENIED' ? 'Sign in again to save your changes.' :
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
        else openEditor();
    }

    async function choose(value) {
        if (!completion || !editor) return;
        const { start, end } = completion;
        const suffix = content.slice(end).match(value[0] === '/' ? /^[\p{L}\p{N}_/-]*/u : /^[\w-]*/)?.[0] ?? '';
        content = content.slice(0, start) + value + content.slice(end + suffix.length);
        await tick();
        editor?.focus({ preventScroll: true });
        editor?.setSelectionRange(start + value.length, start + value.length);
        onInput();
        completion = null;
    }

    function editorKey(event) {
        const key = event.key;
        if (!choices.length || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (key === 'Enter') choose(choices[selected] ?? choices[0]);
        if (key === 'Escape') completion = null;
        if (key.startsWith('Arrow')) selected = (selected + choices.length + (key === 'ArrowDown' ? 1 : -1)) % choices.length;
    }

    function renderViewer(node, markup) {
        let cleanup = () => {};
        function update(markup) {
            cleanup();
            node.innerHTML = markup;
            setupVariableLinks(node, () => editing ? 'edit' : 'view');
            cleanup = setupVariables(node);
        }
        update(markup);
        return { update, destroy: () => { cleanup(); hideVariableSearch(); } };
    }

    function viewClick(event) {
        if (searchOpen || event.target.closest('a, button, input') || event.ctrlKey || event.metaKey || event.altKey ||
            window.getSelection()?.toString()) return;
        openEditor();
    }

    async function openSearch() {
        searchOpen = true;
        await tick();
        search?.focus();
    }

    function closeSearch(clear = false) {
        searchOpen = false;
        if (clear) searchQuery = '';
    }

    function dismissSearch(event) {
        if (searchOpen && !searchForm?.contains(event.target) && !searchButton?.contains(event.target)) closeSearch();
    }

    function submitSearch() {
        if (!searchQuery.trim()) return;
        const target = '/' + searchQuery.trim().toLowerCase().replace(/^\/+/, '').replace(/\s+/g, '-');
        if (target.startsWith('//') || /[\\?#]/.test(target)) return;
        closeSearch(true);
        goto(pageHref(target));
    }

    async function copy(value, label) {
        try {
            await navigator.clipboard.writeText(value);
            notice = label;
        } catch {
            notice = 'Copy failed';
        }
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => notice = '', 1600);
    }

    function onKey(event) {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
        if (event.key === 'Escape') {
            if (qrOpen) qrOpen = false;
            else if (searchOpen) closeSearch();
            else if (editing) closeEditor();
            return;
        }
        if (event.target?.closest?.('input, textarea, button, a, [contenteditable]')) return;
        const shortcuts = {
            s: openSearch, c: copyContent, l: copyLink,
            h: () => goto('/'), q: () => qrOpen = true, e: toggleEditor
        };
        if (!Object.hasOwn(shortcuts, event.key)) return;
        event.preventDefault();
        shortcuts[event.key]();
    }

    const copyContent = () => copy(content, 'Copied Content');
    const copyLink = () => copy(location.href, 'Copied Link');

    function beforeUnload(event) {
        if (!dirty && !saving) return;
        event.preventDefault();
        event.returnValue = true;
    }
</script>

<svelte:window on:click={dismissSearch} on:keydown={onKey} on:resize={resizeEditor} on:beforeunload={beforeUnload} />

{#if searchOpen}
    <form id="topSearchContainer" bind:this={searchForm} style="display: flex;" on:submit|preventDefault={submitSearch}>
        <input id="topSearchInput" bind:this={search} bind:value={searchQuery} type="text"
            placeholder="Type page name + Enter ⏎" aria-label="Page name" autocomplete="off" />
        <button id="clearSearchBtn" type="button" aria-label="Close search" on:click={() => closeSearch(true)}>
            <i class="ph-bold ph-x" aria-hidden="true"></i>
        </button>
    </form>
{/if}

<main id="editorWrapper" class:standalone={htmlPage}>
    <Breadcrumbs {path} />
    {#if problem}<p class="error" role="alert">{problem}</p>{/if}
    {#if editing}
        <textarea id="editor" aria-label="Page source" bind:this={editor} bind:value={content}
            on:input={onInput} on:click={checkCompletion} on:keydown={editorKey}></textarea>
        {#if choices.length}
            <div class="suggestions" aria-label="Page and variable suggestions">
                {#each choices as choice, index (choice)}
                    <button type="button" class:selected={index === selected} on:pointerdown|preventDefault
                        on:click={() => choose(choice)}>{choice}</button>
                {/each}
            </div>
        {/if}
    {:else if htmlPage}
        <iframe title="Standalone HTML page" sandbox="allow-scripts" referrerpolicy="no-referrer"
            srcdoc={isolatedDocument(content)}></iframe>
    {:else}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div id="staticContentViewer" class="note-view" use:renderViewer={rendered} on:click={viewClick}></div>
    {/if}
</main>

<div id="bottomBar">
    <button type="button" bind:this={searchButton} on:click={openSearch} title="Search (S)" aria-label="Search"><i class="ph-bold ph-magnifying-glass"></i></button>
    <button type="button" on:click={copyContent} title="Copy Content (C)" aria-label="Copy content"><i class="ph-bold ph-copy-simple"></i></button>
    <button type="button" on:click={copyLink} title="Copy Link (L)" aria-label="Copy link"><i class="ph-bold ph-link-simple-horizontal"></i></button>
    <button type="button" on:click={() => goto('/')} title="Home (H)" aria-label="Home"><i class="ph-bold ph-house-simple"></i></button>
    <button type="button" on:click={() => qrOpen = true} title="QR Code (Q)" aria-label="QR code"><i class="ph-bold ph-qr-code"></i></button>
    {#if owner && loaded && editablePath}
        <button type="button" on:pointerdown|preventDefault on:click={toggleEditor}
            title={editing ? 'View (Esc)' : 'Edit (E)'} aria-label={editing ? 'View' : 'Edit'}>
            <i class={editing ? 'ph-bold ph-check-fat' : 'ph-bold ph-pencil-simple'}></i>
        </button>
    {/if}
    <OwnerAccess bind:owner icon beforeSignOut={flush} />
    {#if notice}<div class="copy-notice" role="status">{notice}</div>{/if}
</div>

{#if qrOpen}
    <div class="qr-overlay" role="presentation" on:click|self={() => qrOpen = false}>
        <div class="qr" role="dialog" aria-modal="true" aria-label="QR code">
            <button class="qr-close" type="button" aria-label="Close QR code" on:click={() => qrOpen = false}>
                <i class="ph-bold ph-x" aria-hidden="true"></i>
            </button>
            <img src={'https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=' + encodeURIComponent(location.href)}
                alt="QR code for this page" width="300" height="300" />
        </div>
    </div>
{/if}

<style>
    .note-view { display: block; white-space: normal; overflow-wrap: anywhere; }
    .note-view :global(p:first-child) { margin-top: 0; }
    .note-view :global(pre) { white-space: pre-wrap; }
    .note-view :global(img) { max-width: 100%; }
    .standalone { width: 100%; max-width: none; padding: 0; }
    iframe { display: block; width: 100%; border: 0; height: calc(100dvh - 118px); margin-top: .5em; }
    .error { margin-inline: 10px; }
    .suggestions {
        position: fixed;
        z-index: 10;
        bottom: calc(65px + env(safe-area-inset-bottom));
        left: 5%;
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        max-width: 90%;
        border: 1px solid #ddd;
        border-radius: 8px;
        padding: 5px;
        background: white;
    }
    .suggestions button { border: 0; background: white; cursor: pointer; font: inherit; padding: .3em .5em; }
    .suggestions button.selected { background: #eee; }
    .copy-notice { position: absolute; bottom: 100%; padding: 5px 10px; background: white; }
    .qr-overlay { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; background: #0008; }
    .qr { display: grid; padding: 16px; border-radius: 8px; background: white; max-width: calc(100vw - 40px); }
    .qr-close {
        position: fixed;
        top: max(12px, env(safe-area-inset-top));
        right: max(12px, env(safe-area-inset-right));
        border: 0;
        background: transparent;
        color: white;
        font-size: 24px;
        width: 44px;
        height: 44px;
        cursor: pointer;
    }
    .qr img { max-width: 100%; height: auto; }
</style>
