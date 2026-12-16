import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

test('the owner image list links to source notes and image files without thumbnails', async ({ page, request }) => {
    const id = 'e942f03c-b5cb-491f-90a9-d53330ce5834';
    const spare = 'a643b5c7-b59e-46ff-b800-34689af42eab';
    const db = 'http://127.0.0.1:9000/';
    const ns = '.json?ns=demo-qkrs-default-rtdb';
    const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
    const put = async (path, data) => expect((await request.put(db + path + ns, { headers, data: JSON.stringify(data) })).ok()).toBeTruthy();
    await put('qkrsConfig', { ownerAccess: true, ownerEmail: 'owner@example.test', imageNames: { [spare]: 'Pencil Sketch' } });
    for (const key of [id, spare]) await put('qkrsImages/' + key, 'iVBORw0KGgo');
    const path = '/image-index-source';
    const image = 'https://qk.rs/x/images/' + id + '.png';
    await put('qkrsPages/' + encodeURIComponent(pageKey(path)), { path, content: image, updatedAt: 1 });
    expect((await request.get(db + 'qkrsImages' + ns + '&shallow=true')).status()).toBe(401);
    const indexPath = '/images';
    await put('qkrsPages/' + encodeURIComponent(pageKey(indexPath)), { path: indexPath, content: 'All your images in one place.\n\n@images', updatedAt: 1 });
    await page.goto(indexPath);
    await expect(page.getByText('Sign in to view the image list.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'image-index-source' })).toHaveCount(0);
    await page.evaluate(async () => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest('owner@example.test');
    });
    const source = page.getByRole('link', { name: 'image-index-source', exact: true });
    await expect(source).toHaveAttribute('href', path);
    await expect(page.getByRole('link', { name: 'Open image for image-index-source' })).toHaveAttribute('href', image.replace('/x/images/', '/images/') + '?raw=1');
    await expect(page.locator('[data-note-image-index] .lucide-image')).not.toHaveCount(0);
    await expect(page.locator('[data-note-image-index]')).not.toContainText(' · ');
    await expect(page.getByText('Pencil Sketch', { exact: true })).toBeVisible();
    expect((await request.get(db + 'qkrsConfig/imageNames' + ns)).status()).toBe(401);
    await source.click();
    await expect(page).toHaveURL(path);
    await page.goBack();
    await expect(page).toHaveURL(indexPath);
    await expect(page.getByRole('link', { name: 'Open Pencil Sketch' }).and(page.locator('a[href$="' + spare + '.png?raw=1"]'))).toHaveAttribute('href', 'https://qk.rs/images/' + spare + '.png?raw=1');
    await expect(page.locator('#staticContentViewer img')).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.locator('textarea');
    await expect(editor).toHaveValue('All your images in one place.\n\n@images');
    await expect(page.getByText('Text above', { exact: true })).toHaveCount(0);
    await editor.fill('My images\n\n[My label](' + image + ')\n\n@images\n\nA regular note.');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'My label', exact: true })).toHaveAttribute('href', image);
    await expect(source).toHaveCount(0);
    await expect(page.getByText('A regular note.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('My images', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open Pencil Sketch' }).and(page.locator('a[href$="' + spare + '.png?raw=1"]'))).toBeVisible();
});

test('raw images resolve at the canonical path and old links redirect there', async ({ request }) => {
    const file = 'e942f03c-b5cb-491f-90a9-d53330ce5834.png';
    const id = file.slice(0, -4);
    const db = 'http://127.0.0.1:9000/qkrsImages/' + id + '.json?ns=demo-qkrs-default-rtdb';
    expect((await request.put(db, { headers: { Authorization: 'Bearer owner' }, data: '"iVBORw0KGgo="' })).ok()).toBeTruthy();
    for (const [old, dest] of [
        ['/x/images/' + file, '/images/' + file],
        ['/x/page-images/purse-pective.png', '/images/purse-pective.png']
    ]) {
        const redirect = await request.get(old + '?v=1', { maxRedirects: 0 });
        expect(redirect.status()).toBe(308);
        expect(redirect.headers().location).toBe(dest + '?v=1');
        const file = await request.get(dest);
        expect(file.ok()).toBeTruthy();
        expect(file.headers()['content-type']).toContain('image/png');
    }
});
