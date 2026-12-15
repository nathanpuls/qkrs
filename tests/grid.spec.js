import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const db = path => 'http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };

test('grid keeps page references in source order and renders live HTML tiles', async ({ page, request }) => {
    const host = '/grid-ui-fixture';
    const paths = Array.from({length: 9}, (_, i) => '/grid-ui-fixture/card-' + (i + 1));
    async function save(path, content) {
        expect((await request.put(db(path), { headers, data: { path, content, updatedAt: Date.now() } })).ok()).toBeTruthy();
    }
    for (const [i, path] of paths.entries()) {
        await save(path, i === 0 ?
            '<!doctype html><script>addEventListener("DOMContentLoaded",()=>{document.querySelector("p").textContent="Live app"})</script><p>Waiting</p>' :
            'Content ' + (i + 1));
    }
    const note = order => 'Above the grid\n\n' + order.map(p => '=' + p.slice(1)).join('\n') + '\n\nBelow the grid\n\n@grid';
    await save(host, note(paths));
    await page.setViewportSize({width:1280,height:850});
    await page.goto(host);
    const grid = page.getByRole('region', {name:'Page grid', exact:true});
    const cards = grid.getByRole('article');
    await expect(cards).toHaveCount(9);
    await expect(page.getByText('Above the grid', {exact:true})).toBeVisible();
    await expect(page.getByText('Below the grid', {exact:true})).toBeVisible();
    await expect(page.getByText('@grid', {exact:true})).toHaveCount(0);
    await expect(cards.first().locator('iframe').contentFrame().getByText('Live app')).toBeVisible();
    const columns = () => grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    expect(await columns()).toBe(3);
    const first = await cards.first().boundingBox();
    expect(Math.abs(first.width - first.height)).toBeLessThan(1);
    await page.setViewportSize({width:390,height:690});
    expect(await columns()).toBe(1);
    expect(await page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await save(host, note([...paths].reverse()));
    await expect(cards.first().getByRole('link')).toHaveAttribute('href', paths.at(-1));
    await expect(cards.first().getByText('Content 9')).toBeVisible();
    await save(host, '@grid\n=' + paths[0].slice(1));
    await expect(cards).toHaveCount(1);
    await expect(cards.first().locator('iframe').contentFrame().getByText('Live app')).toBeVisible();
    await expect(page.getByTitle('Standalone HTML page')).toHaveCount(0);
    await cards.first().getByRole('link').click();
    await expect(page).toHaveURL(path => path.pathname === paths[0]);
});
