<script>
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';

    const message = 'This is the qkrs MCP endpoint. Use this URL in your MCP client.';
</script>

<main id="editorWrapper">
    <Breadcrumbs path="/x/mcp" />
    <p>{message}</p>
</main>

<NotebookToolbar copySource={() => message} />

<style>
    p { margin-inline: 10px; }
</style>
