import { test, expect } from '@playwright/test';

test('breadcrumb slashes have breathing room and parent links still work', async ({ page }) => {
    await page.goto('/x/shortcuts');
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumbs' });
    const home = crumbs.getByRole('link', { name: 'Home', exact: true });
    const parent = crumbs.getByRole('link', { name: 'x', exact: true });
    await expect(home).toHaveAttribute('href', '/');
    await expect(parent).toHaveAttribute('href', '/x');
    const gaps = await crumbs.evaluate(nav => {
        const boxes = [...nav.children].map(child => child.getBoundingClientRect());
        return boxes.slice(1).map((box, i) => box.left - boxes[i].right);
    });
    expect(gaps).toEqual([8, 8, 8, 8]);
    await parent.click();
    await expect(page).toHaveURL('/x');
});


test('the breadcrumb duck is nudged up without moving its click target', async ({ page }) => {
    for (const [width, nudge] of [[1280, 2], [390, 5]]) {
        await page.setViewportSize({ width, height: 740 });
        await page.goto('/x/shortcuts');
        const home = page.getByRole('navigation', { name: 'Breadcrumbs' }).getByRole('link', { name: 'Home' });
        await expect(home.locator('svg')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -' + nudge + ')');
        const boxes = await home.evaluate(link => {
            const icon = link.querySelector('svg').getBoundingClientRect();
            const target = link.getBoundingClientRect();
            return [icon.top + icon.height / 2, target.top + target.height / 2];
        });
        expect(boxes[1] - boxes[0]).toBeCloseTo(nudge);
        await home.click();
        await expect(page).toHaveURL('/');
    }
});
