import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const db = 'http://127.0.0.1:9000';
const ns = '?ns=demo-qkrs-default-rtdb';
const url = path => db + '/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json' + ns;
const headers = { Authorization: 'Bearer owner' };

test('X home is a regular editable note while application routes stay separate', async ({ page, request }) => {
    const path = '/x';
    const updatedAt = 1;
    const content = '[Pages](/x/pages)\n[Commands](/x/commands)';
    expect((await request.put(db + '/qkrsConfig.json' + ns, { headers,
        data: { ownerAccess: true, ownerEmail: 'owner@example.test' } })).ok()).toBeTruthy();
    expect((await request.put(url(path), { headers, data: { path, content, updatedAt } })).ok()).toBeTruthy();
    await page.goto(path);
    await expect(page.getByRole('link', { name: 'Pages', exact: true })).toHaveAttribute('href', '/x/pages');
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    expect((await request.put(url(path), { data: { path, content, updatedAt } })).status()).toBe(401);

    await page.evaluate(async () => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest('owner@example.test');
    });
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.locator('textarea');
    await expect(editor).toHaveValue(content);
    await editor.fill(content + '\n\nA normal note.');
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(page.getByText('A normal note.')).toBeVisible();
    await page.getByRole('link', { name: 'Commands', exact: true }).click();
    await expect(page).toHaveURL('/x/commands');
    expect((await request.get(url('/x/reserved-fixture'))).status()).toBe(401);
});
