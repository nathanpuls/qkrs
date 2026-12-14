import { test, expect } from '@playwright/test';

for (const viewport of [{ width: 1280, height: 780 }, { width: 390, height: 620 }]) {
    test('single homepage comic fits above the toolbar at ' + viewport.width + 'px', async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        const viewer = page.locator('#staticContentViewer');
        await expect(viewer).toBeAttached();
        const measured = await viewer.evaluate(node => {
            const comic = document.createElement('img');
            comic.setAttribute('data-note-image', '');
            comic.width = 1200;
            comic.height = 2400;
            comic.style.cssText = 'display:block;max-width:100%;height:auto;margin:0.75em 0';
            node.replaceChildren(comic);
            const box = comic.getBoundingClientRect();
            const footer = document.querySelector('#bottomBar').getBoundingClientRect();
            return { top: box.top, bottom: box.bottom, footer: footer.top, viewport: innerHeight,
                scrollHeight: document.documentElement.scrollHeight, fit: getComputedStyle(comic).objectFit };
        });
        expect(measured.top).toBeLessThanOrEqual(4);
        expect(measured.bottom).toBeLessThanOrEqual(measured.footer);
        expect(measured.scrollHeight).toBe(measured.viewport);
        expect(measured.fit).toBe('contain');
    });
}
