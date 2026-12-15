import { test, expect } from '@playwright/test';

const db = name => 'http://127.0.0.1:9000/notes/' + name + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };

test('tooltip copies the current live cell, with a thin scrollbar and adjacent arrow', async ({ page, request, context }) => {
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
    await page.getByRole('button', { name: 'Tooltip copy live' }).hover();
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
    const copy = preview.getByRole('button', { name: 'Copy Tooltip copy live content' });
    const arrow = preview.getByRole('link', { name: 'Open Tooltip copy live page' });
    const c = await copy.boundingBox();
    const a = await arrow.boundingBox();
    expect(c.y).toBe(a.y);
    expect(a.x - c.x - c.width).toBe(4);
    await copy.click();
    await expect(preview.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(fixture);
    await expect(page).toHaveURL('/tooltip-copy-demo');
    await page.mouse.move(1, 1);
    await expect(preview).toBeHidden();
});

test('the preview corner stays open and C and O act on the preview', async ({ page, request, context }) => {
    const note = '$$tooltip-keys-source';
    const source = '**A preview, not the current page**';
    expect((await request.put(db('tooltip-keys-page'), { headers, data: { content: note } })).ok()).toBeTruthy();
    expect((await request.put(db('tooltip-keys-source'), { headers, data: { content: source } })).ok()).toBeTruthy();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/tooltip-keys-page');
    await page.getByRole('button', { name: 'Tooltip keys source' }).hover();
    const preview = page.getByRole('region', { name: 'Tooltip keys source' });
    await expect(preview).toBeVisible();
    const rect = await preview.boundingBox();
    await page.mouse.move(rect.x + rect.width - 12, rect.y - 18);
    await page.waitForTimeout(300);
    await expect(preview).toBeVisible();
    await page.keyboard.press('c');
    await expect(preview.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(source);
    await page.keyboard.press('o');
    await expect(page).toHaveURL('/tooltip-keys-source');
    expect(context.pages()).toHaveLength(1);
    await page.goBack();
    await expect(page).toHaveURL('/tooltip-keys-page');
    await page.getByRole('button', { name: 'Tooltip keys source' }).hover();
    await expect(preview).toBeVisible();
    const reopened = await preview.boundingBox();
    await page.mouse.move(reopened.x + reopened.width - 12, reopened.y - 18);
    await page.mouse.move(1, 1);
    await expect(preview).toBeHidden();
    await page.keyboard.press('c');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(note);
});

test('nested live HTML tooltip waits for the cell and embedded frame before revealing', async ({ page, request }) => {
    for (const [path, content] of [
        ['nested-tip-home', '$$nested-tip-inbox'],
        ['nested-tip-inbox', '$nested-tip-live'],
        ['nested-tip-live', '@trigger-inbox']
    ]) expect((await request.put(db(path), { headers, data: { content } })).ok()).toBeTruthy();

    let releaseCell, releaseImage;
    const cellGate = new Promise(resolve => { releaseCell = resolve; });
    const imageGate = new Promise(resolve => { releaseImage = resolve; });
    const imageUrl = 'https://preview-assets.example.test/pixel.png';
    await page.route('**/x/trigger-inbox', async route => {
        await cellGate;
        await route.fulfill({ json: { content: '<!doctype html><h1>Morning Coffee</h1><img src="' + imageUrl + '">' } });
    });
    await page.route(imageUrl, async route => {
        await imageGate;
        await route.fulfill({ contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>' });
    });
    try {
        await page.goto('/nested-tip-home');
        const requested = page.waitForRequest('**/x/trigger-inbox');
        await page.getByRole('button', { name: 'Nested tip inbox' }).hover();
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
    } finally {
        releaseCell();
        releaseImage();
    }
});
