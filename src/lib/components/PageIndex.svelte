<script>
    import { browser } from '$app/environment';
    import { getOwnerPages, getTagPages } from '$lib/firebase.js';
    import { noteReferences } from '$lib/render-note.js';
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
    $: publicView = kind === 'tag';
    $: path = '/x/' + (publicView ? 'hashtag' : kind);
    $: label = publicView ? (tag ? '#' + tag : 'Hashtag') : null;
    $: read = browser && (publicView || owner) ? load(kind, tag) : null;

    async function load(kind, tag) {
        if (kind === 'tag') return validTag.test(tag) ? getTagPages(tag) : [];
        const pages = await getOwnerPages();
        if (kind === 'pages') return pages;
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

    const pageLabel = path => path === '/' ? 'Home' : path.slice(1);
</script>

<main id="editorWrapper" data-note-loading={!publicView && !ready ? '' : undefined}>
    <Breadcrumbs {path} {label} />
    <div class="index-content">
        {#if kind === 'tooltips'}<p>Use <code>+page</code> to preview on hover and open on click. You can also press → or O to open, or C to copy the source.</p>{/if}
        {#if kind === 'variables'}<p>Use <code>=page</code> to show a page inline.</p>{/if}
        {#if read}
            {#await read}
                <p data-note-loading>Loading…</p>
            {:then entries}
                {#if entries.length}
                    <ul bind:this={results}>
                        {#each entries as entry (entry.name ?? entry.path)}
                            <li>
                                {#if entry.path}<a href={pageHref(entry.path)}>{entry.name ?? pageLabel(entry.path)}</a>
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
        {#if !publicView}
            {#if ready && !owner}<p>Sign in to view this index.</p>{/if}
        {/if}
    </div>
</main>

<NotebookToolbar bind:owner bind:ready copySource={() => results?.innerText ?? ''} />

<style>
    .index-content { padding-inline: 10px; }
    .index-content code { font: inherit; background: var(--inline-code-bg); padding: .05em .3em; border-radius: 4px; }
</style>
