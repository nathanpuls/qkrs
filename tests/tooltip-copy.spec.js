import { test, expect } from '@playwright/test';

const db = name => 'http://127.0.0.1:9000/notes/' + name + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };

test('C copies the current live cell, with a thin scrollbar and no corner controls', async ({ page, request, context }) => {
    const fixture = ('Long sample with <plain text>\n').repeat(45);
    expect((await request.put(db('tooltip-copy-demo'), { headers, data: { content: '$$tooltip-copy-live' } })).ok()).toBeTruthy();
    expect((await request.put(db('tooltip-copy-live'), { headers, data: { content: '@trigger-inbox' } })).ok()).toBeTruthy();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    let release;
    const loading = new Promise(resolve => { release = resolve; });
    await page.route('**/x/trigger-inbox', async route => {
        await loading;
        await route.fulfill({ json: { content: fixture } });
    });
    await page.goto('/tooltip-copy-demo');
    const requested = page.waitForRequest('**/x/trigger-inbox');
    await page.getByRole('link', { name: 'Tooltip copy live', exact: true }).hover({ position: { x: 6, y: 8 } });
    await requested;
    const panel = page.locator('.variable-popover:popover-open');
    await expect(panel).toBeHidden();
    release();
    const preview = page.getByRole('region', { name: 'Tooltip copy live' });
    const body = preview.locator('.variable-popover-body');
    await expect(body).toContainText('Long sample');
    await expect(body).toHaveCSS('scrollbar-width', 'thin');
    await expect(body).toHaveCSS('scrollbar-color', 'rgb(168, 168, 168) rgba(0, 0, 0, 0)');
    expect(await body.evaluate(el => el.scrollHeight > el.clientHeight)).toBeTruthy();
    await expect(preview.getByRole('button', { name: /copy/i })).toHaveCount(0);
    await expect(preview.getByRole('link')).toHaveCount(0);
    await page.keyboard.press('c');
    await expect(preview.getByRole('status')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(fixture);
    await expect(page).toHaveURL('/tooltip-copy-demo');
    await page.mouse.move(1, 1);
    await expect(preview).toBeHidden();
});

test('C, O, and Right Arrow act on a preview without corner controls', async ({ page, request, context }) => {
    const note = '$$tooltip-keys-source';
    const source = '**A preview, not the current page**';
    expect((await request.put(db('tooltip-keys-page'), { headers, data: { content: note } })).ok()).toBeTruthy();
    expect((await request.put(db('tooltip-keys-source'), { headers, data: { content: source } })).ok()).toBeTruthy();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/tooltip-keys-page');
    await page.getByRole('link', { name: 'Tooltip keys source', exact: true }).hover({ position: { x: 6, y: 8 } });
    const preview = page.getByRole('region', { name: 'Tooltip keys source' });
    await expect(preview).toBeVisible();
    const rect = await preview.boundingBox();
    await page.mouse.move(rect.x + rect.width - 12, rect.y + 8);
    await page.waitForTimeout(300);
    await expect(preview).toBeVisible();
    await page.keyboard.press('c');
    await expect(preview.getByRole('status')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(source);
    await page.keyboard.press('o');
    await expect(page).toHaveURL('/tooltip-keys-source');
    expect(context.pages()).toHaveLength(1);
    await page.goBack();
    await expect(page).toHaveURL('/tooltip-keys-page');
    await page.getByRole('link', { name: 'Tooltip keys source', exact: true }).hover({ position: { x: 6, y: 8 } });
    await expect(preview).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL('/tooltip-keys-source');
    expect(context.pages()).toHaveLength(1);
    await page.goBack();
    await expect(page).toHaveURL('/tooltip-keys-page');
    await page.getByRole('link', { name: 'Tooltip keys source', exact: true }).hover({ position: { x: 6, y: 8 } });
    await expect(preview).toBeVisible();
    const reopened = await preview.boundingBox();
    await page.mouse.move(reopened.x + reopened.width - 12, reopened.y + 8);
    await page.mouse.move(1, 1);
    await expect(preview).toBeHidden();
    await page.keyboard.press('c');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(note);
});

test('nested live HTML tooltip waits for the cell and copies its original HTML', async ({ page, request, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    for (const [path, content] of [
        ['nested-tip-home', '$$nested-tip-inbox'],
        ['nested-tip-inbox', '$nested-tip-live'],
        ['nested-tip-live', '@trigger-inbox']
    ]) expect((await request.put(db(path), { headers, data: { content } })).ok()).toBeTruthy();

    let releaseCell, releaseImage;
    const cellGate = new Promise(resolve => { releaseCell = resolve; });
    const imageGate = new Promise(resolve => { releaseImage = resolve; });
    const imageUrl = 'https://preview-assets.example.test/pixel.png';
    const html = '<!doctype html><h1>Morning Coffee</h1><img src="' + imageUrl + '">';
    await page.route('**/x/trigger-inbox', async route => {
        await cellGate;
        await route.fulfill({ json: { content: html } });
    });
    await page.route(imageUrl, async route => {
        await imageGate;
        await route.fulfill({ contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>' });
    });
    try {
        await page.goto('/nested-tip-home');
        const requested = page.waitForRequest('**/x/trigger-inbox');
        await page.getByRole('link', { name: 'Nested tip inbox', exact: true }).hover({ position: { x: 6, y: 8 } });
        await requested;
        const panel = page.locator('.variable-popover:popover-open');
        await expect(panel).toBeAttached();
        await expect(panel).toBeHidden();
        const imageRequested = page.waitForRequest(imageUrl);
        releaseCell();
        await imageRequested;
        await expect(panel.locator('iframe')).toHaveAttribute('data-embedded-loading', '');
        await expect(panel).toBeHidden();
        releaseImage();
        await expect(panel).toBeVisible();
        await expect(panel.frameLocator('iframe').getByRole('heading', { name: 'Morning Coffee' })).toBeVisible();
        await page.keyboard.press('c');
        await expect(panel.getByRole('status')).toHaveText('Copied');
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(html);
    } finally {
        releaseCell();
        releaseImage();
    }
});

test('tooltip Copy follows whole-page aliases, preserves mixed notes, and stops at cycles', async ({ page, request, context }) => {
    const raw = '\n# The original\n\n**Not** rendered text.\n';
    const mixed = '**My own intro**\n\n$copy-chain-bridge';
    const mixedLive = '**Live intro**\n\n$copy-chain-live';
    for (const [path, content] of Object.entries({
        'copy-chain-home': '$$copy-chain-start\n\n$$copy-chain-mixed\n\n$$copy-chain-live-mixed\n\n$$copy-chain-cycle',
        'copy-chain-start': '$copy-chain-bridge',
        'copy-chain-bridge': '$copy-chain-original',
        'copy-chain-original': raw,
        'copy-chain-mixed': mixed,
        'copy-chain-live-mixed': mixedLive,
        'copy-chain-live': '@trigger-inbox',
        'copy-chain-cycle': '$copy-chain-cycle-other',
        'copy-chain-cycle-other': '$copy-chain-cycle'
    })) expect((await request.put(db(path), { headers, data: { content } })).ok()).toBeTruthy();
    await page.route('**/x/trigger-inbox', route => route.fulfill({ json: { content: 'A live cell' } }));
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/copy-chain-home');
    const open = async label => {
        await page.getByRole('link', { name: label, exact: true }).hover({ position: { x: 6, y: 8 } });
        const panel = page.getByRole('region', { name: label, exact: true });
        await expect(panel).toBeVisible();
        return panel;
    };

    let panel = await open('Copy chain start');
    await expect(panel.getByRole('heading', { name: 'The original' })).toBeVisible();
    await page.keyboard.press('c');
    await expect(panel.getByRole('status')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(raw);
    await page.keyboard.press('Escape');

    panel = await open('Copy chain mixed');
    await page.keyboard.press('c');
    await expect(panel.getByRole('status')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(mixed);
    await page.keyboard.press('Escape');

    panel = await open('Copy chain live mixed');
    await expect(panel.getByText('A live cell')).toBeVisible();
    await page.keyboard.press('c');
    await expect(panel.getByRole('status')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(mixedLive);
    await page.keyboard.press('Escape');

    panel = await open('Copy chain cycle');
    await page.keyboard.press('c');
    await expect(panel.getByRole('status')).toHaveText('Nothing copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(mixedLive);
});

test('a slow move directly right from a short preview label keeps the preview open', async ({ page, request }) => {
    for (const [name, content] of [
        ['tooltip-crossing', '$$clip'],
        ['clip', '<!doctype html><h1>Video preview</h1>']
    ]) expect((await request.put(db(name), { headers, data: { content } })).ok()).toBeTruthy();
    await page.goto('/tooltip-crossing');
    const label = page.getByRole('link', { name: 'Clip', exact: true });
    await label.hover({ position: { x: 6, y: 8 } });
    const panel = page.getByRole('region', { name: 'Clip' });
    await expect(panel).toBeVisible();
    const a = await label.boundingBox();
    const b = await panel.boundingBox();
    const middle = (a.x + a.width + b.x) / 2;
    await page.mouse.move(middle, a.y + a.height / 2, { steps: 8 });
    await page.waitForTimeout(275);
    await expect(panel).toBeVisible();
    await page.mouse.move(b.x + b.width - 4, a.y + a.height / 2, { steps: 8 });
    await page.mouse.move(b.x + b.width - 4, b.y + 6);
    await expect(panel).toBeVisible();
    await page.mouse.move(1, 1);
    await expect(panel).toBeHidden();
});

test('a dark page previews in dark mode without changing the surrounding page', async ({ page, request }) => {
    for (const [name, content] of [
        ['tip-dark-host', '+tip-dark-target'],
        ['tip-dark-target', '@dark\n\n# After hours\n\n[Back](/tip-dark-host)']
    ]) expect((await request.put(db(name), { headers, data: { content } })).ok()).toBeTruthy();
    await page.goto('/tip-dark-host');
    const link = page.getByRole('link', { name: 'Tip dark target', exact: true });
    await link.hover({ position: { x: 6, y: 8 } });
    const panel = page.getByRole('region', { name: 'Tip dark target' });
    await expect(panel).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(panel.getByRole('heading', { name: 'After hours' })).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(panel.getByRole('link', { name: 'Back', exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await link.click({ position: { x: 6, y: 8 } });
    await expect(page).toHaveURL('/tip-dark-target');
});

test('previews go under the full source label and keep their offset', async ({ page, request }) => {
    for (const [name, content] of [
        ['side-host', '+side-one\n\n+side-substantially-longer-link\n\n+side-three'],
        ['side-one', '<!doctype html><h1>First preview</h1>'],
        ['side-substantially-longer-link', 'Second preview'],
        ['side-three', 'Third preview']
    ]) expect((await request.put(db(name), { headers, data: { content } })).ok()).toBeTruthy();

    await page.setViewportSize({ width: 1280, height: 780 });
    await page.goto('/side-host');
    const one = page.getByRole('link', { name: 'Side one', exact: true });
    const two = page.getByRole('link', { name: 'Side substantially longer link', exact: true });
    const preview = page.getByRole('region', { name: 'Side one', exact: true });
    await one.hover({ position: { x: 6, y: 8 } });
    await expect(preview).toHaveAttribute('data-preview-placement', 'below');
    const bounds = await preview.boundingBox();
    const first = await one.boundingBox();
    const second = await two.boundingBox();
    const inset = await one.evaluate(link => {
        const style = getComputedStyle(link);
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
        return 5.5 * ctx.measureText('0').width;
    });
    expect(bounds.x - first.x).toBeCloseTo(inset, 0);
    expect(bounds.y).toBeGreaterThan(first.y + first.height);
    expect(bounds.x).toBeGreaterThan(second.x + 16);
    // The beginning of each link remains reachable even when the label is long.
    await two.hover({ position: { x: 6, y: second.height / 2 } });
    const secondPreview = page.getByRole('region', { name: 'Side substantially longer link' });
    await expect(secondPreview).toBeVisible();
    const secondBounds = await secondPreview.boundingBox();
    expect(secondBounds.x - second.x).toBeCloseTo(inset, 0);
    expect(secondBounds.y).toBeGreaterThan(second.y + second.height);
    await two.click({ position: { x: 6, y: second.height / 2 } });
    await expect(page).toHaveURL('/side-substantially-longer-link');

    await page.setViewportSize({ width: 390, height: 720 });
    await page.goto('/side-host');
    await one.hover({ position: { x: 6, y: 8 } });
    await expect(preview).toHaveAttribute('data-preview-placement', 'below');
    await expect(preview).toBeInViewport();
});
