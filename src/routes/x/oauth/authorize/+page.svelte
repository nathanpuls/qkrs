<script>
    import { onMount } from 'svelte';
    import { auth } from '$lib/firebase.js';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';

    let consent;
    let owner = false;
    let busy = false;
    let problem = '';
    let main;

    onMount(async () => {
        try {
            const response = await fetch('/x/oauth/consent' + location.search);
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            consent = result;
        } catch (error) {
            problem = error.message || 'Start the connection from ChatGPT.';
        }
    });

    async function connect() {
        if (busy || !owner || !consent || !auth.currentUser) return;
        busy = true;
        problem = '';
        try {
            const response = await fetch('/x/oauth/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ handle: consent.handle, refreshToken: auth.currentUser.refreshToken })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            location.assign(result.redirectTo);
        } catch (error) {
            problem = error.message || 'Could not connect to QK.rs.';
        } finally {
            busy = false;
        }
    }
</script>

<main id="editorWrapper" bind:this={main}>
    <Breadcrumbs path="/x/oauth/authorize" label="Connect Dot" />
    {#if problem}<p role="alert">{problem}</p>{/if}
    {#if consent}
        <p>{consent.client} is requesting permission to save one QK.rs page per edit. The connection returns to {consent.host}.</p>
        <p>You can disconnect it from <a href="/x/connections">Connections</a>.</p>
        {#if owner}
            <button type="button" disabled={busy} on:click={connect}>Connect Dot</button>
        {:else}
            <p>Sign in with the QK.rs owner’s Google account to continue.</p>
        {/if}
    {:else if !problem}
        <p>Loading connection…</p>
    {/if}
</main>

<NotebookToolbar bind:owner copySource={() => main?.innerText ?? ''} />
