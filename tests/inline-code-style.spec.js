import { expect, test } from '@playwright/test';

const db = name => 'http://127.0.0.1:9000/notes/' + name + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };
const source = 'Regular `inline text`\n\n```js\nconst x = 2;\n```';

test('inline code uses the note font and a muted background; fenced source copies without its markers', async ({ page, request, context }) => {
    for (const [name, content] of [
        ['inline-style-fixture', source + '\n\n$$inline-style-preview'],
        ['inline-style-preview', source],
        ['inline-style-dark', '@dark\n\n' + source]
    ]) expect((await request.put(db(name), { headers, data: { content } })).ok()).toBeTruthy();

    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/inline-style-fixture');
    const regular = page.locator('.note-view p').first();
    const face = await regular.evaluate(el => getComputedStyle(el).fontFamily);
    expect(face).toContain('Manrope');
    const code = regular.locator('code');
    await expect(code).toHaveCSS('font-family', face);
    await expect(code).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    await expect(page.locator('.note-view pre code')).toHaveCSS('font-family', face);
    const block = page.locator('.note-view .note-code-block');
    await expect(block).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    const copy = block.getByRole('button', { name: 'Copy code' });
    await expect(block).toHaveCSS('border-radius', '9px');
    expect((await block.boundingBox()).y - (await regular.boundingBox()).y - (await regular.boundingBox()).height).toBeGreaterThan(4);
    await copy.hover();
    await expect(copy).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    await copy.focus();
    await page.keyboard.press('Enter');
    await expect(block.getByRole('status')).toHaveText('Code copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('const x = 2;\n');

    await page.getByRole('button', { name: 'Inline style preview' }).hover();
    const panel = page.getByRole('region', { name: 'Inline style preview' });
    const preview = panel.locator('p code');
    await expect(preview).toHaveCSS('font-family', face);
    await expect(preview).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    const previewCopy = panel.getByRole('button', { name: 'Copy code', exact: true });
    const outerCopy = panel.getByRole('button', { name: 'Copy Inline style preview content' });
    expect((await previewCopy.boundingBox()).y).toBeGreaterThan((await outerCopy.boundingBox()).y + (await outerCopy.boundingBox()).height);
    await previewCopy.click();
    await expect(panel.locator('.note-code-status')).toHaveText('Code copied');
    await page.goto('/inline-style-dark');
    await expect(page.locator('.note-view p code')).toHaveCSS('background-color', 'rgb(36, 36, 36)');
});
