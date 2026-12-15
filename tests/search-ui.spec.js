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
    await expect(first.locator('.search-result-title')).toHaveText('x/shortcuts');
    await expect(first).toHaveAttribute('href', '/x/shortcuts');
    await expect(first).toHaveCSS('text-decoration-line', 'none');
    await expect(results).toHaveCSS('border-top-left-radius', '0px');
    await expect(results).toHaveCSS('border-top-right-radius', '0px');
    await expect(results).toHaveCSS('border-bottom-left-radius', '12px');
    await expect(results).toHaveCSS('border-bottom-right-radius', '12px');
    const searchBox = page.locator('#topSearchContainer');
    await expect(searchBox).toHaveCSS('border-top-left-radius', '12px');
    await expect(searchBox).toHaveCSS('border-top-right-radius', '12px');
    await expect(searchBox).toHaveCSS('border-bottom-width', '0px');
    await expect(results).toHaveCSS('border-top-width', '0px');
    await expect(searchBox).toHaveCSS('border-left-color', 'rgb(167, 167, 167)');
    await expect(results).toHaveCSS('border-left-color', 'rgb(167, 167, 167)');
    const formBox = await searchBox.boundingBox();
    expect((await results.boundingBox()).y).toBeCloseTo(formBox.y + formBox.height);
    await input.press('Enter');
    await expect(page).toHaveURL('/short');
});

test('arrow keys fill the result path, preserve the match list, and let typing continue', async ({ page }) => {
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
    await expect(active.locator('.search-result-title')).toHaveText('short-list');
    await expect(input).toHaveValue('short-list');
    await input.press('ArrowDown');
    await expect(active.locator('.search-result-title')).toHaveText('x/shortcuts');
    await expect(input).toHaveValue('x/shortcuts');
    await input.press('ArrowUp');
    await expect(active.locator('.search-result-title')).toHaveText('short-list');
    await expect(input).toBeFocused();
    expect(await input.evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([10, 10]);
    await page.keyboard.type('/ideas');
    await expect(input).toHaveValue('short-list/ideas');
    await expect(active).toHaveCount(0);
    await input.fill('shortcuts');
    await expect(active).toHaveCount(0);
    await input.press('ArrowUp');
    await expect(active.locator('.search-result-title')).toHaveText('x/shortcuts-extra');
    await input.press('ArrowUp');
    await expect(active.locator('.search-result-title')).toHaveText('x/shortcuts');
    await input.press('Enter');
    await expect(page).toHaveURL('/x/shortcuts');
});

test('Right Arrow opens the first match only from the end of the search text', async ({ page }) => {
    await page.goto('/x/about');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Page name' });
    await input.fill('short');
    await expect(page.getByRole('navigation', { name: 'Search results' }).getByRole('link').first().locator('.search-result-title')).toHaveText('x/shortcuts');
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


test('long result lists use a thin gray scrollbar and still scroll', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 620 });
    await page.goto('/x/about');
    const search = page.getByRole('button', { name: 'Search', exact: true });
    await expect(search).toBeEnabled();
    await page.locator('.notebook-heading + .container').evaluate(container => {
        for (let i = 0; i < 32; i++) {
            const link = document.createElement('a');
            link.href = '/scrollbar-example-' + i;
            link.textContent = link.pathname;
            container.append(link);
        }
    });
    await search.click();
    const input = page.getByRole('textbox', { name: 'Page name' });
    const results = page.getByRole('navigation', { name: 'Search results' });
    await input.fill('scrollbar-example');
    await expect(results.getByRole('link')).toHaveCount(32);
    await expect(results).toHaveCSS('scrollbar-width', 'thin');
    await expect(results).toHaveCSS('scrollbar-color', 'rgb(168, 168, 168) rgba(0, 0, 0, 0)');
    expect(await results.evaluate(node => node.scrollHeight)).toBeGreaterThan(await results.evaluate(node => node.clientHeight));
    await input.press('ArrowUp');
    await expect.poll(() => results.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await expect(input).toBeFocused();
});

test('search opens a quarter down on desktop and stays near the top on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/x/about');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const form = page.locator('#topSearchContainer');
    await expect(form).toHaveCSS('top', '200px');
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(form).toHaveCSS('top', '10px');
    await expect(page.getByRole('textbox', { name: 'Page name' })).toBeFocused();
});

test('search does not highlight a result under an unmoving mouse', async ({ page }) => {
    await page.goto('/x/about');
    const search = page.getByRole('button', { name: 'Search', exact: true });
    await search.click();
    const box = page.getByRole('textbox', { name: 'Page name' });
    await box.fill('short');
    const result = page.getByRole('navigation', { name: 'Search results' }).getByRole('link', { name: 'x/shortcuts' });
    const row = await result.boundingBox();
    await box.press('Escape');
    await page.mouse.move(row.x + 12, row.y + 12);
    await search.press('Enter');
    await box.fill('short');
    await expect(result).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.move(row.x + 16, row.y + 12);
    await expect(result).toHaveCSS('background-color', 'rgba(136, 136, 136, 0.133)');
    await box.press('ArrowDown');
    await expect(result).toHaveClass(/keyboard-active/);
});

test('phone search finds an exact public page without listing the owner catalog', async ({ browser, request }) => {
    const namespace = '?ns=demo-qkrs-default-rtdb';
    const headers = {Authorization:'Bearer owner'};
    const exact = '/phone-search-grid';
    const blank = '/phone-search-blank';
    for(const [path,content] of [[exact,'@grid\n=phone-search-child'],[blank,'\n  \n'],[exact + '/child','Private index is not needed']]) {
        const key = encodeURIComponent(encodeURIComponent(path));
        expect((await request.put('http://127.0.0.1:9000/qkrsPages/' + key + '.json' + namespace,
            {headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    const context = await browser.newContext({viewport:{width:390,height:740},hasTouch:true,isMobile:true});
    const page=await context.newPage();
    await page.goto('/x/about');
    await page.getByRole('button',{name:'Search',exact:true}).tap();
    const input=page.getByRole('textbox',{name:'Page name'});
    const matches=page.getByRole('navigation',{name:'Search results'});
    await input.fill('phone-search-blank');
    await expect(matches.getByRole('status')).toHaveText('No matches');
    await input.fill('phone-search-gri');
    await expect(matches.getByRole('status')).toHaveText('No matches');
    await input.fill('Phone Search Grid');
    const link=matches.getByRole('link',{name:'phone-search-grid',exact:true});
    await expect(link).toHaveAttribute('href',exact);
    await expect(matches.getByRole('link')).toHaveCount(1);
    await link.tap();
    await expect(page).toHaveURL(exact);
    await context.close();
});

test('search numbers open results by click or key, and Shift types digits in place', async ({ page }) => {
    await page.goto('/x/about');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const input = page.getByPlaceholder('Search', { exact: true });
    await input.pressSequentially('2026');
    await expect(input).toHaveValue('2026');
    await input.fill('short');
    const result = page.getByRole('link', { name: 'x/shortcuts', exact: true });
    const number = result.locator('.search-result-number');
    await expect(number).toHaveText('1');
    await number.click();
    await expect(page).toHaveURL('/x/shortcuts');

    await page.goto('/x/about');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await input.fill('short');
    await expect(result).toBeVisible();
    await input.press('1');
    await expect(page).toHaveURL('/x/shortcuts');

    await page.goto('/x/about');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await input.fill('short');
    await expect(result).toBeVisible();
    await input.press('Shift+Digit1');
    await expect(input).toHaveValue('short1');
    await expect(page).toHaveURL('/x/about');
    await input.fill('');
    for (const n of '2026') await input.press('Shift+Digit' + n);
    await expect(input).toHaveValue('2026');
});

test('only results 1 through 9 show a number; later results still open', async ({ page, request }) => {
    const fixture = '/test-quick-number-results';
    const links = Array.from({ length: 12 }, (_, i) => '/number-badge-fixture-' + String(i + 1).padStart(2, '0'));
    const key = encodeURIComponent(encodeURIComponent(fixture));
    const saved = await request.put('http://127.0.0.1:9000/qkrsPages/' + key + '.json?ns=demo-qkrs-default-rtdb', {
        headers: { Authorization: 'Bearer owner' },
        data: { path: fixture, content: links.join('\n'), updatedAt: 1 }
    });
    expect(saved.ok()).toBeTruthy();
    await page.goto(fixture);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByPlaceholder('Search', { exact: true }).fill('number-badge-fixture');
    const results = page.getByRole('navigation', { name: 'Search results' });
    await expect(results.getByRole('link')).toHaveCount(12);
    await expect(results.locator('.search-result-number')).toHaveText(Array.from({ length: 9 }, (_, i) => String(i + 1)));
    const tenth = results.getByRole('link').nth(9);
    await expect(tenth).not.toHaveAttribute('aria-keyshortcuts');
    await tenth.click();
    await expect(page).toHaveURL(links[9]);
});
