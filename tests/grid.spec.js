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

test('grid fits compact HTML and tall images and keeps nested labels and dark styling', async ({ page, request }) => {
    const host = '/grid-fit-fixture';
    const items = {
        [host]: '@grid\n=grid-fit-fixture/weather\n=grid-fit-fixture/links\n=grid-fit-fixture/comic',
        [host + '/weather']: '<!doctype html><style>body{margin:0;min-height:100vh;display:grid;place-items:center}main{height:290px}</style><main>Weather details</main>',
        [host + '/links']: '@dark\n\nDark links',
        [host + '/comic']: 'http://127.0.0.1:5173/grid-tall-comic.png'
    };
    for (const [path, content] of Object.entries(items)) {
        expect((await request.put(db(path), { headers, data: { path, content, updatedAt: Date.now() } })).ok()).toBeTruthy();
    }
    await page.route('**/grid-tall-comic.png', r => r.fulfill({
        contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="850"><rect width="300" height="850" fill="pink"/></svg>'
    }));
    for (const viewport of [{width:1280,height:800},{width:680,height:800},{width:390,height:680}]) {
        await page.setViewportSize(viewport);
        await page.goto(host);
        const grid = page.getByRole('region', {name:'Page grid',exact:true});
        const tiles = grid.getByRole('article');
        const weather = tiles.nth(0).locator('iframe');
        await expect(weather.contentFrame().getByText('Weather details')).toBeVisible();
        await expect.poll(() => weather.contentFrame().locator('html').evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
        await expect(tiles.nth(1).getByRole('link', {name:'grid fit fixture/links'})).toBeVisible();
        await expect(tiles.nth(1)).toHaveCSS('background-color','rgb(0, 0, 0)');
        const image = tiles.nth(2).getByRole('img');
        await expect(image).toBeVisible();
        expect(await image.evaluate(el => el.getBoundingClientRect().height <= el.parentElement.clientHeight + 1)).toBeTruthy();
        for (const content of await grid.locator('.page-grid-content').all()) {
            expect(await content.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
        }
    }
});
