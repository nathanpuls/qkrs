<script>
    import { pageCommands, pageHref } from '$lib/notes.js';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import XCopy from '$lib/components/XCopy.svelte';

    const commands = [...pageCommands.map(command => command.insertion), '@trigger-inbox']
        .map(text => ({ key: '/' + text, text }));
</script>

<main id="editorWrapper">
    <Breadcrumbs path="/x/commands" />
    <section aria-label="Page commands">
        <XCopy path="/x/commands" fields={commands} let:label>
            <ul>
                {#each commands as command (command.key)}
                    <li><a href={pageHref(command.key)}><code>{label(command.key, command.text)}</code></a></li>
                {/each}
            </ul>
        </XCopy>
    </section>
</main>

<style>
    section { padding: .15rem 10px; }
    code { font: inherit; background: var(--inline-code-bg); padding: .1em .35em; border-radius: 4px; }
</style>
