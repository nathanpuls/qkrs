import { test, expect } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { pageKey } from '../src/lib/notes.js';

const OWNER_EMAIL = 'owner@example.test';

const dbUrl = path => 'http://127.0.0.1:9000/' + path + '.json?ns=demo-qkrs-default-rtdb';
const pageUrl = path => dbUrl('qkrsPages/' + encodeURIComponent(pageKey(path)));
const headers = { Authorization: 'Bearer owner' }; // Emulator fixture setup only.
const longNote = Array.from({ length: 130 }, (_, i) => 'Note line ' + (i + 1)).join('\n');
const importedFolder = 'imported-folder-with-a-long-name-'.repeat(3).slice(0, -1);
const importedPath = '/ttps:/' + importedFolder + '/long-note';
const fullHtml = '<!doctype html><html><head><title>Sample</title></head><body><h2>HTML note</h2><script>document.body.dataset.isolated = location.origin === "null" ? "yes" : "no";</script></body></html>';

test.beforeAll(async ({ request }) => {
    const response = await request.put(dbUrl('notes'), {
        headers,
        data: {
            flat: 'A string note',
            lookupdemo: { content: 'Parent', leaf: 'Child' },
            a: { content: 'Top-level link test', arnp: 'A different, nested ARNP page', child: 'Direct child' },
            arnp: 'Top-level ARNP page',
            'same-tab': '[Example site](https://example.com/)',
            jobs: { content: 'Parent #jobs uses $job', updatedAt: 1, ross: { content: 'Child #jobs', updatedAt: 1 }, sam: 'Sibling' },
            literal: '# Jobs\n\n#jobs $job $25 /jobs/ross\n\n[My link](/flat)\n\n<script>document.body.dataset.executed = 1</script>\n\n\`\`\`html\n<div>Code</div>\n\`\`\`\n\n123 Main St Suite 210,\nAustin, TX 78701\n\nteam@example.com 512-555-0100 example.com\n\nhttps://example.com/?q=$\nBob Smith',
            job: 'Designer',
            n: 'Short',
            name: 'Name',
            named: 'Named',
            example: 'Existing reference $name',
            spacing: '/flat\n\nexample.com\n\n',
            html: fullHtml,
            long: longNote,
            'long-navigation': longNote.replace('Note line 55', '[Open another note](/flat)'),
            'first-history': '$firstexpansion\n\n[Open second history note](/second-history)',
            'second-history': '$secondexpansion',
            firstexpansion: longNote.replaceAll('Note line', 'First expansion row'),
            secondexpansion: longNote.replaceAll('Note line', 'Second expansion row'),
            'ttps:': { [importedFolder]: { 'long-note': longNote } },
            links: { content: '/page\n\n/jobs/ross\n\n[Flat note](/flat)\n\nhttps://example.com/', page: 'Child page' }
        }
    });
    expect(response.ok()).toBeTruthy();
    expect((await request.put(dbUrl('qkrsConfig'), {
        headers, data: { ownerEmail: OWNER_EMAIL, ownerAccess: true }
    })).ok()).toBeTruthy();
    expect((await request.delete(dbUrl('qkrsPages'), { headers })).ok()).toBeTruthy();
    expect((await request.delete(dbUrl('qkrsTags'), { headers })).ok()).toBeTruthy();
});

test.beforeEach(async ({ context }) => {
    await context.route(/^https:\/\/(?:fonts\.(?:googleapis|gstatic)\.com|cdn\.jsdelivr\.net)\//, route => route.abort());
});

async function signIn(page, email) {
    const token = await page.evaluate(async email => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        return signInForTest(email);
    }, email);
    if (email === OWNER_EMAIL) await expect(page.locator('button[aria-label="Sign out"]')).toBeEnabled();
    return token;
}

async function edit(page, source) {
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Page source' }).fill(source);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
}

test('leading blank lines stay visible in View without changing paragraph spacing', async ({ page, request }) => {
    const plain = '/top-spacing-plain';
    const spaced = '/top-spacing-lines';
    for (const [path, text] of [[plain, 'First text\n\nSecond text'], [spaced, '\n  \n\t\nFirst text\n\nSecond text']]) {
        expect((await request.put(pageUrl(path), {headers, data:{path, content:text, updatedAt:1}})).ok()).toBeTruthy();
    }
    const measure = async path => {
        await page.goto(path);
        const viewer = page.locator('#staticContentViewer');
        await expect(viewer.getByText('First text', {exact:true})).toBeVisible();
        return viewer.evaluate(node => {
            const style = getComputedStyle(node);
            return { padding:parseFloat(style.paddingTop), line:parseFloat(style.lineHeight),
                gap:node.children[1].getBoundingClientRect().top - node.children[0].getBoundingClientRect().top };
        });
    };
    const base = await measure(plain);
    const withBlanks = await measure(spaced);
    expect(withBlanks.padding - base.padding).toBeCloseTo(3 * base.line);
    expect(withBlanks.gap).toBe(base.gap);
});

test('a bare image hostname embeds while a leading slash stays a link', async ({ page, request }) => {
    const path = '/bare-image-url-demo';
    const source = 'qk.rs/x/duck-favicon.svg\n\n/x/duck-favicon.svg';
    expect((await request.put(pageUrl(path), {headers, data:{path, content:source, updatedAt:1}})).ok()).toBeTruthy();
    await page.route('https://qk.rs/x/duck-favicon.svg', route => route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>'
    }));
    await page.goto(path);
    const embedded = page.getByRole('img', { name: 'Embedded image' });
    await expect(embedded).toHaveCount(1);
    await expect(embedded).toHaveAttribute('src', 'https://qk.rs/x/duck-favicon.svg');
    await expect.poll(() => embedded.evaluate(img => img.naturalWidth)).toBe(32);
    await expect(page.locator('#staticContentViewer a[href="/x/duck-favicon.svg"]')).toBeVisible();
});

test('an image width works in a regular Markdown note without stretching', async ({ page, request }) => {
    const path = '/image-width-demo';
    const content = 'A regular note\n\n<img src="/width-fixture.svg" width="320" height="70" alt="Wide example">';
    expect((await request.put(pageUrl(path), {headers, data:{path, content, updatedAt:1}})).ok()).toBeTruthy();
    await page.route('**/width-fixture.svg', route => route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"/>'
    }));
    await page.setViewportSize({width:1000,height:700});
    await page.goto(path);
    const image = page.getByRole('img', {name:'Wide example'});
    await expect(image).toHaveAttribute('width','320');
    await expect(image).not.toHaveAttribute('height');
    await expect(image).not.toHaveAttribute('onerror');
    await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBe(800);
    const size = await image.boundingBox();
    expect(size.width).toBe(320);
    expect(size.height).toBe(160);
    await page.setViewportSize({width:310,height:650});
    await expect.poll(async () => (await image.boundingBox()).width).toBeLessThan(310);
    const narrow = await image.boundingBox();
    expect(narrow.width / narrow.height).toBeCloseTo(2);
});

test('variable image widths only change that instance and leave other media intact', async ({ page, request }) => {
    const png = 'http://127.0.0.1:5173/var-width.svg';
    const notes = {
        '/var-width-demo': '$var-width-pic:200\n\n$var-width-pic:320\n\nInline $var-width-image:110 next.',
        '/var-width-pic': '<img src="/var-width.svg" width="120" alt="Test image">\n\nhttps://example.test/track.mp3',
        '/var-width-image': png
    };
    for (const [path,content] of Object.entries(notes)) {
        expect((await request.put(pageUrl(path), {headers, data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    await page.route('**/var-width.svg', route => route.fulfill({contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="900" height="450"/>'}));
    await page.goto('/var-width-demo');
    for (const width of [200,320,110]) {
        const image = page.locator('[data-variable-width="' + width + '"] img');
        await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBe(900);
        const bounds = await image.boundingBox();
        expect(bounds.width).toBe(width);
        expect(bounds.height).toBe(width / 2);
    }
    await expect(page.locator('[data-variable-width] audio')).toHaveCount(2);
    await page.goto('/var-width-pic');
    const original = page.getByRole('img', {name:'Test image'});
    await expect(original).toHaveAttribute('width','120');
    expect((await original.boundingBox()).width).toBe(120);
});

test('the duck and toolbar keep essentials visible and persist collapse across reload', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    const home = page.getByRole('navigation', { name:'Breadcrumbs' }).getByRole('link', {name:'Home'});
    await expect(home).toHaveAttribute('href','/');
    await expect(home.locator('svg')).toBeVisible();
    await expect(home).toHaveText('');
    const more = page.getByRole('button', {name:'More options'});
    const search = page.getByRole('button', {name:'Search',exact:true});
    await expect(search).toBeVisible();
    await expect(page.getByRole('button', {name:'Copy content'})).toBeVisible();
    await expect(page.getByRole('button', {name:'Copy link'})).toBeVisible();
    await expect(page.getByRole('button', {name:'Edit',exact:true})).toBeVisible();
    await expect(page.getByRole('button', {name:'QR code',exact:true})).toHaveCount(0);
    await more.click();
    await expect(page.getByRole('button', {name:'QR code',exact:true})).toBeVisible();
    const menu = page.getByRole('group', {name:'Toolbar options'});
    const bounds = await menu.boundingBox();
    expect(bounds.x).toBeGreaterThan(0);
    expect(bounds.x + bounds.width).toBeLessThan(390);
    await page.getByRole('button', {name:'Hide toolbar'}).click();
    await expect(search).toHaveCount(0);
    await expect(page.locator('#bottomBar')).toHaveClass(/collapsed/);
    await page.reload();
    await expect(page.locator('#bottomBar')).toHaveClass(/collapsed/);
    const show = page.getByRole('button', {name:'Show toolbar'});
    await expect(more).toHaveCount(0);
    await expect(show).toBeEnabled();
    await expect(show.locator('svg')).toBeHidden();
    await expect(show).toHaveCSS('cursor', 'pointer');
    await expect(page.locator('#bottomBar')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const target = await show.boundingBox();
    const center = page.viewportSize().width / 2;
    expect(center).toBeGreaterThan(target.x);
    expect(center).toBeLessThan(target.x + target.width);
    await page.mouse.click(center, target.y + target.height / 2);
    await expect(search).toBeVisible();
    await page.keyboard.press('t');
    await expect(show).toBeEnabled();
    await page.keyboard.press('t');
    await expect(more).toBeVisible();
    await search.click();
    const searchInput = page.getByRole('textbox', { name: 'Page name' });
    await searchInput.press('t');
    await expect(searchInput).toHaveValue('t');
    await expect(more).toBeVisible();
    await page.getByRole('button', {name:'Close search'}).click();
    await more.click();
    await expect(menu.getByRole('button', {name:'Sign out'}).locator('svg.lucide-log-out')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await home.click();
    await expect(page).toHaveURL('/');
});

test('X assets open as files and even existing X note records cannot be edited', async ({ page, request }) => {
    const path = '/x-reserved-demo';
    const forbidden = '/x/not-a-notebook-page';
    expect((await request.put(pageUrl(path), {headers, data:{path,
        content:'/x/duck-favicon.svg\n\n[Legacy location](' + forbidden + ')', updatedAt:1}})).ok()).toBeTruthy();
    // Simulate data accidentally written by old releases without exposing it.
    const old = await request.put(pageUrl(forbidden), {headers, data:{path:forbidden,
        content:'Orphaned note should not appear', updatedAt:1}});
    expect(old.ok()).toBeTruthy();
    await page.goto(path);
    const token = await signIn(page, OWNER_EMAIL);
    const asset = page.getByRole('link', {name:'duck-favicon.svg',exact:true});
    await expect(asset).toHaveAttribute('href','/x/duck-favicon.svg');
    await expect(asset).toHaveAttribute('data-sveltekit-reload','');
    const [file] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === '/x/duck-favicon.svg'), asset.click()
    ]);
    expect(file.headers()['content-type']).toContain('image/svg+xml');
    await expect(page.locator('#staticContentViewer')).toHaveCount(0);
    await page.goBack();
    await expect(asset).toBeVisible();
    const [findFile] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === '/x/duck-favicon.svg'),
        (async () => {
            await page.getByRole('button', {name:'Search',exact:true}).click();
            await page.getByRole('textbox',{name:'Page name'}).fill('/x/duck-favicon.svg');
            await page.getByRole('textbox',{name:'Page name'}).press('Enter');
        })()
    ]);
    expect(findFile.headers()['content-type']).toContain('image/svg+xml');
    await page.goBack();
    const [missing] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname === forbidden),
        page.getByRole('link',{name:'Legacy location'}).click()
    ]);
    expect(missing.status()).toBe(404);
    await expect(page.getByText('Orphaned note should not appear')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Edit',exact:true})).toHaveCount(0);
    const write = await request.put(pageUrl(forbidden) + '&auth=' + token, {data:{path:forbidden,
        content:'Should remain blocked', updatedAt:1}});
    expect(write.status()).toBe(401);
});

test('the pencil is not drawn before authorization or on signed-out pages', async ({page,request}) => {
    const markup = await (await request.get('/flat')).text();
    const edit = markup.match(/<button[^>]*class="[^"]*edit-control[^"]*"[^>]*>[\s\S]*?<\/button>/)?.[0];
    expect(edit).toBeTruthy();
    expect(edit).not.toContain('<svg');
    await page.goto('/flat');
    await expect(page.locator('.edit-control')).toBeDisabled();
    await expect(page.locator('.edit-control svg')).toHaveCount(0);
    await signIn(page, OWNER_EMAIL);
    await expect(page.locator('.edit-control svg.lucide-pencil')).toBeVisible();
    await page.getByRole('button',{name:'Edit',exact:true}).click();
    await expect(page.locator('.edit-control svg.lucide-check')).toBeVisible();
});

test('variable arrows open in the same tab and Back preserves the note', async ({page}) => {
    await page.goto('/reference-arrow-demo');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button',{name:'Edit',exact:true}).click();
    const editor = page.getByRole('textbox',{name:'Page source'});
    await editor.fill('$$domains\n/pic\n$logo:300');
    const box = await editor.boundingBox();
    const lineHeight = await editor.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    await page.mouse.move(box.x - 30, box.y + 10 + lineHeight * 2.5);
    const logo = page.getByRole('link',{name:'Open variable /logo'});
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('href','/logo');
    expect((await logo.boundingBox()).x).toBeLessThan(box.x - 25);
    await expect(logo).not.toHaveAttribute('target', '_blank');
    await logo.click();
    await expect(page).toHaveURL('/logo');
    expect(page.context().pages()).toHaveLength(1);
    await page.goBack();
    await expect(page).toHaveURL('/reference-arrow-demo');
    const resume = page.getByRole('button', { name: 'Resume draft' });
    if (await resume.isVisible()) await resume.click();
    else await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(editor).toHaveValue('$$domains\n/pic\n$logo:300');
});

test('a collapsed toolbar stays collapsed before the page scripts finish loading', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('qkrs:toolbar-collapsed', '1'));
    let releaseScripts;
    const scripts = new Promise(resolve => { releaseScripts = resolve; });
    await page.route('**/*', async route => {
        if (route.request().resourceType() === 'script') await scripts;
        await route.continue();
    });
    try {
        await page.goto('/flat', {waitUntil:'commit'});
        const bar = page.locator('#bottomBar');
        await expect(page.locator('html')).toHaveClass(/qk-toolbar-collapsed/);
        await expect(bar.locator('.toolbar-main')).toHaveCSS('display','none');
        await expect(bar).toHaveCSS('width','44px');
        await expect(bar.getByRole('button',{name:'More options'})).toBeDisabled();
        await expect(bar.locator('.toolbar-overflow > button svg')).toBeHidden();
        await expect(bar.getByRole('button',{name:'Search',exact:true})).toHaveCount(0);
        releaseScripts();
        await expect(bar).toHaveClass(/collapsed/);
        await expect(bar.getByRole('button',{name:'Show toolbar'})).toBeEnabled();
        await expect(bar.getByRole('button',{name:'Search',exact:true})).toHaveCount(0);
    } finally { releaseScripts(); }
});

test('line and block comments stay in Edit without appearing in View', async ({ page }) => {
    await page.goto('/line-comments-test');
    await signIn(page, OWNER_EMAIL);
    const source = 'Visible note\n// hidden #comment $example\n/* hidden block\n# Another hidden line\n*/\nhttps://example.com/';
    await edit(page, source);
    const body = page.locator('#staticContentViewer');
    await expect(body).toContainText('Visible note');
    await expect(body.getByRole('link')).toHaveAttribute('href', 'https://example.com/');
    await expect(body).not.toContainText('hidden');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
});

test('direct image and audio URLs embed without changing the note source', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const image = 'https://media.example/diagram.svg?width=1200&v=1';
    const audio = 'https://media.example/sample.wav';
    const legacyAudio = 'https://media.example/LegacyVoiceOverwav';
    const source = image + '\n' + audio + '\n\n<audio src="' + legacyAudio + '" aria-label="Voiceover"></audio>\n' +
        '[Jump to sample](' + legacyAudio + '#t=1.1)\n// https://media.example/hidden.png';
    await page.route(image, route => route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="250"><rect width="1200" height="250" fill="navy"/></svg>'
    }));
    // A 2-second, mono PCM WAV fixture, served locally by Playwright.
    const wave = Buffer.alloc(44 + 32000);
    wave.write('RIFF', 0);
    wave.writeUInt32LE(wave.length - 8, 4);
    wave.write('WAVEfmt ', 8);
    wave.writeUInt32LE(16, 16);
    wave.writeUInt16LE(1, 20);
    wave.writeUInt16LE(1, 22);
    wave.writeUInt32LE(8000, 24);
    wave.writeUInt32LE(16000, 28);
    wave.writeUInt16LE(2, 32);
    wave.writeUInt16LE(16, 34);
    wave.write('data', 36);
    wave.writeUInt32LE(32000, 40);
    await page.route(/^https:\/\/media\.example\/(?:sample\.wav|LegacyVoiceOverwav)$/, route => {
        const start = Number(/^bytes=(\d+)-/.exec(route.request().headers().range ?? '')?.[1] ?? 0);
        return route.fulfill({
            status: 206,
            contentType: 'audio/wav',
            headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${wave.length - 1}/${wave.length}` },
            body: wave.subarray(start)
        });
    });
    await page.goto('/media-links-test');
    await signIn(page, OWNER_EMAIL);
    await edit(page, source);
    const viewer = page.locator('#staticContentViewer');
    const imageView = viewer.getByRole('img', { name: 'Embedded image' });
    await expect(imageView).toBeVisible();
    await expect.poll(() => imageView.evaluate(img => img.naturalWidth)).toBe(1200);
    expect((await imageView.boundingBox()).width).toBeLessThanOrEqual(390);
    await expect(viewer.locator('img')).toHaveCount(1);

    const first = viewer.locator('.note-audio').first();
    const player = first.locator('audio');
    await expect(player).toBeHidden();
    const play = first.getByRole('button', { name: 'Play audio' });
    const pause = first.getByRole('button', { name: 'Pause audio' });
    const seek = first.getByRole('slider', { name: 'Audio position' });
    expect((await first.locator('.audio-row').boundingBox()).width).toBeLessThanOrEqual(390);
    await expect(seek).toBeDisabled();
    await play.click();
    await expect.poll(() => player.evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    await pause.click();
    await expect(play).toBeVisible();
    await expect(seek).toBeEnabled();
    await seek.fill('1.5');
    await expect.poll(() => player.evaluate(audio => audio.currentTime)).toBeCloseTo(1.5);
    await expect(first.locator('.time')).toHaveText(/0:01\s*\/\s*0:02/);
    await seek.press('Home');
    await expect.poll(() => player.evaluate(audio => audio.currentTime)).toBe(0);
    await play.click();
    await viewer.getByRole('link', { name: 'Jump to sample' }).click();
    const second = viewer.locator('audio[aria-label="Voiceover"]');
    await expect.poll(() => second.evaluate(audio => audio.currentTime)).toBeGreaterThanOrEqual(1.1);
    await expect.poll(() => player.evaluate(audio => audio.paused)).toBe(true);
    await expect(page).toHaveURL(/media-links-test$/);
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
});

test('mixed notes render HTML snippets while code and Edit keep the source', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const source = 'Before <strong>bold</strong>\n<details><summary>More</summary><p>Hidden body</p></details>\n<!doctype html><html><body><h2>Embedded page</h2></body></html>\nAfter\n\n`<b>example</b>`';
    await page.goto('/mixed-html-test');
    await signIn(page, OWNER_EMAIL);
    await edit(page, source);
    const view = page.locator('#staticContentViewer');
    await expect(view.locator('strong')).toHaveText('bold');
    await expect(view.getByText('Hidden body')).toBeHidden();
    await view.getByText('More', { exact: true }).click();
    await expect(view.getByText('Hidden body')).toBeVisible();
    await expect(view.getByText('After', { exact: true })).toBeVisible();
    await expect(view.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
    await expect(view.frameLocator('iframe').getByRole('heading', { name: 'Embedded page' })).toBeVisible();
    await expect(view.locator('code')).toHaveText('<b>example</b>');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
});

test('styled or scripted snippets preview together without affecting the note', async ({ page }) => {
    const source = [
        'Before <strong>bold</strong>',
        '<style>output { color: rgb(1, 2, 3) }</style>',
        '<button>Try it</button><output>Ready</output>',
        '<script>document.querySelector("button").onclick = () => { document.querySelector("output").textContent = "Clicked"; };</script>',
        'Still a note'
    ].join('\n');
    await page.goto('/styled-html-test');
    await signIn(page, OWNER_EMAIL);
    await edit(page, source);
    const note = page.locator('#staticContentViewer');
    await expect(note.locator('strong')).toHaveText('bold');
    await expect(note.getByText('Still a note')).toBeVisible();
    await expect(note.locator('iframe')).toHaveCount(1);
    await expect(note.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
    const preview = note.frameLocator('iframe');
    await expect(preview.locator('output')).toHaveCSS('color', 'rgb(1, 2, 3)');
    await preview.getByRole('button', { name: 'Mark task complete' }).click();
    await expect(preview.locator('output')).toHaveText('Clicked');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
});

test('a separated dropdown stays in the note and a small widget fits its content', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const source = [
        'This is **Markdown** and <em>HTML italics</em>.',
        '',
        '<details><summary>Tap to open</summary><p>Hidden dropdown text.</p></details>',
        '',
        '<button id="quack" type="button">Quack</button>',
        '<script>document.getElementById("quack").onclick = event => { event.target.textContent = "Quacked!"; };</script>',
        '',
        'Outside the widget.'
    ].join('\n');
    await page.goto('/html-preview-layout-test');
    await signIn(page, OWNER_EMAIL);
    await edit(page, source);
    const note = page.locator('#staticContentViewer');
    await expect(note.locator('em')).toHaveText('HTML italics');
    const inlineDropdown = note.locator('details');
    await expect(inlineDropdown).toBeVisible();
    await expect(inlineDropdown.locator('p')).toBeHidden();
    await inlineDropdown.locator('summary').click();
    await expect(inlineDropdown.locator('p')).toBeVisible();
    const iframe = note.locator('iframe[data-note-snippet]');
    await expect(iframe).toHaveAttribute('sandbox', 'allow-scripts');
    const button = note.frameLocator('iframe[data-note-snippet]').getByRole('button', { name: 'Quack' });
    await button.click();
    await expect(button).toHaveText('Quacked!');
    await expect.poll(async () => (await iframe.boundingBox())?.height).toBeLessThan(80);
    await expect(note.getByText('Outside the widget.')).toBeVisible();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
});

test('public links, legacy notes, Markdown, tags, and isolated HTML', async ({ page, request, context }) => {
    await page.goto('/literal');
    await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
    await expect(page.getByText('Designer', { exact: true })).toBeVisible();
    await expect(page.getByText('$25', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('<div>Code</div>', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'My link' })).toHaveAttribute('href', '/flat');
    await expect(page.getByRole('link', { name: /Main St/ })).toHaveAttribute('href', /Suite%20210.*78701/);
    await expect(page.getByRole('link', { name: '512-555-0100' })).toHaveAttribute('href', 'tel:5125550100');
    await expect(page.getByRole('link', { name: 'team@example.com' })).toHaveAttribute('href', 'mailto:team@example.com');
    const domain = page.locator('a[href="http://example.com"]');
    await expect(domain).toHaveCSS('text-decoration-line', 'underline');
    const noteLinks = page.locator('#staticContentViewer a');
    expect(await noteLinks.evaluateAll(links => links.every(link => link.target === ''))).toBeTruthy();
    expect(await domain.evaluate(link => getComputedStyle(link, '::after').content)).toBe('none');
    await expect(page.getByRole('link', { name: 'Bob Smith' })).toHaveAttribute('href', 'https://example.com/?q=Bob%20Smith');
    expect(await page.locator('body').getAttribute('data-executed')).toBeNull();
    await expect(page.locator('.edit-control')).toBeDisabled();
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
    await page.getByRole('link', { name: '#jobs', exact: true }).click();
    await expect(page.getByRole('link', { name: '/jobs/ross' })).toBeVisible();
    await page.getByRole('link', { name: '/jobs/ross' }).click();
    await expect(page.getByRole('heading', { name: 'ross', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'jobs', exact: true })).toHaveAttribute('href', '/jobs');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy content' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Child #jobs');
    const copyContent = page.getByRole('button', { name: 'Copy content' });
    const copyLink = page.getByRole('button', { name: 'Copy link' });
    await expect(copyContent.locator('svg.lucide-check')).toBeVisible();
    await expect(copyLink.locator('svg.lucide-link-2')).toBeVisible();
    await page.getByRole('button', { name: 'Copy link' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    await expect(copyLink.locator('svg.lucide-check')).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(copyContent.locator('svg.lucide-copy')).toBeVisible({ timeout: 3000 });
    await expect(copyLink.locator('svg.lucide-link-2')).toBeVisible({ timeout: 3000 });
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', {
        value: () => Promise.reject(new Error('Clipboard unavailable'))
    }));
    await copyLink.click();
    await expect(page.getByRole('status')).toHaveText('Copy failed');
    await expect(copyLink.locator('svg.lucide-check')).toHaveCount(0);
    await page.goto('/html');
    const frame = page.frameLocator('iframe');
    await expect(frame.getByRole('heading', { name: 'HTML note' })).toBeVisible();
    await expect(frame.locator('body')).toHaveAttribute('data-isolated', 'yes');
    await expect(page.locator('#bottomBar')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy content' })).toBeVisible();
    await page.getByRole('button', { name: 'Copy content' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(fullHtml);
    await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
    for (const viewport of [{ width: 1000, height: 800 }, { width: 375, height: 700 }]) {
        await page.setViewportSize(viewport);
        const bounds = await page.locator('iframe').boundingBox();
        expect(bounds.x).toBe(0);
        // A stable scrollbar gutter can reserve space even on short pages.
        expect(bounds.width).toBe(await page.evaluate(() => document.body.clientWidth));
        expect(bounds.y).toBeLessThanOrEqual(56);
        expect(bounds.y + bounds.height).toBe(viewport.height);
    }
    await page.setViewportSize({ width: 375, height: 700 });
    await expect(frame.getByRole('heading', { name: 'HTML note' })).toBeVisible();
    await page.goto('/unsaved');
    expect(await (await request.get(pageUrl('/unsaved'))).json()).toBeNull();
    const blocked = await request.put(pageUrl('/flat'), { data: { path: '/flat', content: 'Denied', updatedAt: 1 } });
    expect(blocked.status()).toBe(401);
    expect((await request.get(dbUrl('qkrsPages'))).status()).toBe(401);
    await page.goto('/x/home');
    await expect(page).toHaveURL('/');
});

test('child shorthand, quiet breadcrumbs, the /x index, search dismissal and QR controls', async ({ page }) => {
    await page.goto('/links');
    await expect(page.getByRole('link', { name: 'page', exact: true })).toHaveAttribute('href', '/page');
    const child = page.getByRole('link', { name: '(previously /links/page)', exact: true });
    await expect(child).toHaveAttribute('href', '/links/page');
    await expect(page.getByRole('link', { name: 'Flat note' })).toHaveAttribute('href', '/flat');
    await expect(page.getByRole('link', { name: 'ross' })).toHaveAttribute('href', '/jobs/ross');
    await child.click();
    await expect(page).toHaveURL('/links/page');
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumbs' });
    await expect(crumbs.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/');
    const fonts = await crumbs.locator('a, h1').evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node);
        return [style.fontSize, style.fontWeight];
    }));
    expect(fonts).toEqual([['16px', '400'], ['16px', '400'], ['16px', '400']]);

    const searchButton = page.getByRole('button', { name: 'Search', exact: true });
    const searchInput = page.getByRole('textbox', { name: 'Page name' });
    await searchButton.click();
    await searchInput.fill('saved search');
    await searchInput.click();
    await expect(searchInput).toHaveValue('saved search');
    await page.getByRole('heading', { name: 'page', exact: true }).click();
    await expect(searchInput).toHaveCount(0);
    await searchButton.click();
    await expect(searchInput).toHaveValue('');
    await searchInput.fill('clear from the button');
    await page.getByRole('button', { name: 'Close search' }).click();
    await expect(searchInput).toHaveCount(0);
    await searchButton.click();
    await expect(searchInput).toHaveValue('');
    await searchInput.fill('clear from Escape');
    await searchInput.press('Escape');
    await searchButton.click();
    await expect(searchInput).toHaveValue('');
    await searchInput.press('Escape');

    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('button', { name: 'QR code', exact: true }).click();
    const qr = page.getByRole('dialog', { name: 'QR code' });
    const close = qr.getByRole('button', { name: 'Close QR code' });
    await expect(close.locator('svg.lucide')).toHaveCount(1);
    const [iconBox, qrBox] = await Promise.all([close.boundingBox(), qr.getByRole('img').boundingBox()]);
    expect(iconBox.y + iconBox.height).toBeLessThan(qrBox.y - 16);
    await close.click();
    await expect(qr).toHaveCount(0);

    await page.goto('/x');
    await expect(page.getByRole('list').getByRole('link')).toHaveCount(3);
    await expect(page.getByRole('link', { name: 'Pages', exact: true })).toHaveAttribute('href', '/x/pages');
    await expect(page.getByRole('link', { name: 'Variables', exact: true })).toHaveAttribute('href', '/x/variables');
    await expect(page.getByRole('link', { name: 'Hashtags', exact: true })).toHaveAttribute('href', '/x/hashtags');
    await expect(page.getByRole('heading', { name: 'x', exact: true })).toBeVisible();
    for (const path of ['/x', '/x/variables', '/x/hashtags', '/x/pages', '/x/hashtag/jobs',
        '/x/connections', '/x/about', '/x/shortcuts', '/x/mcp']) {
        await page.goto(path);
        const toolbar = page.locator('#bottomBar');
        for (const label of ['Search', 'Copy content', 'Copy link', 'More options']) {
            await expect(toolbar.getByRole('button', { name: label, exact: true })).toBeVisible();
        }
        await expect(toolbar.locator('.edit-control')).toHaveCSS('visibility', 'hidden');
        await expect(toolbar.locator('.edit-control')).toBeDisabled();
        await expect(crumbs.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('title', 'Home (H)');
        await expect(toolbar.getByRole('button', { name: 'Copy link' })).toBeVisible();
        await toolbar.getByRole('button', { name: 'More options' }).click();
        for (const label of ['QR code', 'Sign in with Google']) {
            await expect(toolbar.getByRole('button', { name: label, exact: true })).toBeVisible();
        }
        await expect(toolbar.getByRole('group', {name:'Toolbar options'}).getByRole('button', {name:'Copy link'})).toHaveCount(0);
        await expect(crumbs.locator('h1')).toHaveText(/^[^A-Z]+$/);
        if (path !== '/x') {
            await expect(crumbs.getByRole('link', { name: 'x', exact: true })).toHaveAttribute('href', '/x');
        }
    }
    await page.goto('/x');
    await searchButton.click();
    await searchInput.fill('query while choosing a result');
    await page.getByRole('link', { name: 'Variables', exact: true }).click();
    await expect(page).toHaveURL('/x/variables');
    await searchButton.click();
    await expect(searchInput).toHaveValue('');
    await page.goto('/links/page?from=preview');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'links/page');
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', 'links/page');
    await expect(page).toHaveTitle('page');
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', 'https://qk.rs/links/page');
});

test('View preserves the one-blank-line gap without a stray scrollbar', async ({ page }) => {
    await page.goto('/spacing');
    const links = page.locator('#staticContentViewer a');
    await expect(links).toHaveCount(2);
    const [first, second] = await links.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().y));
    const layout = await page.locator('#staticContentViewer').evaluate(node => ({
        lineHeight: parseFloat(getComputedStyle(node).lineHeight),
        scroll: document.scrollingElement.scrollHeight,
        viewport: document.scrollingElement.clientHeight
    }));
    expect(second - first).toBeCloseTo(2 * layout.lineHeight, 0);
    expect(layout.scroll).toBe(layout.viewport);
});

test('the MCP explanation is served for document navigation only', async ({ page, request }) => {
    const navigation = await page.goto('/x/mcp');
    expect(navigation.status()).toBe(200);
    await expect(page.getByText('This is the qkrs MCP endpoint. Use this URL in your MCP client.', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'x', exact: true })).toHaveAttribute('href', '/x');
    for (const Accept of ['text/event-stream', 'application/json', 'text/html']) {
        const response = await request.get('/x/mcp', { headers: { Accept } });
        expect(response.status()).toBe(405);
        expect(response.headers().allow).toBe('POST');
        expect(await response.text()).toBe('');
    }
});

test('owner can clear an entire note on a long legacy path', async ({ page, request }) => {
    await page.goto(importedPath.replace(':', '%3A'));
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await expect(editor).toHaveValue(longNote);
    await editor.press('ControlOrMeta+a');
    await editor.press('Backspace');
    await expect(editor).toHaveValue('');
    await page.getByRole('heading', { name: 'long-note', exact: true }).click();
    await expect(editor).toBeVisible();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect((await (await request.get(pageUrl(importedPath))).json()).content).toBe('');
    await page.reload();
    await expect(page.locator('#staticContentViewer')).toBeEmpty();
});

test('a signed-in non-owner cannot edit or list pages', async ({ page, request }) => {
    await page.goto('/flat');
    const idToken = await signIn(page, 'other@example.test');
    expect(idToken).toBeTruthy();
    const denied = await request.put(pageUrl('/flat') + '&auth=' + encodeURIComponent(idToken), {
        data: { path: '/flat', content: 'Denied', updatedAt: 1 }
    });
    expect(denied.status()).toBe(401);
    await expect(page.locator('.edit-control')).toBeDisabled();
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
    await page.goto('/x/pages');
    await expect(page.getByText('Sign in to view this index.')).toBeVisible();
});

test('owner editing, autocomplete, indexes and persistent auth', async ({ page, context }) => {
    await page.goto('/jobs');
    await signIn(page, OWNER_EMAIL);
    await edit(page, 'Updated parent #jobs uses $job');
    await page.goto('/jobs/ross');
    await expect(page.getByText('Child #jobs')).toBeVisible();
    await edit(page, 'Updated child #hiring');
    await page.goto('/jobs/sam');
    await expect(page.getByText('Sibling', { exact: true })).toBeVisible();
    await page.goto('/jobs');
    await expect(page.getByText('Updated parent', { exact: false }).first()).toBeVisible();
    await page.goto('/');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await editor.fill('/');
    await expect(page.getByRole('button', { name: 'jobs/ross', exact: true })).toBeVisible();
    await editor.fill('/jo');
    await expect(page.getByRole('button', { name: 'jobs/ross', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'jobs/ross', exact: true }).click();
    await expect(editor).toHaveValue('/jobs/ross');
    await editor.fill('$');
    await expect(page.getByRole('button', { name: 'job', exact: true })).toHaveCount(0);
    await editor.fill('$n');
    const suggestions = page.getByRole('group', { name: 'Page and variable suggestions' });
    await expect(suggestions.getByRole('button')).toHaveText(['n', 'name', 'named']);
    await suggestions.getByRole('button', { name: 'named', exact: true }).click();
    await expect(editor).toHaveValue('$named');
    await editor.fill('$j');
    await expect(page.getByRole('button', { name: 'job', exact: true })).toBeVisible();
    await editor.press('Enter');
    await expect(editor).toHaveValue('$job');
    await editor.fill('[Jobs](/jobs)');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Jobs', exact: true })).toBeVisible();
    await page.goto('/links');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await editor.fill('/pa');
    await expect(page.getByRole('button', { name: 'links/page', exact: true })).toBeVisible();
    await editor.press('Enter');
    await expect(editor).toHaveValue('/links/page');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByRole('link', { name: 'page', exact: true })).toHaveAttribute('href', '/links/page');

    const reopened = await context.newPage();
    await reopened.goto('/x/pages');
    await expect(reopened.getByRole('link', { name: '/jobs/ross' })).toBeVisible();
    const noteSize = await page.locator('#staticContentViewer').evaluate(node => getComputedStyle(node).fontSize);
    await expect(reopened.getByRole('link', { name: '/jobs/ross' })).toHaveCSS('font-size', noteSize);
    await reopened.goto('/x/variables');
    await expect(reopened.getByRole('link', { name: '$job' })).toHaveAttribute('href', '/job');
    await expect(reopened.getByRole('link', { name: '$job' })).toHaveCSS('font-size', noteSize);
    await reopened.goto('/x/hashtags');
    await expect(reopened.getByRole('link', { name: '#hiring' })).toBeVisible();
    await expect(reopened.getByRole('link', { name: '#hiring' })).toHaveCSS('font-size', noteSize);
    await reopened.getByRole('button', { name: 'More options' }).click();
    await expect(reopened.locator('#bottomBar').getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(reopened.locator('.edit-control')).toBeDisabled();
    await expect(reopened.getByRole('status')).toHaveCount(0);
    await expect(reopened.locator('.edit-control')).toHaveCSS('visibility', 'hidden');
    expect(await reopened.locator('.edit-control').evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThan(0);
    await reopened.getByRole('button', { name: 'Sign out' }).click();
    await expect(reopened.getByText('Sign in to view this index.')).toBeVisible();
});

test('Dot authorizes once, saves one page directly, and loses write access when disconnected', async ({ page, request, baseURL }) => {
    async function mcp(method, params, token) {
        const response = await request.post('/x/mcp', {
            headers: {
                Accept: 'application/json, text/event-stream',
                ...(token ? { Authorization: 'Bearer ' + token } : {})
            },
            data: { jsonrpc: '2.0', id: 1, method, params }
        });
        expect(response.ok()).toBeTruthy();
        return (await response.json()).result;
    }
    const tools = await mcp('tools/list', {});
    expect(tools.tools.map(tool => tool.name)).toEqual(['read_page', 'update_page']);
    const resource = baseURL + '/x/mcp';
    const update = (content, token) => mcp('tools/call', { name: 'update_page', arguments: { path: '/jobs', content } }, token);
    const read = () => mcp('tools/call', { name: 'read_page', arguments: { path: '/jobs' } });
    const anonymous = await update('Denied before authorization');
    expect(anonymous.isError).toBe(true);
    expect(anonymous._meta['mcp/www_authenticate'][0]).toContain('/.well-known/oauth-protected-resource/x/mcp');
    const baseline = await read();
    expect(baseline.structuredContent).toEqual(JSON.parse(baseline.content[0].text));
    expect(baseline.structuredContent).toMatchObject({ path: '/jobs', exists: true });
    expect(baseline.structuredContent.content).not.toBe('Denied before authorization');

    const discovery = await request.get('/.well-known/oauth-authorization-server');
    expect(discovery.status()).toBe(200);
    const metadata = await discovery.json();
    expect(metadata.issuer).toBe(baseURL);
    expect(metadata.code_challenge_methods_supported).toContain('S256');
    const useChatGptMetadata = process.env.QKRS_TEST_CIMD === '1';
    let client_id;
    let callback;
    if (useChatGptMetadata) {
        client_id = 'https://chatgpt.com/oauth/client.json';
        callback = 'https://chatgpt.com/connector_platform_oauth_redirect';
        expect(metadata.token_endpoint_auth_methods_supported).toContain('private_key_jwt');
        // The test uses the real public client metadata and captures the emulator callback locally.
        await page.route(callback + '?*', route => route.fulfill({ body: 'Local OAuth callback' }));
    } else {
        callback = baseURL + '/test-oauth-callback';
        const register = await request.post(metadata.registration_endpoint, {
            data: { client_name: 'Dot fixture', redirect_uris: [callback], token_endpoint_auth_method: 'none',
                grant_types: ['authorization_code', 'refresh_token'] }
        });
        expect(register.status()).toBe(201);
        ({ client_id } = await register.json());
    }
    const verifier = randomBytes(32).toString('base64url');
    const authorization = new URL(metadata.authorization_endpoint);
    authorization.search = new URLSearchParams({
        client_id, redirect_uri: callback, response_type: 'code', state: 'test-state', scope: 'notes:write',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', resource
    }).toString();
    await page.goto('/x/connections');
    await signIn(page, OWNER_EMAIL);
    await page.goto(authorization.href);
    await page.getByRole('button', { name: 'Connect Dot' }).click();
    await page.waitForURL(callback + '?*');
    const callbackUrl = new URL(page.url());
    expect(callbackUrl.searchParams.get('state')).toBe('test-state');
    expect(callbackUrl.searchParams.get('iss')).toBe(baseURL);
    const code = callbackUrl.searchParams.get('code');
    const exchange = await request.post(metadata.token_endpoint, {
        form: { client_id, redirect_uri: callback, grant_type: 'authorization_code', code, code_verifier: verifier, resource }
    });
    expect(exchange.status()).toBe(200);
    const grant = await exchange.json();
    expect(grant.access_token).toBeTruthy();
    expect(grant.refresh_token).toBeTruthy();
    const multi = await mcp('tools/call', { name: 'update_page',
        arguments: { path: ['/jobs', '/jobs/ross'], content: 'Denied bulk edit' } }, grant.access_token);
    expect(multi.isError).toBe(true);
    const saved = await update('First direct Dot edit', grant.access_token);
    expect(saved.structuredContent).toEqual({ path: '/jobs', content: 'First direct Dot edit', saved: true });
    expect(JSON.parse(saved.content[0].text)).toEqual(saved.structuredContent);
    expect(JSON.parse((await read()).content[0].text).content).toBe('First direct Dot edit');
    const child = await mcp('tools/call', { name: 'read_page', arguments: { path: '/jobs/ross' } });
    expect(JSON.parse(child.content[0].text).content).not.toBe('First direct Dot edit');

    const refresh = await request.post(metadata.token_endpoint, {
        form: { client_id, grant_type: 'refresh_token', refresh_token: grant.refresh_token, resource }
    });
    expect(refresh.status()).toBe(200);
    const renewed = await refresh.json();
    const savedAgain = await update('Second direct Dot edit', renewed.access_token);
    expect(JSON.parse(savedAgain.content[0].text).saved).toBe(true);
    await page.goto('/x/connections');
    await page.getByRole('button', { name: 'Disconnect Dot' }).click();
    await expect(page.getByText(/Dot is disconnected/)).toBeVisible();
    const denied = await update('Denied after revocation', renewed.access_token);
    expect(denied.isError).toBe(true);
    expect(denied._meta['mcp/www_authenticate'][0]).toContain('error="invalid_token"');
    expect(JSON.parse((await read()).content[0].text).content).toBe('Second direct Dot edit');
});

test('long notes have one scroll surface in View and Edit at desktop and mobile widths', async ({ page }) => {
    await page.goto('/long');
    await signIn(page, OWNER_EMAIL);
    async function checkScroll() {
        const metrics = await page.evaluate(() => {
            const root = document.scrollingElement;
            const surfaces = [...document.querySelectorAll('body, main, textarea, #staticContentViewer')]
                .filter(node => /auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight);
            window.scrollTo(0, root.scrollHeight);
            const reachesEnd = root.scrollTop > 0 && root.scrollHeight - root.scrollTop - root.clientHeight < 2;
            window.scrollTo(0, 0);
            return { nested: surfaces.length, reachesEnd, reachesStart: root.scrollTop === 0 };
        });
        expect(metrics).toEqual({ nested: 0, reachesEnd: true, reachesStart: true });
    }
    for (const width of [1280, 375]) {
        await page.setViewportSize({ width, height: 700 });
        await expect(page.getByText('Note line 130', { exact: false })).toHaveCount(1);
        await checkScroll();
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(longNote);
        await checkScroll();
        await page.getByRole('button', { name: 'View', exact: true }).click();
    }
});

test('the reading column has equal side margins and a left-aligned breadcrumb and note', async ({ page }) => {
    await page.goto('/long');
    await expect(page.getByText('Note line 130', { exact: false })).toHaveCount(1);
    for (const width of [1366, 390]) {
        await page.setViewportSize({ width, height: 768 });
        const metrics = await page.evaluate(() => {
            const wrapper = document.querySelector('#editorWrapper').getBoundingClientRect();
            const crumb = document.querySelector('.breadcrumbs a').getBoundingClientRect();
            const note = document.querySelector('#staticContentViewer');
            const noteStyle = getComputedStyle(note);
            return {
                left: wrapper.left,
                available: document.body.clientWidth,
                right: document.body.clientWidth - wrapper.right,
                width: wrapper.width,
                offset: crumb.left - note.getBoundingClientRect().left - parseFloat(noteStyle.paddingLeft),
                align: noteStyle.textAlign
            };
        });
        expect(metrics.left).toBeCloseTo(metrics.right, 0);
        expect(metrics.width).toBe(Math.min(metrics.available * 0.9, 900));
        expect(metrics.offset).toBe(0);
        expect(metrics.align).toBe('left');
    }
});

test('external Markdown links navigate in the current tab', async ({ page, context }) => {
    await context.route('https://example.com/', route => route.fulfill({ body: 'external destination' }));
    await page.goto('/same-tab');
    const external = page.getByRole('link', { name: 'Example site', exact: true });
    await external.click();
    await expect(page).toHaveURL('https://example.com/');
    expect(context.pages()).toHaveLength(1);
});

test('the owner can still edit the original HTML using the Edit shortcut', async ({ page }) => {
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    await page.goto('/html');
    await expect(page.frameLocator('iframe').getByRole('heading', { name: 'HTML note' })).toBeVisible();
    await expect(async () => {
        await page.keyboard.press('e');
        await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(fullHtml, { timeout: 250 });
    }).toPass({ timeout: 5000 });
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.locator('#htmlTools')).toBeHidden();
    await page.frameLocator('iframe').getByRole('heading', { name: 'HTML note' }).click();
    await page.keyboard.press('e');
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(fullHtml);
});

test('the homepage keeps heading-free link lists as editable Markdown', async ({ page, request, context }) => {
    const source = [
        '[NathanPuls.com](https://nathanpuls.com/)',
        '[Jobs Podcast](https://nathanpuls.com/jobs)',
        '[FullPsych](https://fullpsych.com/)',
        '[Built.at](https://built.at/)'
    ].join('\n\n');
    const setHome = content => request.put(pageUrl('/'), {
        headers, data: { path: '/', content, updatedAt: Date.now() }
    });
    expect((await setHome(source)).ok()).toBeTruthy();
    await page.setViewportSize({ width: 375, height: 710 });
    await page.goto('/');
    const cards = page.locator('#staticContentViewer').getByRole('link');
    await expect(cards).toHaveCount(4);
    expect(await cards.evaluateAll(nodes => nodes.map(a => a.getAttribute('href')))).toEqual([
        'https://nathanpuls.com/', 'https://nathanpuls.com/jobs', 'https://fullpsych.com/', 'https://built.at/'
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.body.clientWidth)).toBe(0);
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await context.route('https://nathanpuls.com/jobs', route => route.fulfill({ body: 'Jobs Podcast' }));
    await cards.nth(1).click();
    await expect(page).toHaveURL('https://nathanpuls.com/jobs');
    expect(context.pages()).toHaveLength(1);
    expect((await setHome('A normal note.\n\n' + source)).ok()).toBeTruthy();
    await page.goto('/');
    await expect(page.getByText('A normal note.')).toBeVisible();
    await expect(page.locator('.link-tree')).toHaveCount(0);
});

test('responsive editor restores scroll after Back and Forward', async ({ page }) => {
    for (const width of [390, 1366]) {
        await page.setViewportSize({ width, height: 740 });
        await page.goto('/long-navigation');
        const link = page.getByRole('link', { name: 'Open another note' });
        await link.evaluate(element => element.scrollIntoView({ block: 'center' }));
        const leftAt = await page.evaluate(() => scrollY);
        expect(leftAt).toBeGreaterThan(500);
        await link.click();
        await expect(page).toHaveURL('/flat');
        await page.goBack();
        await expect(page.getByText('Note line 130', { exact: false })).toBeVisible();
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(leftAt);
        await page.goForward();
        await expect(page).toHaveURL('/flat');
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    }
});

test('history restores both positions after delayed variable content expands', async ({ page }) => {
    const delayed = new Set();
    let releaseInitial;
    const initialExpansion = new Promise(resolve => { releaseInitial = resolve; });
    let holdInitial = true;
    await page.routeWebSocket(/127\.0\.0\.1:9000/, socket => {
        const upstream = socket.connectToServer();
        // Keep the listen acknowledgement behind its delayed data frame.
        let queue = Promise.resolve();
        upstream.onMessage(message => {
            queue = queue.then(async () => {
                const match = String(message).match(/(First|Second) expansion row 130/);
                if (match?.[1] === 'First' && holdInitial) {
                    await initialExpansion;
                } else if (match && delayed.has(match[1])) {
                    await new Promise(resolve => setTimeout(resolve, 650));
                }
                socket.send(message);
            });
        });
    });

    await page.goto('/first-history');
    const expansion = page.locator('.note-variable[data-variable="firstexpansion"]');
    await expect(expansion).toHaveAttribute('data-note-loading', '');
    await expect(expansion).toHaveCSS('visibility', 'hidden');
    await expect(page.locator('html')).toHaveCSS('scrollbar-gutter', 'stable');
    const heading = page.getByRole('navigation', { name: 'Breadcrumbs' });
    const leftBefore = await heading.evaluate(node => node.getBoundingClientRect().left);
    holdInitial = false;
    releaseInitial();
    await expect(page.getByText('First expansion row 130', { exact: false })).toBeVisible();
    const leftAfter = await heading.evaluate(node => node.getBoundingClientRect().left);
    expect(Math.abs(leftAfter - leftBefore)).toBeLessThan(1);
    const link = page.getByRole('link', { name: 'Open second history note' });
    await link.evaluate(element => element.scrollIntoView({ block: 'center' }));
    const firstPosition = await page.evaluate(() => scrollY);
    expect(firstPosition).toBeGreaterThan(1000);
    await link.click();
    await expect(page.getByText('Second expansion row 130', { exact: false })).toBeVisible();
    await page.evaluate(() => scrollTo(0, 1050));
    const secondPosition = await page.evaluate(() => scrollY);
    expect(secondPosition).toBeGreaterThan(0);

    delayed.add('First');
    await page.goBack();
    await expect(page.getByText('First expansion row 130', { exact: false })).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(firstPosition);
    delayed.add('Second');
    await page.goForward();
    await expect(page.getByText('Second expansion row 130', { exact: false })).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(secondPosition);
});

test('empty and missing variables disappear in View, and appear when filled', async ({ page, request }) => {
    const path = '/blank-variables-fixture';
    const source = 'Before $blank-live:100 after.\n\n$unset-variable-fixture';
    expect((await request.put(pageUrl(path), {headers, data:{path, content:source, updatedAt:1}})).ok()).toBeTruthy();
    const fill = content => request.put(pageUrl('/blank-live'), {headers, data:{path:'/blank-live', content, updatedAt:1}});
    expect((await fill(' \n\t')).ok()).toBeTruthy();
    await page.goto(path);
    const view = page.locator('#staticContentViewer');
    const missing = view.locator('[data-variable="unset-variable-fixture"]');
    const variable = view.locator('[data-variable="blank-live"]');
    await expect(variable).toHaveAttribute('hidden', '');
    await expect(missing).toHaveAttribute('hidden', '');
    await expect(view).toHaveText('Before after.');
    expect((await fill('Filled in')).ok()).toBeTruthy();
    await expect(variable).toBeVisible();
    await expect(view).toHaveText('Before Filled in after.');
    expect((await fill('')).ok()).toBeTruthy();
    await expect(variable).toBeHidden();
    await expect(view).toHaveText('Before after.');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
});

test('a tooltip link previews on hover, navigates on click, and dismisses outside', async ({ page, request }) => {
    expect((await request.put(dbUrl('notes/popover-demo'), { headers,
        data: { content: 'Heading\n\n$$popover-source\n\nOutside text' } })).ok()).toBeTruthy();
    expect((await request.put(dbUrl('notes/popover-source'), { headers,
        data: { content: '- [Example domain](https://example.com/)\n- Another domain' } })).ok()).toBeTruthy();
    await page.goto('/popover-demo');
    await signIn(page, OWNER_EMAIL);
    const toggle = page.getByRole('link', { name: 'Popover source', exact: true });
    const preview = page.getByRole('region', { name: 'Popover source' });
    const outside = page.getByText('Outside text', { exact: true });
    await expect(toggle).toBeVisible();
    await expect(preview).toHaveCount(0);
    const before = await outside.boundingBox();
    await expect(toggle).toHaveText('Popover source');
    await expect(toggle).toHaveCSS('text-decoration-style', 'dotted');
    await toggle.hover();
    await expect(preview.getByRole('link', { name: 'Example domain' })).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page).toHaveURL('/popover-demo');
    expect((await outside.boundingBox()).y).toBe(before.y);
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.hover();
    await toggle.click();
    await expect(page).toHaveURL('/popover-source');
    await page.goBack();
    await expect(page).toHaveURL('/popover-demo');
    await outside.hover();
    await toggle.hover();
    await expect(preview.getByText('Another domain')).toBeVisible();
    await page.locator('#editorWrapper h1').click();
    await expect(preview).toHaveCount(0);
    const source = page.getByRole('textbox', { name: 'Page source' });
    await expect(source).toHaveCount(0);
    await toggle.hover();
    await expect(preview.getByRole('link', { name: 'Open Popover source page' })).toHaveCount(0);
    const body = preview.locator('.variable-popover-body');
    await expect(body).toBeVisible();
    expect((await body.boundingBox()).y).toBe((await preview.boundingBox()).y);
    await toggle.click();
    await expect(page).toHaveURL('/popover-source');
    await expect(page.getByText('Another domain')).toBeVisible();

    await page.goto('/popover-demo');
    await expect(toggle).toBeVisible();
    await toggle.hover();
    await expect(preview).toBeVisible();
    const editButton = page.getByRole('button', { name: 'Edit', exact: true });
    await editButton.click();
    await expect(preview).toHaveCount(0);
    await expect(source).toHaveCount(0);
    await editButton.click();
    await expect(source).toBeVisible();
});

test('a hover preview stays open across the gap but closes when the pointer leaves', async ({ page, request }) => {
    expect((await request.put(dbUrl('notes/leave-demo'), { headers,
        data: { content: '# Outside heading\n\n$$hover-demo' } })).ok()).toBeTruthy();
    expect((await request.put(dbUrl('notes/hover-demo'), { headers,
        data: { content: 'A preview with enough width to check the arrow.' } })).ok()).toBeTruthy();
    await page.goto('/leave-demo');
    const trigger = page.getByRole('link', { name: 'Hover demo', exact: true });
    const preview = page.getByRole('region', { name: 'Hover demo' });
    const outside = page.getByRole('heading', { name: 'Outside heading' });
    await trigger.hover();
    await expect(preview).toBeVisible();
    const grip = await trigger.boundingBox();
    const panel = await preview.boundingBox();
    await page.mouse.move((grip.x + grip.width + panel.x) / 2, grip.y + grip.height / 2);
    await preview.hover();
    await expect(preview).toBeVisible();
    await outside.hover();
    await expect(preview).toHaveCount(0);
    await trigger.hover();
    await expect(preview).toBeVisible();
    await outside.hover();
    await expect(preview).toHaveCount(0);
    await trigger.press('Enter');
    await expect(page).toHaveURL('/hover-demo');
});

test('a double-dollar width sizes only that preview image', async ({ page, request }) => {
    const records = {
        'preview-width-test': '$$preview-logo:100 and $$preview-logo',
        'preview-logo': 'http://127.0.0.1:5173/preview-logo.svg'
    };
    for (const [path, content] of Object.entries(records)) {
        expect((await request.put(dbUrl('notes/' + path), { headers, data: { content } })).ok()).toBeTruthy();
    }
    await page.route('**/preview-logo.svg', route => route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200"/></svg>'
    }));
    await page.goto('/preview-width-test');
    const triggers = page.getByRole('link', { name: 'Preview logo', exact: true });
    await expect(triggers).toHaveCount(2);
    await expect(page.locator('#staticContentViewer')).not.toContainText(':100');
    await triggers.first().hover();
    const image = page.locator('.variable-popover:popover-open img');
    await expect(image).toBeVisible();
    expect(await image.boundingBox()).toMatchObject({ width: 100, height: 50 });
    await page.mouse.move(0, 0);
    await expect(image).toHaveCount(0);
    await triggers.last().hover();
    await expect(image).toBeVisible();
    expect((await image.boundingBox()).width).toBeGreaterThan(100);
});

test('a comic preview shows the entire image without a scrollbar', async ({ page, request }) => {
    expect((await request.put(dbUrl('notes/comic-demo'), { headers,
        data: { content: '# Comic previews\n\n$$bad-rudolph-test' } })).ok()).toBeTruthy();
    expect((await request.put(dbUrl('notes/bad-rudolph-test'), { headers,
        data: { content: 'http://127.0.0.1:5173/tall-comic.png' } })).ok()).toBeTruthy();
    let imageGate;
    await page.route('**/tall-comic.png', async route => {
        await imageGate;
        await route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><rect width="1024" height="1536" fill="pink"/></svg>'
        });
    });
    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 580 }]) {
        let releaseImage;
        imageGate = new Promise(resolve => { releaseImage = resolve; });
        await page.setViewportSize(viewport);
        await page.goto('/comic-demo');
        await page.getByRole('link', { name: 'Bad rudolph test', exact: true }).hover();
        await expect(page.locator('.variable-popover:popover-open img')).toHaveCount(1);
        await expect(page.locator('.variable-popover:popover-open')).toBeHidden();
        releaseImage();
        const preview = page.getByRole('region', { name: 'Bad rudolph test' });
        const image = preview.getByRole('img');
        await expect(image).toBeVisible();
        await expect.poll(() => image.evaluate(img => img.naturalHeight)).toBe(1536);
        const metrics = await image.evaluate(img => {
            const body = img.parentElement;
            const panel = body.parentElement.getBoundingClientRect();
            const bounds = img.getBoundingClientRect();
            return {
                verticalOverflow: body.scrollHeight - body.clientHeight,
                horizontalOverflow: body.scrollWidth - body.clientWidth,
                panelBottom: panel.bottom,
                imageHeight: bounds.height
            };
        });
        expect(metrics.verticalOverflow).toBeLessThanOrEqual(1);
        expect(metrics.horizontalOverflow).toBeLessThanOrEqual(1);
        expect(metrics.panelBottom).toBeLessThan(viewport.height);
        expect(metrics.imageHeight).toBeGreaterThan(250);
        const panelPosition = await preview.boundingBox();
        expect(panelPosition.x + panelPosition.width).toBeLessThan(viewport.width);
        expect((await image.boundingBox()).y - panelPosition.y).toBeCloseTo(8);
    }
});

test('touch opens tooltip links directly with one tap', async ({ browser, request }) => {
    expect((await request.put(dbUrl('notes/touch-preview'), { headers,
        data: { content: '$$flat' } })).ok()).toBeTruthy();
    const page = await browser.newPage({ hasTouch: true, baseURL: 'http://127.0.0.1:5173' });
    try {
        await page.goto('/touch-preview');
        const trigger = page.getByRole('link', { name: 'Flat', exact: true });
        const preview = page.getByRole('region', { name: 'Flat', exact: true });
        await trigger.tap();
        await expect(page).toHaveURL('/flat');
        await expect(preview).toHaveCount(0);
    } finally {
        await page.close();
    }
});

test('the invisible gutter still moves a line without showing action icons', async ({ page }) => {
    await page.goto('/arrow-test');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name:'Edit', exact:true }).click();
    const editor = page.getByRole('textbox', { name:'Page source' });
    await editor.fill('First line\nSecond line\nThird line');
    const gutter = page.locator('.edit-gutter');
    const box = await gutter.boundingBox();
    const height = await editor.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    const x = box.x + box.width - 5, y = box.y + 10;
    await page.mouse.move(x,y);
    await expect(gutter).toHaveCSS('cursor','grab');
    await expect(page.locator('.edit-delete-line,.edit-grip,.variable-shortcut')).toHaveCount(0);
    await page.mouse.down();
    await page.mouse.move(x,y + 2 * height,{steps:6});
    await expect(page.locator('.drop-line')).toBeVisible();
    await page.mouse.up();
    await expect(editor).toHaveValue('Second line\nThird line\nFirst line');
});

test('Delete beside a line removes that line, while text keeps normal editing keys', async ({page}) => {
    await page.goto('/gutter-delete');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button',{name:'Edit',exact:true}).click();
    const editor = page.getByRole('textbox',{name:'Page source'});
    const source = 'First line\n\nMiddle line\nLast line';
    await editor.fill(source);
    const gutter = await page.locator('.edit-gutter').boundingBox();
    const height = await editor.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    const x = gutter.x + gutter.width / 2, firstY = gutter.y + 10;
    await page.mouse.move(x, firstY + height);
    await editor.press('Backspace');
    await expect(editor).toHaveValue(source);
    await page.mouse.move(x, firstY + 2 * height);
    await editor.press('Backspace');
    await expect(editor).toHaveValue('First line\n\nLast line');
    await editor.press('Meta+z');
    await expect(editor).toHaveValue(source);
    await page.mouse.move(x, firstY + 3 * height);
    await editor.press('Delete');
    await expect(editor).toHaveValue('First line\n\nMiddle line');
    const field = await editor.boundingBox();
    await page.mouse.move(field.x + 90, firstY);
    await editor.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    await editor.press('Backspace');
    await expect(editor).toHaveValue('First line\n\nMiddle lin');
});

test('touch needs a long press in the gutter before it can move a line', async ({ browser, browserName }) => {
    test.skip(browserName !== 'chromium', 'Native touch injection uses Chromium CDP');
    const context = await browser.newContext({ hasTouch:true, isMobile:true, viewport:{width:390,height:800}, baseURL:'http://127.0.0.1:5173' });
    try {
        const page = await context.newPage();
        await page.goto('/arrow-test');
        await signIn(page, OWNER_EMAIL);
        await page.getByRole('button',{name:'Edit',exact:true}).tap();
        const editor = page.getByRole('textbox',{name:'Page source'});
        const source = 'First line\nSecond line\nThird line';
        await editor.fill(source);
        const box = await page.locator('.edit-gutter').boundingBox();
        const height = await editor.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
        expect(box.width).toBeGreaterThan(35);
        const y = box.y + 10;
        const client = await context.newCDPSession(page);
        const touch = (type, x, at = null) => client.send('Input.dispatchTouchEvent',{
            type, touchPoints: at === null ? [] : [{x,y:at}]
        });
        const mid = box.x + box.width / 2;
        await touch('touchStart',mid,y);
        await touch('touchMove',mid,y + 2 * height);
        await touch('touchEnd');
        await expect(editor).toHaveValue(source);
        for (const offset of [.16, .32, .5, .68, .84]) {
            await editor.fill(source);
            const x = box.x + box.width * offset;
            await touch('touchStart',x,y);
            await touch('touchMove',x + 2,y + 6);
            await expect(page.locator('.moving-line')).toBeVisible();
            await touch('touchMove',mid,y + 2 * height);
            await expect(page.locator('.drop-line')).toBeVisible();
            await touch('touchEnd');
            await expect(editor).toHaveValue('Second line\nThird line\nFirst line');
        }
    } finally {
        await context.close();
    }
});

test('slash offers new root and child paths before either exists', async ({ page }) => {
    await page.goto('/ideas');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    const menu = page.getByRole('group', { name: 'Page and variable suggestions' });
    await editor.fill('/');
    await expect(menu.getByRole('button', { name: 'New root page…', exact: true })).toBeVisible();
    await menu.getByRole('button', { name: 'New child of /ideas…', exact: true }).click();
    await expect(editor).toHaveValue('/ideas/');
    await editor.fill('/brand-new-draft');
    await expect(menu.getByRole('button', { name: 'New root page /brand-new-draft', exact: true })).toBeVisible();
    await menu.getByRole('button', { name: 'New child page /ideas/brand-new-draft', exact: true }).click();
    await expect(editor).toHaveValue('/ideas/brand-new-draft');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByRole('link', { name: 'brand-new-draft', exact: true })).toHaveAttribute('href', '/ideas/brand-new-draft');
});

test('page autocomplete on /a inserts an absolute link to a top-level match', async ({ page }) => {
    await page.goto('/a');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    const menu = page.getByRole('group', { name: 'Page and variable suggestions' });
    await editor.fill('/a');
    await expect(menu.getByRole('button', { name: 'a/arnp', exact: true })).toBeVisible();
    await menu.getByRole('button', { name: 'arnp', exact: true }).click();
    await expect(editor).toHaveValue('/arnp');
    await editor.press('End');
    await editor.press('Enter');
    await editor.pressSequentially('/ch');
    await menu.getByRole('button', { name: 'a/child', exact: true }).click();
    await expect(editor).toHaveValue('/arnp\n/a/child');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByRole('link', { name: 'child', exact: true })).toHaveAttribute('href', '/a/child');
    const arnp = page.getByRole('link', { name: 'arnp', exact: true });
    await expect(arnp).toHaveAttribute('href', '/arnp');
    await arnp.click();
    await expect(page).toHaveURL('/arnp');
    await expect(page.getByText('Top-level ARNP page', { exact: true })).toBeVisible();
});

test('responsive editor anchors both suggestions and keeps breadcrumbs aligned', async ({ page, request }) => {
    expect((await request.put(pageUrl('/'), { headers, data: {
        path: '/', content: '[Example](https://example.com/)\n\n[Another](https://example.org/)', updatedAt: Date.now()
    } })).ok()).toBeTruthy();
    for (const width of [1366, 390]) {
        await page.setViewportSize({ width, height: 740 });
        const breadcrumb = () => page.getByRole('navigation', { name: 'Breadcrumbs' })
            .getByRole('link', { name: 'Home', exact: true }).boundingBox();
        await page.goto('/');
        await expect(page.getByRole('link', { name: 'Example', exact: true })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Breadcrumbs' })).toHaveCount(0);
        await page.goto('/flat');
        const plainNote = await breadcrumb();
        for (const path of ['/html', '/long']) {
            await page.goto(path);
            if (path === '/html') await expect(page.locator('iframe[title="Standalone HTML page"]')).toBeVisible();
            const bounds = await breadcrumb();
            expect(bounds.x).toBeCloseTo(plainNote.x, 0);
            expect(bounds.y).toBeCloseTo(plainNote.y, 0);
        }
        await signIn(page, OWNER_EMAIL);
        await expect(page.getByRole('button', { name: 'More options' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        const textarea = page.getByRole('textbox', { name: 'Page source' });
        const prefix = longNote.split('\n').slice(0, 45).join('\n') + '\nA note with ';
        const tail = '\n' + longNote;
        const { lineHeight, startY, left } = await textarea.evaluate(element => ({
            lineHeight: parseFloat(getComputedStyle(element).lineHeight),
            startY: element.getBoundingClientRect().top + scrollY + 10,
            left: element.getBoundingClientRect().left + 10
        }));
        const lineY = startY + 45 * lineHeight;
        const menu = page.getByRole('group', { name: 'Page and variable suggestions' });
        for (const [token, label, replacement, screenY] of [
            ['/jobs/r', 'jobs/ross', '/jobs/ross', 320],
            ['$j', 'job', '$job', 479]
        ]) {
            await textarea.fill(prefix + token + tail);
            const selection = prefix.length + token.length;
            await textarea.evaluate((element, { selection, y, keyboard }) => {
                if (keyboard) Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: 510 });
                element.setSelectionRange(selection, selection);
                window.scrollTo(0, y);
                element.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
            }, { selection, y: lineY - screenY, keyboard: token.startsWith('$') });
            await expect(menu.getByRole('button', { name: label, exact: true })).toBeVisible();
            const box = await menu.boundingBox();
            expect(box.x).toBeGreaterThan(left + 10);
            expect(box.x + box.width).toBeLessThanOrEqual(width);
            if (screenY === 320) expect(box.y).toBeGreaterThan(screenY);
            else expect(box.y + box.height).toBeLessThan(screenY + 10);
            if (token.startsWith('/')) {
                const row = menu.getByRole('button', { name: label, exact: true });
                if (process.env.QKRS_TEST_IPHONE === '1') await row.tap();
                else await row.click();
            }
            else await textarea.press('Enter');
            await expect(textarea).toHaveValue(prefix + replacement + tail);
            expect(await textarea.evaluate(element => element.selectionStart)).toBe(prefix.length + replacement.length);
        }
        await textarea.fill(prefix + '$25' + tail);
        await expect(menu).toHaveCount(0);
    }
});

test('synced full HTML fills the page, blocks cell scripts, and preserves its editable marker', async ({ page, request }) => {
    expect((await request.put(dbUrl('notes/trigger-html-demo'), { headers, data: { content: '@hide-breadcrumbs\n@trigger-inbox' } })).ok()).toBeTruthy();
    const cell = '<!doctype html><h1>Sheet document</h1><script>document.body.dataset.cellRan = "yes"</script>';
    let release;
    const responseGate = new Promise(resolve => { release = resolve; });
    await page.route('**/x/trigger-inbox', async route => {
        await responseGate;
        await route.fulfill({ json: { content: cell } });
    });
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    const inboxRequest = page.waitForRequest('**/x/trigger-inbox');
    await page.goto('/trigger-html-demo');
    await inboxRequest;
    await expect(page.locator('.page-heading')).toHaveCount(0);
    await expect(page.locator('#bottomBar')).toBeHidden();
    release();
    const iframe = page.locator('iframe[title="Standalone HTML page"]');
    const frame = page.frameLocator('iframe[title="Standalone HTML page"]');
    await expect(frame.getByRole('heading', { name: 'Sheet document' })).toBeVisible();
    await expect(frame.locator('body')).not.toHaveAttribute('data-cell-ran', 'yes');
    await expect(page.locator('.page-heading')).toHaveCount(0);
    await expect(page.locator('#htmlTools')).toBeHidden();
    await expect.poll(async () => (await iframe.boundingBox()).height).toBe(page.viewportSize().height);
    await expect.poll(async () => (await iframe.boundingBox()).width).toBe(page.viewportSize().width);
    await expect(iframe).toHaveAttribute('srcdoc', /nonce=/);
    await frame.getByRole('heading', { name: 'Sheet document' }).click();
    await page.keyboard.press('e');
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue('@hide-breadcrumbs\n@trigger-inbox');
});

test('standalone HTML home keeps editing controls and opens links in the same tab', async ({ page, request, context }) => {
    const content = '<!doctype html><html><head><title>Home</title></head><body><h1>Home</h1><a target="_top" href="https://example.com/">Project</a></body></html>';
    expect((await request.put(pageUrl('/'), {
        headers, data: { path: '/', content, updatedAt: Date.now() }
    })).ok()).toBeTruthy();
    await page.setViewportSize({ width: 390, height: 720 });
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    await page.goto('/');
    const frame = page.frameLocator('iframe');
    await expect(frame.getByRole('heading', { name: 'Home' })).toBeVisible();
    await page.getByRole('button', { name: 'Edit page', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(content);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await context.route('https://example.com/', route => route.fulfill({ body: 'Project destination' }));
    await frame.getByRole('link', { name: 'Project', exact: true }).click();
    await expect(page).toHaveURL('https://example.com/');
    expect(context.pages()).toHaveLength(1);
});


test('the homepage social title remains qk.rs', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'qk.rs');
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', 'qk.rs');
    await expect(page).toHaveTitle('qk.rs');
});

test('inline backticks copy exactly their content and show a bottom-right toast', async ({page,context,request}) => {
    const path='/inline-code-copy';
    expect((await request.put(pageUrl(path),{headers,data:{path,content:'Copy `hello <world>` here.',updatedAt:1}})).ok()).toBeTruthy();
    await context.grantPermissions(['clipboard-read','clipboard-write']);
    await page.goto(path);
    const code=page.getByRole('button',{name:'hello <world>',exact:true});
    await expect(page.getByRole('button',{name:'Copy code',exact:true})).toHaveCount(0);
    await code.click();
    const toast=page.getByRole('status').filter({hasText:/^Copied$/});
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS('bottom','12px');
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('hello <world>');
    await expect(page.getByRole('textbox',{name:'Page source'})).toHaveCount(0);
    await page.evaluate(()=>navigator.clipboard.writeText('different'));
    await code.press('Enter');
    await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe('hello <world>');
});

test('toolbar notices share the bottom-right position and expire', async ({page}) => {
    await page.goto('/flat');
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', {
        value: () => Promise.reject(new Error('Test clipboard failure'))
    }));
    await page.clock.install();
    await page.getByRole('button',{name:'Copy content',exact:true}).click();
    const toast = page.locator('.notebook-toast').filter({hasText:'Copy failed'});
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS('right','12px');
    await expect(toast).toHaveCSS('bottom','12px');
    await page.clock.fastForward(6100);
    await expect(toast).toHaveCount(0);
});

test('owner can paste in View, undo, and still paste normally in fields', async ({ page, context, request }) => {
    await page.goto('/arnp');
    await expect(page.getByText('Top-level ARNP page', { exact: true })).toBeVisible();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const clipboard = value => page.evaluate(value => navigator.clipboard.writeText(value), value);
    const paste = () => page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
    await clipboard('Blocked paste from a visitor');
    await paste();
    await expect(page.getByText('Top-level ARNP page', { exact: true })).toBeVisible();

    await signIn(page, OWNER_EMAIL);
    const draft = '# Pasted heading\n\nThis is the replacement.';
    await clipboard(draft);
    await paste();
    await expect(page.getByRole('heading', { name: 'Pasted heading', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
    await expect.poll(async () => (await (await request.get(pageUrl('/arnp'))).json())?.content).toBe(draft);

    const notice = page.locator('.notebook-toast').filter({hasText:'Page replaced.'});
    await expect(notice).toHaveCSS('bottom','12px');
    await expect(notice).toHaveCSS('right','12px');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByText('Top-level ARNP page', { exact: true })).toBeVisible();
    await expect.poll(async () => (await (await request.get(pageUrl('/arnp'))).json())?.content).toBe('Top-level ARNP page');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await clipboard('ordinary clipboard text');
    await paste();
    await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveValue('ordinary clipboard text');
    await expect(page.getByText('Top-level ARNP page', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Close search' }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await editor.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    await clipboard('!'); await paste();
    await expect(editor).toHaveValue('Top-level ARNP page!');
});


test('Markdown task boxes are read-only to visitors and editable in owner View', async ({ page, request }) => {
    const content = '# Checklist\n\n- [ ] First pass\n- [x] **Second pass**\n\n```text\n- [ ] Not a task inside code\n```';
    const path = '/task-demo';
    expect((await request.put(pageUrl(path), { headers, data: { path, content, updatedAt: Date.now() } })).ok()).toBeTruthy();
    await page.goto(path);
    const boxes = page.getByRole('checkbox');
    await expect(boxes).toHaveCount(2);
    await expect(boxes.first()).toBeDisabled();
    await expect(boxes.nth(1)).toBeChecked();
    await expect(page.getByText('- [ ] Not a task inside code', { exact: true })).toBeVisible();
    await signIn(page, OWNER_EMAIL);
    await expect(boxes.first()).toBeEnabled();
    await boxes.first().click();
    await expect(boxes.first()).toBeChecked();
    await expect(page.locator('.task-done', { hasText: 'First pass' })).toHaveCSS('text-decoration-line', 'line-through');
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
    await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content).toBe(content.replace('[ ] First', '[x] First'));
    await boxes.nth(1).click();
    await expect(boxes.nth(1)).not.toBeChecked();
    await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content).toBe(content.replace('[ ] First', '[x] First').replace('[x] **Second', '[ ] **Second'));
    await page.locator('.task-label', { hasText: 'Second pass' }).click();
    await expect(boxes.nth(1)).toBeChecked();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
    await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content).toBe(content.replace('[ ] First', '[x] First'));
});

test('only edit mode supports hover drag and keyboard moves, selection and history', async ({ page }) => {
    await page.goto('/moves');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const field = page.locator('#editor');
    const grip = page.getByRole('button', {name:'Drag line'});
    const source = 'Prose\n- Parent\n  - [ ] Child\n- [x] Other';
    const wrapped = 'wide '.repeat(120);
    await field.fill(wrapped + '\nnext');
    await field.evaluate(el => el.setSelectionRange(333,333));
    await field.press('Alt+ArrowDown');
    await expect(field).toHaveValue('next\n' + wrapped);
    await field.fill(source);
    const select = (a, b = a) => field.evaluate((el,[a,b]) => el.setSelectionRange(a,b),[a,b]);
    await select(9);
    await field.press('Alt+ArrowDown');
    const moved = 'Prose\n- [x] Other\n- Parent\n  - [ ] Child';
    await expect(field).toHaveValue(moved);
    await field.press('Control+z');
    await expect(field).toHaveValue(source);
    await field.press('Control+Shift+z');
    await expect(field).toHaveValue(moved);
    await select(2,4);
    await field.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(grip).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect.poll(() => field.evaluate(el => [el.selectionStart,el.selectionEnd])).toEqual([2,4]);
    await field.press('Alt+ArrowDown');
    await expect(field).toHaveValue('Pre\n- os[x] Other\n- Parent\n  - [ ] Child');
    await field.fill(source);
    const box = await field.boundingBox();
    const height = await field.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    const y = box.y + 10 + height / 2;
    await page.mouse.move(box.x + 50, y);
    await expect(grip).toHaveCount(0);
    await page.mouse.move(box.x - 12, y + height);
    await grip.hover();
    await page.mouse.down();
    await page.mouse.move(box.x + 50, y + 3 * height, {steps: 5});
    await page.mouse.up();
    await expect(field).toHaveValue(moved);
    await field.press('Escape');
    await expect(page.locator('.task-checkbox')).toHaveCount(2);
    await expect(page.locator('.task-grip')).toHaveCount(0);
});

test('dragging left of the dots reorders plain domain lines', async ({ page }) => {
    await page.goto('/plain-domain-order');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    const grip = page.getByRole('button', { name: 'Drag line', exact: true });
    const source = 'nathanpuls.com\nbuilt.at\nqk.rs';
    await editor.fill(source);
    const box = await editor.boundingBox();
    const height = await editor.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    const y = box.y + 10 + height / 2;
    await page.mouse.move(box.x - 30, y + 2 * height);
    await expect(grip).toBeVisible();
    const handle = await grip.boundingBox();
    expect(handle.x - box.x).toBeCloseTo(-18, 0);
    expect(Math.abs(handle.y + handle.height / 2 - (y + 2 * height))).toBeLessThan(5);
    await page.mouse.move(box.x + 46, y + 2 * height);
    await expect(grip).toHaveCount(0);
    await page.mouse.move(box.x - 30, y + 2 * height);
    await expect(grip).toBeVisible();
    expect(box.x - 30).toBeLessThan(handle.x);
    await page.mouse.down();
    await page.mouse.move(box.x + 46, y + height, { steps: 4 });
    await page.mouse.up();
    await expect(editor).toHaveValue('nathanpuls.com\nqk.rs\nbuilt.at');
    await editor.press('Control+z');
    await expect(editor).toHaveValue(source);
    await editor.press('Escape');
    await expect(grip).toHaveCount(0);
});

test('owner can create a missing page from the empty search', async ({ page, request }) => {
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Page name' });
    const result = page.getByRole('navigation', { name: 'Search results' });
    const create = result.getByRole('button', { name: 'Create', exact: true });
    await input.fill('/x/cannot-be-a-note');
    await expect(result.getByRole('status')).toHaveText('No matches');
    await expect(create).toHaveCount(0);
    await input.fill('Fresh Search Note');
    await expect(create).toBeVisible();
    await expect(result).toHaveCSS('border-left-color', 'rgb(167, 167, 167)');
    await create.click();
    await expect(page).toHaveURL('/fresh-search-note');
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await expect(editor).toBeFocused();
    expect(await (await request.get(pageUrl('/fresh-search-note'))).json()).toBeNull();
    await editor.fill('Created from Search');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByText('Created from Search', { exact: true })).toBeVisible();
    await expect.poll(async () => (await (await request.get(pageUrl('/fresh-search-note'))).json())?.content)
        .toBe('Created from Search');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await input.fill('Other new note');
    await expect(create).toBeVisible();
    await input.press('Enter');
    await expect(page).toHaveURL('/other-new-note');
    await expect(editor).toBeFocused();
});

test('cleared notes stop showing in search and can be reopened with Create', async ({ page, request }) => {
    const path = '/cleared-search-example';
    expect((await request.put(dbUrl('notes/cleared-search-example'), {headers, data: {content: 'Old content'}})).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    const search = page.getByRole('button', { name: 'Search', exact: true });
    const input = page.getByRole('textbox', { name: 'Page name' });
    const result = page.getByRole('navigation', { name: 'Search results' });
    await search.click();
    await input.fill('cleared-search-example');
    await expect(result.getByRole('link', { name: 'cleared-search-example' })).toBeVisible();
    await page.getByRole('button', { name: 'Close search' }).click();
    await edit(page, ' \n\t');
    await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content).toBe(' \n\t');
    await page.goto('/flat');
    await search.click();
    await input.fill('cleared-search-example');
    const create = result.getByRole('button', { name: 'Create', exact: true });
    await expect(create).toBeVisible();
    await expect(result.getByRole('link')).toHaveCount(0);
    await create.click();
    await expect(page).toHaveURL(path);
    const source = page.getByRole('textbox', { name: 'Page source' });
    await expect(source).toBeFocused();
    await expect(source).toHaveValue(' \n\t');
});

test('live search and readable title', async ({ page }) => {
    await page.goto('/💡ideas');
    await expect(page).toHaveTitle('💡ideas');
    await expect(page.locator('h1')).toHaveText('💡ideas');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', {name:'Search',exact:true}).click();
    const search = page.getByLabel('Page name');
    await search.fill('lookupdemo');
    const results = page.getByRole('navigation', {name:'Search results'});
    await expect(results.getByRole('link')).toHaveCount(2);
    await search.fill('lookupdemo/leaf');
    await expect(results.getByRole('link')).toHaveCount(1);
    await results.getByRole('link').click();
    await expect(page).toHaveURL('/lookupdemo/leaf');
});

test('clipboard bitmap survives reload and direct URL splits prose at caret', async ({page,context,request}) => {
    await context.grantPermissions(['clipboard-read','clipboard-write']);
    await page.goto('/image-paste');
    const token = await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const field = page.locator('#editor');
    await field.fill('AB');
    await field.evaluate(el => el.setSelectionRange(1,1));
    await page.evaluate(async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 17;
        const blob = await new Promise(resolve => canvas.toBlob(resolve));
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
    });
    const paste = () => field.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
    await paste();
    await expect(field).toHaveValue(/^A\nhttp:.*\/x\/images\/[\w-]+\.png\nB$/);
    expect((await request.put(dbUrl('qkrsImages/' + randomBytes(18).toString('hex')), { data: JSON.stringify('iVBORw0KGgo') })).status()).toBe(401);
    const id = (await field.inputValue()).match(/([\w-]+)\.png/)[1];
    const upload = (key, data) => request.put(dbUrl('qkrsImages/' + key) + '&auth=' + token, { data: JSON.stringify(data) });
    expect((await upload(id, 'iVBORw0KGgo')).status()).toBe(401);
    expect((await upload(randomBytes(18).toString('hex'), 'invalid')).status()).toBe(401);
    expect((await request.get(dbUrl('qkrsImages'))).status()).toBe(401);
    await field.press('Escape');
    await expect(field).toHaveCount(0);
    await page.reload();
    const image = page.locator('.note-view img');
    await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBe(17);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await field.fill('AB');
    await field.evaluate(el => el.setSelectionRange(1,1));
    await page.evaluate(() => navigator.clipboard.writeText('https://example.test/a.jpg?w=2'));
    await paste();
    await expect(field).toHaveValue('A\nhttps://example.test/a.jpg?w=2\nB');
    await page.evaluate(() => navigator.clipboard.writeText('plain'));
    await paste();
    await expect(field).toHaveValue('A\nhttps://example.test/a.jpg?w=2\nplainB');
});

test('dropping a bitmap onto View appends it, stays in Quackers, and can undo', async ({ page, request }) => {
    const path = '/image-drop';
    expect((await request.put(pageUrl(path), { headers, data: { path, content: 'Keep this text', updatedAt: 1 } })).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    await expect(page.getByText('Keep this text')).toBeVisible();
    const handled = await page.evaluate(async () => {
        const data = new DataTransfer();
        const canvas = document.createElement('canvas');
        canvas.width = 23;
        const blob = await new Promise(resolve => canvas.toBlob(resolve));
        data.items.add(new File([blob], 'image.png', { type: 'image/png' }));
        const send = type => !document.querySelector('.note-view').dispatchEvent(
            new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
        return [send('dragover'), send('drop')];
    });
    expect(handled).toEqual([true, true]);
    await expect(page).toHaveURL(path);
    await expect(page.getByText('Keep this text')).toBeVisible();
    await expect(page.getByText('Image added.')).toBeVisible();
    const image = page.locator('.note-view img');
    await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBe(23);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(image).toHaveCount(0);
    await expect(page.getByText('Keep this text')).toBeVisible();
});

test('resizes a large photo and a PNG that would exceed storage limits', async ({ page, request }) => {
    const path = '/photo-resize-demo';
    expect((await request.put(pageUrl(path), { headers, data: { path, content: 'Photos', updatedAt: 1 } })).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    const result = await page.evaluate(async () => {
        const data = new DataTransfer();
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        const add = async (w, h, noisy, name) => {
            canvas.width = w;
            canvas.height = h;
            if (noisy) {
                const pixels = context.createImageData(w,h);
                let seed = 12543;
                for (let i = 0; i < pixels.data.length; i += 4) {
                    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
                    pixels.data[i] = seed; pixels.data[i+1] = seed >>> 8;
                    pixels.data[i+2] = seed >>> 16; pixels.data[i+3] = 255;
                }
                context.putImageData(pixels,0,0);
            } else {
                context.fillStyle = 'coral';
                context.fillRect(0,0,w,h);
            }
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .8));
            data.items.add(new File([blob], name, { type: 'image/jpeg' }));
        };
        await add(5000, 4000, false, '20mp.jpg');
        await add(2400, 2000, true, '4.8mp.jpg');
        return !document.querySelector('.note-view').dispatchEvent(
            new DragEvent('drop', { dataTransfer:data, bubbles:true, cancelable:true }));
    });
    expect(result).toBeTruthy();
    const images = page.locator('.note-view img');
    await expect(images).toHaveCount(2, { timeout: 20000 });
    await expect.poll(() => images.evaluateAll(el => el.every(img => img.naturalWidth > 0))).toBeTruthy();
    const dimensions = await images.evaluateAll(el => el.map(img => [img.naturalWidth, img.naturalHeight]));
    expect(dimensions[0][0] * dimensions[0][1]).toBeLessThanOrEqual(16_000_000);
    expect(dimensions[0][0] / dimensions[0][1]).toBeCloseTo(1.25);
    expect(dimensions[1][0]).toBeLessThan(2400);
    expect(dimensions[1][0] / dimensions[1][1]).toBeCloseTo(1.2);
});

test('empty and oversized audio drops have distinct explanations', async ({ page, request }) => {
    const path = '/audio-size-demo';
    expect((await request.put(pageUrl(path), { headers, data: { path, content: 'Keep the note', updatedAt: 1 } })).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    const drop = size => page.evaluate(size => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(size)], 'Audio.mp3', { type:'audio/mpeg' }));
        document.querySelector('.note-view').dispatchEvent(new DragEvent('drop', { dataTransfer:data, bubbles:true, cancelable:true }));
    }, size);
    await drop(0);
    await expect(page.getByRole('alert')).toContainText('didn’t contain the file data');
    await drop(21 * 1024 * 1024);
    await expect(page.getByRole('alert')).toContainText('21.0 MiB');
    await expect(page.getByText('Keep the note')).toBeVisible();
});

test('Gemini-style image drops render if reachable and keep the note intact if blocked', async ({ page, request }) => {
    const path = '/gemini-image-drop';
    expect((await request.put(pageUrl(path), { headers, data: { path, content: 'Keep this text', updatedAt: 1 } })).ok()).toBeTruthy();
    const good = 'https://lh3.googleusercontent.com/gg-dl/example_public=s1344-rw';
    const bad = 'https://lh3.googleusercontent.com/rd-gg-dl/example_auth=s1344-rw';
    await page.route(/^https:\/\/lh3\.googleusercontent\.com\/(?:rd-)?gg-dl\//, route =>
        route.request().url() === good
            ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="21" height="24"/>' })
            : route.fulfill({ status: 403 }));
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    const send = (type, value) => page.evaluate(([type, value]) => {
        const data = new DataTransfer();
        data.setData(type, value);
        return !document.querySelector('.note-view').dispatchEvent(
            new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    }, [type, value]);
    expect(await send('text/uri-list', bad)).toBe(true);
    await expect(page.getByRole('alert')).toContainText('Quackers couldn’t open that image link');
    await expect(page.getByText('Keep this text')).toBeVisible();
    await expect(page.locator('.note-view img')).toHaveCount(0);
    expect(await send('text/html', '<a href="' + good + '">Image</a>')).toBe(true);
    await expect(page.locator('.note-view img')).toHaveAttribute('src', good);
    await expect(page.locator('.note-view img')).not.toHaveAttribute('onerror');
    await expect(page).toHaveURL(path);
});

test('owner can drop a document and MP3; signed-out visitors can download both', async ({ page, browser, request }) => {
    const path = '/attachment-drop-demo';
    expect((await request.put(pageUrl(path), { headers, data: { path, content: 'Original note', updatedAt: 1 } })).ok()).toBeTruthy();
    const unauthorized = await request.post('/x/attachments', {
        headers: { 'content-type':'application/octet-stream', 'x-qkrs-filename':'bad.txt' }, data:'Unauthorized'
    });
    expect(unauthorized.status()).toBe(403);
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    await expect(page.getByText('Original note')).toBeVisible();
    await page.evaluate(() => {
        const data = new DataTransfer();
        data.items.add(new File(['Document bytes'], 'Notes.pdf', { type: 'application/pdf' }));
        data.items.add(new File(['MP3 bytes'], 'Song.mp3', { type: 'audio/mpeg' }));
        document.querySelector('.note-view').dispatchEvent(new DragEvent('drop', {
            dataTransfer: data, bubbles: true, cancelable: true
        }));
    });
    await expect(page.getByText('Added to page.')).toBeVisible();
    const visitor = await browser.newPage();
    try {
        await visitor.goto(new URL(path, page.url()).href);
        await expect(visitor.getByText('Original note')).toBeVisible();
        for (const [name, bytes] of [['Notes.pdf','Document bytes'],['Song.mp3','MP3 bytes']]) {
            const link = visitor.getByRole('link', {name});
            const href = await link.getAttribute('href');
            expect(href).toMatch(/^\/x\/attachments\/[a-f0-9-]{36}$/);
            await expect(link).toHaveAttribute('download', '');
            const file = await visitor.request.get(new URL(href, visitor.url()).href);
            expect(file.headers()['content-disposition']).toContain('attachment; filename="' + name);
            expect(await file.text()).toBe(bytes);
            const [download] = await Promise.all([visitor.waitForEvent('download'),link.click()]);
            expect(download.suggestedFilename()).toBe(name);
        }
    } finally { await visitor.close(); }
});

test('an existing MP3 attachment plays for a signed-out visitor and keeps Download', async ({ page, browser, request }) => {
    const path = '/existing-mp3';
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    // Valid silent MPEG-1 Layer III frames, 128 kbps, 44.1 kHz. The fixture
    // is generated in memory rather than using a recording.
    const result = await page.evaluate(async () => {
        const { uploadAttachment } = await import('/src/lib/firebase.js');
        const bytes = new Uint8Array(417 * 85);
        for (let i=0; i<bytes.length; i+=417) bytes.set([0xff,0xfb,0x90,0x64],i);
        return uploadAttachment(new File([bytes], 'Example.mp3', { type: 'audio/mpeg' }));
    });
    expect((await request.put(pageUrl(path), { headers, data: {
        path, content: 'Before\n[Example.mp3](' + result.path + ')\nAfter', updatedAt: 5
    } })).ok()).toBeTruthy();
    const visitor = await browser.newPage();
    try {
        await visitor.goto(new URL(path, page.url()).href);
        const download = visitor.getByRole('link', {name: 'Download Example.mp3'});
        await expect(download).toHaveAttribute('href', result.path);
        await visitor.getByRole('button', { name:'Play Example.mp3' }).click();
        await expect.poll(() => visitor.locator('.note-audio audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
        await expect(visitor.getByRole('button', {name:'Pause Example.mp3'})).toBeVisible();
        await expect(visitor.getByText('Before', {exact:true})).toBeVisible();
        await expect(visitor.getByText('After', {exact:true})).toBeVisible();
    } finally { await visitor.close(); }
});

test('mobile keyboard dismissal and blur both save and return to View', async ({ browser, request }) => {
    const path = '/mobile-focus-demo';
    expect((await request.put(pageUrl(path), {
        headers, data: { path, content: 'Original', updatedAt: Date.now() }
    })).ok()).toBeTruthy();
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 852 } });
    try {
        const page = await context.newPage();
        await page.goto(path);
        await signIn(page, OWNER_EMAIL);
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        const editor = page.getByRole('textbox', { name: 'Page source' });
        await expect(editor).toBeFocused();
        const flushed = await editor.evaluate(el => {
            const viewport = window.visualViewport;
            const startingHeight = viewport.height;
            Object.defineProperty(viewport, 'height', { configurable: true, value: startingHeight - 260 });
            viewport.dispatchEvent(new Event('resize'));
            const set = window.setTimeout;
            const clear = window.clearTimeout;
            let saveTimer;
            let cleared = false;
            window.setTimeout = (callback, delay, ...args) => {
                const id = set.call(window, callback, delay, ...args);
                if (delay === 250) saveTimer = id;
                return id;
            };
            window.clearTimeout = id => {
                if (saveTimer !== undefined && id === saveTimer) cleared = true;
                clear.call(window, id);
            };
            try {
                el.value = 'Saved when the keyboard went away';
                el.dispatchEvent(new Event('input', { bubbles: true }));
                Object.defineProperty(viewport, 'height', { configurable: true, value: startingHeight });
                viewport.dispatchEvent(new Event('resize'));
                return cleared;
            } finally {
                window.setTimeout = set;
                window.clearTimeout = clear;
                delete viewport.height;
            }
        });
        expect(flushed).toBeTruthy();
        await expect(editor).toHaveCount(0);
        await expect(page.getByText('Saved when the keyboard went away', { exact: true })).toBeVisible();
        await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content)
            .toBe('Saved when the keyboard went away');

        await page.getByRole('button', { name: 'Edit', exact: true }).tap();
        await expect(editor).toBeFocused();
        await editor.evaluate(el => {
            el.value = 'Saved when the editor lost focus';
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.blur();
        });
        await expect(editor).toHaveCount(0);
        await expect(page.getByText('Saved when the editor lost focus', { exact: true })).toBeVisible();
        await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content)
            .toBe('Saved when the editor lost focus');

        await page.getByRole('button', { name: 'Edit', exact: true }).tap();
        await page.getByRole('button', { name: 'View', exact: true }).tap();
        await expect(editor).toHaveCount(0);
    } finally {
        await context.close();
    }
});

test('page history groups typing, survives reload, previews without writing and branches', async ({ page }) => {
    await page.goto('/undo-roundtrip');
    await signIn(page, OWNER_EMAIL);
    const action = name => page.getByRole('button', { name, exact: true });
    const source = page.getByRole('textbox', { name: 'Page source' });
    await action('Edit').click();
    await source.pressSequentially('alpha');
    await source.press('Meta+z');
    await expect(source).toHaveValue('');
    await source.press('Meta+Shift+z');
    await expect(source).toHaveValue('alpha');
    await action('View').click();
    await expect(source).toHaveCount(0);
    await edit(page, 'beta');
    await page.reload();
    await expect(action('Edit')).toBeEnabled();
    await page.keyboard.press('Alt+Shift+KeyH');
    const dialog = page.getByRole('dialog', { name: 'Page history' });
    await expect(dialog.locator('pre')).toHaveText('alpha');
    await dialog.getByText('Close', { exact: true }).click();
    await expect(page.locator('#staticContentViewer')).toHaveText('beta');
    await page.keyboard.press('Meta+z');
    await expect(source).toHaveValue('alpha');
    await action('View').click();
    await expect(source).toHaveCount(0);
    await page.reload();
    await expect(action('Edit')).toBeEnabled();
    await expect(action('Page history')).toHaveCount(0);
    await page.keyboard.press('Meta+Shift+z');
    await expect(source).toHaveValue('beta');
    await source.press('Control+z');
    await source.fill('gamma');
    await source.press('Control+Shift+z');
    await expect(source).toHaveValue('gamma');
    await page.keyboard.press('Alt+Shift+KeyH');
    await dialog.getByText('Restore', { exact: true }).click();
    await expect(source).toHaveValue('alpha');
    await source.press('Meta+z');
    await expect(source).toHaveValue('gamma');
});


test('a dark note themes the page, toolbar, breadcrumbs and search but not other notes', async ({ page, request }) => {
    const path = '/dark-fixture';
    const content = '# After hours\n\n[Back to light](/flat)\n\n- [ ] Try it\n\n@dark';
    expect((await request.put(pageUrl(path), {headers, data:{path, content, updatedAt:1}})).ok()).toBeTruthy();
    for (const width of [1280, 390]) {
        await page.setViewportSize({width, height:720});
        await page.goto(path);
        const view = page.locator('#staticContentViewer');
        await expect(view.getByRole('heading', { name: 'After hours' })).toBeVisible();
        await expect(view).not.toContainText('@dark');
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        await expect(view).toHaveCSS('color', 'rgb(255, 255, 255)');
        await expect(page.getByRole('navigation', {name:'Breadcrumbs'})).toHaveCSS('color', 'rgb(255, 255, 255)');
        await expect(page.locator('#bottomBar')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        await expect(page.getByRole('button', {name:'More options'}).locator('svg')).toHaveCSS('color', 'rgb(255, 255, 255)');
        await page.getByRole('button', {name:'Search',exact:true}).click();
        await expect(page.getByRole('textbox', {name:'Page name'})).toHaveCSS('color', 'rgb(255, 255, 255)');
        await expect(page.locator('#topSearchContainer')).toHaveCSS('background-color', 'rgb(23, 23, 23)');
        await page.getByRole('button', {name:'Close search'}).click();
        await view.getByRole('link', {name:'Back to light'}).click();
        await expect(page).toHaveURL('/flat');
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    }
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    const task = page.getByRole('checkbox', { name: 'Mark task complete' });
    await expect(task).toBeVisible();
    await task.click();
    await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content).toBe(content.replace('[ ]','[x]'));
    await page.getByRole('button', {name:'Edit',exact:true}).click();
    const source = page.getByRole('textbox', {name:'Page source'});
    await expect(source).toHaveValue(content.replace('[ ]','[x]'));
    await expect(source).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('Hide breadcrumbs autocomplete inserts @hide-breadcrumbs and keeps HTML editable', async ({ page, request }) => {
    expect((await request.put(dbUrl('notes/bare-menu'), { headers, data: { content: fullHtml } })).ok()).toBeTruthy();
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    await page.goto('/bare-menu');
    await expect(page.locator('.page-heading')).toBeVisible();
    const frame = page.frameLocator('iframe[title="Standalone HTML page"]');
    await frame.getByRole('heading', { name: 'HTML note' }).click();
    await page.keyboard.press('e');
    const src = page.getByRole('textbox', { name: 'Page source' });
    await expect(src).toHaveValue(fullHtml);
    await src.evaluate(el => el.setSelectionRange(0, 0));
    await src.press('Enter');
    await src.evaluate(el => el.setSelectionRange(0, 0));
    await src.pressSequentially('@');
    await expect(page.getByRole('group',{name:'Page and variable suggestions'}).getByRole('button'))
        .toHaveText(['@hide-breadcrumbs','@dark','@grid','@text-expander','@earthquake']);
    await src.pressSequentially('h');
    await expect(page.getByRole('button', { name: '@hide-breadcrumbs', exact: true })).toBeVisible();
    await src.press('Enter');
    await expect(src).toHaveValue('@hide-breadcrumbs\n' + fullHtml);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(frame.getByRole('heading', { name: 'HTML note' })).toBeVisible();
    await expect(page.locator('.page-heading')).toHaveCount(0);
});

test('plain clicks select complete editor references for deletion', async ({ page }) => {
    await page.goto('/atomic-reference-demo');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    const source = '@dark\n@hide-breadcrumbs\nGo $$picture:300 then $name and /ideas/next.\nEmail a@dark.example or https://qk.rs/ideas';
    const coordinates = (needle, useLast = false) => editor.evaluate(async (el, [needle, useLast]) => {
        const { tokenPosition } = await import('/src/lib/textarea-position.js');
        const start = (useLast ? el.value.lastIndexOf(needle) : el.value.indexOf(needle)) + 1;
        const rect = tokenPosition(el, { start, end: start + 1 });
        return { x: rect.left + 2, y: (rect.top + rect.bottom) / 2 };
    }, [needle, useLast]);
    const selected = () => editor.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
    for (const token of ['@dark', '@hide-breadcrumbs', '$$picture:300', '$name', '/ideas/next']) {
        await editor.fill(source);
        const p = await coordinates(token);
        await page.mouse.click(p.x, p.y);
        await expect.poll(selected).toBe(token);
        await editor.press('Backspace');
        await expect(editor).toHaveValue(source.replace(token, ''));
    }
    await editor.fill(source);
    for (const text of ['@dark', '/ideas']) {
        const p = await coordinates(text, true);
        await page.mouse.click(p.x, p.y);
        await expect.poll(selected).toBe('');
    }
    const a = await coordinates('$name');
    const b = await coordinates('/ideas/next');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(selected).toMatch(/name and/);
});

test('checking tasks preserves the running HTML widget without reloading it', async ({ page, request }) => {
    const source = '<div id="timer">Running timer</div>\n<script>document.body.dataset.instance = String(Math.random());</script>\n\n- [ ] Get cookies ready\n- [ ] Put presents out';
    expect((await request.put(dbUrl('notes/check-with-embed'), { headers, data: { content: source } })).ok()).toBeTruthy();
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    await page.goto('/check-with-embed');
    const inner = page.frameLocator('iframe[title="Embedded HTML snippet"]');
    const body = inner.locator('body');
    await expect(body).toHaveAttribute('data-instance', /.+/);
    const instance = await body.getAttribute('data-instance');
    const initial = page.getByRole('checkbox', { name: 'Mark task complete' }).first();
    await initial.click();
    const checked = page.getByRole('checkbox', { name: 'Mark task incomplete' });
    await expect(checked).toBeChecked();
    await expect(page.locator('label.task-done')).toHaveText('Get cookies ready');
    await expect(body).toHaveAttribute('data-instance', instance);
    await checked.click();
    await expect(page.getByRole('checkbox', { name: 'Mark task complete' }).first()).not.toBeChecked();
    await expect(body).toHaveAttribute('data-instance', instance);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(source);
});

test('nested variable paths resolve the child in View, preview, and editor completion', async ({ page, request }) => {
    const put = (name, content) => request.put(dbUrl('notes/' + name), { headers, data: { content } });
    expect((await request.put(dbUrl('notes/var-nested-parent'), {
        headers, data: { content: 'Parent content', js: { content: '## Actual child content' } }
    })).ok()).toBeTruthy();
    expect((await put('var-nested-demo', '$var-nested-parent/js\n\n$$var-nested-parent/js')).ok()).toBeTruthy();
    await page.goto('/var-nested-demo');
    await expect(page.getByRole('heading', { name: 'Actual child content' })).toBeVisible();
    await expect(page.getByText('Parent content')).toHaveCount(0);
    await page.getByRole('link', { name: 'Var nested parent/js', exact: true }).hover();
    const preview = page.getByRole('region', { name: 'Var nested parent/js' });
    await expect(preview.getByRole('heading', { name: 'Actual child content' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Var nested parent/js', exact: true })).toHaveAttribute('href', '/var-nested-parent/js');
    await page.mouse.move(1, 1);
    await expect(preview).toBeHidden();
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const source = page.getByRole('textbox', { name: 'Page source' });
    await source.fill('$var-nested-parent/');
    await expect(page.getByRole('button', { name: 'var-nested-parent/js', exact: true })).toBeVisible();
    await source.press('Enter');
    await expect(source).toHaveValue('$var-nested-parent/js');
});

test('Escape returns to the same running HTML widget after editing', async ({ page, request }) => {
    const child = '<div id="timer">Countdown widget</div>\n<script>document.body.dataset.instance = String(Math.random());</script>';
    const parent = '# Countdown\n\n$escape-countdown/js\n\n- [ ] Get cookies ready';
    expect((await request.put(dbUrl('notes/escape-countdown'), {
        headers, data: { content: parent, js: { content: child } }
    })).ok()).toBeTruthy();
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    for (const [path, expected] of [['/escape-countdown', parent], ['/escape-countdown/js', child]]) {
        await page.goto(path);
        const iframe = page.locator('iframe[title="Embedded HTML snippet"]');
        const body = page.frameLocator('iframe[title="Embedded HTML snippet"]').locator('body');
        await expect(iframe).toBeVisible();
        await expect(body).toHaveAttribute('data-instance', /.+/);
        const id = await body.getAttribute('data-instance');
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        const field = page.getByRole('textbox', { name: 'Page source' });
        await expect(field).toHaveValue(expected);
        await expect(iframe).toBeHidden();
        await field.press('Escape');
        await expect(field).toHaveCount(0);
        await expect(iframe).toBeVisible();
        await expect(body).toHaveAttribute('data-instance', id);
        await expect(page.locator('#staticContentViewer')).not.toContainText('document.body.dataset.instance');
    }
});

test('the leftmost gutter button deletes only the hovered source line and supports undo', async ({ page }) => {
    await page.goto('/delete-line-test');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    const source = 'First\n$logo\n\n- Parent\n    Continuation\nLast';
    await editor.fill(source);
    const box = await editor.boundingBox();
    const lh = await editor.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    const row = i => box.y + 10 + lh * (i + .5);
    const remove = page.getByRole('button', { name: 'Delete line', exact: true });
    const hover = i => page.mouse.move(box.x - 30, row(i));

    await page.mouse.move(box.x + 45, row(1));
    await expect(remove).toHaveCount(0);
    await hover(1);
    await expect(remove).toBeVisible();
    const grip = page.getByRole('button', { name: 'Drag line', exact: true });
    const open = page.getByRole('link', { name: 'Open variable /logo' });
    expect((await remove.boundingBox()).x).toBeLessThan((await grip.boundingBox()).x);
    expect((await grip.boundingBox()).x).toBeLessThan((await open.boundingBox()).x);
    await remove.click();
    await expect(editor).toHaveValue('First\n\n- Parent\n    Continuation\nLast');
    await editor.press('Control+z');
    await expect(editor).toHaveValue(source);

    await hover(2);
    await expect(remove).toHaveCount(0);
    await hover(4);
    await expect(grip).toHaveCount(0);
    await remove.click();
    await expect(editor).toHaveValue('First\n$logo\n\n- Parent\nLast');
    await hover(4);
    await remove.click();
    await expect(editor).toHaveValue('First\n$logo\n\n- Parent');
    await editor.fill('Only line');
    await hover(0);
    await remove.click();
    await expect(editor).toHaveValue('');
    await expect(remove).toHaveCount(0);
});

test('pasting notebook URLs into Edit shortens only explicit dollar references', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/paste-url-test');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    const url = 'https://qk.rs/countdown-to-christmas';
    const paste = async (before, clipboard, expected) => {
        await editor.fill(before);
        await editor.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
        await page.evaluate(s => navigator.clipboard.writeText(s), clipboard);
        await editor.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
        await expect(editor).toHaveValue(expected);
    };
    await paste('$', url, '$countdown-to-christmas');
    await paste('+', url, '+countdown-to-christmas');
    await paste('Preview $$', url + '/js?source=copy#clock', 'Preview $$countdown-to-christmas/js');
    await paste('', '$' + url, '$countdown-to-christmas');
    await paste('', url, url);
    await paste('$', 'https://qk.rs.example.com/note', '$https://qk.rs.example.com/note');
    await paste('$', 'https://qk.rs/x/about', '$https://qk.rs/x/about');
});

test('Create is last when only related pages match and absent when the exact page exists', async ({ page, request }) => {
    expect((await request.put(dbUrl('notes/search-related'), { headers, data: { content: 'A plumquest text match.' } })).ok()).toBeTruthy();
    await page.goto('/flat');
    await signIn(page, OWNER_EMAIL);
    const search = page.getByRole('button', { name: 'Search', exact: true });
    const input = page.getByRole('textbox', { name: 'Page name' });
    const results = page.getByRole('navigation', { name: 'Search results' });
    const create = results.getByRole('button', { name: 'Create', exact: true });
    await search.click();
    await input.fill('plumquest');
    await expect(results.getByRole('link', { name: 'search-related' })).toBeVisible();
    await expect(create).toHaveCSS('font-weight', '700');
    await expect(results.locator(':scope > :last-child')).toHaveText('Create');
    await input.press('ArrowDown');
    await expect(input).toHaveValue('search-related');
    await expect(create).toBeVisible();
    await input.press('Enter');
    await expect(page).toHaveURL('/search-related');
    await search.click();
    await input.fill('search-related');
    await expect(results.getByRole('link', { name: 'search-related' })).toBeVisible();
    await expect(create).toHaveCount(0);
    await input.fill('plumquest');
    await input.press('ArrowDown');
    await create.click();
    await expect(page).toHaveURL('/plumquest');
    await expect(page.getByRole('textbox', { name: 'Page source' })).toBeFocused();
});

test('Z opens settings, both fonts apply notebook-wide, and the selection survives reload', async ({ page }) => {
    await page.goto('/example');
    const font = () => page.locator('body').evaluate(el => getComputedStyle(el).fontFamily);
    expect(await font()).toContain('Manrope');
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeEnabled();
    await page.keyboard.press('z');
    await expect(page).toHaveURL('/x/settings');
    const manrope = page.getByRole('radio', { name: 'Manrope', exact: true });
    const system = page.getByRole('radio', { name: 'System UI', exact: true });
    await expect(manrope).toBeChecked();
    await system.check();
    await expect(page.locator('body')).toHaveCSS('font-family', /^system-ui/);
    await page.reload();
    await expect(system).toBeChecked();
    await page.goto('/example');
    await expect(page.getByRole('navigation', { name: 'Breadcrumbs' })).toHaveCSS('font-family', /^system-ui/);
    await expect(page.locator('.note-view')).toHaveCSS('font-family', /^system-ui/);
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await expect(editor).toHaveCSS('font-family', /^system-ui/);
    await editor.press('z');
    await expect(page).toHaveURL('/example');
    await editor.press('Escape');
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page).toHaveURL('/x/settings');
    await manrope.check();
    expect(await font()).toContain('Manrope');
});

test('the x index links to commands, tooltip references and settings', async ({ page, request }) => {
    expect((await request.put(dbUrl('notes/reference-index-fixture'), { headers,
        data: {content: '$flat\n\n+arnp\n\n`$$not-a-tooltip`'} })).ok()).toBeTruthy();
    await page.goto('/x');
    await expect(page.getByRole('link', {name:'Settings', exact:true})).toHaveAttribute('href', '/x/settings');
    await expect(page.getByRole('link', {name:'Keyboard shortcuts', exact:true})).toHaveAttribute('href', '/x/shortcuts');
    await page.getByRole('link', {name:'Commands', exact:true}).click();
    await expect(page).toHaveURL('/x/commands');
    await expect(page.getByText('@dark', {exact:true})).toBeVisible();
    await expect(page.getByText('@hide-breadcrumbs', {exact:true})).toBeVisible();
    await page.goBack();
    await page.getByRole('link', {name:'Tooltips', exact:true}).click();
    await expect(page).toHaveURL('/x/tooltips');
    await expect(page.getByText('Sign in to view this index.')).toBeVisible();
    await signIn(page, OWNER_EMAIL);
    await expect(page.getByRole('link', {name:'+arnp', exact:true})).toHaveAttribute('href', '/arnp');
    await expect(page.getByText('$$flat', {exact:true})).toHaveCount(0);
    await expect(page.getByText('$$not-a-tooltip', {exact:true})).toHaveCount(0);
});

test('the invisible gutter leaves text aligned between edit and view', async ({ page, request }) => {
    const path = '/gutter-align';
    expect((await request.put(pageUrl(path), {headers,data:{path,content:'Regular note',updatedAt:1}})).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    const editor = page.getByRole('textbox', { name:'Page source' });
    const edit = page.getByRole('button', { name:'Edit', exact:true });
    const edge = el => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
    for (const width of [1280, 820, 390]) {
        await page.setViewportSize({width,height:800});
        const viewLeft = await page.locator('#staticContentViewer').evaluate(edge);
        await edit.click();
        const gutter = await page.locator('.edit-gutter').boundingBox();
        const editLeft = await editor.evaluate(edge);
        expect(Math.abs(editLeft - viewLeft)).toBeLessThan(1);
        expect(gutter.x + gutter.width).toBeLessThan(editLeft);
        await page.getByRole('button', {name:'View', exact:true}).click();
    }
});

test('owner can migrate old tooltip references without changing literal code or rendered tooltips', async ({ page, request }) => {
    const path = '/legacy-tooltip-format';
    expect((await request.put(dbUrl('notes/legacy-tooltip-format'), { headers,
        data: {content: '$$arnp\n\n`$$arnp`'} })).ok()).toBeTruthy();
    await page.goto('/x/tooltips');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', {name:'Update old tooltip references', exact:true}).click();
    await expect(page.getByRole('status')).toHaveText(/^Updated [1-9]\d* pages?\.$/);
    await expect.poll(async () => (await (await request.get(pageUrl(path))).json())?.content).toBe('+arnp\n\n`$$arnp`');
    await page.goto(path);
    await page.getByRole('link', {name:'Arnp', exact:true}).hover();
    await expect(page.getByRole('region', {name:'Arnp', exact:true})).toContainText('Top-level ARNP page');
});

test('Equals autocompletes a page and includes it inline without changing legacy dollar references', async ({ page }) => {
    await page.goto('/equals-editor-fixture');
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await editor.fill('=arn');
    await page.getByRole('button', { name: 'arnp', exact: true }).click();
    await expect(editor).toHaveValue('=arnp');
    await editor.fill('=arnp\n\n$flat');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.locator('.note-view')).toContainText('Top-level ARNP page');
    await expect(page.locator('.note-view')).toContainText('A string note');
    await page.goto('/x/variables');
    await expect(page.getByRole('link', { name: '=arnp', exact: true })).toHaveAttribute('href', '/arnp');
});

test('authored HTML runs and fits both inline and in hover previews', async ({page, request}) => {
    const source = '<!doctype html><style>*{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100vh;padding:24px}main{height:205px}</style>' +
        '<body><main data-qkrs-pending style="visibility:hidden"><noscript>Enable JavaScript</noscript></main>' +
        '<script>setTimeout(()=>{const main=document.querySelector("main");main.textContent="Live widget";main.style.visibility="";main.removeAttribute("data-qkrs-pending")}, 350)</script>';
    for (const [path, content] of [
        ['/fit-host', '# Widgets\n\n+fit-widget\n\n=fit-widget'],
        ['/fit-widget', source],
        ['/fit-alias', '=fit-widget'],
        ['/fit-tall', '<!doctype html><div style="height:1800px">Tall widget</div>'],
        ['/fit-tall-host', '+fit-tall']
    ]) {
        expect((await request.put(pageUrl(path), {headers, data:{path, content, updatedAt:1}})).ok()).toBeTruthy();
    }
    await page.goto('/fit-host');
    const inline = page.locator('.note-variable iframe.embedded-note-html');
    await expect(inline.contentFrame().getByText('Live widget')).toBeVisible();
    const noInnerScroll = frame => frame.contentFrame().locator('html').evaluate(html => html.scrollHeight === html.clientHeight);
    expect(await noInnerScroll(inline)).toBeTruthy();
    expect((await inline.boundingBox()).height).toBeLessThan(270);
    await page.getByRole('link', {name:'Fit widget'}).hover();
    const tip = page.getByRole('region', {name:'Fit widget'});
    await expect(tip).toBeHidden();
    const preview = tip.locator('iframe');
    await expect(preview.contentFrame().getByText('Live widget')).toBeVisible();
    expect(await noInnerScroll(preview)).toBeTruthy();
    expect(await tip.locator('.variable-popover-body').evaluate(el => el.scrollHeight === el.clientHeight)).toBeTruthy();
    await page.goto('/fit-alias');
    await expect(page.locator('iframe[title="Standalone HTML page"]').contentFrame().getByText('Live widget')).toBeVisible();

    await page.goto('/fit-tall-host');
    await page.getByRole('link', {name:'Fit tall'}).hover();
    const tall = page.getByRole('region', {name:'Fit tall'}).locator('iframe');
    await expect(tall).toBeVisible();
    expect(await noInnerScroll(tall)).toBeFalsy();
});

test('clicking an editor reference opens its note from the full suggestion row without losing source', async ({page, request}) => {
    const host = '/open-reference-example';
    const target = '/open-reference-example/note';
    const source = '@grid\n=' + target.slice(1) + '\n';
    for (const [path, content] of [[host,source],[target,'Destination note']]) {
        expect((await request.put(pageUrl(path), {headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    await page.goto(host);
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', {name:'Edit', exact:true}).click();
    const editor = page.getByRole('textbox',{name:'Page source'});
    const changed = '# Kept on the original\n\n' + source;
    await editor.fill(changed);
    const point = await editor.evaluate(async el => {
        const {tokenPosition} = await import('/src/lib/textarea-position.js');
        const start = el.value.indexOf('=open-reference-example') + 3;
        const rect = tokenPosition(el, {start,end:start + 1});
        return {x:rect.left + 1,y:(rect.top + rect.bottom) / 2};
    });
    await page.mouse.click(point.x,point.y);
    const row = page.getByRole('group',{name:'Page and variable suggestions'})
        .getByRole('link',{name:'open-reference-example/note',exact:true});
    await expect(row).toBeVisible();
    await expect(row.locator('svg')).toBeVisible();
    expect(await editor.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd))).toBe('=' + target.slice(1));
    const label = row.getByText('open-reference-example/note', {exact:true});
    const bounds = await label.boundingBox();
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    expect(await row.evaluate((el, point) => document.elementFromPoint(point.x, point.y) === el, {x,y})).toBe(true);
    if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
        await page.touchscreen.tap(x,y);
    } else {
        await page.mouse.click(x,y);
    }
    await expect(page).toHaveURL(target);
    await expect(page.getByText('Destination note',{exact:true})).toBeVisible();
    expect((await (await request.get(pageUrl(host),{headers})).json()).content).toBe(changed);
});
