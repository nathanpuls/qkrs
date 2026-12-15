import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

test('X uses notebook typography and plain lists without changing note bullets', async ({ page, request }) => {
    const path = '/x-style-test-note';
    const url = 'http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb';
    expect((await request.put(url, { headers: { Authorization: 'Bearer owner' }, data: {
        path, content: '- Normal note bullet', updatedAt: 1
    } })).ok()).toBeTruthy();
    await page.goto(path);
    const note = page.locator('#staticContentViewer li');
    await expect(note).toHaveCSS('list-style-type', 'disc');
    const type = await note.evaluate(el => {
        const style = getComputedStyle(el);
        return [style.fontFamily, style.fontSize, style.lineHeight];
    });
    for (const path of ['/x', '/x/commands', '/x/shortcuts', '/x/about']) {
        await page.goto(path);
        const row = page.locator('ul li').first();
        await expect(row).toHaveCSS('list-style-type', 'none');
        const rowType = await row.evaluate(el => {
            const style = getComputedStyle(el);
            return [style.fontFamily, style.fontSize, style.lineHeight];
        });
        expect(rowType).toEqual(type);
    }
    await page.goto('/x/commands');
    const list = page.getByRole('list', { name: '' });
    await expect(list.getByRole('listitem')).toHaveText(['@hide-breadcrumbs', '@dark', '@grid', '@earthquake', '@trigger-inbox']);
    await expect(page.getByText(/put a command on its own line/i)).toHaveCount(0);
});
