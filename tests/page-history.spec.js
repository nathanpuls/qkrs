import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';
import { historyPath, savePageWithHistory } from '../src/lib/page-history.js';

const email = 'owner-history@example.test';
const connection = '12345678-1234-1234-1234-123456789abc';
const admin = { Authorization: 'Bearer owner' }; // Emulator fixture setup only.
function urlFor(location, token) {
    const key = location.split('/').map(encodeURIComponent).join('/');
    const url = new URL('http://127.0.0.1:9000/' + key + '.json');
    url.searchParams.set('ns', 'demo-qkrs-default-rtdb');
    if (token) url.searchParams.set('auth', token);
    return url;
}
test.beforeAll(async ({ request }) => {
    expect((await request.put(urlFor('qkrsConfig').href, {
        headers: admin, data: { ownerEmail: email, ownerAccess: true, versionHistoryEnabled: true, mcpConnection: connection }
    })).ok()).toBeTruthy();
});
test.afterAll(async ({ request }) => {
    // Other suites test the older rules path.
    await request.delete(urlFor('qkrsConfig/versionHistoryEnabled').href, { headers: admin });
});
async function signIn(page, address = email) {
    return page.evaluate(async address => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        return signInForTest(address);
    }, address);
}
async function edit(page, text) {
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Page source' }).fill(text);
    await page.getByRole('button', { name: 'View' }).click();
    await expect(page.locator('#staticContentViewer')).toContainText(text);
}

test('owner can preview and restore a previous version without losing the latest save', async ({ page, request }) => {
    const path = '/history-roundtrip';
    await request.delete(urlFor(historyPath(path)).href, { headers: admin });
    expect((await request.put(urlFor('notes/history-roundtrip').href, { headers: admin, data: { content: 'Legacy original' } })).ok()).toBeTruthy();
    await page.goto(path);
    await signIn(page);
    await edit(page, 'First modern save');
    await edit(page, 'Second modern save');
    await page.getByRole('button', { name: 'Version history', exact: true }).click();
    const history = page.getByRole('region', { name: 'Version history' });
    await expect(history.locator('li')).toHaveCount(3);
    await history.getByRole('button', { name: 'Previous page' }).click();
    await expect(history.getByRole('textbox', { name: 'Version preview' })).toHaveValue('Legacy original');
    await expect(page.locator('#staticContentViewer')).toContainText('Second modern save');
    await history.getByRole('button', { name: 'Restore this version' }).click();
    await expect(page.locator('#staticContentViewer')).toContainText('Legacy original');
    const archived = await (await request.get(urlFor(historyPath(path)).href, { headers: admin })).json();
    expect(archived.map(entry => entry.content)).toEqual(['Legacy original', 'First modern save', 'Second modern save', 'Legacy original']);
    expect((await request.get(urlFor(historyPath(path)).href)).status()).toBeGreaterThanOrEqual(400);
    const other = await signIn(page, 'other-history@example.test');
    expect((await request.get(urlFor(historyPath(path), other).href)).status()).toBeGreaterThanOrEqual(400);
});

test('MCP-style writes retain only twenty versions and a revoked connection cannot change either location', async ({ page, request }) => {
    const path = '/history-mcp-retention';
    await page.goto(path);
    const token = await signIn(page);
    const write = content => savePageWithHistory({ path, content,
        urlFor: loc => urlFor(loc, token), fetch, extra: { 'qkrsConfig/mcpLastWrite': connection } });
    for (let i = 1; i <= 22; i++) await write('Version ' + i);
    const versionsUrl = urlFor(historyPath(path)).href;
    const pageUrl = urlFor('qkrsPages/' + pageKey(path)).href;
    const before = await (await request.get(versionsUrl, { headers: admin })).json();
    expect(before.map(entry => entry.content)).toEqual(Array.from({ length: 20 }, (_, i) => 'Version ' + (i + 3)));
    expect((await request.put(urlFor('qkrsConfig/mcpConnection').href, { headers: admin, data: JSON.stringify('98765432-1234-1234-1234-123456789abc') })).ok()).toBeTruthy();
    try {
        await expect(write('Revoked write')).rejects.toThrow();
        expect((await (await request.get(pageUrl)).json()).content).toBe('Version 22');
        expect(await (await request.get(versionsUrl, { headers: admin })).json()).toEqual(before);
    } finally {
        expect((await request.put(urlFor('qkrsConfig/mcpConnection').href, { headers: admin, data: JSON.stringify(connection) })).ok()).toBeTruthy();
    }
});

test('simultaneous writes cannot replace the newest page or drop its history', async ({ page, request }) => {
    const path = '/history-race';
    await page.goto(path);
    const token = await signIn(page);
    const write = (content, transport = fetch) => savePageWithHistory({
        path, content, urlFor: loc => urlFor(loc, token), fetch: transport
    });
    await write('Original');
    let letWrite;
    const gate = new Promise(resolve => { letWrite = resolve; });
    let reachedWrite;
    const ready = new Promise(resolve => { reachedWrite = resolve; });
    const slow = write('Earlier editor', async (url, options) => {
        if (options.method === 'PATCH') {
            reachedWrite();
            await gate;
        }
        return fetch(url, options);
    });
    const rejected = expect(slow).rejects.toThrow(/changed elsewhere/);
    await ready;
    try {
        await write('Latest save');
    } finally {
        letWrite();
    }
    await rejected;
    const archived = await (await request.get(urlFor(historyPath(path)).href, { headers: admin })).json();
    expect(archived.map(entry => entry.content)).toEqual(['Original', 'Latest save']);
});
