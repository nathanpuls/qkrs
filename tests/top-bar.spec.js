import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const ns = '?ns=demo-qkrs-default-rtdb';
const db = 'http://127.0.0.1:9000';
const headers = { Authorization: 'Bearer owner' };
async function save(request, path, content) {
    expect((await request.put(db + '/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json' + ns,
        { headers, data: { path, content, updatedAt: 1 } })).ok()).toBeTruthy();
}

test('Settings hides the whole breadcrumb bar across regular, app and HTML pages', async ({ page, request }) => {
    const note = '/top-bar-fixture';
    const html = '/top-bar-html-fixture';
    await save(request, note, 'Note contents.');
    await save(request, html, '<!doctype html><body>HTML contents.</body>');
    const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumbs' });
    await page.goto(note);
    await expect(breadcrumbs.getByRole('link', { name: 'Home' })).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const toggle = page.getByRole('checkbox', { name: 'Show breadcrumbs and logo' });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(breadcrumbs).toHaveCount(0);
    await page.reload();
    await expect(toggle).not.toBeChecked();
    for (const path of [note, '/x/about', html]) {
        await page.goto(path);
        await expect(breadcrumbs).toHaveCount(0);
        if (path === html) {
            const frame = page.locator('iframe[title="Standalone HTML page"]');
            await expect(frame.contentFrame().getByText('HTML contents.')).toBeVisible();
            expect((await frame.boundingBox()).height).toBe(page.viewportSize().height);
        }
    }
    await page.goto('/x/settings');
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(breadcrumbs.getByRole('link', { name: 'Home' })).toBeVisible();
    await page.goto(note);
    await expect(breadcrumbs).toBeVisible();
});

test('copy shortcuts show a toast only when the toolbar cannot show its checkmark', async ({ page, request }) => {
    const path = '/copy-hidden-fixture';
    await save(request, path, 'This text is copied.');
    await page.addInitScript(() => {
        Object.defineProperty(navigator.clipboard, 'writeText', {
            value: async text => { window.lastCopy = text; }
        });
    });
    await page.goto(path);
    await expect(page.getByText('This text is copied.')).toBeVisible();
    await page.getByRole('button', { name: 'Copy content' }).click();
    await expect(page.getByRole('button', { name: 'Copy content' }).locator('.lucide-check')).toBeVisible();
    await expect(page.getByText('Copied content', { exact: true })).toHaveCount(0);
    await page.keyboard.press('t');
    await expect(page.getByRole('button', { name: 'Show toolbar' })).toBeVisible();
    await page.keyboard.press('c');
    await expect(page.getByRole('status')).toHaveText('Copied content');
    expect(await page.evaluate(() => window.lastCopy)).toBe('This text is copied.');
    await page.keyboard.press('l');
    await expect(page.getByRole('status')).toHaveText('Copied link');
    expect(await page.evaluate(() => window.lastCopy)).toBe(page.url());
    await page.keyboard.press('t');
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('status')).toHaveCount(0);
});
