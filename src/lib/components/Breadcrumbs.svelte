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
            {@const text = index === 0 && part === 'x' ? 'x' : pageLabel(part)}
            <span aria-hidden="true">›</span>
            {#if index === parts.length - 1}
                <h1>{label ?? text}</h1>
            {:else}
                <a href={pageHref('/' + parts.slice(0, index + 1).join('/'))}>{text}</a>
            {/if}
        {/each}
    {/if}
</nav>

<style>
    .breadcrumbs { display: flex; flex-wrap: wrap; align-items: baseline; gap: .5em; padding: 0 10px; }
    .breadcrumbs { font-size: 1rem; font-weight: 400; }
    h1 { font: inherit; margin: 0; overflow-wrap: anywhere; }
</style>
