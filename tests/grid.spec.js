import { test, expect } from '@playwright/test';
import { pageKey } from '../src/lib/notes.js';

const db = path => 'http://127.0.0.1:9000/qkrsPages/' + encodeURIComponent(pageKey(path)) + '.json?ns=demo-qkrs-default-rtdb';
const headers = { Authorization: 'Bearer owner' };

test('grid keeps page references in source order and renders live HTML tiles', async ({ page, request }) => {
    const host = '/grid-ui-fixture';
    const paths = Array.from({length: 9}, (_, i) => '/grid-ui-fixture/card-' + (i + 1));
    async function save(path, content) {
        expect((await request.put(db(path), { headers, data: { path, content, updatedAt: Date.now() } })).ok()).toBeTruthy();
    }
    for (const [i, path] of paths.entries()) {
        await save(path, i === 0 ?
            '<!doctype html><script>addEventListener("DOMContentLoaded",()=>{document.querySelector("p").textContent="Live app"})</script><p>Waiting</p>' :
            'Content ' + (i + 1));
    }
    const note = order => 'Above the grid\n\n' + order.map(p => '=' + p.slice(1)).join('\n') + '\n\nBelow the grid\n\n@grid';
    await save(host, note(paths));
    await page.setViewportSize({width:1280,height:850});
    await page.goto(host);
    const grid = page.getByRole('region', {name:'Page grid', exact:true});
    const cards = grid.getByRole('article');
    await expect(cards).toHaveCount(9);
    await expect(page.getByText('Above the grid', {exact:true})).toBeVisible();
    await expect(page.getByText('Below the grid', {exact:true})).toBeVisible();
    await expect(page.getByText('@grid', {exact:true})).toHaveCount(0);
    await expect(cards.first().locator('iframe').contentFrame().getByText('Live app')).toBeVisible();
    const columns = () => grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    expect(await columns()).toBe(3);
    const first = await cards.first().boundingBox();
    expect(Math.abs(first.width - first.height)).toBeLessThan(1);
    await page.setViewportSize({width:390,height:690});
    expect(await columns()).toBe(3);
    const mobilePositions = await cards.evaluateAll(tiles => tiles.map(tile => tile.getBoundingClientRect().top));
    expect(new Set(mobilePositions).size).toBe(3);
    expect(await cards.last().boundingBox().then(box => box.y + box.height)).toBeLessThan(690);
    expect(await page.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await save(host, note([...paths].reverse()));
    await expect(cards.first().getByRole('link')).toHaveAttribute('href', paths.at(-1));
    await expect(cards.first().getByText('Content 9')).toBeVisible();
    await save(host, '@grid\n=' + paths[0].slice(1));
    await expect(cards).toHaveCount(1);
    await expect(cards.first().locator('iframe').contentFrame().getByText('Live app')).toBeVisible();
    await expect(page.getByTitle('Standalone HTML page')).toHaveCount(0);
    const liveFrame = cards.first().locator('iframe').contentFrame();
    await expect(liveFrame.locator('html')).toHaveCSS('cursor', 'pointer');
    await expect(liveFrame.getByText('Live app')).toHaveCSS('cursor', 'pointer');
    await cards.first().locator('iframe').contentFrame().getByText('Live app').click();
    await expect(page).toHaveURL(path => path.pathname === paths[0]);
    await expect(page.getByTitle('Standalone HTML page').contentFrame().getByText('Live app')).toHaveCSS('cursor', 'auto');
});

test('grid fits compact HTML and tall images and keeps nested labels and dark styling', async ({ page, request }) => {
    const host = '/grid-fit-fixture';
    const items = {
        [host]: '@grid\n=grid-fit-fixture/weather\n=grid-fit-fixture/links\n=grid-fit-fixture/comic',
        [host + '/weather']: '<!doctype html><style>body{margin:0;min-height:100vh;display:grid;place-items:center}main{height:290px}</style><main>Weather details</main>',
        [host + '/links']: '@dark\n\nDark links',
        [host + '/comic']: 'http://127.0.0.1:5173/grid-tall-comic.png'
    };
    for (const [path, content] of Object.entries(items)) {
        expect((await request.put(db(path), { headers, data: { path, content, updatedAt: Date.now() } })).ok()).toBeTruthy();
    }
    await page.route('**/grid-tall-comic.png', r => r.fulfill({
        contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="850"><rect width="300" height="850" fill="pink"/></svg>'
    }));
    for (const viewport of [{width:1280,height:800},{width:680,height:800},{width:390,height:680}]) {
        await page.setViewportSize(viewport);
        await page.goto(host);
        const grid = page.getByRole('region', {name:'Page grid',exact:true});
        const tiles = grid.getByRole('article');
        const weather = tiles.nth(0).locator('iframe');
        await expect(weather.contentFrame().getByText('Weather details')).toBeVisible();
        await expect.poll(() => weather.contentFrame().locator('html').evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
        const openTile = tiles.nth(1).getByRole('link', {name:'grid fit fixture / links', exact:true});
        await expect(openTile).toBeVisible();
        await expect(openTile).toHaveText('');
        await expect(tiles.nth(1)).toHaveCSS('background-color','rgb(0, 0, 0)');
        const image = tiles.nth(2).getByRole('img');
        await expect(image).toBeVisible();
        expect(await image.evaluate(el => el.getBoundingClientRect().height <= el.parentElement.clientHeight + 1)).toBeTruthy();
        for (const content of await grid.locator('.page-grid-content').all()) {
            expect(await content.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
        }
    }
});

test('the owner can check a tile task without changing the grid or reloading a neighboring widget', async ({page, request, context}) => {
    const host = '/grid-task-fixture';
    const checklist = host + '/checklist';
    const widget = host + '/widget';
    const config = 'http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb';
    const owner = 'owner@example.test';
    expect((await request.put(config, {headers,data:{ownerEmail:owner,ownerAccess:true}})).ok()).toBeTruthy();
    const hostSource = '@grid\n=' + checklist.slice(1) + '\n=' + widget.slice(1) + '\n=' + checklist.slice(1);
    for (const [path, content] of [[host,hostSource], [checklist,'- [ ] First task\n- [x] Second task'],
        [widget,'<!doctype html><p id="clock">Clock ready</p>']]) {
        expect((await request.put(db(path), { headers, data: { path, content, updatedAt: Date.now() } })).ok()).toBeTruthy();
    }
    await page.goto(host);
    const tiles = page.getByRole('region', {name:'Page grid'}).getByRole('article');
    const checkbox = tiles.first().getByRole('checkbox').first();
    await expect(checkbox).toBeDisabled();
    await page.evaluate(async email => {
        const {signInForTest} = await import('/src/lib/test/emulator-browser.js');
        await signInForTest(email);
    }, owner);
    await expect(checkbox).toBeEnabled();
    const frame = tiles.nth(1).locator('iframe');
    await expect(frame.contentFrame().locator('#clock')).toBeVisible();
    const before = await frame.getAttribute('srcdoc');
    expect(await checkbox.getAttribute('id')).not.toBe(await tiles.last().getByRole('checkbox').first().getAttribute('id'));
    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await expect(tiles.last().getByRole('checkbox').first()).toBeChecked();
    const saved = await request.get(db(checklist), {headers});
    expect((await saved.json()).content).toBe('- [x] First task\n- [x] Second task');
    expect((await (await request.get(db(host), {headers})).json()).content).toBe(hostSource);
    await expect(frame).toHaveAttribute('srcdoc', before);
    await page.reload();
    await expect(checkbox).toBeChecked();
    const guest = await context.browser().newPage();
    await guest.goto('http://127.0.0.1:5173' + host);
    await expect(guest.getByRole('checkbox').first()).toBeDisabled();
    await guest.close();
});

test('tile whitespace opens the note and embedded links keep their own destinations', async ({page, request}) => {
    const host = '/grid-taps-fixture';
    for (const [path, content] of [
        [host, '@grid\n=grid-taps-fixture/summary'],
        [host + '/summary', 'Summary tile\n\n[Open another page](/grid-taps-fixture/other)'],
        [host + '/other', 'Separate note']
    ]) {
        expect((await request.put(db(path), {headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    await page.setViewportSize({width:390,height:670});
    await page.goto(host);
    const article = page.getByRole('article');
    await article.getByRole('link',{name:'Open another page'}).click();
    await expect(page).toHaveURL(host + '/other');
    await page.goto(host);
    const box = await article.boundingBox();
    await page.mouse.click(box.x + box.width - 7, box.y + box.height - 7);
    await expect(page).toHaveURL(host + '/summary');
});

test('a video tile has one play affordance that opens the full player',async ({page,request})=>{
    const host='/grid-play-fixture', target=host + '/video';
    for(const [path,content] of [[host,'@grid\n=' + target.slice(1)],[target,'https://www.youtube.com/watch?v=Zyb1qHZh3VE']]) {
        expect((await request.put(db(path), {headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    await page.route('https://www.youtube-nocookie.com/**', r=>r.fulfill({body:'Video iframe fixture'}));
    await page.setViewportSize({width:390,height:690});
    await page.goto(host);
    const glyph=page.locator('.page-grid-play');
    await expect(glyph).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
    const box=await glyph.boundingBox();
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    await expect(page).toHaveURL(target);
    await expect(page.getByTitle('YouTube video')).toBeVisible();
});

test('owner can reorder tiles in View without moving comments and can undo', async ({page, request}) => {
    const owner='owner@example.test', host='/grid-view-order';
    const a=host+'/a', b=host+'/b', c=host+'/c', d=host+'/d';
    const source='@grid\n='+a.slice(1)+'\n// leave this here\n='+b.slice(1)+'\n='+c.slice(1)+'\n\nSeparate paragraph\n\n='+d.slice(1);
    const moved='@grid\n='+b.slice(1)+'\n// leave this here\n='+c.slice(1)+'\n='+a.slice(1)+'\n\nSeparate paragraph\n\n='+d.slice(1);
    expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
        {headers,data:{ownerEmail:owner,ownerAccess:true}})).ok()).toBeTruthy();
    for (const [path, content] of [[host,source],[a,'<!doctype html><p>A widget</p>'],[b,'Second'],[c,'Third'],[d,'Separate']]) {
        expect((await request.put(db(path), {headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    await page.goto(host);
    const grids=page.getByRole('region',{name:'Page grid'});
    const tiles=grids.first().getByRole('article');
    await expect(tiles).toHaveCount(3);
    await expect(page.locator('.grid-drag-zone')).toHaveCount(0);
    await page.evaluate(async email => {
        const {signInForTest} = await import('/src/lib/test/emulator-browser.js');
        await signInForTest(email);
    },owner);
    await page.clock.install();
    const zone=tiles.first().locator('.grid-drag-zone');
    await expect(zone).toBeVisible();
    await expect(zone).toHaveCSS('cursor','grab');
    await expect(tiles.first().getByRole('link')).toHaveCSS('cursor','pointer');
    const start=await zone.boundingBox(), end=await tiles.last().boundingBox();
    await page.mouse.move(start.x+start.width/2,start.y+6);
    await page.mouse.down();
    await page.mouse.move(end.x+end.width/2,end.y+20,{steps:10});
    await expect(tiles.last()).toHaveAttribute('data-grid-drop','');
    await expect(zone).toHaveCSS('cursor','grabbing');
    await page.mouse.up();
    await expect.poll(async()=> (await (await request.get(db(host),{headers})).json()).content).toBe(moved);
    await expect(tiles.first().getByRole('link')).toHaveAttribute('href',b);
    await expect(page).toHaveURL(host);
    await expect(page.getByRole('textbox',{name:'Page source'})).toHaveCount(0);
    const notice = page.locator('.notebook-toast').filter({hasText:'Grid reordered.'});
    await expect(notice.getByText('Grid reordered.')).toBeVisible();
    await expect(notice).toHaveCSS('right','12px');
    await expect(notice).toHaveCSS('bottom','12px');
    await page.clock.fastForward(6100);
    await expect(notice).toHaveCount(0);
    await page.keyboard.press('Meta+z');
    await expect.poll(async()=> (await (await request.get(db(host),{headers})).json()).content).toBe(source);
    await expect(tiles.first().getByRole('link')).toHaveAttribute('href',a);
    await expect(page.getByText('Previous page restored.',{exact:true})).toHaveCount(0);
    await expect(page.getByRole('textbox',{name:'Page source'})).toHaveCount(0);
    await page.keyboard.press('Meta+Shift+z');
    await expect(tiles.first().getByRole('link')).toHaveAttribute('href',b);
    await expect(page.getByRole('textbox',{name:'Page source'})).toHaveCount(0);
    await page.keyboard.press('Meta+z');
    await expect(tiles.first().getByRole('link')).toHaveAttribute('href',a);
    await tiles.first().locator('.grid-drag-zone').click();
    await expect(page).toHaveURL(a);
});

test('mobile can long-press a tile and change the grid order in View', async ({browser,browserName,request}) => {
    test.skip(browserName !== 'chromium','Native touch injection uses Chromium CDP');
    const owner='owner@example.test', host='/grid-touch-order', a=host+'/a', b=host+'/b';
    expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
        {headers,data:{ownerEmail:owner,ownerAccess:true}})).ok()).toBeTruthy();
    for (const [path, content] of [[host,'@grid\n='+a.slice(1)+'\n='+b.slice(1)],[a,'First'],[b,'<!doctype html><p>Widget</p>']]) {
        expect((await request.put(db(path), {headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    const ctx=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:700},baseURL:'http://127.0.0.1:5173'});
    try {
        const page=await ctx.newPage();
        await page.goto(host);
        await page.evaluate(async email => {
            const {signInForTest}=await import('/src/lib/test/emulator-browser.js');
            await signInForTest(email);
        },owner);
        const tiles=page.getByRole('region',{name:'Page grid'}).getByRole('article');
        const zone=tiles.first().locator('.grid-drag-zone');
        await expect(zone).toBeVisible();
        const from=await zone.boundingBox(), to=await tiles.last().boundingBox();
        const client=await ctx.newCDPSession(page);
        const touch=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:[{x,y}]});
        await touch('touchStart',from.x+from.width/2,from.y+8);
        await expect(tiles.first()).toHaveAttribute('data-grid-dragging','');
        await touch('touchMove',to.x+to.width/2,to.y+to.height/2);
        await expect(tiles.last()).toHaveAttribute('data-grid-drop','');
        await touch('touchEnd');
        await expect(tiles.first().getByRole('link')).toHaveAttribute('href',b);
        await expect(page).toHaveURL(host);
    } finally { await ctx.close(); }
});

test('grid-only notes fit the viewport and mixed tiles keep their text at the top', async ({page,request}) => {
    const host='/grid-fit-whole', label=host+'/label', snippet=host+'/snippet', list=host+'/list', plain=host+'/plain';
    const refs = [label,list,plain,plain,plain,plain,plain,plain,plain];
    for(const [path,content] of [[host,'@grid\n' + refs.map(r=>'='+r.slice(1)).join('\n')],
        [label,'Countdown\n='+snippet.slice(1)],[snippet,'<section>9 days</section>'],
        [list,'Checklist\n- [ ] Try a different tile\n- [ ] Drag a line up'],[plain,'Plain note']]){
        expect((await request.put(db(path),{headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    for(const [width,height] of [[1440,720],[1024,760],[390,650]]){
        await page.setViewportSize({width,height});
        await page.goto(host);
        const tiles=page.getByRole('region',{name:'Page grid'}).getByRole('article');
        await expect(tiles).toHaveCount(9);
        await expect(tiles.first().locator('iframe').contentFrame().getByText('9 days')).toBeVisible();
        await expect.poll(()=>page.locator('html').evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
        await expect(tiles.first().locator('.page-grid-content')).not.toHaveCSS('align-content','center');
        const labelBox=await tiles.first().getByText('Countdown',{exact:true}).boundingBox();
        const plainBox=await tiles.nth(2).getByText('Plain note',{exact:true}).boundingBox();
        expect(Math.abs(labelBox.y-plainBox.y)).toBeLessThan(1);
        const task=tiles.nth(1).getByText('Try a different tile',{exact:true});
        const taskSize=await task.evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
        const bodySize=await tiles.nth(2).getByText('Plain note',{exact:true}).evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
        expect(taskSize).toBeLessThan(bodySize);
    }
});

test('a grid hover preview is wide enough to read actual tile contents', async ({page,request}) => {
    const host = '/links-grid-preview', target = '/preview-grid', card = '/preview-grid/card';
    for (const [path,content] of [[host,'- +preview-grid'],[target,'@grid\n=preview-grid/card\n=preview-grid/card\n=preview-grid/card'],
        [card,'A little room for ideas']]) {
        expect((await request.put(db(path),{headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
    }
    await page.setViewportSize({width:1024,height:800});
    await page.goto(host);
    const link=page.getByRole('link',{name:'Preview grid',exact:true});
    await link.hover();
    const preview=page.getByRole('region',{name:'Preview grid',exact:true});
    await expect(preview).toBeVisible();
    expect((await preview.boundingBox()).width).toBeGreaterThan(380);
    const first=preview.getByRole('article').first();
    const text=first.getByText('A little room for ideas');
    await expect(text).toBeVisible();
    expect(await text.evaluate(el=>el.getBoundingClientRect().bottom <= el.closest('.page-grid-content').getBoundingClientRect().bottom)).toBe(true);
    await link.click();
    await expect(page).toHaveURL(target);
});
