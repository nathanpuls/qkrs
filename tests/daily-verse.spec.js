import { expect, test } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

test('the daily verse appears in a regular note, with no markup from the feed', async ({ page, request }) => {
    const path = '/daily-verse-fixture';
    const saved = await request.put('http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb', {
        headers: { Authorization: 'Bearer owner' },
        data: { path, content: '# Verse of the Day\n\n@verse-of-the-day\n\nNotebook text', updatedAt: 1 }
    });
    expect(saved.ok()).toBeTruthy();
    await page.route('**/x/verse-of-the-day', route => route.fulfill({ json: {
        text: 'Example <em>verse</em>', reference: 'Luke 1:30', version: 'NIV',
        url: 'https://www.biblegateway.com/passage/?search=Luke+1%3A30&version=NIV'
    } }));
    await page.goto(path);
    await expect(page.getByText('Example <em>verse</em>', { exact: true })).toBeVisible();
    await expect(page.getByText('Notebook text', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Luke 1:30 (NIV)' })).toHaveAttribute('href', /biblegateway\.com\/passage/);
    await expect(page.getByRole('link', { name: 'Powered by BibleGateway.com' })).toBeVisible();
});
