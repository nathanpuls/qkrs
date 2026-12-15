import { test, expect } from '@playwright/test';

const db = name => 'http://127.0.0.1:9000/notes/' + name + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };

test('tooltip copies the current live cell, with a thin scrollbar and adjacent arrow', async ({ page, request, context }) => {
    const fixture = ('<!doctype html>\n<p>Long sample</p>\n').repeat(45);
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
