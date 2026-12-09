<script>
    import { onMount } from 'svelte';
    import { onIdTokenChanged, signOut } from 'firebase/auth';
    import { auth, canEditNotes, signInOwner } from '$lib/firebase.js';

    export let owner = false;
    export let ready = false;
    export let icon = false;
    export let beforeSignOut = async () => {};
    let busy = false;
    let problem = '';

    onMount(() => onIdTokenChanged(auth, async user => {
        const allowed = await canEditNotes(user);
        if (auth.currentUser !== user) return;
        owner = allowed;
        ready = true;
    }));

    async function toggle() {
        busy = true;
        problem = '';
        try {
            if (owner) {
                await beforeSignOut();
                await signOut(auth);
            } else await signInOwner();
        } catch (error) {
            problem = error.code ? 'Google sign-in could not be completed. Try again.' : error.message;
        } finally {
            busy = false;
        }
    }
</script>

{#if ready}
    {@const label = owner ? 'Sign out' : 'Sign in with Google'}
    <button type="button" disabled={busy} title={label} aria-label={label} on:click={toggle}>
        {#if icon}<i class={owner ? 'ph-bold ph-sign-out' : 'ph-bold ph-sign-in'} aria-hidden="true"></i>
        {:else}{label}{/if}
    </button>
    {#if problem}<span class:toolbar-error={icon} role="alert">{problem}</span>{/if}
{/if}

<style>
    .toolbar-error {
        position: absolute;
        bottom: 100%;
        padding: .4em .8em;
        background: white;
        max-width: 90vw;
        text-align: center;
    }
</style>
