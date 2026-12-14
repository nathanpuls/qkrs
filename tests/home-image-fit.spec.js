import { test, expect } from '@playwright/test';

for (const viewport of [{ width: 1280, height: 780 }, { width: 390, height: 620 }]) {
    test('single homepage comic fits above the toolbar at ' + viewport.width + 'px', async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        const viewer = page.locator('#staticContentViewer');
        await expect(viewer).toHaveAttribute('data-variable-delegate-attached', '1');
        await expect(page.locator('#editorWrapper')).not.toHaveAttribute('data-note-loading', '');
        await viewer.evaluate(node => {
            const comic = document.createElement('img');
            comic.setAttribute('data-note-image', '');
            comic.width = 1200;
            comic.height = 2400;
            comic.style.cssText = 'display:block;max-width:100%;height:auto;margin:0.75em 0';
            node.replaceChildren(comic);
        });
        await expect(viewer).toHaveClass(/fit-home-image/);
        const measure = () => viewer.evaluate(node => {
            const comic = node.querySelector('[data-note-image]');
            const box = comic.getBoundingClientRect();
            const footer = document.querySelector('#bottomBar').getBoundingClientRect();
            return { top: box.top, bottom: box.bottom, footer: footer.top, viewport: innerHeight,
                scrollHeight: document.documentElement.scrollHeight, fit: getComputedStyle(comic).objectFit };
        });
        const measured = await measure();
        expect(measured.top).toBeLessThanOrEqual(4);
        expect(measured.bottom).toBeLessThanOrEqual(measured.footer);
        expect(measured.scrollHeight).toBe(measured.viewport);
        expect(measured.fit).toBe('contain');
        await viewer.evaluate(node => node.style.setProperty('--leading-lines', '2'));
        const spaced = await measure();
        expect(spaced.top).toBeGreaterThan(measured.top);
        expect(spaced.bottom).toBeLessThanOrEqual(spaced.footer);
        expect(spaced.scrollHeight).toBe(spaced.viewport);
        await viewer.evaluate(node => node.style.setProperty('--leading-lines', '0'));

        // A variable first renders as a placeholder, then loads the image inside its block.
        await viewer.evaluate(node => {
            const box = document.createElement('div');
            box.className = 'note-variable';
            box.setAttribute('data-variable-block', '');
            box.textContent = '$comic';
            window.testComic = node.querySelector('[data-note-image]');
            node.replaceChildren(box);
        });
        await expect(viewer).not.toHaveClass(/fit-home-image/);
        await viewer.locator('.note-variable').evaluate(box => box.replaceChildren(window.testComic));
        await expect(viewer).toHaveClass(/fit-home-image/);
        expect(await measure()).toEqual(measured);

        await viewer.evaluate(node => {
            const caption = document.createElement('p');
            caption.textContent = 'A caption that should remain part of a scrollable note.';
            node.querySelector('.note-variable').append(caption);
            delete window.testComic;
        });
        await expect(viewer).not.toHaveClass(/fit-home-image/);
    });
}
