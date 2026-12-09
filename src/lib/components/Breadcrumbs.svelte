<script>
    import { pageHref, pageLabel } from '$lib/notes.js';

    export let path;
    export let label = null;
    $: parts = path.slice(1).split('/').filter(Boolean);
</script>

<nav class="breadcrumbs" aria-label="Breadcrumbs">
    {#if parts.length === 0}
        <h1>qkrs</h1>
    {:else}
        <a href="/">qkrs</a>
        {#each parts as part, index}
            <span aria-hidden="true">›</span>
            {#if index === parts.length - 1}
                <h1>{label ?? pageLabel(part)}</h1>
            {:else}
                <a href={pageHref('/' + parts.slice(0, index + 1).join('/'))}>{pageLabel(part)}</a>
            {/if}
        {/each}
    {/if}
</nav>

<style>
    .breadcrumbs { display: flex; flex-wrap: wrap; align-items: baseline; gap: .5em; padding: 0 10px; }
    h1 { font-size: 1.25em; font-weight: 500; margin: 0; overflow-wrap: anywhere; }
</style>
