import { expect, test } from '@playwright/test';

test('search shows a padded empty state and Enter opens the typed path', async ({ page }) => {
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
    await expect(first).toHaveText('x/shortcuts');
    await expect(first).toHaveAttribute('href', '/x/shortcuts');
    await expect(results).toHaveCSS('border-top-left-radius', '0px');
    await expect(results).toHaveCSS('border-top-right-radius', '0px');
    await expect(results).toHaveCSS('border-bottom-left-radius', '4px');
    await input.press('Enter');
    await expect(page).toHaveURL('/short');
});

test('arrow keys highlight a result without taking focus, and Enter opens it', async ({ page }) => {
    await page.goto('/x/about');
    await expect(page.getByRole("button", { name: "Search", exact: true })).toBeEnabled();
    // Give the signed-out page three local candidates without touching notebook data.
    await page.locator('.notebook-heading + .container').evaluate(container => {
        for (const suffix of ['/x/shortcuts-extra', '/short-list']) {
            const a = document.createElement('a');
            a.href = suffix;
            a.textContent = suffix;
            container.append(a);
        }
    });
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Page name' });
    const active = page.getByRole('navigation', { name: 'Search results' }).locator('a.keyboard-active');
    await input.fill('short');
    await input.press('ArrowDown');
    await expect(active).toHaveText('short-list');
    await input.press('ArrowDown');
    await expect(active).toHaveText('x/shortcuts');
    await input.press('ArrowUp');
    await expect(active).toHaveText('short-list');
    await expect(input).toBeFocused();
    await input.fill('shortcuts');
    await expect(active).toHaveCount(0);
    await input.press('ArrowUp');
    await expect(active).toHaveText('x/shortcuts-extra');
    await input.press('ArrowUp');
    await expect(active).toHaveText('x/shortcuts');
    await input.press('Enter');
    await expect(page).toHaveURL('/x/shortcuts');
});

test('Right Arrow opens the first match only from the end of the search text', async ({ page }) => {
    await page.goto('/x/about');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Page name' });
    await input.fill('short');
    await expect(page.getByRole('navigation', { name: 'Search results' }).getByRole('link').first()).toHaveText('x/shortcuts');
    await input.evaluate(el => el.setSelectionRange(1, 1));
    await input.press('ArrowRight');
    await expect(page).toHaveURL('/x/about');
    expect(await input.evaluate(el => el.selectionStart)).toBe(2);
    await input.evaluate(el => el.setSelectionRange(1, el.value.length));
    await input.press('ArrowRight');
    await expect(page).toHaveURL('/x/about');
    expect(await input.evaluate(el => el.selectionStart)).toBe(5);
    await input.press('ArrowRight');
    await expect(page).toHaveURL('/x/shortcuts');
});
