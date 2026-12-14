import { test, expect } from '@playwright/test';

test('breadcrumb slashes sit against adjacent labels and parent links still work', async ({ page }) => {
    await page.goto('/x/shortcuts');
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumbs' });
    const home = crumbs.getByRole('link', { name: 'qk.rs', exact: true });
    const parent = crumbs.getByRole('link', { name: 'x', exact: true });
    await expect(home).toHaveAttribute('href', '/');
    await expect(parent).toHaveAttribute('href', '/x');
    const gaps = await crumbs.evaluate(nav => {
        const boxes = [...nav.children].map(child => child.getBoundingClientRect());
        return boxes.slice(1).map((box, i) => box.left - boxes[i].right);
    });
    expect(gaps).toEqual([0, 0, 0, 0]);
    await parent.click();
    await expect(page).toHaveURL('/x');
});
