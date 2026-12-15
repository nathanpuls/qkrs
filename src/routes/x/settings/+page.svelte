<script>
    import { onMount } from 'svelte';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';

    let font = 'manrope';
    let showBreadcrumbs = true;
    let main;
    onMount(() => {
        const read = () => {
            font = document.documentElement.dataset.qkFont === 'system' ? 'system' : 'manrope';
            showBreadcrumbs = !document.documentElement.classList.contains('qk-hide-breadcrumbs');
        };
        const watch = event => {
            if (event.key === 'qkrs:font' || event.key === null) {
                if (event.newValue === 'system') document.documentElement.dataset.qkFont = 'system';
                else delete document.documentElement.dataset.qkFont;
            }
            read();
        };
        read();
        window.addEventListener('storage', watch);
        return () => window.removeEventListener('storage', watch);
    });

    function choose(value) {
        font = value;
        if (value === 'system') document.documentElement.dataset.qkFont = 'system';
        else delete document.documentElement.dataset.qkFont;
        try { localStorage.setItem('qkrs:font', value); } catch {}
    }
    function chooseBreadcrumbs(visible) {
        showBreadcrumbs = visible;
        document.documentElement.classList.toggle('qk-hide-breadcrumbs', !visible);
        try { localStorage.setItem('qkrs:breadcrumbs', visible ? 'visible' : 'hidden'); } catch {}
    }
</script>

<main id="editorWrapper" bind:this={main}>
    <Breadcrumbs path="/x/settings" />
    <fieldset>
        <legend>Font</legend>
        <label><input type="radio" name="notebook-font" checked={font === 'manrope'} on:change={() => choose('manrope')} /> Manrope</label>
        <label><input type="radio" name="notebook-font" checked={font === 'system'} on:change={() => choose('system')} /> System UI</label>
        <p>Saved in this browser.</p>
    </fieldset>
    <fieldset>
        <legend>Top bar</legend>
        <label><input type="checkbox" checked={showBreadcrumbs}
            on:change={event => chooseBreadcrumbs(event.currentTarget.checked)} /> Show breadcrumbs and logo</label>
    </fieldset>
</main>
<NotebookToolbar copySource={() => main?.innerText ?? ''} />

<style>
    fieldset { margin: 1.2rem 0; padding: 0 10px; border: 0; min-inline-size: 0; }
    legend { font-weight: 650; padding: 0; margin: 0 0 .35rem; }
    label { display: flex; align-items: center; gap: .6rem; min-height: 40px; cursor: pointer; width: fit-content; }
    input { accent-color: var(--black); margin: 0; }
    p { font-size: .88rem; color: #666; margin: .55rem 0 0; }
</style>
