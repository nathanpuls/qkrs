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
    for (const path of ['/x/commands', '/x/about']) {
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

test('owners can edit X copy and display labels without changing generated links', async ({ page, request }) => {
    expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
        { headers: { Authorization: 'Bearer owner' }, data: { ownerAccess: true, ownerEmail: 'owner@example.test' } })).ok()).toBeTruthy();
    await page.goto('/x/commands');
    await expect(page.getByRole('link', { name: '@grid', exact: true })).toHaveAttribute('href', '/@grid');
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    await page.evaluate(async () => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest('owner@example.test');
    });
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Text above').fill('My quick references');
    await page.getByLabel('@grid', { exact: true }).fill('Nine tiles ↗');
    await page.getByLabel('Text below').fill('End of my list');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const grid = page.getByRole('link', { name: 'Nine tiles ↗', exact: true });
    await expect(grid).toHaveAttribute('href', '/@grid');
    await expect(page.getByText('My quick references')).toBeVisible();
    await expect(page.getByText('End of my list')).toBeVisible();
    await page.reload();
    await expect(grid).toBeVisible();
    await page.goto('/x/pages');
    await expect(page.getByRole('link', { name: /_qkrs-ui/ })).toHaveCount(0);
    await page.goto('/_qkrs-ui/x/commands');
    await expect(page.getByText('This address is reserved for Quackers.')).toBeVisible();
});

test('the Hashtags index link looks like its neighbors, not like a tag', async ({ page, request }) => {
    const path = '/x';
    const url = 'http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb';
    expect((await request.put(url, { headers: { Authorization: 'Bearer owner' }, data: {
        path, content: '[Pages](/x/pages)\n[Hashtags](/x/hashtags)\n#sample', updatedAt: 1
    } })).ok()).toBeTruthy();
    await page.goto(path);
    const note = page.locator('#staticContentViewer');
    const pages = note.getByRole('link', { name: 'Pages', exact: true });
    const hashtags = note.getByRole('link', { name: 'Hashtags', exact: true });
    const style = await pages.evaluate(link => {
        const css = getComputedStyle(link);
        return { weight: css.fontWeight, decoration: css.textDecorationLine };
    });
    await expect(hashtags).toHaveCSS('font-weight', style.weight);
    await expect(hashtags).toHaveCSS('text-decoration-line', style.decoration);
    await expect(note.getByRole('link', { name: '#sample', exact: true })).toHaveCSS('font-weight', '600');
});
