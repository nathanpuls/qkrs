import { expect, test } from '@playwright/test';

const db = name => 'http://127.0.0.1:9000/notes/' + name + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };
const source = 'Regular `inline text`\n\n```js\nconst x = 2;\n```';

test('inline code uses the note font and a muted background; fenced code is untouched', async ({ page, request }) => {
    for (const [name, content] of [
        ['inline-style-fixture', source + '\n\n$$inline-style-preview'],
        ['inline-style-preview', 'Preview with `inline text`'],
        ['inline-style-dark', '@dark\n\n' + source]
    ]) expect((await request.put(db(name), { headers, data: { content } })).ok()).toBeTruthy();

    await page.goto('/inline-style-fixture');
    const regular = page.locator('.note-view p').first();
    const face = await regular.evaluate(el => getComputedStyle(el).fontFamily);
    expect(face).toContain('Manrope');
    const code = regular.locator('code');
    await expect(code).toHaveCSS('font-family', face);
    await expect(code).toHaveCSS('background-color', 'rgb(241, 241, 241)');
    await expect(page.locator('.note-view pre code')).toHaveCSS('font-family', /monospace/);
    await expect(page.locator('.note-view pre code')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

    await page.getByRole('button', { name: 'Inline style preview' }).hover();
    const preview = page.getByRole('region', { name: 'Inline style preview' }).locator('code');
    await expect(preview).toHaveCSS('font-family', face);
    await expect(preview).toHaveCSS('background-color', 'rgb(241, 241, 241)');
    await page.goto('/inline-style-dark');
    await expect(page.locator('.note-view p code')).toHaveCSS('background-color', 'rgb(36, 36, 36)');
});
