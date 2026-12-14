<script>
    import { onMount } from 'svelte';
    import { Lock, LogIn, LogOut } from '@lucide/svelte';
    import { onIdTokenChanged, signOut } from 'firebase/auth';
    import { auth, canEditNotes, signInOwner } from '$lib/firebase.js';

    export let owner = false;
    export let ready = false;
    export let icon = false;
    export let withIcon = false;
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

{#if ready || icon}
    {@const label = owner ? 'Sign out' : 'Sign in with Google'}
    <button type="button" disabled={!ready || busy} title={label} aria-label={label} on:click={toggle}>
        {#if icon}
            {#if owner}<LogOut aria-hidden="true" />{:else}<Lock aria-hidden="true" />{/if}
        {:else}
            {#if withIcon}
                {#if owner}<LogOut size={16} aria-hidden="true" />{:else}<LogIn size={16} aria-hidden="true" />{/if}
            {/if}
            {label}
        {/if}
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
