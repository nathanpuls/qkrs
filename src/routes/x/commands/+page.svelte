<script>
    import { pageCommands } from '$lib/notes.js';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';
    let main;
</script>

<main id="editorWrapper" bind:this={main}>
    <Breadcrumbs path="/x/commands" />
    <section aria-label="Page commands">
        <ul>
            {#each pageCommands as command (command.key)}
                <li><code>{command.insertion}</code></li>
            {/each}
            <li><code>@trigger-inbox</code></li>
        </ul>
    </section>
</main>
<NotebookToolbar copySource={() => main?.innerText ?? ''} />

<style>
    section { padding: .15rem 10px; }
    code { font: inherit; background: var(--inline-code-bg); padding: .1em .35em; border-radius: 4px; }
</style>
