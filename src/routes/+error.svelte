<script>
    import { page } from '$app/stores';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';
</script>

<main id="editorWrapper">
    <Breadcrumbs path={$page.url.pathname} />
    <p>{$page.error?.message ?? 'This page could not be opened.'}</p>
</main>

<NotebookToolbar copySource={() => $page.error?.message ?? ''} />
