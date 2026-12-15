<script>
    import { browser } from '$app/environment';
    import { getOwnerPages, getTagPages, saveNote } from '$lib/firebase.js';
    import { noteReferences } from '$lib/render-note.js';
    import { convertTooltipMarkers } from '$lib/tooltip-migration.js';
    import { pageHref } from '$lib/notes.js';
    import Breadcrumbs from './Breadcrumbs.svelte';
    import NotebookToolbar from './NotebookToolbar.svelte';

    export let kind;
    export let tag = '';

    const validTag = /^[a-z0-9_-]{1,128}$/;
    const sort = values => [...values].sort((a, b) => a.localeCompare(b));
    let owner = false;
    let ready = false;
    let results;
    let oldTooltips = [];
    let migrating = false;
    let migrationStatus = '';
    let indexVersion = 0;

    $: publicView = kind === 'tag';
    $: path = '/x/' + (publicView ? 'hashtag' : kind);
    $: label = publicView ? (tag ? '#' + tag : 'Hashtag') : null;
    $: read = browser && (publicView || owner) ? load(kind, tag, indexVersion) : null;

    async function load(kind, tag, version) {
        if (kind === 'tag') return validTag.test(tag) ? getTagPages(tag) : [];
        const pages = await getOwnerPages();
        if (kind === 'pages') return pages;
        if (kind === 'tooltips' && version === indexVersion) {
            oldTooltips = pages.flatMap(({ path, content }) => {
                const converted = convertTooltipMarkers(content, path);
                return converted === content ? [] : [{ path, content, converted }];
            });
        }
        const values = new Set();
        for (const { content } of pages) {
            for (const value of noteReferences(content)[kind === 'hashtags' ? 'tags' : kind === 'tooltips' ? 'tooltips' : 'variables']) values.add(value);
        }
        const paths = new Set(pages.map(page => page.path));
        return sort(values).map(name => ({
            name: kind === 'hashtags' ? '#' + name : kind === 'tooltips' ? '+' + name : '=' + name,
            path: kind === 'hashtags' ? '/x/hashtag/' + name : paths.has('/' + name) ? '/' + name : null
        }));
    }

    async function migrateTooltips() {
        if (!owner || migrating || !oldTooltips.length) return;
        migrating = true;
        migrationStatus = '';
        let saved = 0;
        let skipped = 0;
        try {
            for (const { path, content, converted } of oldTooltips) {
                try {
                    await saveNote(path, converted, content);
                    saved++;
                } catch {
                    skipped++;
                }
            }
            migrationStatus = 'Updated ' + saved + (saved === 1 ? ' page.' : ' pages.') +
                (skipped ? ' Could not update ' + skipped + '. Review and retry if needed.' : '');
            indexVersion++;
        } finally {
            migrating = false;
        }
    }
</script>

<main id="editorWrapper" data-note-loading={!publicView && !ready ? '' : undefined}>
    <Breadcrumbs {path} {label} />
    <div class="index-content">
        {#if kind === 'tooltips'}<p>Use <code>+page</code> to preview on hover and open on click. You can also press → or O to open, or C to copy the source.</p>{/if}
        {#if kind === 'variables'}<p>Use <code>=page</code> to show a page inline. Older <code>$page</code> references still work.</p>{/if}
        {#if read}
            {#await read}
                <p data-note-loading>Loading…</p>
            {:then entries}
                {#if entries.length}
                    <ul bind:this={results}>
                        {#each entries as entry (entry.name ?? entry.path)}
                            <li>
                                {#if entry.path}<a href={pageHref(entry.path)}>{entry.name ?? entry.path}</a>
                                {:else}{entry.name}{/if}
                            </li>
                        {/each}
                    </ul>
                {:else}
                    <p>{publicView && !tag ? 'Open a hashtag from a note to see matching pages.' : 'No matches yet.'}</p>
                {/if}
            {:catch}
                <p role="alert">Could not load these results.</p>
            {/await}
        {/if}
        {#if kind === 'tooltips' && owner && oldTooltips.length}
            <button type="button" on:click={migrateTooltips} disabled={migrating}>
                {migrating ? 'Updating…' : 'Update old tooltip references'}
            </button>
        {/if}
        {#if migrationStatus}<p role="status">{migrationStatus}</p>{/if}
        {#if !publicView}
            {#if ready && !owner}<p>Sign in to view this index.</p>{/if}
        {/if}
    </div>
</main>

<NotebookToolbar bind:owner bind:ready copySource={() => results?.innerText ?? ''} />

<style>
    .index-content { font-size: var(--font-size); line-height: 1.5; }
    .index-content code { font: inherit; background: var(--inline-code-bg); padding: .05em .3em; border-radius: 4px; }
</style>
