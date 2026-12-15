import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const owner = 'owner@example.test';
const headers = { Authorization: 'Bearer owner' };
const db = 'http://127.0.0.1:9000';
const ns = '?ns=demo-qkrs-default-rtdb';

test('the dedicated page starts focused and searches without opening a toolbar', async ({ page, request }) => {
    const target = '/search-start-fixture';
    expect((await request.put(db + '/qkrsConfig.json' + ns, { headers, data: { ownerEmail: owner, ownerAccess: true } })).ok()).toBeTruthy();
    expect((await request.put(db + '/qkrsPages/' + encodeURIComponent(pageKey(target)) + '.json' + ns,
        { headers, data: { path: target, content: 'Notebook test page.', updatedAt: 1 } })).ok()).toBeTruthy();
    await page.goto('/s');
    const box = page.getByRole('textbox', { name: 'Page name' });
    await expect(box).toBeFocused();
    await expect(page.getByRole('search')).toBeVisible();
    await expect(page.getByRole('button', { name: 'More options' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: target.slice(1) })).toHaveCount(0);
    await page.evaluate(async email => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest(email);
    }, owner);
    await expect(box).toBeFocused();
    await page.keyboard.type('search-start');
    await expect(page.getByRole('link', { name: target.slice(1), exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(box).toHaveValue('');
    await expect(box).toBeFocused();
    await page.keyboard.type('search-start');
    await expect(page.getByRole('link', { name: target.slice(1), exact: true })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(target);
    await expect(page.getByText('Notebook test page.')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL('/s');
    await expect(box).toBeFocused();
});

test('signed-out search opens a known exact page without exposing the index', async ({ page, request }) => {
    const path = '/exact-search-start-fixture';
    expect((await request.put(db + '/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json' + ns,
        { headers, data: { path, content: 'Find this by exact match.', updatedAt: 1 } })).ok()).toBeTruthy();
    await page.goto('/s');
    const box = page.getByRole('textbox', { name: 'Page name' });
    await expect(box).toBeFocused();
    await box.fill(path.slice(1, -1));
    await expect(page.getByText('No matches', { exact: true })).toBeVisible();
    await box.fill(path.slice(1));
    await expect(page.getByRole('link', { name: path.slice(1), exact: true })).toBeVisible();
});
