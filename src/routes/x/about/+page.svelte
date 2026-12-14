<script>
    import { Keyboard, Link2, PencilLine, Scroll, Users } from '@lucide/svelte';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import NotebookToolbar from '$lib/components/NotebookToolbar.svelte';

    let main;
</script>

<div class="notebook-heading">
    <Breadcrumbs path="/x/about" label="About qk.rs" />
</div>

<div class="container" bind:this={main}>
    <p>
        <span class="emphasis">qk.rs</span> is a
        <span class="emphasis"
            >minimalist, URL-based notebook and rapid communication tool.</span
        > Anyone can open a shared link. The notebook owner signs in with Google
        to edit.
    </p>

    <hr />

    <h2>
        <PencilLine aria-hidden="true" style="color: #111111; margin-right: 10px;" /> How It Works
    </h2>
    <ul class="feature-list">
        <li>
            <Link2 size={18} aria-hidden="true" />
            <div>
                <span class="emphasis">Instant Pages:</span> Just type a path
                like <span class="code-block">secretpage</span> after the main URL
                (or use search). An unused path opens a blank page. The page
                is created when the owner saves text.
            </div>
        </li>
        <li>
            <Users size={18} aria-hidden="true" />
            <div>
                <span class="emphasis">Live Updates:</span> Saved changes appear
                for anyone viewing the same URL.
            </div>
        </li>
        <li>
            <Keyboard size={18} aria-hidden="true" />
            <div>
                <span class="emphasis">Efficiency Focus:</span> The interface is
                built for speed. Use the bottom bar buttons or, even faster,
                dedicated
                <a href="/x/shortcuts" style="color: #4e4e4e;"
                    >keyboard shortcuts</a
                > to search, copy, and navigate.
            </div>
        </li>
        <li>
            <Scroll size={18} aria-hidden="true" />
            <div>
                <span class="emphasis">Long-Form Editor:</span> The editor is a simple,
                distraction-free field optimized for focused writing and input.
            </div>
        </li>
    </ul>
</div>

<div id="pageFooter">
    <a href="/"><img src="/x/duck-favicon.svg" alt="qk.rs home" id="duckLogo" /></a>
    <p style="margin: 0; font-size: 15px;"></p>
</div>

<NotebookToolbar copySource={() => main?.innerText ?? ''} />

<style>
    /* Scope styles to this component or use module css. Since it's a page, we can put it in <style> */
    :global(body) {
        font-family: "Manrope Variable", sans-serif;
        background: #ffffff;
        color: #111111;
        margin: 0;
        padding: 0 0 calc(65px + env(safe-area-inset-bottom));
        line-height: 1.6;
        min-height: 100vh;
        display: flex;
        flex-direction: column;
    }
    .container {
        max-width: 700px;
        margin: 0 auto;
        padding: 0 20px;
        flex-grow: 1;
    }
    h2 {
        font-size: 22px;
        color: #111111;
        margin-top: 35px;
        margin-bottom: 15px;
        font-weight: 500;
        text-align: left;
    }
    p,
    li {
        font-size: 16px;
        color: #4e4e4e;
    }
    .emphasis {
        font-weight: 600;
        color: #111111;
    }
    .feature-list {
        list-style-type: none;
        padding: 0;
    }
    .feature-list li {
        margin-bottom: 15px;
        display: flex;
        align-items: flex-start;
    }
    .feature-list :global(svg) {
        color: #4e4e4e;
        margin-right: 12px;
        margin-top: 3px;
        flex-shrink: 0;
    }
    hr {
        border: 0;
        border-top: 1px solid #eee;
        margin: 30px 0;
    }
    .code-block {
        background: #f8f8f8;
        padding: 2px 6px;
        border-radius: 4px;
        font-family: monospace;
        font-size: 15px;
        color: #111111;
        display: inline-block;
    }
    #pageFooter {
        text-align: center;
        padding: 20px 0 40px 0;
        margin-top: 40px;
    }
    #pageFooter a {
        text-decoration: none;
        color: #4e4e4e;
        font-weight: 500;
    }
    #duckLogo {
        height: 32px;
        margin-bottom: 15px;
        display: block;
        margin: 0 auto 15px auto;
    }
</style>
