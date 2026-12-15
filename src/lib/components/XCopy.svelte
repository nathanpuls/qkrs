<script>
    import { browser } from '$app/environment';
    import { onDestroy, tick } from 'svelte';
    import { listenToNote, saveNote } from '$lib/firebase.js';
    import { parseXCopy, xCopyStoragePath } from '$lib/x-copy.js';
    import NotebookToolbar from './NotebookToolbar.svelte';

    export let path;
    export let fields = [];
    export let introDefault = '';
    export let owner = false;
    export let ready = false;

    let raw, stop, base, view, introField;
    let editing = false;
    let saving = false;
    let problem = '';
    let filter = '';
    let draft = Object.create(null);
    $: overrides = parseXCopy(raw);
    const labelFor = copy => (key, fallback) => copy['label:' + key] || fallback;
    $: label = labelFor(overrides);
    $: visibleFields = fields.filter(({ key, text }) =>
        (text + ' ' + (draft['label:' + key] ?? '')).toLowerCase().includes(filter.trim().toLowerCase()));
    $: if (browser) subscribe(path);
    $: if (!owner) editing = false;
    onDestroy(() => stop?.());

    function subscribe(current) {
        stop?.();
        raw = undefined;
        editing = false;
        filter = '';
        problem = '';
        stop = listenToNote(xCopyStoragePath(current), value => raw = value, () => {
            problem = 'Could not load the saved text.';
        });
    }

    async function toggleEdit() {
        if (!owner || raw === undefined || saving) return;
        if (editing) return save();
        base = raw;
        draft = parseXCopy(raw);
        filter = '';
        problem = '';
        editing = true;
        await tick();
        introField?.focus({ preventScroll: true });
    }

    function change(key, value, fallback = '') {
        if (value === fallback) {
            const next = parseXCopy(JSON.stringify(draft));
            delete next[key];
            draft = next;
        } else draft = { ...draft, [key]: value };
    }

    async function save() {
        if (!owner || !editing || saving) return;
        saving = true;
        problem = '';
        const source = JSON.stringify(Object.fromEntries(Object.entries(draft)
            .filter(([key, value]) => !key.startsWith('label:') || value.trim())));
        try {
            await saveNote(xCopyStoragePath(path), source, base);
            raw = source;
            editing = false;
        } catch (cause) {
            problem = cause?.code === 'DRAFT_CONFLICT'
                ? 'The saved text changed in another tab. Your edits are still here.'
                : 'Could not save the text. Your edits are still here.';
        } finally {
            saving = false;
        }
    }
</script>

{#if editing}
    <form class="x-copy-edit" on:submit|preventDefault={save}>
        {#if problem}<p role="alert">{problem}</p>{/if}
        <label>Text above
            <textarea rows="3" bind:this={introField} value={draft.intro ?? introDefault}
                on:input={event => change('intro', event.currentTarget.value, introDefault)}></textarea>
        </label>
        {#if fields.length}
            <fieldset>
                <legend>Labels</legend>
                {#if fields.length > 20}<input type="search" aria-label="Filter labels" placeholder="Filter labels" bind:value={filter} />{/if}
                {#each visibleFields as field (field.key)}
                    <label>{field.text}<input type="text" maxlength="240" value={draft['label:' + field.key] ?? field.text}
                        on:input={event => change('label:' + field.key, event.currentTarget.value, field.text)} /></label>
                {/each}
            </fieldset>
        {/if}
        <label>Text below
            <textarea rows="3" value={draft.footer ?? ''} on:input={event => change('footer', event.currentTarget.value)}></textarea>
        </label>
        <div class="x-copy-actions">
            <button type="submit" disabled={saving}>Save</button>
            <button type="button" disabled={saving} on:click={() => { editing = false; problem = ''; }}>Cancel</button>
        </div>
    </form>
{:else}
    <div class="x-copy-view" bind:this={view}>
        {#if Object.hasOwn(overrides, 'intro')}
            {#if overrides.intro}<p class="x-copy-text">{overrides.intro}</p>{/if}
        {:else}
            <slot name="intro">{#if introDefault}<p class="x-copy-text">{introDefault}</p>{/if}</slot>
        {/if}
        <slot {label} />
        {#if overrides.footer}<p class="x-copy-text">{overrides.footer}</p>{/if}
    </div>
{/if}

<NotebookToolbar bind:owner bind:ready {editing} edit={owner && raw !== undefined ? toggleEdit : null}
    editPending={!ready || raw === undefined} copySource={() => view?.innerText ?? ''} />

<style>
    .x-copy-text { white-space: pre-wrap; overflow-wrap: anywhere; }
    .x-copy-edit { display: grid; gap: 16px; padding: 12px 10px; }
    label { display: grid; gap: 4px; }
    fieldset { display: grid; gap: 8px; min-width: 0; padding: 0; margin: 0; border: 0; }
    legend { font-weight: 650; margin-bottom: 8px; }
    input, textarea, button { font: inherit; color: inherit; }
    input, textarea { box-sizing: border-box; width: 100%; padding: 8px 10px; border: 1px solid #aaa; border-radius: 7px; background: var(--bg); }
    textarea { resize: vertical; }
    .x-copy-actions { display: flex; gap: 8px; }
    button { padding: .35em .7em; border: 1px solid #aaa; border-radius: 7px; background: var(--bg); cursor: pointer; }
</style>
