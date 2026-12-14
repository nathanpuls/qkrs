<script>
    import { flushSync } from 'svelte';
    export let id;
    let stage;
    let playing = false;

    function play() {
        // Mount the autoplay-enabled embed within the gesture, before requesting
        // fullscreen (which can consume transient user activation).
        flushSync(() => playing = true);
        // Fullscreen must be requested during the original click, not from
        // an asynchronous YouTube event. The viewport player is the fallback.
        const enterFullscreen = stage.requestFullscreen ?? stage.webkitRequestFullscreen;
        try {
            Promise.resolve(enterFullscreen?.call(stage)).catch(() => {});
        } catch { /* Leave the player in its viewport layout. */ }
    }
</script>

<section class="cinema" aria-label="Cinema player" bind:this={stage}>
    {#if playing}
        <iframe title="YouTube video" src={'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=0&fs=1'}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
            referrerpolicy="strict-origin-when-cross-origin"></iframe>
    {:else}
        <button type="button" class="poster" aria-label="Play fullscreen" on:click={play}>
            <img src={'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg'} alt="" draggable="false" />
            <span aria-hidden="true"><svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
        </button>
    {/if}
    <a href={'https://www.youtube.com/watch?v=' + id} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
</section>

<style>
    .cinema {
        flex: 1; min-height: 0; width: 100vw; align-self: center;
        background: #000; color: #fff;
        display: grid; grid-template-rows: minmax(0, 1fr) auto;
        justify-items: stretch; padding-bottom: calc(60px + env(safe-area-inset-bottom));
        box-sizing: border-box;
    }
    .cinema:fullscreen { padding-bottom: env(safe-area-inset-bottom); }
    .poster, iframe { display: block; width: 100%; height: 100%; min-height: 0; border: 0; }
    .poster {
        position: relative; padding: 0; overflow: hidden; background: #000;
        display: grid; place-items: center; color: inherit; cursor: pointer;
    }
    .poster:focus-visible { outline: 2px solid white; outline-offset: -4px; }
    .poster img { width: 100%; height: 100%; object-fit: contain; }
    .poster span {
        position: absolute; display: grid; place-items: center; width: 64px; height: 64px;
        border: 1px solid #fff9; border-radius: 50%; background: #000b;
    }
    .poster span svg { margin-left: 3px; }
    a { justify-self: center; padding: 6px 12px; font-size: 12px; color: #bdbdbd; }
</style>
