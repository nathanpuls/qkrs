<script>
    import { Keyboard, Link2, PencilLine, Scroll, Users } from '@lucide/svelte';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import XCopy from '$lib/components/XCopy.svelte';

    const intro = 'qk.rs is a minimalist, URL-based notebook and rapid communication tool. Anyone can open a shared link. The notebook owner signs in with Google to edit.';
    const fields = ['How It Works', 'Instant Pages', 'Live Updates', 'Efficiency Focus', 'Long-Form Editor']
        .map(text => ({ key: text, text }));
</script>

<div class="notebook-heading">
    <Breadcrumbs path="/x/about" label="About qk.rs" />
</div>

<div class="container">
    <XCopy path="/x/about" {fields} introDefault={intro} let:label>
    <svelte:fragment slot="intro">
    <p>
        <span class="emphasis">qk.rs</span> is a
        <span class="emphasis"
            >minimalist, URL-based notebook and rapid communication tool.</span
        > Anyone can open a shared link. The notebook owner signs in with Google
        to edit.
    </p>
    </svelte:fragment>

    <hr />

    <h2>
        <PencilLine aria-hidden="true" style="color: #111111; margin-right: 10px;" /> {label('How It Works', 'How It Works')}
    </h2>
    <ul class="feature-list">
        <li>
            <Link2 size={18} aria-hidden="true" />
            <div>
                <span class="emphasis">{label('Instant Pages', 'Instant Pages')}:</span> Just type a path
                like <span class="code-block">secretpage</span> after the main URL
                (or use search). An unused path opens a blank page. The page
                is created when the owner saves text.
            </div>
        </li>
        <li>
            <Users size={18} aria-hidden="true" />
            <div>
                <span class="emphasis">{label('Live Updates', 'Live Updates')}:</span> Saved changes appear
                for anyone viewing the same URL.
            </div>
        </li>
        <li>
            <Keyboard size={18} aria-hidden="true" />
            <div>
                <span class="emphasis">{label('Efficiency Focus', 'Efficiency Focus')}:</span> The interface is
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
                <span class="emphasis">{label('Long-Form Editor', 'Long-Form Editor')}:</span> The editor is a simple,
                distraction-free field optimized for focused writing and input.
            </div>
        </li>
    </ul>
    </XCopy>
</div>

<div id="pageFooter">
    <a href="/"><img src="/x/duck-favicon.svg" alt="qk.rs home" id="duckLogo" /></a>
    <p style="margin: 0; font-size: inherit;"></p>
</div>


<style>
    /* Scope styles to this component or use module css. Since it's a page, we can put it in <style> */
    :global(body):has(.container) {
        background: #ffffff;
        color: #111111;
        margin: 0;
        padding: 0 0 calc(65px + env(safe-area-inset-bottom));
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
        color: #111111;
        margin-top: 35px;
        margin-bottom: 15px;
        font-weight: 500;
        text-align: left;
    }
    p,
    li {
        font-size: inherit;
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
        font-family: inherit;
        font-size: inherit;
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
