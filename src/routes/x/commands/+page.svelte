<script>
    import { pageCommands } from '$lib/notes.js';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';
    let main;
</script>

<main id="editorWrapper" bind:this={main}>
    <Breadcrumbs path="/x/commands" />
    <section aria-label="Page commands">
        <p>Put a command on its own line at the top or bottom of a page.</p>
        <dl>
            {#each pageCommands as command (command.key)}
                <dt><code>{command.insertion}</code></dt>
                <dd>{command.description}</dd>
            {/each}
            <dt><code>@trigger-inbox</code></dt>
            <dd>Show the synced Trigger Search inbox. Use this as the only line on a page.</dd>
        </dl>
    </section>
</main>
<NotebookToolbar copySource={() => main?.innerText ?? ''} />

<style>
    section { padding: .15rem 10px; }
    dt { margin-top: .95rem; }
    dd { margin: .3rem 0 0; }
    code { font: inherit; background: var(--inline-code-bg); padding: .1em .35em; border-radius: 4px; }
</style>
