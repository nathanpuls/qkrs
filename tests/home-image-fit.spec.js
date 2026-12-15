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
        await expect(viewer).toHaveClass(/fit-single-image/);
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
            box.textContent = '=comic';
            window.testComic = node.querySelector('[data-note-image]');
            node.replaceChildren(box);
        });
        await expect(viewer).not.toHaveClass(/fit-single-image/);
        await viewer.locator('.note-variable').evaluate(box => box.replaceChildren(window.testComic));
        await expect(viewer).toHaveClass(/fit-single-image/);
        expect(await measure()).toEqual(measured);

        await viewer.evaluate(node => {
            const caption = document.createElement('p');
            caption.textContent = 'A caption that should remain part of a scrollable note.';
            node.querySelector('.note-variable').append(caption);
            delete window.testComic;
        });
        await expect(viewer).not.toHaveClass(/fit-single-image/);
    });
}

test('a reference-only comic note fits below the breadcrumbs and links to the original', async ({page,request}) => {
    const db = 'http://127.0.0.1:9000/notes/';
    const img = 'http://127.0.0.1:5173/full-original-comic.png';
    for (const [slug,content] of [['fit-notebook-comic','=fit-notebook-original'],['fit-notebook-original',img]]) {
        expect((await request.put(db + slug + '.json?ns=demo-qkrs-default-rtdb', {
            headers:{Authorization:'Bearer owner'},data:{content}
        })).ok()).toBeTruthy();
    }
    await page.route(img,r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1800"><rect width="900" height="1800" fill="red"/></svg>'}));
    for (const viewport of [{width:880,height:820},{width:390,height:620}]) {
        await page.setViewportSize(viewport);
        await page.goto('/fit-notebook-comic');
        const viewer=page.locator('#staticContentViewer');
        await expect(viewer).toHaveClass(/fit-single-image/);
        const comic=viewer.getByRole('img');
        await expect(comic).toBeVisible();
        const box=await comic.boundingBox(), crumbs=await page.getByRole('navigation',{name:'Breadcrumbs'}).boundingBox();
        expect(box.y).toBeGreaterThanOrEqual(crumbs.y+crumbs.height);
        expect(box.y+box.height).toBeLessThanOrEqual(viewport.height-60);
        expect(await page.locator('html').evaluate(el=>el.scrollHeight)).toBe(viewport.height);
        await expect(viewer.getByRole('link',{name:'Open original image'})).toHaveAttribute('href',img);
    }
    await page.getByRole('link',{name:'Open original image'}).click();
    await expect(page).toHaveURL(img);
});
