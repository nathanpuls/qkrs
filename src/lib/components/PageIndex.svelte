<script>
    import { browser } from '$app/environment';
    import { getOwnerImageIds, getOwnerPages, getTagPages } from '$lib/firebase.js';
    import { imageIndexEntries } from '$lib/image-index.js';
    import { noteReferences } from '$lib/render-note.js';
    import { pageHref } from '$lib/notes.js';
    import Breadcrumbs from './Breadcrumbs.svelte';
    import XCopy from './XCopy.svelte';

    export let kind;
    export let tag = '';

    const validTag = /^[a-z0-9_-]{1,128}$/;
    const sort = values => [...values].sort((a, b) => a.localeCompare(b));
    let owner = false;
    let ready = false;
    let fields = [];
    const introductions = {
        tooltips: 'Use +page to preview on hover and open on click. You can also press → or O to open, or C to copy the source.',
        variables: 'Use =page to show a page inline.',
        images: 'All your images in one place.'
    };
    $: publicView = kind === 'tag';
    $: path = '/x/' + (publicView ? 'hashtag' : kind);
    $: breadcrumbLabel = publicView ? (tag ? '#' + tag : 'Hashtag') : null;
    $: copyPath = publicView && validTag.test(tag) ? path + '/' + tag : path;
    $: read = browser && (publicView || owner) ? load(kind, tag) : null;
    $: updateFields(read);

    function updateFields(pending) {
        fields = [];
        pending?.then(entries => {
            if (read === pending) fields = entries;
        }).catch(() => {});
    }
    const entryForPage = ({ path }) => ({ key: path, text: path === '/' ? 'Home' : path.slice(1), path });

    async function load(kind, tag) {
        if (kind === 'tag') return validTag.test(tag) ? (await getTagPages(tag)).map(entryForPage) : [];
        if (kind === 'images') {
            const [pages, ids] = await Promise.all([getOwnerPages(), getOwnerImageIds()]);
            return imageIndexEntries(pages, ids);
        }
        const pages = await getOwnerPages();
        if (kind === 'pages') return pages.map(entryForPage);
        const values = new Set();
        for (const { content } of pages) {
            for (const value of noteReferences(content)[kind === 'hashtags' ? 'tags' : kind === 'tooltips' ? 'tooltips' : 'variables']) values.add(value);
        }
        return sort(values).map(name => {
            const path = kind === 'hashtags' ? '/x/hashtag/' + name : '/' + name;
            const text = (kind === 'hashtags' ? '#' : kind === 'tooltips' ? '+' : '=') + name;
            return { key: path, path, text };
        });
    }
</script>

<main id="editorWrapper" data-note-loading={!publicView && !ready ? '' : undefined}>
    <Breadcrumbs {path} label={breadcrumbLabel} />
    <div class="index-content">
        <XCopy path={copyPath} {fields} bind:owner bind:ready introDefault={introductions[kind] ?? ''} let:label>
            <svelte:fragment slot="intro">
                {#if kind === 'tooltips'}<p>Use <code>+page</code> to preview on hover and open on click. You can also press → or O to open, or C to copy the source.</p>{/if}
                {#if kind === 'images'}<p>{introductions.images}</p>{/if}
                {#if kind === 'variables'}<p>Use <code>=page</code> to show a page inline.</p>{/if}
            </svelte:fragment>
        {#if read}
            {#await read}
                <p data-note-loading>Loading…</p>
            {:then entries}
                {#if entries.length}
                    <ul>
                        {#each entries as entry (entry.key)}
                            <li><a href={entry.url ?? pageHref(entry.path)} data-sveltekit-reload={entry.url ? '' : undefined}>{label(entry.key, entry.text)}</a></li>
                        {/each}
                    </ul>
                {:else}
                    <p>{publicView && !tag ? 'Open a hashtag from a note to see matching pages.' : kind === 'images' ? 'No images yet.' : 'No matches yet.'}</p>
                {/if}
            {:catch}
                <p role="alert">Could not load these results.</p>
            {/await}
        {/if}
        {#if !publicView}
            {#if ready && !owner}<p>Sign in to view this index.</p>{/if}
        {/if}
        </XCopy>
    </div>
</main>

<style>
    .index-content { padding-inline: 10px; }
    .index-content code { font: inherit; background: var(--inline-code-bg); padding: .05em .3em; border-radius: 4px; }
</style>
