import { test, expect } from '@playwright/test';
const db = name => 'http://127.0.0.1:9000/notes/' + name + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };
const cell = '<!DOCTYPE html><html><head><style>body{background:#0b1d16}</style></head><body><h1>The Magic of Christmas</h1><script>document.body.dataset.ran="yes"</script></body></html>';

test.beforeEach(async ({ page, request }) => {
    for (const [slug, content] of Object.entries({
        'variable-html-inbox': '=variable-html-bridge',
        'variable-html-bridge': '$variable-html-sheet',
        'variable-html-sheet': '@trigger-inbox',
        'variable-html-mixed': 'A normal note\n\n$variable-html-bridge',
        'variable-html-popup': '$$variable-html-sheet',
        'variable-html-cycle': '$variable-html-cycle',
    })) {
        expect((await request.put(db(slug), { headers, data: { content } })).ok()).toBeTruthy();
    }
});

test('an alias chain to the Sheet renders full HTML with default breadcrumbs and no scripts', async ({ page }) => {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/x/trigger-inbox', async route => {
        await gate;
        await route.fulfill({ json: { content: cell } });
    });
    const feed = page.waitForRequest('**/x/trigger-inbox');
    await page.goto('/variable-html-inbox');
    await feed;
    await expect(page.locator('.page-heading')).toHaveCount(0);
    release();
    const full = page.frameLocator('iframe[title="Standalone HTML page"]');
    await expect(full.getByRole('heading', { name: 'The Magic of Christmas' })).toBeVisible();
    await expect(full.locator('body')).toHaveCSS('background-color', 'rgb(11, 29, 22)');
    await expect(full.locator('body')).not.toHaveAttribute('data-ran', 'yes');
    await expect(page.locator('.page-heading')).toBeVisible();
});

test('full HTML breadcrumbs are centered vertically without changing the header height', async ({ page }) => {
    await page.route('**/x/trigger-inbox', route => route.fulfill({ json: { content: cell } }));
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 780 });
        await page.goto('/variable-html-inbox');
        const header = page.locator('.page-heading');
        const crumbs = header.getByRole('navigation', { name: 'Breadcrumbs' });
        await expect(crumbs).toBeVisible();
        const pads = await header.evaluate(el => {
            const outer = el.getBoundingClientRect();
            const inner = el.querySelector('nav').getBoundingClientRect();
            return [inner.top - outer.top, outer.bottom - inner.bottom];
        });
        expect(pads[0]).toBeCloseTo(pads[1]);
        expect(pads[0] + pads[1]).toBeCloseTo(42);
    }
});

test('full HTML stays embedded when there is other content or a tooltip', async ({ page }) => {
    await page.route('**/x/trigger-inbox', route => route.fulfill({ json: { content: cell } }));
    await page.goto('/variable-html-mixed');
    await expect(page.getByText('A normal note')).toBeVisible();
    const frame = page.frameLocator('iframe[title="Embedded HTML page"]');
    await expect(frame.getByRole('heading', { name: 'The Magic of Christmas' })).toBeVisible();
    await expect(page.locator('.page-heading')).toBeVisible();
    await page.goto('/variable-html-popup');
    await page.getByRole('link', { name: 'Variable html sheet', exact: true }).hover();
    await expect(frame.getByRole('heading', { name: 'The Magic of Christmas' })).toBeVisible();
    await page.goto('/variable-html-cycle');
    await expect(page.locator('.page-heading')).toBeVisible();
});

test('an alias chain stays a normal note when the Sheet value is plain text', async ({ page }) => {
    await page.route('**/x/trigger-inbox', route => route.fulfill({ json: { content: 'Plain text' } }));
    await page.goto('/variable-html-inbox');
    await expect(page.getByText('Plain text', { exact: true })).toBeVisible();
    await expect(page.locator('.page-heading')).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
});

test('a mixed note reveals a refreshed widget only after its font and first size are ready', async ({ page, request }) => {
    const font = 'https://widget-assets.test/slow.woff2';
    const snippet = '<style>@font-face{font-family:Widget;src:url(' + font + ')}' +
        'body{margin:0;font:18px Widget,sans-serif}</style>\n' +
        '<div id="clock">Countdown ready</div><script>document.body.dataset.started="yes"</script>';
    for (const [slug, content] of [
        ['refresh-widget', '# Countdown\n\n$refresh-widget/clock\n\nChristmas plans'],
        ['refresh-widget/clock', snippet]
    ]) expect((await request.put(db(slug), { headers, data: { content } })).ok()).toBeTruthy();

    for (let reload = 0; reload < 2; reload++) {
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        const handler = async route => {
            await gate;
            await route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
        };
        await page.route(font, handler);
        const fontRequested = page.waitForRequest(font);
        if (reload) await page.reload({ waitUntil: 'domcontentloaded' });
        else await page.goto('/refresh-widget', { waitUntil: 'domcontentloaded' });
        const widget = page.locator('iframe[data-note-snippet]');
        try {
            await fontRequested;
            await expect(widget).toHaveCSS('visibility', 'hidden');
            await expect(widget).toHaveCSS('height', '32px');
        } finally {
            release();
        }
        await expect(widget).toHaveAttribute('data-snippet-ready', '');
        await expect(widget.contentFrame().getByText('Countdown ready')).toBeVisible();
        await page.unroute(font, handler);
    }
});

test('authored full HTML can fetch HTTPS data and use browser-approved location without sharing origin', async ({ page, request, context, browserName }) => {
    const source = `<!doctype html><html><body>
        <output id="weather"></output><output id="origin"></output>
        <button id="locate">Use location</button><output id="location"></output>
        <script>
            fetch('https://weather-fixture.example.test/hourly')
                .then(response => response.json())
                .then(result => document.querySelector('#weather').textContent = result.weather)
                .catch(error => document.querySelector('#weather').textContent = error.message);
            document.querySelector('#origin').textContent = self.origin === 'null' ? 'opaque' : 'shared';
            document.querySelector('#locate').onclick = () => navigator.geolocation.getCurrentPosition(
                result => document.querySelector('#location').textContent = result.coords.latitude.toFixed(2),
                error => document.querySelector('#location').textContent = error.message
            );
        </script>
    </body></html>`;
    expect((await request.put(db('authored-weather'), { headers, data: { content: source } })).ok()).toBeTruthy();
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 30.04, longitude: -95.20 });
    await page.route('https://weather-fixture.example.test/hourly', route => route.fulfill({
        headers: { 'access-control-allow-origin': '*' }, json: { weather: 'Sunny' }
    }));
    await page.goto('/authored-weather');
    const iframe = page.getByTitle('Standalone HTML page');
    await expect(iframe).toHaveAttribute('allow', 'geolocation');
    await expect(iframe).toHaveAttribute('sandbox', 'allow-scripts');
    const frame = iframe.contentFrame();
    await expect(frame.locator('#weather')).toHaveText('Sunny');
    await expect(frame.locator('#origin')).toHaveText('opaque');
    if (browserName === 'webkit') {
        page.once('dialog', dialog => dialog.dismiss());
        await frame.getByRole('button', { name: 'Use location' }).click();
        await expect(frame.locator('#location')).toHaveText('Location permission denied.');
        page.once('dialog', dialog => dialog.accept());
    }
    await frame.getByRole('button', { name: 'Use location' }).click();
    await expect(frame.locator('#location')).toHaveText('30.04');

    await page.route('**/x/trigger-inbox', route => route.fulfill({ json: { content: source } }));
    await page.goto('/variable-html-inbox');
    await expect(iframe).toBeVisible();
    expect(await iframe.getAttribute('allow')).toBeNull();
    await expect(frame.locator('#weather')).toBeEmpty();
    await expect(frame.locator('#location')).toBeEmpty();
});

test('authored HTML runs inside compact tooltip previews, but Sheet HTML stays passive', async ({ page, request }) => {
    const html = '<!doctype html><html><body><p id="clock">Starting…</p>' +
        '<script>document.getElementById("clock").textContent = "Clock running";</script></body></html>';
    for (const [slug, content] of Object.entries({
        'clock-tooltip-host': '+clock-tooltip-authored\n\n+clock-tooltip-synced',
        'clock-tooltip-authored': html,
        'clock-tooltip-synced': '@trigger-inbox'
    })) expect((await request.put(db(slug), { headers, data: { content } })).ok()).toBeTruthy();

    await page.route('**/x/trigger-inbox', route => route.fulfill({ json: { content: html } }));
    await page.goto('/clock-tooltip-host');
    await page.getByRole('link', { name: 'Clock tooltip authored', exact: true }).hover();
    const authored = page.getByRole('region', { name: 'Clock tooltip authored', exact: true });
    const live = authored.locator('iframe');
    await expect(live).toHaveAttribute('sandbox', 'allow-scripts');
    expect(await live.getAttribute('allow')).toBeNull();
    await expect(live.contentFrame().locator('#clock')).toHaveText('Clock running');
    expect((await live.boundingBox()).height).toBeLessThan(100);
    await expect.poll(() => live.contentFrame().locator('html').evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

    await page.mouse.move(1, 1);
    await expect(authored).toBeHidden();
    await page.getByRole('link', { name: 'Clock tooltip synced', exact: true }).hover();
    const synced = page.getByRole('region', { name: 'Clock tooltip synced', exact: true });
    const passive = synced.locator('iframe');
    await expect(passive).toHaveAttribute('sandbox', 'allow-scripts');
    await expect(passive).toHaveAttribute('srcdoc', /script-src 'nonce-/);
    expect(await passive.getAttribute('allow')).toBeNull();
    await expect(passive.contentFrame().locator('#clock')).toHaveText('Starting…');
});
