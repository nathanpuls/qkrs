import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const OWNER_EMAIL = 'owner@example.test';

const dbUrl = path => 'http://127.0.0.1:9000/' + path + '.json?ns=demo-qkrs-default-rtdb';
const pageUrl = path => dbUrl('qkrsPages/' + encodeURIComponent(pageKey(path)));
const headers = { Authorization: 'Bearer owner' }; // Emulator fixture setup only.
const longNote = Array.from({ length: 130 }, (_, i) => 'Note line ' + (i + 1)).join('\n');
const fullHtml = '<!doctype html><html><head><title>Sample</title></head><body><h2>HTML note</h2><script>document.body.dataset.isolated = location.origin === "null" ? "yes" : "no";</script></body></html>';

test.beforeAll(async ({ request }) => {
    const response = await request.put(dbUrl('notes'), {
        headers,
        data: {
            flat: 'A string note',
            jobs: { content: 'Parent #jobs uses $job', updatedAt: 1, ross: { content: 'Child #jobs', updatedAt: 1 }, sam: 'Sibling' },
            literal: '# Jobs\n\n#jobs $job $25 /jobs/ross\n\n[My link](/flat)\n\n<script>document.body.dataset.executed = 1</script>\n\n\`\`\`html\n<div>Code</div>\n\`\`\`\n\n123 Main St Suite 210,\nAustin, TX 78701\n\nteam@example.com 512-555-0100 example.com\n\nhttps://example.com/?q=$\nBob Smith',
            job: 'Designer',
            html: fullHtml,
            long: longNote
        }
    });
    expect(response.ok()).toBeTruthy();
    expect((await request.put(dbUrl('qkrsConfig'), {
        headers, data: { ownerEmail: OWNER_EMAIL, ownerAccess: true }
    })).ok()).toBeTruthy();
    expect((await request.delete(dbUrl('qkrsPages'), { headers })).ok()).toBeTruthy();
    expect((await request.delete(dbUrl('qkrsTags'), { headers })).ok()).toBeTruthy();
});

test.beforeEach(async ({ context }) => {
    await context.route(/^https:\/\/(?:fonts\.(?:googleapis|gstatic)\.com|cdn\.jsdelivr\.net)\//, route => route.abort());
});

function signIn(page, email) {
    return page.evaluate(async email => {
        const { signInForTest } = await import('/src/lib/test/emulator-browser.js');
        return signInForTest(email);
    }, email);
}

async function edit(page, source) {
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Page source' }).fill(source);
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveCount(0);
}

test('public links, legacy notes, Markdown, tags, and isolated HTML', async ({ page, request, context }) => {
    await page.goto('/literal');
    await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
    await expect(page.getByText('Designer', { exact: true })).toBeVisible();
    await expect(page.getByText('$25', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('<div>Code</div>', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'My link' })).toHaveAttribute('href', '/flat');
    await expect(page.getByRole('link', { name: /Main St/ })).toHaveAttribute('href', /Suite%20210.*78701/);
    await expect(page.getByRole('link', { name: '512-555-0100' })).toHaveAttribute('href', 'tel:5125550100');
    await expect(page.getByRole('link', { name: 'team@example.com' })).toHaveAttribute('href', 'mailto:team@example.com');
    await expect(page.locator('a[href="http://example.com"]')).toHaveClass('external-link');
    await expect(page.getByRole('link', { name: 'Bob Smith' })).toHaveAttribute('href', 'https://example.com/?q=Bob%20Smith');
    expect(await page.locator('body').getAttribute('data-executed')).toBeNull();
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: '#jobs', exact: true }).click();
    await expect(page.getByRole('link', { name: '/jobs/ross' })).toBeVisible();
    await page.getByRole('link', { name: '/jobs/ross' }).click();
    await expect(page.getByRole('heading', { name: 'Ross' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Jobs', exact: true })).toHaveAttribute('href', '/jobs');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy content' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Child #jobs');
    await page.getByRole('button', { name: 'Copy link' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    await page.goto('/html');
    const frame = page.frameLocator('iframe');
    await expect(frame.getByRole('heading', { name: 'HTML note' })).toBeVisible();
    await expect(frame.locator('body')).toHaveAttribute('data-isolated', 'yes');
    await page.setViewportSize({ width: 375, height: 700 });
    await expect(frame.getByRole('heading', { name: 'HTML note' })).toBeVisible();
    await page.goto('/unsaved');
    expect(await (await request.get(pageUrl('/unsaved'))).json()).toBeNull();
    const blocked = await request.put(pageUrl('/flat'), { data: { path: '/flat', content: 'Denied', updatedAt: 1 } });
    expect(blocked.status()).toBe(401);
    expect((await request.get(dbUrl('qkrsPages'))).status()).toBe(401);
    await page.goto('/x/home');
    await expect(page).toHaveURL('/');
});

test('a signed-in non-owner cannot edit or list pages', async ({ page, request }) => {
    await page.goto('/flat');
    const idToken = await signIn(page, 'other@example.test');
    expect(idToken).toBeTruthy();
    const denied = await request.put(pageUrl('/flat') + '&auth=' + encodeURIComponent(idToken), {
        data: { path: '/flat', content: 'Denied', updatedAt: 1 }
    });
    expect(denied.status()).toBe(401);
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    await page.goto('/x/pages');
    await expect(page.getByText('Sign in to view this index.')).toBeVisible();
});

test('owner editing, autocomplete, indexes, persistent auth, and MCP approval', async ({ page, request, context }) => {
    await page.goto('/jobs');
    await signIn(page, OWNER_EMAIL);
    await edit(page, 'Updated parent #jobs uses $job');
    await page.goto('/jobs/ross');
    await expect(page.getByText('Child #jobs')).toBeVisible();
    await edit(page, 'Updated child #hiring');
    await page.goto('/jobs/sam');
    await expect(page.getByText('Sibling', { exact: true })).toBeVisible();
    await page.goto('/jobs');
    await expect(page.getByText('Updated parent', { exact: false }).first()).toBeVisible();
    await page.goto('/');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Page source' });
    await editor.fill('/');
    await expect(page.getByRole('button', { name: '/jobs/ross', exact: true })).toHaveCount(0);
    await editor.fill('/jo');
    await expect(page.getByRole('button', { name: '/jobs/ross', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '/jobs/ross', exact: true }).click();
    await expect(editor).toHaveValue('/jobs/ross');
    await editor.fill('$');
    await expect(page.getByRole('button', { name: '$job', exact: true })).toHaveCount(0);
    await editor.fill('$j');
    await expect(page.getByRole('button', { name: '$job', exact: true })).toBeVisible();
    await editor.press('Enter');
    await expect(editor).toHaveValue('$job');
    await editor.fill('[Jobs](/jobs)');
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Jobs', exact: true })).toBeVisible();

    const reopened = await context.newPage();
    await reopened.goto('/x/pages');
    await expect(reopened.getByRole('link', { name: '/jobs/ross' })).toBeVisible();
    await reopened.goto('/x/variables');
    await expect(reopened.getByRole('link', { name: '$job' })).toHaveAttribute('href', '/job');
    await reopened.goto('/x/hashtags');
    await expect(reopened.getByRole('link', { name: '#hiring' })).toBeVisible();

    async function mcp(method, params) {
        const response = await request.post('/x/mcp', {
            headers: { Accept: 'application/json, text/event-stream' },
            data: { jsonrpc: '2.0', id: 1, method, params }
        });
        expect(response.ok()).toBeTruthy();
        return (await response.json()).result;
    }
    const tools = await mcp('tools/list', {});
    expect(tools.tools.map(tool => tool.name)).toEqual(['read_page', 'update_page']);
    const result = await mcp('tools/call', { name: 'update_page', arguments: { path: '/jobs', content: 'Approved MCP edit' } });
    const proposal = JSON.parse(result.content[0].text);
    expect(proposal.status).toBe('approval_required');
    expect((await (await request.get(pageUrl('/jobs'))).json()).content).toContain('Updated parent');
    await reopened.goto(proposal.approval_url);
    await expect(reopened.getByText('Approved MCP edit')).toBeVisible();
    await reopened.getByRole('button', { name: 'Approve and save' }).click();
    await expect(reopened.getByRole('status')).toHaveText('Saved.');
    const read = await mcp('tools/call', { name: 'read_page', arguments: { path: '/jobs' } });
    expect(JSON.parse(read.content[0].text).content).toBe('Approved MCP edit');
    expect((await (await request.get(pageUrl('/jobs/ross'))).json()).content).toBe('Updated child #hiring');
    await reopened.goto('/jobs');
    await reopened.getByRole('button', { name: 'Sign out' }).click();
    await expect(reopened.getByText('Approved MCP edit')).toBeVisible();
    await expect(reopened.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
});

test('long notes have one scroll surface in View and Edit at desktop and mobile widths', async ({ page }) => {
    await page.goto('/long');
    await signIn(page, OWNER_EMAIL);
    async function checkScroll() {
        const metrics = await page.evaluate(() => {
            const root = document.scrollingElement;
            const surfaces = [...document.querySelectorAll('body, main, textarea, #staticContentViewer')]
                .filter(node => /auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight);
            window.scrollTo(0, root.scrollHeight);
            const reachesEnd = root.scrollTop > 0 && root.scrollHeight - root.scrollTop - root.clientHeight < 2;
            window.scrollTo(0, 0);
            return { nested: surfaces.length, reachesEnd, reachesStart: root.scrollTop === 0 };
        });
        expect(metrics).toEqual({ nested: 0, reachesEnd: true, reachesStart: true });
    }
    for (const width of [1280, 375]) {
        await page.setViewportSize({ width, height: 700 });
        await expect(page.getByText('Note line 130', { exact: false })).toHaveCount(1);
        await checkScroll();
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        await expect(page.getByRole('textbox', { name: 'Page source' })).toHaveValue(longNote);
        await checkScroll();
        await page.getByRole('button', { name: 'View', exact: true }).click();
    }
});
