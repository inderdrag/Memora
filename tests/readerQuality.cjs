const {chromium}=require('playwright-core'),{zipSync,strToU8}=require('fflate'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir='.impeccable/test/';
const makeFile=(name,s,mimeType='text/plain')=>({name,mimeType,buffer:Buffer.from(s)});
const pad=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 for(const mobile of [false,true]){
 const kind=mobile?'phone':'pc';
 const pg=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1430,height:990},isMobile:mobile,hasTouch:mobile});
 pg.setDefaultTimeout(12500);
 const errors=[];
 pg.on('pageerror',err=>errors.push(err.message));
 pg.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,250))});
 await pg.addInitScript(mobile=>{
 let now=new Date().setHours(14,0,0,0);Date.now=()=>now;window.jump=t=>now+=t;
 const kv=window.kv=new Map();let handle;
 const bridge={addEventListener:(k,cb)=>handle=cb,postMessage(s){
   if(s==='ready')return;
   const {op,id,key,changes}=JSON.parse(s);let result=true;
   if(op==='save')for(const [k,v] of Object.entries(changes)){if(v==null)kv.delete(k);else kv.set(k,v)}
   if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
   if(op==='phoneStatus')result={paired:false,active:false};
   if(op==='library')result=[{id:'green',name:'А. Грин Алые паруса',format:'pdf'}];
   queueMicrotask(()=>mobile?window.__memoraReceive({id,result}):handle({data:{id,result}}));
 }};
 if(mobile)window.MemoraAndroid=bridge;else window.chrome.webview=bridge;
 },mobile);
 const loc=s=>pg.locator(s),go=k=>loc('#app [data-go="'+k+'"]').first().click(),snap=async s=>{await pad(230);await pg.screenshot({path:dir+'books-'+kind+'-'+s+'.png'})};
 const file=path.resolve(process.argv[2]||'../Библиотека/А. Грин Алые паруса.pdf');
 await pg.route('https://shelf.memora.local/pdf/green',r=>r.fulfill({path:file,contentType:'application/pdf',headers:{'Access-Control-Allow-Origin':'*'}}));
 const number=async n=>{let input=loc('#pagenumber');await input.fill(String(n));await input.press('Enter')};
 try{
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 await loc('.feature').waitFor();if(mobile)await go('more');await go('book');
 await loc('.volume').first().click();await loc('#pagenumber[max]').waitFor();
 await number(8);
 const page8=loc('.readingPage').filter({hasText:'донеслось'});
 await page8.waitFor();await pg.evaluate(()=>document.fonts.ready);await pad(740);
 assert(!(await page8.textContent()).includes('Алые паруса'));
 assert.equal(await page8.evaluate(n=>getComputedStyle(n).fontSize),'22px');
 assert.equal(await page8.getAttribute('data-appearance'),'paper');
 assert.equal(await page8.locator('p').first().evaluate(e=>getComputedStyle(e).hyphens),'none');
 await snap('green8');
 if(!mobile){
   async function validate(){
     const metrics=await pg.evaluate(()=>{
       const p=document.querySelector('.printBody'),view=p.parentElement,box=view.getBoundingClientRect(),gap=parseFloat(getComputedStyle(p).columnGap);
       const rects=[...p.querySelectorAll('p')].flatMap(a=>[...a.getClientRects()]).map(r=>[+(r.left-box.left).toFixed(2),+r.width.toFixed(2)]);
       const onScreen=rects.filter(([x,w])=>x+w>1&&x<box.width-1);
       return {left:p.getBoundingClientRect().left-box.left,width:box.width,step:p.offsetWidth,area:p.scrollWidth,gap,move:p.style.transform,css:getComputedStyle(p).transform,scroll:document.querySelector('#paperpage').scrollLeft,scroll2:view.scrollLeft,rects:[...new Set(rects.map(a=>a.join(' ')))],clipped:onScreen.filter(([x,w])=>x< -1||x+w>box.width+1||x<box.width/2&&x+w>box.width/2+1)};
     });
     if(metrics.clipped.length)console.log(metrics);
     return metrics.clipped.length===0;
   }
   assert(await validate());await go('pdfnext');await pad(740);await snap('green8-next');
   const success=await validate();if(!success){await pad(1100);await validate();throw Error('Clipped columns on second spread')}
   await go('pdfprev');await pad(480);
 }
 await number(7);await loc('.footText').filter({hasText:'словообразование'}).waitFor({state:'attached'});
 await pad(400);await snap('green7');
 await go('pdftext');await loc('.bookSheet canvas').first().waitFor();await pad(650);
 assert.equal(await loc('.bookSheet canvas').count(),1);
 assert((await loc('.bookSheet canvas').boundingBox()).width>(mobile?332:485));
 assert(await loc('#paperpage').evaluate(x=>x.scrollWidth<=x.clientWidth+1&&x.scrollHeight<=x.clientHeight+1));
 await snap('green-printed');
 await go('pdftext');await loc('.readingPage').waitFor();await go('bothmode');await pad(660);
 await snap('green-side');
 assert(await loc('#paperpage').evaluate(x=>x.scrollWidth<=x.clientWidth+2));
 await go('readmode');await pad(500);
 await go('pdfoptions');assert(await loc('#bookAuto').isChecked());await loc('[data-tone=night]').click();await loc('dialog [data-go=cancel]').first().click();
 await number(8);await page8.waitFor();await pad(460);await snap('green-night');
 await go('back');await loc('.volume').first().click();await page8.waitFor();assert.equal(await loc('#pagenumber').inputValue(),'8');
 assert.deepEqual(errors,[]);console.log('PASS',kind,'real PDF, original, source header, print layout, notes, split, resume');
 }catch(e){console.log(errors,await pg.locator('body').innerText().then(s=>s.slice(-460)));await snap('error');throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
