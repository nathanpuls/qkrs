import { test, expect } from '@playwright/test';
const db = name => 'http://127.0.0.1:9000/notes/' + name + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };
const cell = '<!DOCTYPE html><html><head><style>body{background:#0b1d16}</style></head><body><h1>The Magic of Christmas</h1><script>document.body.dataset.ran="yes"</script></body></html>';

test.beforeEach(async ({ page, request }) => {
    for (const [slug, content] of Object.entries({
        'variable-html-inbox': '$variable-html-bridge',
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

test('full HTML stays embedded when there is other content or a tooltip', async ({ page }) => {
    await page.route('**/x/trigger-inbox', route => route.fulfill({ json: { content: cell } }));
    await page.goto('/variable-html-mixed');
    await expect(page.getByText('A normal note')).toBeVisible();
    const frame = page.frameLocator('iframe[title="Embedded HTML page"]');
    await expect(frame.getByRole('heading', { name: 'The Magic of Christmas' })).toBeVisible();
    await expect(page.locator('.page-heading')).toBeVisible();
    await page.goto('/variable-html-popup');
    await page.getByRole('button', { name: 'Variable html sheet' }).hover();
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
