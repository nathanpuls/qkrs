<script>
    import { ArrowLeftRight, CircleX, Copy, Link2, Pencil, QrCode, PanelBottomClose, Search, Settings } from '@lucide/svelte';
    import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
    import HomeIcon from '$lib/components/HomeIcon.svelte';
    import XCopy from '$lib/components/XCopy.svelte';

    const fields = ['Edit Page', 'Clear Page', 'Search Pages', 'Copy Content', 'Open Previewed Page', 'Copy Link', 'Go Home', 'Back and Forward', 'Toggle Toolbar', 'Settings', 'QR Code', 'Escape'].map(text => ({ key: text, text }));
</script>

<div class="notebook-heading">
    <Breadcrumbs path="/x/shortcuts" label="Keyboard Shortcuts" />
</div>

<div class="container">
    <XCopy path="/x/shortcuts" {fields} let:label>
    <ul class="shortcut-list">
        <li class="shortcut-item">
            <div class="icon-container">
                <Pencil aria-hidden="true" />
            </div>
            <div class="shortcut-content">
                <h3>{label('Edit Page', 'Edit Page')} <span class="shortcut">E</span></h3>
                <p>
                    Opens the editor when the notebook owner is signed in.
                    Text saves automatically. Escape and reopen to resume your selection.
                    Type <code>.</code> to paste another page’s text, <code>/</code> to insert a link, or <code>=</code> to embed a live reference.
                    Press Enter to use the selected page, or Space to keep typing.
                    In Edit mode, use Alt or Option with ↑ or ↓ to move a paragraph, list item with its children, or selected text.
                </p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container"><CircleX aria-hidden="true" /></div>
            <div class="shortcut-content">
                <h3>{label('Clear Page', 'Clear Page')} <span class="shortcut">X</span></h3>
                <p>Clears the current page in View when you’re signed in. Use Undo or ⌘Z to restore it.</p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container">
                <Search aria-hidden="true" />
            </div>
            <div class="shortcut-content">
                <h3>{label('Search Pages', 'Search Pages')} <span class="shortcut">S</span></h3>
                <p>
                    Press Enter to open the typed page. Press 1–9 to open a numbered result, or hold Shift to type a digit.
                </p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container">
                <Copy aria-hidden="true" />
            </div>
            <div class="shortcut-content">
                <h3>{label('Copy Content', 'Copy Content')} <span class="shortcut">C</span></h3>
                <p>
                    Copies the original page source to your
                    clipboard.
                </p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="shortcut-icon"><Link2 aria-hidden="true" /></div>
            <div class="shortcut-content">
                <h3>{label('Open Previewed Page', 'Open Previewed Page')} <span class="shortcut">O</span></h3>
                <p>While a preview is open, press → or O to open its page or C to copy its content.</p>
            </div>
        </li>
        <li class="shortcut-item">
            <div class="icon-container">
                <Link2 aria-hidden="true" />
            </div>
            <div class="shortcut-content">
                <h3>{label('Copy Link', 'Copy Link')} <span class="shortcut">L</span></h3>
                <p>
                    Copies the current page's URL to your clipboard for instant
                    sharing.
                </p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container">
                <HomeIcon />
            </div>
            <div class="shortcut-content">
                <h3>{label('Go Home', 'Go Home')} <span class="shortcut">H</span></h3>
                <p>
                    Navigates directly back to the home page. It may also be a
                    duck.
                </p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container"><ArrowLeftRight aria-hidden="true" /></div>
            <div class="shortcut-content">
                <h3>{label('Back and Forward', 'Back and Forward')} <span class="shortcut">← / →</span></h3>
                <p>Move through browser history in View mode. Arrows still behave normally while typing.</p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container"><PanelBottomClose aria-hidden="true" /></div>
            <div class="shortcut-content">
                <h3>{label('Toggle Toolbar', 'Toggle Toolbar')} <span class="shortcut">T</span></h3>
                <p>Hide or show the toolbar. Click the bottom center to bring it back.</p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container"><Settings aria-hidden="true" /></div>
            <div class="shortcut-content">
                <h3>{label('Settings', 'Settings')} <span class="shortcut">Z</span></h3>
                <p>Switch between Manrope and System UI for this browser.</p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container"><QrCode aria-hidden="true" /></div>
            <div class="shortcut-content">
                <h3>{label('QR Code', 'QR Code')} <span class="shortcut">Q</span></h3>
                <p>Shows or hides the QR code for the page.</p>
            </div>
        </li>

        <li class="shortcut-item">
            <div class="icon-container">
                <CircleX aria-hidden="true" />
            </div>
            <div class="shortcut-content">
                <h3>{label('Escape', 'Escape')} <span class="shortcut">Esc</span></h3>
                <p>Leaves the editor, search bar, or QR code modal.</p>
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


    .shortcut-list {
        list-style-type: none;
        padding: 0;
    }
    .shortcut-item {
        margin-bottom: 25px;
        display: flex;
        align-items: center;
        gap: 15px;
    }

    .icon-container {
        background: #ffffff;
        border-radius: 8px;
        padding: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }

    .icon-container :global(svg) {
        color: #4e4e4e;
    }

    .shortcut-content {
        flex: 1;
        font-size: inherit;
    }

    .shortcut-content h3 {
        margin: 0 0 5px;
        font-weight: 500;
        color: #111111;
    }

    .shortcut-content p {
        margin: 0;
        color: #555;
        line-height: 1.5;
    }

    .shortcut {
        background: #eee;
        color: #111;
        font-family: inherit;
        font-weight: 600;
        font-size: 0.9em;
        padding: 2px 7px;
        border-radius: 4px;
        margin: 0 5px;
        display: inline-flex;
        align-items: center;
        line-height: 1.2;
        position: relative;
        top: -1px;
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
