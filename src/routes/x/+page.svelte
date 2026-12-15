<script>
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import XCopy from '$lib/components/XCopy.svelte';

    const items = [
        ['/x/pages', 'Pages'],
        ['/x/variables', 'Variables'],
        ['/x/hashtags', 'Hashtags'],
        ['/x/commands', 'Commands'],
        ['/x/tooltips', 'Tooltips'],
        ['/x/shortcuts', 'Keyboard shortcuts'],
        ['/x/settings', 'Settings']
    ].map(([key, text]) => ({ key, text }));
</script>

<main id="editorWrapper">
    <Breadcrumbs path="/x" label="x" />
    <XCopy path="/x" fields={items} let:label>
        <ul>
            {#each items as item (item.key)}
                <li><a href={item.key}>{label(item.key, item.text)}</a></li>
            {/each}
        </ul>
    </XCopy>
</main>
