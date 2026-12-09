<script>
    import { browser } from '$app/environment';
    import { auth } from '$lib/firebase.js';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';

    let owner = false;
    let ready = false;
    let active = null;
    let busy = false;
    let problem = '';
    let main;

    $: if (browser && owner) manage('GET');
    $: if (!owner) active = null;

    async function manage(method) {
        if (!auth.currentUser || busy) return;
        busy = true;
        problem = '';
        try {
            const token = await auth.currentUser.getIdToken();
            const response = await fetch('/x/oauth/connection', {
                method,
                headers: { Authorization: 'Bearer ' + token },
                cache: 'no-store'
            });
            if (!response.ok) throw new Error();
            active = (await response.json()).active;
        } catch {
            problem = 'Could not update the connection. Try again.';
        } finally {
            busy = false;
        }
    }
</script>

<main id="editorWrapper" bind:this={main}>
    <Breadcrumbs path="/x/connections" label="Connections" />
    {#if problem}<p role="alert">{problem}</p>{/if}
    {#if ready && !owner}<p>Sign in to manage the Dot connection.</p>{/if}
    {#if owner && active === true}
        <p>Dot can save one page per edit.</p>
        <button type="button" disabled={busy} on:click={() => manage('DELETE')}>Disconnect Dot</button>
    {:else if owner && active === false}
        <p>Dot is disconnected. Start a connection from ChatGPT to give it write access.</p>
    {/if}
</main>

<NotebookToolbar bind:owner bind:ready copySource={() => main?.innerText ?? ''} />
