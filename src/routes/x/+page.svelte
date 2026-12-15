<script>
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';
    let links;
</script>

<main id="editorWrapper">
    <Breadcrumbs path="/x" label="x" />
    <ul bind:this={links}>
        <li><a href="/x/pages">Pages</a></li>
        <li><a href="/x/variables">Variables</a></li>
        <li><a href="/x/hashtags">Hashtags</a></li>
        <li><a href="/x/commands">Commands</a></li>
        <li><a href="/x/tooltips">Tooltips</a></li>
        <li><a href="/x/shortcuts">Keyboard shortcuts</a></li>
        <li><a href="/x/settings">Settings</a></li>
    </ul>
</main>

<NotebookToolbar copySource={() => links?.innerText ?? ''} />
