<script>
    import { onMount, tick } from 'svelte';
    import { Check, History, Copy, Link2, PanelBottomClose, Pencil, QrCode, Search, Settings, X } from '@lucide/svelte';
    import { goto } from '$app/navigation';
    import { getExactSearchPage, getOwnerPages } from '$lib/firebase.js';
    import { isAppPath, needsDocumentNavigation, normalizePath, pageHref, readablePath } from '$lib/notes.js';
    import { findPages, searchableNotes, searchQueryFor } from '$lib/search-pages.js';
    import OwnerAccess from './OwnerAccess.svelte';

    export let copySource = () => '';
    export let owner = false;
    export let ready = false;
    export let searchOpen = false;
    export let searchOnly = false;
    export let compact = false;
    export let historyAction = null;
    export let showHistoryIcon = false;
    export let edit = null;
    export let clearPage = null;
    export let editing = false;
    export let editPending = false;
    export let beforeSignOut = async () => {};

    let searchQuery = '';
    let browseQuery = null;
    let searchKeyVersion = 0;
    let search;
    let searchResults;
    let searchHover = false;
    let lastPointer;

    function trackSearchPointer(event) {
        if (event.pointerType !== 'mouse') return;
        const { clientX, clientY } = event;
        const moved = !lastPointer || lastPointer.x !== clientX || lastPointer.y !== clientY;
        lastPointer = { x: clientX, y: clientY };
        if (searchOpen && moved && !searchHover) searchHover = true;
    }
    let activeResult = -1;
    let pages = [];
    let visiblePaths = [];
    let loading = false;
    let catalogReady = false;
    let catalogRequest = 0;
    let exactPage = null;
    let exactLoading = false;
    let exactRequest = 0;
    let exactTimer;
    let exactDeadline;
    $: if (searchOpen && ready) loadSearchCatalog(owner);
    $: typedPath = searchTargetFor(searchQuery);
    $: normalizedTarget = normalizePath(searchTargetFor(browseQuery ?? searchQuery));
    $: indexedPages = searchableNotes(pages);
    $: createPath = owner && catalogReady && !loading &&
        normalizedTarget && normalizedTarget !== '/' && (!searchOnly || normalizedTarget !== '/s') && !indexedPages.some(page => page.path === normalizedTarget)
        ? normalizedTarget : null;
    // Keep the original matches while the arrow keys preview their paths.
    $: query = searchQueryFor(browseQuery ?? searchQuery);
    $: checkExactPath(searchOpen && (!owner || !catalogReady) && query && normalizedTarget !== '/' ? normalizedTarget : null);
    $: candidates = withExactPage(owner && catalogReady ? indexedPages : visiblePaths, exactPage);
    $: matches = findPages(searchOnly ? candidates.filter(page => page.path !== '/s') : candidates, query);
    $: if (activeResult >= matches.length) activeResult = -1;
    $: if (!owner) pages = [];
    let searchForm;
    let searchButton;
    let qrOpen = false;
    let collapsed = false;
    let hideToolbarButton;
    let showToolbarButton;
    const collapseKey = 'qkrs:toolbar-collapsed';
    let notice = '';
    let noticeTimer;
    let copied = { content: false, link: false };
    const copyTimers = {};
    const copyAttempts = { content: 0, link: 0 };
    let mounted = false;
    $: editReady = mounted && ready && !editPending && Boolean(edit);

    onMount(() => {
        mounted = true;
        if (searchOnly) void openSearch();
        try { collapsed = localStorage.getItem(collapseKey) === '1'; } catch { /* Storage is optional. */ }
        document.documentElement.classList.toggle('qk-toolbar-collapsed', collapsed);
        return () => {
            mounted = false;
            clearTimeout(noticeTimer);
            cancelExactPath();
            Object.values(copyTimers).forEach(clearTimeout);
        };
    });

    async function openSearch() {
        searchHover = false;
        searchOpen = true;
        catalogReady = false;
        loading = !ready || owner;
        await tick();
        search?.focus();
        // Signed-out readers may search links already visible on this page.
        const links = [...document.querySelectorAll('main a[href^="/"], .notebook-heading + .container a[href^="/"]')];
        visiblePaths = [...new Set(links.map(link => link.pathname))]
            .map(path => ({ path: readablePath(path), content: '' }));
    }

    async function loadSearchCatalog(allowed) {
        const request = ++catalogRequest;
        catalogReady = false;
        loading = allowed;
        if (!allowed) return;
        try {
            const loaded = await getOwnerPages();
            if (request !== catalogRequest) return;
            pages = loaded;
            catalogReady = true;
        } catch {
            if (request === catalogRequest) pages = [];
        } finally {
            if (request === catalogRequest) loading = false;
        }
    }

    function withExactPage(catalog, exact) {
        if (!exact || catalog.some(page => page.path === exact.path)) return catalog;
        // The public probe is a path match only, never a full-text index.
        return [...catalog, { path: exact.path, content: '' }];
    }

    function cancelExactPath() {
        ++exactRequest;
        clearTimeout(exactTimer);
        clearTimeout(exactDeadline);
        exactPage = null;
        exactLoading = false;
    }

    function checkExactPath(target) {
        cancelExactPath();
        if (!target) return;
        exactLoading = true;
        const request = exactRequest;
        exactTimer = setTimeout(async () => {
            exactDeadline = setTimeout(() => {
                if (request === exactRequest) cancelExactPath();
            }, 5000);
            try {
                const note = await getExactSearchPage(target);
                if (request !== exactRequest) return;
                exactPage = note && searchableNotes([note]).length ? note : null;
            } catch {
                // Visible links remain usable if the one-page lookup fails.
            } finally {
                if (request === exactRequest) {
                    clearTimeout(exactDeadline);
                    exactLoading = false;
                }
            }
        }, 120);
    }

    function clearSearchEntry() {
        searchQuery = '';
        resetSearchBrowsing();
        search?.focus();
    }

    function closeSearch() {
        if (searchOnly) return;
        ++catalogRequest;
        cancelExactPath();
        searchOpen = false;
        searchQuery = '';
        resetSearchBrowsing();
    }

    function dismissPanels(event) {
        if (!searchOnly && searchOpen && !searchForm?.contains(event.target) &&
            !searchButton?.contains(event.target)) closeSearch();
    }

    async function toggleCollapsed(event) {
        collapsed = !collapsed;
        document.documentElement.classList.toggle('qk-toolbar-collapsed', collapsed);
        try { localStorage.setItem(collapseKey, collapsed ? '1' : '0'); } catch { /* Applies for this visit. */ }
        if (event?.type === 'click') {
            await tick();
            (collapsed ? showToolbarButton : hideToolbarButton)?.focus({ preventScroll: true });
        }
    }

    function openQr() {
        qrOpen = true;
    }

    function openSearchTarget(target) {
        if (searchOnly && target === '/s') return;
        if (target.startsWith('//') || /[\\?#]/.test(target)) return;
        closeSearch();
        const href = pageHref(target);
        if (needsDocumentNavigation(href)) location.assign(href);
        else goto(href);
    }

    function searchTargetFor(value) {
        const text = value.trim();
        if (!text) return null;
        const raw = '/' + text.replace(/^\/+/, '');
        return isAppPath(raw) ? raw : raw.toLowerCase().replace(/\s+/g, '-');
    }

    function startCreate() {
        const target = createPath;
        if (!target) return;
        closeSearch();
        goto(pageHref(target), { state: { createNote: true } });
    }

    function submitSearch() {
        if (!typedPath) return;
        const selectedPage = matches[activeResult]?.path;
        if (selectedPage) openSearchTarget(selectedPage);
        else if (createPath) startCreate();
        else openSearchTarget(typedPath);
    }

    function resetSearchBrowsing() {
        searchHover = false;
        ++searchKeyVersion;
        browseQuery = null;
        activeResult = -1;
    }

    async function searchKey(event) {
        if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
        const literalDigit = event.shiftKey && /^Digit[0-9]$/.test(event.code) ? event.code.at(-1) : null;
        if (literalDigit) {
            event.preventDefault();
            const field = event.currentTarget;
            field.setRangeText(literalDigit, field.selectionStart, field.selectionEnd, 'end');
            searchQuery = field.value;
            resetSearchBrowsing();
            return;
        }
        if (event.shiftKey || !matches.length) return;
        if (/^[1-9]$/.test(event.key) && matches[Number(event.key) - 1]) {
            event.preventDefault();
            if (!event.repeat) openSearchTarget(matches[Number(event.key) - 1].path);
            return;
        }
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
        searchHover = false;
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        activeResult = activeResult === -1 ? (delta > 0 ? 0 : matches.length - 1)
            : (activeResult + delta + matches.length) % matches.length;
        const selection = matches[activeResult];
        if (browseQuery === null) browseQuery = searchQuery;
        searchQuery = selection.path === '/' ? '/' : searchLabel(selection.path);
        const version = ++searchKeyVersion;
        const field = event.currentTarget;
        await tick();
        if (version !== searchKeyVersion || field !== search) return;
        field.setSelectionRange(field.value.length, field.value.length);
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

    function showNotice(message) {
        notice = message;
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(() => notice = '', 6000);
    }

    function requestEdit() {
        edit?.();
    }

    function openSettings() {
        if (location.pathname !== '/x/settings') goto('/x/settings');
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
        if (searchOnly) {
            if (event.key === 'Escape') clearSearchEntry();
            return;
        }
        if (event.key === 'Escape') {
            if (qrOpen) qrOpen = false;
            else if (searchOpen) closeSearch();
            else if (editing) edit?.();
            return;
        }
        if (!compact && event.key === 't' && !event.repeat && !searchOpen && !qrOpen && !editing &&
            !event.target?.closest?.('input, textarea, [contenteditable]')) {
            event.preventDefault();
            toggleCollapsed();
            return;
        }
        if (event.key === 'z' && !event.repeat && !editing && !searchOpen && !qrOpen &&
            !event.target?.closest?.('input, textarea, select, [contenteditable]') && !window.getSelection()?.toString()) {
            event.preventDefault();
            openSettings();
            return;
        }
        if (event.target?.closest?.('input, textarea, button, a, [contenteditable]')) return;
        if (event.key === 'x' && owner && clearPage && !editing && !searchOpen && !qrOpen &&
            !event.repeat && !event.shiftKey && !event.target?.closest?.('select, summary, audio, video, [role="button"], [role="menuitem"], [role="textbox"], [popover]') &&
            !document.querySelector('[role="dialog"], .variable-popover:popover-open') &&
            !window.getSelection()?.toString()) {
            event.preventDefault();
            clearPage();
            return;
        }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            if (editing || searchOpen || qrOpen || event.shiftKey || event.repeat || window.getSelection()?.toString()) return;
            event.preventDefault();
            if (event.key === 'ArrowLeft') history.back();
            else history.forward();
            return;
        }
        const shortcuts = {
            s: openSearch, c: copyContent, l: copyLink,
            h: () => goto('/'), q: openQr
        };
        if (edit) shortcuts.e = requestEdit;
        if (!Object.hasOwn(shortcuts, event.key)) return;
        event.preventDefault();
        shortcuts[event.key]();
    }
    const searchLabel = path => path === '/' ? 'Home' : (path?.replace(/^\//, '') ?? '');
</script>

<svelte:window on:click={dismissPanels} on:keydown={onKey} on:pointermove={trackSearchPointer} />

{#if searchOpen}
    <form id="topSearchContainer" role="search" bind:this={searchForm} style="display: flex;" on:submit|preventDefault={submitSearch}>
        <!-- svelte-ignore a11y-autofocus -->
        <input id="topSearchInput" bind:this={search} bind:value={searchQuery} type="text"
            placeholder="Search" aria-label="Page name" autocomplete="off" autofocus={searchOnly}
            on:keydown={searchKey} on:input={resetSearchBrowsing} />
        {#if !searchOnly || searchQuery}
            <button id="clearSearchBtn" type="button" aria-label={searchOnly ? 'Clear search' : 'Close search'}
                on:click={searchOnly ? clearSearchEntry : closeSearch}>
                <X size="1em" aria-hidden="true" />
            </button>
        {/if}
        {#if query}
            <nav aria-label="Search results" class="matches" class:mouse-moved={searchHover} bind:this={searchResults}>
                {#each matches as result, index (result.path)}
                    <a href={pageHref(result.path)} class:keyboard-active={index === activeResult}
                        aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
                        data-sveltekit-reload={needsDocumentNavigation(pageHref(result.path)) ? '' : undefined}
                        on:click={closeSearch}>
                        <span class="search-result-number" aria-hidden="true">{index + 1}</span>
                        <span class="search-result-title">{searchLabel(result.path)}</span>
                    </a>
                {/each}
                {#if createPath}
                    <button class="create-result" type="button" on:click={startCreate}>Create</button>
                {:else if !matches.length}
                    <p role="status">{loading || exactLoading ? 'Searching…' : 'No matches'}</p>
                {/if}
            </nav>
            <span class="search-announcement" aria-live="polite">{searchLabel(matches[activeResult]?.path)}</span>
        {/if}
    </form>
{/if}

{#if searchOnly}
    <div class="standalone-search-access" hidden={owner}>
        <OwnerAccess bind:owner bind:ready />
    </div>
{:else}
<div id={compact ? 'htmlTools' : 'bottomBar'} class:compact class:collapsed={!compact && collapsed}>
      <div class="toolbar-main">
        {#if !compact}
            <button type="button" disabled={!mounted} bind:this={searchButton} on:click={openSearch}
                title="Search (S)" aria-label="Search"><Search aria-hidden="true" /></button>
        {/if}
        <button type="button" disabled={!mounted} on:click={copyContent} title="Copy Content (C)" aria-label="Copy content">
            {#if copied.content}<Check aria-hidden="true" />{:else}<Copy aria-hidden="true" />{/if}
        </button>
        {#if !compact}
            <button type="button" disabled={!mounted} on:click={copyLink} title="Copy Link (L)" aria-label="Copy link">
                {#if copied.link}<Check aria-hidden="true" />{:else}<Link2 aria-hidden="true" />{/if}
            </button>
        {/if}
        {#if showHistoryIcon && owner && historyAction}
            <button type="button" on:pointerdown|preventDefault on:click={historyAction} title="Page history" aria-label="Page history"><History aria-hidden="true" /></button>
        {/if}
        {#if !compact}
            <button class="edit-control" type="button" disabled={!editReady}
                on:pointerdown|preventDefault on:click={requestEdit}
                title={edit ? (editing ? 'View (Esc)' : 'Edit (E)') : undefined} aria-label={editing ? 'View' : 'Edit'}>
                {#if editReady}
                    {#if editing}<Check aria-hidden="true" />{:else}<Pencil aria-hidden="true" />{/if}
                {/if}
            </button>
        {/if}
        {#if !compact}
            <button type="button" disabled={!mounted} on:click={openQr} title="QR Code (Q)" aria-label="QR code"><QrCode aria-hidden="true" /></button>
            <button type="button" disabled={!mounted} on:click={openSettings} title="Settings (Z)" aria-label="Settings"><Settings aria-hidden="true" /></button>
        {/if}
        <div class="toolbar-access" hidden={compact}>
            <OwnerAccess bind:owner bind:ready icon {beforeSignOut} />
        </div>
        {#if !compact}
            <button type="button" bind:this={hideToolbarButton} disabled={!mounted} on:click={toggleCollapsed}
                title="Hide toolbar (T)" aria-label="Hide toolbar" aria-keyshortcuts="T"><PanelBottomClose aria-hidden="true" /></button>
        {/if}
      </div>
    {#if !compact}
        <button class="toolbar-restore" type="button" bind:this={showToolbarButton} disabled={!mounted}
            aria-label="Show toolbar" aria-keyshortcuts="T" on:click={toggleCollapsed}></button>
    {/if}
</div>
{/if}
{#if notice}<div class="notebook-toast" role="status">{notice}</div>{/if}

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
    .standalone-search-access {
        position: fixed; left: 16px; bottom: max(12px, env(safe-area-inset-bottom));
    }
    .standalone-search-access :global(button) {
        border: 0; background: transparent; color: var(--light-gray);
        padding: 8px; font: inherit; font-size: .85rem; cursor: pointer;
    }
    .standalone-search-access :global(button:hover) { color: var(--black); }
    #topSearchContainer {
        --search-radius: 12px;
        border: 1px solid #a7a7a7; border-radius: var(--search-radius);
    }
    #topSearchContainer:has(.matches) {
        border-radius: var(--search-radius) var(--search-radius) 0 0; border-bottom: 0;
        box-shadow: none; filter: drop-shadow(0 2px 5px #0002);
    }
    .matches { position: absolute; top: 100%; max-height: 55vh; overflow: auto;
        background: var(--search); border-radius: 0 0 var(--search-radius) var(--search-radius);
        box-sizing: border-box; left: -1px; width: calc(100% + 2px); border: 1px solid #a7a7a7; border-top: 0; }
    .matches { scrollbar-width: thin; scrollbar-color: var(--quiet-scroll-thumb) transparent; }
    @supports not (scrollbar-width: thin) {
        .matches::-webkit-scrollbar { width: 6px; }
        .matches::-webkit-scrollbar-track { background: transparent; }
        .matches::-webkit-scrollbar-thumb { background: var(--quiet-scroll-thumb); border-radius: 3px; }
    }
    .matches a {
        display: grid; grid-template-columns: 2ch minmax(0, 1fr); gap: .75em; align-items: baseline;
        padding: .6rem 1rem; overflow-wrap: anywhere; text-decoration: none;
    }
    .search-result-number { color: inherit; opacity: .55; font-size: .85em; font-variant-numeric: tabular-nums; text-align: right; }
    .create-result { display: block; width: 100%; padding: .6rem 1rem; border: 0;
        font: inherit; font-weight: 700; color: inherit; text-align: left; background: none; cursor: pointer; }
    .matches.mouse-moved .create-result:hover, .create-result:focus-visible { background: #8882; }
    .matches p { margin: 0; padding: .6rem 1rem; }
    .matches.mouse-moved a:hover, .matches a:focus-visible, .matches a.keyboard-active { background: #8882; }
    .search-announcement { position: absolute; width: 1px; height: 1px; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap; }
    #bottomBar {
        position: fixed; inset: auto 0 0; z-index: 9999;
        display: flex; justify-content: center; align-items: center;
        width: 100%; height: calc(60px + env(safe-area-inset-bottom));
        padding-bottom: env(safe-area-inset-bottom); box-sizing: border-box;
        gap: clamp(0px, calc((100vw - 352px) / 10), 11px);
        color: var(--black); background: var(--bottom-bar);
    }
    #bottomBar :global(button) {
        display: grid; place-items: center; flex: 0 1 44px; min-width: 0; height: 44px;
        border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer;
    }
    #bottomBar :global(svg) { width: clamp(17px, 5vw, 22px); height: clamp(17px, 5vw, 22px); }
    #bottomBar :global(button:focus-visible) { outline: 2px solid currentColor; outline-offset: -4px; border-radius: 6px; }
    #bottomBar :global(button:disabled) { cursor: default; }
    #bottomBar .edit-control:disabled { visibility: hidden; }
    #bottomBar :global([role="alert"]) {
        position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%);
        background: var(--bg); color: var(--black); font-size: .8rem; padding: 6px 12px; max-width: 230px;
    }
    .toolbar-main, .toolbar-access:not([hidden]) { display: contents; }
    #bottomBar .toolbar-restore { display: none; }
    :global(html.qk-toolbar-collapsed) #bottomBar .toolbar-main { display: none; }
    :global(html.qk-toolbar-collapsed) #bottomBar {
        left: 50%; right: auto; bottom: max(6px, env(safe-area-inset-bottom)); transform: translateX(-50%);
        width: 44px; height: 44px; padding: 0; background: transparent;
    }
    :global(html.qk-toolbar-collapsed) #bottomBar .toolbar-restore { display: grid; }
    .compact { grid-area: 1 / 2; position: relative; align-self: center; padding-inline-end: 10px; }
    .compact button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; background: none; border: 0; color: inherit; cursor: pointer; }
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
