import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const OWNER_EMAIL = 'owner@example.test';
const dbUrl = path => 'http://127.0.0.1:9000/' + path + '.json?ns=demo-qkrs-default-rtdb';
const pageUrl = path => dbUrl('qkrsPages/' + encodeURIComponent(pageKey(path)));
const headers = { Authorization: 'Bearer owner' }; // Emulator fixture setup only.

test.beforeAll(async ({ request }) => {
    expect((await request.put(dbUrl('qkrsConfig'), {
        headers, data: { ownerEmail: OWNER_EMAIL, ownerAccess: true }
    })).ok()).toBeTruthy();
});
async function signIn(page, email) {
    await page.evaluate(async email => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest(email);
    }, email);
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeEnabled();
}

test('an unsaved draft survives a reload and resumes without replacing the saved page', async ({ page, request }) => {
    const path = '/recover-local-draft';
    const initial = { path, content: 'Last saved text', updatedAt: 1 };
    expect((await request.put(pageUrl(path), { headers, data: initial })).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await expect(editor).toHaveValue(initial.content);
    // Fail the save while keeping the page and authentication available.
    const block = route => route.request().method() === 'PUT' ? route.abort() : route.continue();
    const target = /:9000\/qkrsPages\/.*\.json/;
    await page.route(target, block);
    await editor.fill('Unsaved draft text');
    await expect(page.getByRole('alert')).toContainText(/fetch|save/i);
    await page.reload();
    await expect(page.getByText('You have an unsaved draft on this device.')).toBeVisible();
    await expect(page.locator('#staticContentViewer')).toContainText(initial.content);
    await page.getByRole('button', { name: 'Resume draft' }).click();
    await expect(editor).toHaveValue('Unsaved draft text');
    expect((await (await request.get(pageUrl(path), { headers })).json()).content).toBe(initial.content);
    await page.unroute(target, block);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.locator('#staticContentViewer')).toContainText('Unsaved draft text');
    await page.reload();
    await expect(page.locator('#staticContentViewer')).toContainText('Unsaved draft text');
    await expect(page.getByRole('button', { name: 'Resume draft' })).toHaveCount(0);
});

test('a local draft does not replace a newer saved page', async ({ page, request }) => {
    const path = '/recover-conflicting-draft';
    expect((await request.put(pageUrl(path), { headers,
        data: { path, content: 'Newer remote text', updatedAt: 1 }
    })).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    await page.evaluate(path => localStorage.setItem('qkrs:draft:v1:' + path,
        JSON.stringify({ base: 'Older saved text', content: 'My local text' })), path);
    await page.reload();
    await expect(page.getByText('This page has a newer saved version.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Review draft' }).click();
    const draft = page.getByRole('textbox', { name: 'Recovered draft' });
    await expect(draft).toHaveValue('My local text');
    await expect(draft).toHaveAttribute('readonly', '');
    await expect(page.locator('#staticContentViewer')).toContainText('Newer remote text');
    await page.getByRole('button', { name: 'Use saved version' }).click();
    await expect(draft).toHaveCount(0);
    expect((await (await request.get(pageUrl(path), { headers })).json()).content).toBe('Newer remote text');
});

test('editing cannot overwrite a remote save made after Edit opens', async ({ page, request }) => {
    const path = '/edit-concurrent-change';
    const save = content => request.put(pageUrl(path), { headers, data: { path, content, updatedAt: 1 } });
    expect((await save('Starting text')).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await expect(editor).toHaveValue('Starting text');
    expect((await save('New remote text')).ok()).toBeTruthy();
    await editor.fill('My edit from the old text');
    await expect(page.getByRole('alert')).toContainText('Your draft has not replaced it');
    expect((await (await request.get(pageUrl(path), { headers })).json()).content).toBe('New remote text');
    await page.reload();
    await expect(page.getByRole('button', { name: 'Review draft' })).toBeVisible();
});

test('normal typing keeps the native keyboard undo and redo stack', async ({ page, request }) => {
    const path = '/draft-undo';
    expect((await request.put(pageUrl(path), { headers,
        data: { path, content: 'Start', updatedAt: 1 }
    })).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page, OWNER_EMAIL);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await expect(editor).toHaveValue('Start');
    await editor.press('End');
    await page.keyboard.insertText(' here');
    await expect(editor).toHaveValue('Start here');
    await editor.press('ControlOrMeta+z');
    await expect(editor).toHaveValue('Start');
    await editor.press('ControlOrMeta+Shift+z');
    await expect(editor).toHaveValue('Start here');
});
