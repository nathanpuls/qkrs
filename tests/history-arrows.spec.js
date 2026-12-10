import { test, expect } from '@playwright/test';

test('left and right traverse history in View without hijacking text fields', async ({ page }) => {
    await page.goto('/x/about');
    await page.goto('/x/shortcuts');
    await expect(page.getByRole('heading', { name: /Back and Forward/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeEnabled();
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL('/x/about');
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeEnabled();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL('/x/shortcuts');

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const search = page.getByRole('textbox', { name: 'Page name' });
    await search.fill('abc');
    await search.evaluate(input => input.setSelectionRange(2, 2));
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL('/x/shortcuts');
    expect(await search.evaluate(input => input.selectionStart)).toBe(1);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL('/x/shortcuts');
    expect(await search.evaluate(input => input.selectionStart)).toBe(2);
});
