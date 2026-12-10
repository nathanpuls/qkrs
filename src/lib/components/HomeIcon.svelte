<script>
    // Set variant to "home" or "home-plate" to restore the original outline.
    export let variant = 'duck';
    $: isDuck = variant !== 'home' && variant !== 'home-plate';
</script>

<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width={isDuck ? 1.75 : 2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if isDuck}
        <path d="M2 9h3a4 4 0 1 1 7.4 2.1l-1 1.7H21v1.3a5.9 5.9 0 0 1-5.9 5.9h-4.4a5 5 0 0 1-5-5c0-1.5.4-2.8 1.1-4L2 9Z" />
        <path d="M11 16h4" />
        <circle cx="7.9" cy="7.4" r=".7" fill="currentColor" stroke="none" />
    {:else}
        <path d="M3 10.5 12 3l9 7.5V21H3Z" />
    {/if}
</svg>
