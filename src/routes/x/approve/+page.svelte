<script>
    import { onMount, tick } from 'svelte';
    import { replaceState } from '$app/navigation';
    import { listenToNote, saveNote } from '$lib/firebase.js';
    import { EDIT_REQUEST_LIMIT, normalizePath, pageHref } from '$lib/notes.js';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import OwnerAccess from '$lib/components/OwnerAccess.svelte';

    let proposal;
    let owner = false;
    let busy = false;
    let complete = false;
    let current;
    let read = false;
    let problem = '';

    onMount(() => {
        try {
            const value = JSON.parse(decodeURIComponent(location.hash.slice(1)));
            if (!value || normalizePath(value.path) !== value.path ||
                typeof value.content !== 'string' || value.content.length > EDIT_REQUEST_LIMIT) throw new Error();
            proposal = value;
            tick().then(() => replaceState(location.pathname, {})).catch(() => {});
            return listenToNote(value.path, content => { current = content; read = true; },
                () => { problem = 'Could not load the current page.'; });
        } catch {
            problem = 'Open a QK.rs approval link to review the proposed edit.';
        }
    });

    async function approve() {
        if (!owner || !proposal || !read || busy || complete) return;
        busy = true;
        problem = '';
        try {
            if (current !== proposal.content) await saveNote(proposal.path, proposal.content);
            complete = true;
        } catch {
            problem = 'Could not save this edit. Check your sign-in and try again.';
        } finally {
            busy = false;
        }
    }
</script>

<main id="editorWrapper">
    <Breadcrumbs path="/x/approve" label="Approve edit" />
    {#if problem}<p role="alert">{problem}</p>{/if}
    {#if proposal}
        <p><a href={pageHref(proposal.path)}>{proposal.path}</a></p>
        {#if complete}
            <p role="status">Saved.</p>
        {:else}
            {#if read && current !== null}
                <details><summary>Current source</summary><pre>{current}</pre></details>
            {/if}
            <p>Proposed source</p>
            <pre>{proposal.content}</pre>
            <OwnerAccess bind:owner />
            {#if owner}<button type="button" disabled={busy || !read} on:click={approve}>Approve and save</button>{/if}
        {/if}
    {/if}
</main>

<style>
    pre { white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid #ddd; padding: .75em; }
</style>
