<script>
    import { page } from '$app/stores';
    import Editor from '$lib/components/Editor.svelte';
    import PageIndex from '$lib/components/PageIndex.svelte';

    $: path = '/' + $page.params.slug.toLowerCase();
    $: kind = ['/x/pages', '/x/hashtags', '/x/variables'].includes(path) ? path.slice(3) : null;
    $: isTag = path === '/x/hashtag' || path.startsWith('/x/hashtag/');
    $: tag = isTag ? ($page.url.searchParams.get('tag') ?? path.split('/')[3] ?? '').toLowerCase() : '';
</script>

{#if kind || isTag}
    {#key kind ?? tag}
        <PageIndex kind={kind ?? 'tag'} {tag} />
    {/key}
{:else}
    {#key path}
        <Editor {path} prepaintCinema={path === '/weenie'} createOnOpen={$page.state.createNote === true} />
    {/key}
{/if}
