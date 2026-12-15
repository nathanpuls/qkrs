import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

test('the owner image list shows one link per image without thumbnails', async ({ page, request }) => {
    const id = 'e942f03c-b5cb-491f-90a9-d53330ce5834';
    const spare = 'a643b5c7-b59e-46ff-b800-34689af42eab';
    const db = 'http://127.0.0.1:9000/';
    const ns = '.json?ns=demo-qkrs-default-rtdb';
    const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
    const put = async (path, data) => expect((await request.put(db + path + ns, { headers, data: JSON.stringify(data) })).ok()).toBeTruthy();
    await put('qkrsConfig', { ownerAccess: true, ownerEmail: 'owner@example.test' });
    for (const key of [id, spare]) await put('qkrsImages/' + key, 'iVBORw0KGgo');
    const path = '/image-index-source';
    const image = 'https://qk.rs/x/images/' + id + '.png';
    await put('qkrsPages/' + encodeURIComponent(pageKey(path)), { path, content: image, updatedAt: 1 });
    expect((await request.get(db + 'qkrsImages' + ns + '&shallow=true')).status()).toBe(401);
    await page.goto('/x/images');
    await expect(page.getByText('Sign in to view this index.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'image-index-source' })).toHaveCount(0);
    await page.evaluate(async () => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest('owner@example.test');
    });
    const source = page.getByRole('link', { name: 'image-index-source', exact: true });
    await expect(source).toHaveAttribute('href', image);
    await expect(page.getByRole('link', { name: 'Image a643b5c7' })).toHaveAttribute('href', 'https://qk.rs/x/images/' + spare + '.png');
    await expect(page.locator('.index-content img')).toHaveCount(0);
});
