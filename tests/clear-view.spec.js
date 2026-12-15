import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const host = '/clear-view-fixture';
const original = '# Keep a copy\n\nAnother line.';
const db = 'http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(host)) + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };
const owner = 'owner@example.test';
const saved = async request => (await (await request.get(db, { headers })).json())?.content;
async function seed(page, request, signIn = true) {
    expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
        { headers, data: { ownerEmail: owner, ownerAccess: true } })).ok()).toBeTruthy();
    expect((await request.put(db, { headers, data: { path: host, content: original, updatedAt: 1 } })).ok()).toBeTruthy();
    await page.goto(host);
    if (signIn) {
        await page.evaluate(async email => {
            const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
            await signInForTest(email);
        }, owner);
        await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
    }
    await expect(page.getByRole('heading', { name: 'Keep a copy' })).toBeVisible();
}

test('X clears the note in View and Undo restores it even after refresh', async ({ page, request }) => {
    await seed(page, request);
    await page.keyboard.press('x');
    await expect(page.getByText('Page cleared.', { exact: true })).toBeVisible();
    await expect.poll(() => saved(request)).toBe('');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Keep a copy' })).toBeVisible();
    await expect.poll(() => saved(request)).toBe(original);
    await page.locator('body').evaluate(el => { document.activeElement?.blur(); el.focus(); });
    await page.keyboard.press('x');
    await expect.poll(() => saved(request)).toBe('');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
    await page.keyboard.press('Meta+z');
    await expect(page.getByRole('heading', { name: 'Keep a copy' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
    await page.keyboard.press('Meta+Shift+z');
    await expect.poll(() => saved(request)).toBe('');
});

test('X does not clear while signed out, searching, editing, or cutting', async ({ page, request }) => {
    await seed(page, request, false);
    await page.keyboard.press('x');
    expect(await saved(request)).toBe(original);
    await page.evaluate(async email => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest(email);
    }, owner);
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
    await page.keyboard.press('Meta+x');
    await page.keyboard.press('s');
    const search = page.getByRole('textbox', { name: 'Page name' });
    await search.press('x');
    await expect(search).toHaveValue('x');
    expect(await saved(request)).toBe(original);
    await search.press('Escape');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await editor.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
    await editor.press('x');
    await expect(editor).toHaveValue(original + 'x');
    await expect.poll(() => saved(request)).toBe(original + 'x');
});

test('X leaves the note intact if a private recovery copy cannot be saved', async ({ page, request }) => {
    await page.addInitScript(() => {
        const open = indexedDB.open.bind(indexedDB);
        indexedDB.open = (name, version) => {
            if (name === 'qkrs-page-history') throw new Error('History storage denied');
            return open(name, version);
        };
    });
    await seed(page, request);
    await page.keyboard.press('x');
    await expect(page.getByRole('alert')).toHaveText(/Could not clear the page/);
    expect(await saved(request)).toBe(original);
});

test('X never clears an unseen newer version', async ({ page, request }) => {
    await seed(page, request);
    const newer = 'Saved in another tab.';
    let wrote = false;
    await page.route('http://127.0.0.1:9000/qkrsPages/**', async route => {
        if (!wrote && route.request().method() === 'PUT' && route.request().headers()['if-match']) {
            wrote = true;
            expect((await request.put(db, { headers, data: {path: host, content: newer, updatedAt: 2} })).ok()).toBeTruthy();
        }
        await route.continue();
    });
    await page.keyboard.press('x');
    await expect(page.getByRole('alert')).toHaveText(/page changed elsewhere/i);
    expect(wrote).toBe(true);
    expect(await saved(request)).toBe(newer);
});
