import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const path = '/x/shortcuts';
const db = 'http://127.0.0.1:9000';
const ns = '?ns=demo-qkrs-default-rtdb';
const noteUrl = p => db + '/qkrsPages/' + encodeURIComponent(pageKey(p)) + '.json' + ns;
const headers = { Authorization: 'Bearer owner' };

test('shortcuts use the normal editor, with public read and owner-only writes', async ({ page, request }) => {
    expect((await request.put(db + '/qkrsConfig.json' + ns, { headers,
        data: { ownerAccess: true, ownerEmail: 'owner@example.test' } })).ok()).toBeTruthy();
    const content = ':lucide-search: **Search** `S`';
    expect((await request.put(noteUrl(path), { headers, data: { path, content, updatedAt: 1 } })).ok()).toBeTruthy();
    await page.goto(path);
    const note = page.locator('#staticContentViewer');
    await expect(note.locator('svg.lucide-search')).toBeVisible();
    await expect(note.getByRole('button', { name: 'S', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    expect((await request.put(noteUrl(path), { data: { path, content: 'visitor edit', updatedAt: 1 } })).status()).toBe(401);

    await page.evaluate(async () => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest('owner@example.test');
    });
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.locator('textarea');
    await expect(editor).toHaveValue(content);
    const changed = ':lucide-pencil: **Edit** `E`';
    await editor.fill(changed);
    await page.keyboard.press('Escape');
    await expect(note.locator('svg.lucide-pencil')).toBeVisible();
    await page.reload();
    await expect(note.getByText('Edit', { exact: true })).toBeVisible();
    expect((await request.get(noteUrl(path))).ok()).toBeTruthy();
    expect((await request.get(noteUrl('/x/reserved-fixture'))).status()).toBe(401);
    await page.goto('/x/reserved-fixture');
    await expect(page.getByText('This address is reserved for Quackers.')).toBeVisible();
});
