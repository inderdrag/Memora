const {chromium}=require('playwright-core'),{zipSync,strToU8}=require('fflate'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir='.impeccable/test/';
const makeFile=(name,s,mimeType='text/plain')=>({name,mimeType,buffer:Buffer.from(s)});
const pad=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 for(const mobile of [false,true]){
 const kind=mobile?'phone':'pc';
 const pg=await browser.newPage({viewport:mobile?{width:360,height:800}:{width:1210,height:840},isMobile:mobile,hasTouch:mobile});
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
   if(op==='library')result=[{id:'sample1',name:'А. Автор Старая книга',sample:true,format:'pdf'}];
   queueMicrotask(()=>mobile?window.__memoraReceive({id,result}):handle({data:{id,result}}));
 }};
 if(mobile)window.MemoraAndroid=bridge;else window.chrome.webview=bridge;
 },mobile);
 const loc=s=>pg.locator(s),go=k=>loc('#app [data-go="'+k+'"]').first().click(),snap=async s=>{await pad(230);await pg.screenshot({path:dir+'books-'+kind+'-'+s+'.png'})};
 const start=async file=>{await go('importBook');await loc('#bookFile').setInputFiles(file)};
 const review=async file=>{await start(file);await loc('.bookReview:not([hidden]),.importHint.warn').waitFor();assert(!await loc('.importHint.warn').count(),await loc('.importHint').textContent())};
 const add=async title=>{
   assert(await loc('#modal footer .primary').isDisabled());
   await loc('#completeText').check();await loc('#modal footer .primary').click();
   await loc('.volume strong').filter({hasText:title}).first().waitFor();
 };
 const open=async title=>{await loc('.volume strong').filter({hasText:title}).first().click();await loc('.readingPage').waitFor()};
 const back=async()=>{await go('back');await loc('.shelfgrid').waitFor()};
 const fit=async()=>assert(await pg.evaluate(()=>[...document.querySelectorAll('dialog[open],.bookReview,.reviewTop,dialog form,.pageTop,.shelfgrid,.pdfbar')].every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+3)));
 try{
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 await loc('.feature').waitFor();if(mobile)await go('more');await go('book');await loc('.incomplete').waitFor();
 assert.equal(await loc('.volume').count(),0);
 const jump=ms=>pg.evaluate(ms=>window.jump(ms),ms);
 const create=async n=>Buffer.from(await pg.evaluate(n=>{
    const c=document.createElement('canvas');c.width=1050;c.height=1460;
    const g=c.getContext('2d'),grad=g.createLinearGradient(0,0,850,300);
    grad.addColorStop(0,'#a2a3a1');grad.addColorStop(1,'#eeeade');g.fillStyle=grad;g.fillRect(0,0,c.width,c.height);
    g.translate(90,140);g.rotate(-.048);
    g.fillStyle='#293331';g.font='46px Georgia';g.fillText('Глава '+n,0,0);
    g.font='32px Georgia';
    for(let i=0;i<5;i++){
      g.fillText('Вечером на озере стало тихо. Солнце медленно',0,i*200+98);
      g.fillText('опускалось за сосны. Над лесом зажглась первая',0,i*200+148);
      g.fillText('звезда. На берегу стояла маленькая лодка.',0,i*200+198);
    }
    g.fillText('Страница '+n,320,1180);
    return c.toDataURL('image/jpeg',.91).split(',')[1];
 },n),'base64');
 const files={};for(const n of [10,2,1])files['pages/'+n+'.jpg']=new Uint8Array(await create(n));
 const zip=makeFile('Озеро.zip',zipSync(files),'application/zip');
 fs.writeFileSync(dir+'TestScans.zip',zip.buffer);
 await review(zip);await loc('.arrangePages summary').click();await loc('.pageOrder img[src]').waitFor();
 const pageNames=await loc('.pageOrder option').allTextContents();
 assert.deepEqual(pageNames,['1 · 1.jpg','2 · 2.jpg','3 · 10.jpg']);
 await loc('.orderTools button').last().click();assert.match(await loc('.pageOrder option').first().textContent(),/10.jpg/);
 await loc('.orderTools button').last().click();await pad(150);await snap('photo-review');
 await add('Озеро');await loc('.volume strong').filter({hasText:'Озеро'}).click();await loc('#paperpage canvas').first().waitFor();
 await pad(400);await snap('sheet');await fit();
 await jump(17000);await go('pdfnext');await pg.waitForFunction(()=>document.querySelector('#pagenumber').value==='2');await pad(950);
 assert.equal(await loc('.bookSheet canvas').count(),mobile?1:2);await snap('spread');await jump(14000);await go('pdftext');
 await pg.waitForFunction(()=>document.querySelector('.readingPage')?.textContent.includes('озере'),null,{timeout:55000});
 await snap('ocr');await go('pdfpages');await loc('.pageThumb canvas').first().waitFor();await snap('navigator');
 await pg.waitForFunction(()=>[...window.kv.keys()].filter(k=>k.startsWith('volume:t:')).length===3,null,{timeout:50000});
 await loc('.indexSearch input').fill('лодка');await pad(330);assert.equal(await loc('.pageThumb').count(),3);
 await loc('.pageThumb').last().click();assert.equal(await loc('#pagenumber').inputValue(),'3');
 await go('pdftext');await loc('#paperpage canvas').first().waitFor();await go('pdfoptions');await loc('.turnScan').click();await pad(700);
 await jump(300000);await back();await go('importBook');
 const folder=path.resolve(dir,'order-demo');fs.mkdirSync(folder,{recursive:true});
 for(const [k,v] of Object.entries(files))fs.writeFileSync(path.join(folder,path.basename(k)),v);
 await loc('#bookFolder').setInputFiles(folder);await loc('.arrangePages').waitFor();
 await loc('#completeText').check();await loc('#modal footer .primary').click();await loc('dialog[open]').waitFor({state:'hidden'});
 await loc('.volume').first().waitFor();assert.equal(await loc('.volume').count(),1);
 if(mobile)await go('more');await go('stats');
 assert.equal(await loc('.timeHero strong').innerText(),'31 с');
 await snap('stats');
 if(!mobile){
   await go('note');await go('new');await loc('dialog [type=submit]').click();await loc('#stage:not(.loading)').waitFor();
   await jump(18000);await pg.mouse.click(526,322);
   await jump(135000);await pg.mouse.click(527,324);
   await jump(6000);await pg.mouse.click(528,325);
   await pg.evaluate(()=>window.dispatchEvent(new Event('blur')));await jump(12000);
   await pg.evaluate(()=>window.dispatchEvent(new Event('focus')));await pg.mouse.click(527,328);
   await jump(5000);await go('back');await go('cards');await go('study');await jump(10000);await go('show');await jump(5000);await go('easy');await go('endStudy');await go('stats');
   await snap('all-stats');
   const lines=await loc('.usageLine').allTextContents();console.log(lines);
   assert(lines.some(x=>x.includes('Тетради29 с')));assert(lines.some(x=>x.includes('Карточки15 с')));
   await loc('.usageDay').first().click();assert.equal(await loc('.timeHero strong').innerText(),'0 с');
 }
 if(mobile)await go('more');await go('book');await loc('.volume').first().waitFor();
 require('child_process').execFileSync('python',['-c',[
   "import pymupdf as pdf",
   "doc=pdf.open()",
   "p=doc.new_page(width=525,height=730)",
   "p.insert_text((32,75),'Digital layer from the first page of the lake book.',fontsize=17)",
   "p=doc.new_page(width=525,height=730)",
   "p.insert_image(p.rect,filename='.impeccable/test/order-demo/2.jpg')",
   "doc.save('.impeccable/test/two-layers.pdf')"
 ].join('\n')]);
 await review(path.resolve(dir,'two-layers.pdf'));await loc('#bookTitle').fill('Два слоя');await add('Два слоя');
 await loc('.volume strong').filter({hasText:'Два слоя'}).click();await loc('#paperpage canvas').waitFor();
 await go('pdftext');await loc('.readingPage').filter({hasText:'Digital layer'}).waitFor();
 assert.equal(await loc('.ocrLabel').count(),0);
 await go('pdfnext');await loc('.readingPage').filter({hasText:'озере'}).waitFor({timeout:52000});assert.equal(await loc('.ocrLabel').count(),1);
 await go('pdftext');await loc('#paperpage canvas').waitFor();await snap('pdf');
 await back();await loc('.volume strong').filter({hasText:'Два слоя'}).click();await loc('#paperpage canvas').waitFor();assert.equal(await loc('#pagenumber').inputValue(),'2');await back();
 assert.deepEqual(errors,[]);console.log('PASS scans, mixed PDF, resume and activity',kind);
 }catch(e){console.log(errors,await pg.locator('body').innerText().then(s=>s.slice(-460)));await snap('error');throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
