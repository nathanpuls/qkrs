import {test,expect} from '@playwright/test';
import {pageKey} from '../src/lib/notes.js';
import {readExpansionRules,expandText} from '../src/lib/text-expander.js';

test('Text Expander only expands whole words in opted-in prose, not fenced code or URLs',()=>{
 const config=readExpansionRules('prefix = .\nBekah = wonderful');
 for(const [text,want] of [['@text-expander\n.Bekah','@text-expander\nwonderful '],
   ['@text-expander\n.BEKAH','@text-expander\nwonderful '],['.Bekah',''],['@text-expander\nBekah',''],
   ['@text-expander\nhttps://.Bekah',''],['@text-expander\n```\n.Bekah',''],['@text-expander\n`.Bekah','']]){
   expect(expandText(text,text.length,config)?.text??'').toBe(want);
 }
 const blank=readExpansionRules('prefix =\nBekah = wonderful');
 const bare='@text-expander\nBekah';
 expect(blank.prefix).toBe('');
 expect(expandText(bare,bare.length,blank)?.text).toBe('@text-expander\nwonderful ');
 expect(expandText('@text-expander\nOtherBekah','@text-expander\nOtherBekah'.length,blank)).toBeNull();
 expect(readExpansionRules('Bekah = wonderful').prefix).toBe('.');
 const custom=readExpansionRules('prefix = ;;\nlogo = $logo');
 const text='@text-expander\n;;logo';
 expect(expandText(text,text.length,custom)?.text).toBe('@text-expander\n$logo ');
 expect(expandText(text + ' again',text.length,custom)).toEqual({text:'@text-expander\n$logo again',caret:'@text-expander\n$logo '.length});

});

test('typing with @text-expander inserts editable text, supports undo, and saves the expansion',async ({page,request})=>{
 const db=path=>'http://127.0.0.1:9000/qkrsPages/'+encodeURIComponent(pageKey(path))+'.json?ns=demo-qkrs-default-rtdb';
 const headers={Authorization:'Bearer owner'};
 const owner='owner@example.test';
 expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
   {headers,data:{ownerEmail:owner,ownerAccess:true}})).ok()).toBeTruthy();
 for(const [path,content] of [['/@text-expander','prefix = .\nBekah = a beautiful, wonderful person'],['/expander-example-fixture','@text-expander\n'],['/no-expander-fixture','']]){
   expect((await request.put(db(path),{headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
 }
 for(const [path,initial,expanded] of [['/expander-example-fixture','@text-expander\n','a beautiful, wonderful person '],['/no-expander-fixture','','Bekah ']]){
   await page.goto(path);
   await page.evaluate(async email=>{const {signInForTest}=await import('/src/lib/test/emulator-browser.js');await signInForTest(email)},owner);
   await page.getByRole('button',{name:'Edit',exact:true}).click();
   const input=page.getByRole('textbox',{name:'Page source'});
   await expect(input).toHaveValue(initial);
   await input.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
   await input.pressSequentially(initial ? '.bekah' : 'Bekah ',{delay:45});
   await expect(input).toHaveValue(initial+expanded);
   if(initial){
     await input.press('Meta+z');
     await expect(input).toHaveValue(initial+'.bekah');
     await input.press('Meta+Shift+z');
     await expect(input).toHaveValue(initial+expanded);
   }
   await page.getByRole('button',{name:'View',exact:true}).click();
   await expect.poll(async()=>(await (await request.get(db(path),{headers})).json())?.content).toBe(initial+expanded);
 }
});

test('a plain equals rule inserts a real image reference',async ({page,request})=>{
 const db=path=>'http://127.0.0.1:9000/qkrsPages/'+encodeURIComponent(pageKey(path))+'.json?ns=demo-qkrs-default-rtdb';
 const headers={Authorization:'Bearer owner'}, owner='owner@example.test';
 const host='/expander-logo-fixture', image='https://example.test/expander-logo.svg';
 expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
   {headers,data:{ownerEmail:owner,ownerAccess:true}})).ok()).toBeTruthy();
 for(const [path,content] of [['/@text-expander','prefix = ;;\nlogo = $logo'],[host,'@text-expander\nA note.\n\n'],['/logo',image]]){
   expect((await request.put(db(path),{headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
 }
 await page.route(image,r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><circle cx="15" cy="15" r="10"/></svg>'}));
 await page.goto(host);
 await page.evaluate(async email=>{const {signInForTest}=await import('/src/lib/test/emulator-browser.js');await signInForTest(email)},owner);
 await page.getByRole('button',{name:'Edit',exact:true}).click();
 const input=page.getByRole('textbox',{name:'Page source'});
 await input.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
 await input.pressSequentially(';;logo',{delay:45});
 await expect(input).toHaveValue('@text-expander\nA note.\n\n$logo ');
 await page.getByRole('button',{name:'View',exact:true}).click();
 await expect(page.locator('#staticContentViewer img[data-note-image]')).toHaveAttribute('src',image);
 await expect(page.getByText('A note.',{exact:true})).toHaveCSS('cursor','text');
 await expect(page.locator('#staticContentViewer img[data-note-image]')).toHaveCSS('cursor','default');
 await page.goto('/%40text-expander');
 await expect(page).toHaveURL('/@text-expander');
 await expect(page).toHaveTitle('@text-expander');
});

test('the completed Text Expander command shows an arrow to its rules',async ({page,request})=>{
 const db=path=>'http://127.0.0.1:9000/qkrsPages/'+encodeURIComponent(pageKey(path))+'.json?ns=demo-qkrs-default-rtdb';
 const headers={Authorization:'Bearer owner'}, owner='owner@example.test', host='/expander-arrow-fixture';
 expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
   {headers,data:{ownerEmail:owner,ownerAccess:true}})).ok()).toBeTruthy();
 for(const [path,content] of [[host,''],['/@text-expander','prefix = .']]){
   expect((await request.put(db(path),{headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
 }
 await page.goto(host);
 await page.evaluate(async email=>{const {signInForTest}=await import('/src/lib/test/emulator-browser.js');await signInForTest(email)},owner);
 await page.getByRole('button',{name:'Edit',exact:true}).click();
 const input=page.getByRole('textbox',{name:'Page source'});
 const choices=page.getByRole('group',{name:'Page and variable suggestions'});
 await input.pressSequentially('@text');
 await expect(choices.getByRole('button',{name:'@text-expander',exact:true})).toBeVisible();
 await input.pressSequentially('-expander');
 const link=choices.getByRole('link',{name:'@text-expander',exact:true});
 await expect(link).toHaveAttribute('href','/@text-expander');
 await expect(link.locator('svg')).toBeVisible();
 await link.click();
 await expect(page).toHaveURL('/@text-expander');
 await expect.poll(async()=>(await (await request.get(db(host),{headers})).json())?.content).toBe('@text-expander');
});
