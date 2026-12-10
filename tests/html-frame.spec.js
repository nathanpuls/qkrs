import { test, expect } from '@playwright/test';
import { isolatedDocument } from '../src/lib/render-note.js';

test('pasted HTML placeholders and section links stay inside the preview', async ({ page }) => {
    const url = 'https://qkrs.test/';
    let homepageLoads = 0;
    await page.route(url, route => {
        homepageLoads++;
        return route.fulfill({ contentType: 'text/html', body: '<main id="preview"></main>' });
    });
    await page.route(url + 'other', route => route.fulfill({
        contentType: 'text/html', body: '<p>Real destination</p>'
    }));
    const html = `<!doctype html><html><body>
        <a href="#" class="btn">Call to Action</a>
        <a href="">Empty link</a>
        <a href="#details">Jump to details</a>
        <div style="height: 1000px"></div>
        <p id="details">Details</p>
        <a href="/other" target="_top">Real link</a>
    </body></html>`;
    await page.goto(url);
    await page.evaluate(srcdoc => {
        const iframe = document.createElement('iframe');
        iframe.title = 'Standalone HTML page';
        iframe.sandbox = 'allow-scripts allow-top-navigation-by-user-activation';
        iframe.srcdoc = srcdoc;
        document.querySelector('#preview').append(iframe);
    }, isolatedDocument(html));

    const preview = page.frameLocator('iframe');
    await preview.getByRole('link', { name: 'Call to Action' }).click();
    await expect(preview.getByRole('link', { name: 'Call to Action' })).toBeVisible();
    await preview.getByRole('link', { name: 'Empty link' }).press('Enter');
    await expect(preview.getByRole('link', { name: 'Empty link' })).toBeVisible();
    await preview.getByRole('link', { name: 'Jump to details' }).click();
    await expect(preview.getByText('Details', { exact: true })).toBeInViewport();
    expect(homepageLoads).toBe(1);
    await expect(page).toHaveURL(url);

    await preview.getByRole('link', { name: 'Real link' }).click();
    await expect(page).toHaveURL(url + 'other');
    await expect(page.getByText('Real destination')).toBeVisible();
});
