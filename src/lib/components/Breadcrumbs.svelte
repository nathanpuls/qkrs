<script>
    import { isAppPath, pageHref } from '$lib/notes.js';
    import HomeIcon from './HomeIcon.svelte';

    export let path;
    export let label = null;
    $: parts = path.slice(1).split('/').filter(Boolean);
</script>

<nav class="breadcrumbs" data-x-page={isAppPath(path) ? "" : undefined} aria-label="Breadcrumbs">
    {#if parts.length === 0}
        <h1>qk.rs</h1>
    {:else}
        <a class="home" href="/" aria-label="Home" title="Home (H)"><HomeIcon /></a>
        {#each parts as part, index}
            {@const text = part.toLowerCase()}
            <span aria-hidden="true">/</span>
            {#if index === parts.length - 1}
                <h1>{label?.toLowerCase() ?? text}</h1>
            {:else}
                <a href={pageHref('/' + parts.slice(0, index + 1).join('/'))}>{text}</a>
            {/if}
        {/each}
    {/if}
</nav>

<style>
    .breadcrumbs { display: flex; flex-wrap: wrap; align-items: baseline; gap: .5em; padding: 0 10px; }
    .breadcrumbs { font-size: 1rem; font-weight: 400; line-height: normal; }
    .home { display: inline-grid; align-self: center; place-items: center; width: 24px; line-height: 1; }
    .home :global(svg) { width: 22px; height: 22px; transform: translateY(-2px); }
    @media (max-width: 600px), (pointer: coarse) {
        .home :global(svg) { transform: translateY(-5px); }
    }
    h1 { font: inherit; margin: 0; overflow-wrap: anywhere; }
    @media (pointer: coarse) {
        .breadcrumbs a { padding-block: .25rem; }
    }
</style>
