import {test,expect} from '@playwright/test';
import {pageKey} from '../src/lib/notes.js';

test('@earthquake shakes once on page open and honors Reduce Motion',async ({page,request})=>{
 const path='/earthquake-check';
 const url='http://127.0.0.1:9000/qkrsPages/'+encodeURIComponent(pageKey(path))+'.json?ns=demo-qkrs-default-rtdb';
 expect((await request.put(url,{headers:{Authorization:'Bearer owner'},data:{path,content:'@earthquake\n\nThat was an earthquake.',updatedAt:1}})).ok()).toBeTruthy();
 await page.addInitScript(()=>{
   window.quakes=0;
   const animate=Element.prototype.animate;
   Element.prototype.animate=function(frames,options){
     if(this.id==='staticContentViewer' && Array.isArray(frames) && frames.some(f=>f.transform?.includes('translate(-4px'))) window.quakes++;
     return animate.call(this,frames,options);
   };
 });
 await page.goto(path);
 await expect(page.getByText('That was an earthquake.',{exact:true})).toBeVisible();
 await expect(page.getByText('@earthquake',{exact:true})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.quakes)).toBe(1);
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.reload();
 await expect(page.getByText('That was an earthquake.',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.quakes)).toBe(0);
});
