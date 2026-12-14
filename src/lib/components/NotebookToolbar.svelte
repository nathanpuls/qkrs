<script>
    import { onMount, tick } from 'svelte';
    import { Check, History, Copy, Link2, Pencil, QrCode, Search, X } from '@lucide/svelte';
    import { goto } from '$app/navigation';
    import { getOwnerPages } from '$lib/firebase.js';
    import { pageHref, readablePath } from '$lib/notes.js';
    import { findPages, searchQueryFor } from '$lib/search-pages.js';
    import OwnerAccess from './OwnerAccess.svelte';
    import HomeIcon from './HomeIcon.svelte';

    export let copySource = () => '';
    export let owner = false;
    export let ready = false;
    export let searchOpen = false;
    export let compact = false;
    export let historyAction = null;
    export let showHistoryIcon = false;
    export let edit = null;
    export let editing = false;
    export let editPending = false;
    export let beforeSignOut = async () => {};

    let searchQuery = '';
    let search;
    let searchResults;
    let activeResult = -1;
    let pages = [];
    let visiblePaths = [];
    let loading = false;
    $: candidates = owner ? pages : visiblePaths;
    $: query = searchQueryFor(searchQuery);
    $: matches = findPages(candidates, query);
    $: if (activeResult >= matches.length) activeResult = -1;
    $: if (!owner) pages = [];
    let searchForm;
    let searchButton;
    let qrOpen = false;
    let notice = '';
    let noticeTimer;
    let copied = { content: false, link: false };
    const copyTimers = {};
    const copyAttempts = { content: 0, link: 0 };
    let mounted = false;

    onMount(() => {
        mounted = true;
        return () => {
            mounted = false;
            clearTimeout(noticeTimer);
            Object.values(copyTimers).forEach(clearTimeout);
        };
    });

    async function openSearch() {
        searchOpen = true;
        await tick();
        search?.focus();
        // Signed-out readers may search links already visible on this page.
        const links = [...document.querySelectorAll('main a[href^="/"], .notebook-heading + .container a[href^="/"]')];
        visiblePaths = [...new Set(links.map(link => link.pathname))]
            .map(path => ({ path: readablePath(path), content: '' }));
        if (!owner) return;
        loading = true;
        pages = await getOwnerPages().catch(() => []);
        loading = false;
    }

    function closeSearch() {
        searchOpen = false;
        searchQuery = '';
        activeResult = -1;
    }

    function dismissSearch(event) {
        if (searchOpen && !searchForm?.contains(event.target) && !searchButton?.contains(event.target)) closeSearch();
    }

    function openSearchTarget(target) {
        if (target.startsWith('//') || /[\\?#]/.test(target)) return;
        closeSearch();
        goto(pageHref(target));
    }

    function submitSearch() {
        if (!searchQuery.trim()) return;
        const typed = '/' + searchQuery.trim().toLowerCase().replace(/^\/+/, '').replace(/\s+/g, '-');
        openSearchTarget(matches[activeResult]?.path ?? typed);
    }

    async function searchKey(event) {
        if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || !matches.length) return;
        if (event.key === 'ArrowRight') {
            const field = event.currentTarget;
            if (!event.repeat && field.selectionStart === field.value.length && field.selectionEnd === field.value.length) {
                event.preventDefault();
                openSearchTarget(matches[0].path);
            }
            return;
        }
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        activeResult = activeResult === -1 ? (delta > 0 ? 0 : matches.length - 1)
            : (activeResult + delta + matches.length) % matches.length;
        await tick();
        searchResults?.querySelector('a.keyboard-active')?.scrollIntoView({ block: 'nearest' });
    }

    async function copy(value, target) {
        const attempt = ++copyAttempts[target];
        try {
            await navigator.clipboard.writeText(value);
            if (!mounted || attempt !== copyAttempts[target]) return;
            clearTimeout(noticeTimer);
            notice = '';
            copied[target] = true;
            clearTimeout(copyTimers[target]);
            copyTimers[target] = setTimeout(() => copied[target] = false, 2000);
        } catch {
            if (!mounted || attempt !== copyAttempts[target]) return;
            clearTimeout(copyTimers[target]);
            copied[target] = false;
            showNotice('Copy failed');
        }
    }

    function showNotice(message, duration = 1600) {
        notice = message;
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => notice = '', duration);
    }

    function requestEdit() {
        edit?.();
    }

    const copyContent = () => copy(copySource(), 'content');
    const copyLink = () => copy(location.href, 'link');

    function onKey(event) {
        if (event.target?.closest?.("dialog")) return;
        if (!event.defaultPrevented && !event.isComposing && !event.repeat &&
            event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey &&
            event.code === 'KeyH' && owner && historyAction) {
            event.preventDefault();
            historyAction();
            return;
        }
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
        if (event.key === 'Escape') {
            if (qrOpen) qrOpen = false;
            else if (searchOpen) closeSearch();
            else if (editing) edit?.();
            return;
        }
        if (event.target?.closest?.('input, textarea, button, a, [contenteditable]')) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            if (editing || searchOpen || qrOpen || event.shiftKey || event.repeat || window.getSelection()?.toString()) return;
            event.preventDefault();
            if (event.key === 'ArrowLeft') history.back();
            else history.forward();
            return;
        }
        const shortcuts = {
            s: openSearch, c: copyContent, l: copyLink,
            h: () => goto('/'), q: () => qrOpen = true
        };
        if (edit) shortcuts.e = requestEdit;
        if (!Object.hasOwn(shortcuts, event.key)) return;
        event.preventDefault();
        shortcuts[event.key]();
    }
</script>

<svelte:window on:click={dismissSearch} on:keydown={onKey} />

{#if searchOpen}
    <form id="topSearchContainer" bind:this={searchForm} style="display: flex;" on:submit|preventDefault={submitSearch}>
        <input id="topSearchInput" bind:this={search} bind:value={searchQuery} type="text"
            placeholder="Find a page" aria-label="Page name" autocomplete="off"
            on:keydown={searchKey} on:input={() => activeResult = -1} />
        <button id="clearSearchBtn" type="button" aria-label="Close search" on:click={closeSearch}>
            <X size="1em" aria-hidden="true" />
        </button>
        {#if query}
            <nav aria-label="Search results" class="matches" bind:this={searchResults}>
                {#each matches as result, index (result.path)}
                    <a href={pageHref(result.path)} class:keyboard-active={index === activeResult}
                        on:click={closeSearch}>{result.path}</a>
                {:else}
                    <p role="status">{loading ? 'Searching…' : 'No matches'}</p>
                {/each}
            </nav>
            <span class="search-announcement" aria-live="polite">{matches[activeResult]?.path ?? ''}</span>
        {/if}
    </form>
{/if}

<div id={compact ? 'htmlTools' : 'bottomBar'} class:compact>
    {#if !compact}
    <button type="button" disabled={!mounted} bind:this={searchButton} on:click={openSearch} title="Search (S)" aria-label="Search"><Search aria-hidden="true" /></button>
    {/if}
    <button type="button" disabled={!mounted} on:click={copyContent} title="Copy Content (C)" aria-label="Copy content">{#if copied.content}<Check aria-hidden="true" />{:else}<Copy aria-hidden="true" />{/if}</button>
    {#if !compact}
    <button type="button" disabled={!mounted} on:click={copyLink} title="Copy Link (L)" aria-label="Copy link">{#if copied.link}<Check aria-hidden="true" />{:else}<Link2 aria-hidden="true" />{/if}</button>
    <button type="button" disabled={!mounted} on:click={() => goto('/')} title="Home (H)" aria-label="Home"><HomeIcon /></button>
    <button type="button" disabled={!mounted} on:click={() => qrOpen = true} title="QR Code (Q)" aria-label="QR code"><QrCode aria-hidden="true" /></button>
    {/if}
    {#if showHistoryIcon && owner && historyAction}
        <button type="button" on:pointerdown|preventDefault on:click={historyAction} title="Page history" aria-label="Page history"><History aria-hidden="true" /></button>
    {/if}
    <div class:auth-hidden={compact} class="auth-slot">
        <OwnerAccess bind:owner bind:ready icon {beforeSignOut} />
    </div>
    {#if !compact}
    <button class="edit-control" type="button" disabled={!mounted || editPending || !edit}
        on:pointerdown|preventDefault on:click={requestEdit}
        title={edit ? (editing ? 'View (Esc)' : 'Edit (E)') : undefined} aria-label={editing ? 'View' : 'Edit'}>
        {#if editing}<Check aria-hidden="true" />{:else}<Pencil aria-hidden="true" />{/if}
    </button>
    {/if}
    {#if notice}<div class="copy-notice" role="status">{notice}</div>{/if}
</div>

{#if qrOpen}
    <div class="qr-overlay" role="presentation" on:click|self={() => qrOpen = false}>
        <div class="qr" role="dialog" aria-modal="true" aria-label="QR code">
            <button class="qr-close" type="button" aria-label="Close QR code" on:click={() => qrOpen = false}>
                <X aria-hidden="true" />
            </button>
            <img src={'https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=' + encodeURIComponent(location.href)}
                alt="QR code for this page" width="300" height="300" />
        </div>
    </div>
{/if}

<style>
    .matches { position: absolute; top: 100%; left: 0; width: 100%; max-height: 55vh; overflow: auto;
        background: var(--search); box-shadow: 0 4px 6px #0002; border-radius: 8px; }
    .matches a { display: block; padding: .6rem 1rem; overflow-wrap: anywhere; }
    .matches p { margin: 0; padding: .6rem 1rem; }
    .matches a:hover, .matches a:focus, .matches a.keyboard-active { background: #8882; }
    .search-announcement { position: absolute; width: 1px; height: 1px; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap; }
    @media (max-width: 440px) {
        #bottomBar:has([aria-label="Page history"]) { gap: 0; }
        #bottomBar:has([aria-label="Page history"]) :global(button) { width: min(12vw, 44px); min-width: 0; }
    }
    #bottomBar .edit-control:disabled { visibility: hidden; }
    .auth-slot { display: contents; }
    .auth-hidden { display: none; }
    .compact { grid-area: 1 / 2; position: relative; align-self: center; padding-inline-end: 10px; }
    .compact button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; background: none; border: 0; color: inherit; cursor: pointer; }
    .compact .copy-notice { top: 100%; bottom: auto; right: 0; z-index: 1; white-space: nowrap; }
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
