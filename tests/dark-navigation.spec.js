import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

for (const from of ['/x/about', '/x/shortcuts']) {
    test('dark notes keep their theme after navigating from ' + from, async ({ page, request }) => {
        const path = '/dark-navigation-fixture';
        const url = 'http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb';
        expect((await request.put(url, { headers: { Authorization: 'Bearer owner' }, data: {
            path, content: '@dark\n\nDark note fixture.', updatedAt: 1
        } })).ok()).toBeTruthy();

        await page.goto(from);
        await page.evaluate(() => { window.qkSameDocument = true; });
        await page.getByRole('button', { name: 'Search', exact: true }).click();
        await page.getByRole('textbox', { name: 'Page name' }).fill(path.slice(1));
        await page.getByRole('link', { name: path.slice(1), exact: true }).click();
        await expect(page).toHaveURL(path);
        expect(await page.evaluate(() => window.qkSameDocument)).toBe(true);
        await expect(page.getByText('Dark note fixture.')).toBeVisible();
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        await expect(page.locator('body')).toHaveCSS('color', 'rgb(255, 255, 255)');
    });
}
