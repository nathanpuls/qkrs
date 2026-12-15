import {test,expect} from '@playwright/test';
import {pageKey} from '../src/lib/notes.js';
import {readMagicRules,expandMagic} from '../src/lib/app-magic.js';

test('App Magic only expands whole words in opted-in prose, not fenced code or URLs',()=>{
 const rules=readMagicRules('Bekah => wonderful\nnot a word => ignored');
 for(const [text,want] of [['@magic\nBekah ','@magic\nBekah (wonderful) '],['@magic\nbekah ','@magic\nbekah (wonderful) '],['@magic\nBEKAH!','@magic\nBEKAH (wonderful)!'],['Bekah ',''],['@magic\nOtherBekah ',''],
   ['@magic\nhttps://Bekah ',''],['@magic\n```\nBekah ',''],['@magic\n`Bekah ','']]){
   expect(expandMagic(text,text.length,rules)?.text??'').toBe(want);
 }
});

test('typing with @magic inserts editable text, supports undo, and saves the expansion',async ({page,request})=>{
 const db=path=>'http://127.0.0.1:9000/qkrsPages/'+encodeURIComponent(pageKey(path))+'.json?ns=demo-qkrs-default-rtdb';
 const headers={Authorization:'Bearer owner'};
 const owner='owner@example.test';
 expect((await request.put('http://127.0.0.1:9000/qkrsConfig.json?ns=demo-qkrs-default-rtdb',
   {headers,data:{ownerEmail:owner,ownerAccess:true}})).ok()).toBeTruthy();
 for(const [path,content] of [['/@magic','Bekah => a beautiful, wonderful person'],['/magic-example-fixture','@magic\n'],['/no-magic-fixture','']]){
   expect((await request.put(db(path),{headers,data:{path,content,updatedAt:1}})).ok()).toBeTruthy();
 }
 for(const [path,initial,expanded] of [['/magic-example-fixture','@magic\n','bekah (a beautiful, wonderful person) '],['/no-magic-fixture','','Bekah ']]){
   await page.goto(path);
   await page.evaluate(async email=>{const {signInForTest}=await import('/src/lib/test/emulator-browser.js');await signInForTest(email)},owner);
   await page.getByRole('button',{name:'Edit',exact:true}).click();
   const input=page.getByRole('textbox',{name:'Page source'});
   await expect(input).toHaveValue(initial);
   await input.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
   await input.pressSequentially(initial ? 'bekah ' : 'Bekah ',{delay:45});
   await expect(input).toHaveValue(initial+expanded);
   if(initial){
     await input.press('Meta+z');
     await expect(input).toHaveValue(initial+'bekah ');
     await input.press('Meta+Shift+z');
     await expect(input).toHaveValue(initial+expanded);
   }
   await page.getByRole('button',{name:'View',exact:true}).click();
   await expect.poll(async()=>(await (await request.get(db(path),{headers})).json())?.content).toBe(initial+expanded);
 }
});
