<script>
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import XCopy from '$lib/components/XCopy.svelte';

    const message = 'This is the qkrs MCP endpoint. Use this URL in your MCP client.';
</script>

<main id="editorWrapper">
    <Breadcrumbs path="/x/mcp" />
    <XCopy path="/x/mcp" introDefault={message} />
</main>
