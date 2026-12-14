import { expect, test } from '@playwright/test';

test('search shows a padded empty state and Enter opens the leading result', async ({ page }) => {
    await page.goto('/x/about');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Page name' });
    const results = page.getByRole('navigation', { name: 'Search results' });
    await input.fill('nothing-matches-this-search');
    const empty = results.getByRole('status');
    await expect(empty).toHaveText('No matches');
    const padding = () => empty.evaluate(node => getComputedStyle(node).paddingLeft);
    expect(Number.parseFloat(await padding())).toBeGreaterThan(0);

    await input.fill('short');
    const first = results.getByRole('link').first();
    await expect(first).toHaveText('/x/shortcuts');
    await input.press('Enter');
    await expect(page).toHaveURL('/x/shortcuts');
});
