import { test, expect } from '@playwright/test';
import { getCompletion, pageKey } from '../src/lib/notes.js';

test('snippet autocomplete starts at a token boundary in prose', () => {
    for (const text of ['.', 'Try .template/in', 'Try /template/in', 'Try =template/in']) {
        expect(getCompletion(text, text.length)?.token).toBe(text.split(' ').at(-1));
    }
    for (const text of ['A sentence.', 'qk.rs', 'https://qk.rs/.invite', '`code .invite', '```js\n.invite', '/*\n.invite', '<!doctype html>\n.invite']) {
        expect(getCompletion(text, text.length)).toBeNull();
    }
});

const owner = 'owner@example.test';
const headers = { Authorization: 'Bearer owner' };
const db = path => 'http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb';

async function fixture(page, request) {
    const source = '/picker-fixture/invite';
    const host = '/picker-fixture';
    const body = 'First paragraph.\n\nSecond **paragraph**.';
    expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
        { headers, data: { ownerEmail: owner, ownerAccess: true } })).ok()).toBeTruthy();
    const save = async (path, content) => expect((await request.put(db(path), { headers, data: { path, content, updatedAt: Date.now() } })).ok()).toBeTruthy();
    await save(source, body);
    await save(host, '');
    await page.goto(host);
    await page.evaluate(async email => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        await signInForTest(email);
    }, owner);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    return { source, host, body, save, input: page.getByRole('textbox', { name: 'Page source' }),
        menu: page.getByRole('group', { name: 'Page and variable suggestions' }) };
}

test('dot, slash and equal choose the same page with three distinct outcomes', async ({ page, request }) => {
    const { source, host, body, save, input, menu } = await fixture(page, request);
    const choice = source.slice(1);
    for (const prefix of ['.', '/', '=']) {
        await input.fill(prefix);
        await expect(menu.getByRole('button', { name: choice, exact: true })).toBeVisible();
        await input.fill(prefix + choice);
        await input.press('Space');
        await expect(input).toHaveValue(prefix + choice + ' ');
        await expect(menu).toBeHidden();
    }

    await input.fill('.' + choice);
    await expect(menu.getByRole('link', { name: 'Open ' + choice })).toHaveAttribute('href', source);
    await input.press('Enter');
    await expect(input).toHaveValue(body);
    await input.press('Meta+z');
    await expect(input).toHaveValue('.' + choice);
    await input.press('Meta+Shift+z');
    await expect(input).toHaveValue(body);

    await input.fill('/' + choice.slice(0, -2));
    await input.press('Enter');
    await expect(input).toHaveValue(source);
    await input.fill(body + '\n\n' + source + '\n\n=' + choice);
    await input.press('Enter');
    const saved = body + '\n\n' + source + '\n\n=' + choice;
    await expect(input).toHaveValue(saved);
    await expect(menu).toBeHidden();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect.poll(async () => (await (await request.get(db(host), { headers })).json())?.content).toBe(saved);
    await expect(page.locator('#staticContentViewer').getByText('First paragraph.', { exact: true })).toHaveCount(2);
    await save(source, 'Updated text.');
    await expect(page.locator('#staticContentViewer').getByText('Updated text.', { exact: true })).toBeVisible();
    await expect(page.locator('#staticContentViewer').getByText('First paragraph.', { exact: true })).toHaveCount(1);
});

test('snippet arrow opens its source without inserting it', async ({ page, request }) => {
    const { source, host, input, menu } = await fixture(page, request);
    await input.fill('.' + source.slice(1));
    await menu.getByRole('link', { name: 'Open ' + source.slice(1) }).click();
    await expect(page).toHaveURL(source);
    expect((await (await request.get(db(host), { headers })).json()).content).toBe('.' + source.slice(1));
});

test('block references preserve source paragraph spacing', async ({ page, request }) => {
    const source = '/spacing-source-fixture';
    const alias = '/spacing-alias-fixture';
    for (const [path, content] of [[source, 'Name\nRole\n\nContact details.'], [alias, '=spacing-source-fixture ']]) {
        expect((await request.put(db(path), { headers, data: { path, content, updatedAt: 1 } })).ok()).toBeTruthy();
    }
    const measurements = async path => {
        await page.goto(path);
        const paragraphs = page.locator('#staticContentViewer p');
        await expect(paragraphs).toHaveCount(2);
        return paragraphs.evaluateAll(nodes => {
            const origin = document.querySelector('#staticContentViewer').getBoundingClientRect().top;
            return nodes.map(el => ({ top: el.getBoundingClientRect().top - origin, height: el.getBoundingClientRect().height }));
        });
    };
    expect(await measurements(alias)).toEqual(await measurements(source));
});

test('page picker stays near the token with a compact, unified row', async ({ page, request }) => {
    const { input, menu, save } = await fixture(page, request);
    for (let i = 0; i < 12; i++) {
        await save('/sizing-fixture/' + i + '-' + 'wide-name-'.repeat(24), 'Text');
    }
    await page.reload();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const lead = 'Start here, then type ';
    await input.fill(lead + '.sizi');
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    const anchor = await input.evaluate(async el => {
        const { tokenPosition } = await import('/src/lib/textarea-position.js');
        return tokenPosition(el, {start: el.value.indexOf('.'), end: el.value.length});
    });
    expect(box.width).toBeLessThanOrEqual(288);
    expect(box.height).toBeLessThanOrEqual(220);
    expect(Math.abs(box.x - anchor.left)).toBeLessThan(2);
    const row = menu.locator('.suggestion-row.selected');
    const [arrow, label] = await Promise.all([row.getByRole('link').boundingBox(), row.getByRole('button').boundingBox()]);
    expect(arrow.x).toBeLessThan(label.x);
    await expect(row.getByRole('link')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    for (const marker of ['/', '=']) {
        await input.fill(lead + marker + 'sizi');
        await expect(row.getByRole('link')).toHaveAttribute('href', /sizing-fixture/);
        const other = await menu.boundingBox();
        expect(Math.abs(other.x - box.x)).toBeLessThan(2);
        expect(other.width).toBe(box.width);
        const otherArrow = await row.getByRole('link').boundingBox();
        expect(otherArrow.x).toBe(arrow.x);
        await expect(row.getByRole('link')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }

});

test('a stationary mouse never adds a second picker highlight', async ({ page, request }) => {
    const { input, menu, save } = await fixture(page, request);
    await save('/picker-h-sample-one', 'One.');
    await save('/picker-h-sample-two', 'Two.');
    await page.reload();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const text = '.picker-h-sample';
    await input.fill(text);
    await expect(menu.locator('.selected')).toHaveText('picker-h-sample-one');
    const second = menu.getByRole('button', { name: 'picker-h-sample-two', exact: true });
    const bounds = await second.boundingBox();
    await input.press('Escape');
    await expect(menu).toBeHidden();
    await page.mouse.move(bounds.x + 20, bounds.y + bounds.height / 2);
    await input.fill(text + 'x');
    await input.press('Backspace');
    await expect(menu).toBeVisible();
    await expect(menu.locator('.selected')).toHaveCount(1);
    await expect(menu.locator('.selected')).toHaveText('picker-h-sample-one');
    await expect(second.locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.move(bounds.x + 23, bounds.y + bounds.height / 2);
    await expect(menu.locator('.selected')).toHaveCount(1);
    await expect(menu.locator('.selected')).toHaveText('picker-h-sample-two');
    await input.press('ArrowUp');
    await expect(menu.locator('.selected')).toHaveText('picker-h-sample-one');
    await expect(second.locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});
