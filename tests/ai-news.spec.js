import { expect, test } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';
import { parseAiNews } from '../src/lib/server/ai-news.js';

const first = 'https://www.techmeme.com/261215/p1#a261215p1';
const item = (title, url, date = 'Tue, 15 Dec 2026 19:26:00 -0500') =>
    '<item><title>' + title + '</title><link>' + url + '</link><pubDate>' + date + '</pubDate></item>';

test('filters RSS to recent AI stories, decodes text, and validates destinations', () => {
    const next = first.replaceAll('p1', 'p2');
    const xml = '<rss><channel>' +
        item('OpenAI &amp; Gemini (Test Writer/Publisher)', first, 'Tue, 15 Dec 2026 14:00:00 -0500') +
        item('Claude model launch', next) + item('Claude model launch', next) +
        item('Tesla launches a car', first.replaceAll('p1', 'p3')) +
        item('AI startup raised $1M', first.replaceAll('p1', 'p4')) +
        item('ChatGPT special report', 'https://www.techmeme.com.example/261215/p1#a261215p1') +
        '</channel></rss>';
    expect(parseAiNews(xml)).toEqual([
        expect.objectContaining({ title: 'Claude model launch', url: next, publisher: 'Techmeme' }),
        expect.objectContaining({ title: 'OpenAI & Gemini', url: first, publisher: 'Publisher' })
    ]);
});

test('an editable Markdown note shows plain-text headlines and linked attribution', async ({ page, request }) => {
    const path = '/ai-news-fixture';
    const response = await request.put('http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb', {
        headers: { Authorization: 'Bearer owner' },
        data: { path, content: '# AI news\n\n@ai-news\n\nNotebook text', updatedAt: 1 }
    });
    expect(response.ok()).toBeTruthy();
    await page.route('**/x/ai-news', route => route.fulfill({ json: { stories: [
        { title: 'AI <em>headline</em>', publisher: 'Example publisher', url: first },
        { title: 'Invalid link', publisher: 'Example publisher', url: 'javascript:alert(1)' }
    ] } }));
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'AI news' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'AI <em>headline</em>' })).toHaveAttribute('href', first);
    await expect(page.getByText('Example publisher')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Techmeme', exact: true })).toBeVisible();
    await expect(page.getByText('Notebook text')).toBeVisible();
    await expect(page.getByText('Invalid link')).toHaveCount(0);
});
