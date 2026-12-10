<script>
    import { onMount } from 'svelte';
    import { Play, Pause } from '@lucide/svelte';

    export let audio;

    let playing = false;
    let position = 0;
    let duration = 0;
    let failed = false;
    $: trackLabel = audio.getAttribute('aria-label');
    $: namedTrack = trackLabel && trackLabel !== 'Audio player' ? trackLabel : '';

    function sync() {
        playing = !audio.paused && !audio.ended;
        position = audio.currentTime;
        duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        failed = Boolean(audio.error);
    }

    onMount(() => {
        const events = ['play', 'pause', 'ended', 'timeupdate', 'durationchange', 'error'];
        for (const event of events) audio.addEventListener(event, sync);
        sync();
        // Leave the browser controls available if the custom UI cannot mount.
        audio.hidden = true;
        audio.controls = false;
        return () => {
            for (const event of events) audio.removeEventListener(event, sync);
            audio.pause();
            audio.hidden = false;
            audio.controls = true;
        };
    });

    async function toggle() {
        if (!audio.paused && !audio.ended) {
            audio.pause();
            return;
        }
        if (failed) audio.load();
        failed = false;
        try {
            await audio.play();
        } catch (error) {
            if (error.name !== 'AbortError') failed = true;
        }
    }

    function seek(event) {
        if (duration) audio.currentTime = event.currentTarget.valueAsNumber;
    }

    function clock(seconds) {
        const value = Math.max(0, Math.floor(seconds));
        return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
    }
</script>

<div class="audio-row" style:--progress={(duration ? Math.min(100, 100 * position / duration) : 0) + '%'}>
    <button type="button" aria-label={(playing ? 'Pause ' : 'Play ') + (namedTrack || 'audio')} onclick={toggle}>
        {#if playing}<Pause size={20} aria-hidden="true" />{:else}<Play size={20} aria-hidden="true" />{/if}
    </button>
    <input type="range" aria-label={namedTrack ? namedTrack + ' position' : 'Audio position'} min="0" max={duration || 1} step="any"
        value={Math.min(position, duration)} disabled={!duration}
        aria-valuetext={clock(position) + (duration ? ' of ' + clock(duration) : '')} oninput={seek} />
    <span class="time" aria-hidden="true">{clock(position)}{#if duration} / {clock(duration)}{/if}</span>
</div>
{#if failed}
    <div class="audio-error" role="status">Couldn’t play this audio. <a href={audio.src} rel="noreferrer">Open the file</a></div>
{/if}

<style>
    .audio-row {
        display: grid;
        grid-template-columns: 44px minmax(0, 1fr) auto;
        align-items: center;
        gap: 8px;
        width: min(100%, 32rem);
        min-height: 44px;
        margin: 0.75em 0;
        color: inherit;
    }
    button {
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        padding: 0;
        background: none;
        border: 0;
        color: inherit;
        cursor: pointer;
    }
    input {
        appearance: none;
        -webkit-appearance: none;
        width: 100%;
        min-width: 0;
        height: 44px;
        margin: 0;
        color: inherit;
        background: transparent;
        cursor: pointer;
        --track: linear-gradient(to right, currentColor var(--progress), var(--light-gray, #ccc) var(--progress));
    }
    input:disabled { cursor: default; }
    input::-webkit-slider-runnable-track { height: 2px; border-radius: 1px; background: var(--track); }
    input::-moz-range-track { height: 2px; border-radius: 1px; background: var(--track); }
    input::-webkit-slider-thumb {
        -webkit-appearance: none;
        height: 10px; width: 10px; margin-top: -4px;
        border: 0; border-radius: 50%; background: currentColor;
    }
    input::-moz-range-thumb { height: 10px; width: 10px; border: 0; border-radius: 50%; background: currentColor; }
    input:disabled::-webkit-slider-thumb { opacity: 0; }
    input:disabled::-moz-range-thumb { opacity: 0; }
    .time {
        font-size: 0.75em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }
    .audio-error { font-size: 0.8em; }
</style>
