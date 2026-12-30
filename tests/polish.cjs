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
 const midnight=new Date(now).setHours(0,0,0,0);
 const activityLog={};
 for(let i=0;i<9;i++){
   let start=midnight-i*86400000+8*3600000;
   for(const [j,kind] of ['write','cards','read','notes','tasks'].entries()){
     let ms=(i===0?[42,14,61,24,17][j]:[0,14,6,36,24,0,11,26,21][i]+2*j)*60000;
     activityLog[i+'-'+j]={start,kind,end:start+ms};
     start+=ms+450000;
   }
 }
 kv.set('meta:app',JSON.stringify({activityLog,settings:{subjectsReady:true},subjects:['Предмет'],
 docs:[{id:'D',title:'Источник',sub:0,pages:['sheet'],active:0,updated:now}],
 lessons:[{id:'L',title:'Тема',stage:'done',manual:true,sub:0,sourceDoc:'D',created:now,taskCount:0}],
 cards:[{id:'A',q:'Автор?',a:'Вопрос',sub:0,lesson:'L',due:0},{id:'B',q:'Уже удалена',a:'Другая',sub:0,lesson:'L',trash:now-5000,due:0},{id:'C',q:'Отдельная',a:'Да',sub:0,due:0}]}));
 const bridge={addEventListener:(k,cb)=>handle=cb,postMessage(s){
   if(s==='ready')return;
   const {op,id,key,changes}=JSON.parse(s);let result=true;
   if(op==='purge')kv.set('meta:app',JSON.parse(s).meta);
   if(op==='save')for(const [k,v] of Object.entries(changes)){if(v==null)kv.delete(k);else kv.set(k,v)}
   if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
   if(op==='phoneStatus')result={paired:false,active:false};
   if(op==='library')result=[{id:'sample1',name:'А. Автор Старая книга',sample:true,format:'pdf'}];
   queueMicrotask(()=>mobile?window.__memoraReceive({id,result}):handle({data:{id,result}}));
 }};
 if(mobile)window.MemoraAndroid=bridge;else window.chrome.webview=bridge;
 },mobile);
 const loc=s=>pg.locator(s),go=k=>loc('#app [data-go="'+k+'"]').first().click(),snap=async s=>{await pad(230);await pg.screenshot({path:dir+'polish-'+kind+'-'+s+'.png'})};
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
 const shotFile=await create(1),entries={};
 for(const n of [1,2,3,4,5,6])entries['scan'+n+'.jpg']=new Uint8Array(n===1?shotFile:await create(n));
 entries['scan7.jpg']=new Uint8Array(shotFile);
 entries['scan8.png']=new Uint8Array([33,46,74,128]);
 entries['scan9.jpg']=new Uint8Array(Buffer.from(await pg.evaluate(()=>{
   const c=document.createElement('canvas');c.width=850;c.height=1150;const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,850,1150);g.fillStyle='black';g.font='34px Arial';for(let i=0;i<14;i++)g.fillText('Исследование на берегу озера. Пример.',-12,i*70+62);return c.toDataURL('image/jpeg',.98).split(',')[1];
 }),'base64'));
 const zip=makeFile('Горное озеро.zip',zipSync(entries),'application/zip');fs.writeFileSync(dir+'Scans065.zip',zip.buffer);
 await review(zip);
 const issues=await loc('.auditList').textContent();console.log(issues.slice(0,190));
 assert.match(await loc('.auditIssues summary').textContent(),/Пропущено · 2/);
 await loc('.auditNav button').last().click();await snap('audit');const last=await loc('.auditList').textContent();
 assert.match(last,/Точная копия/);assert.match(last,/Не удалось прочитать/);assert.match(last,/срез текста/);
 await loc('input[data-index="6"]').check();await pg.waitForTimeout(200);assert.match(await loc('.bookData small').innerText(),/8 стр/);
 await loc('input[data-index="6"]').uncheck();await pg.waitForTimeout(180);assert.match(await loc('.bookData small').innerText(),/7 стр/);
 await add('Горное озеро');await loc('.volume strong').filter({hasText:'Горное озеро'}).click();await loc('.bookSheet canvas').first().waitFor();
 assert.equal(await loc('#pagenumber').getAttribute('max'),'7');
 await go('pdfoptions');await loc('details.auditIssues summary').click();assert.match(await loc('.pageReport').textContent(),/Пропущена/);
 await loc('dialog [data-go=cancel]').first().click();await go('pdfnext');await pad(980);await snap('spread');
 await go('pdfnext');await loc('.turnSurface').waitFor({state:'attached'});await pad(116);
 await pg.screenshot({path:dir+'polish-'+kind+'-flip.png'});await pad(600);
 const first=loc('.bookSheet canvas').first(),prevWidth=(await first.boundingBox()).width;
 await first.dblclick();await pad(1080);
 assert((await first.boundingBox()).width>prevWidth,'zoom too small');
 await first.dblclick();await pad(980);
 await go('bothmode');await pad(550);await snap('split');
 const visible=async()=>pg.evaluate(()=>['#reader','#stage','#paperpage','.pdfbar','#divider'].map(s=>{const el=document.querySelector(s);return [el.clientWidth,el.clientHeight,el.scrollWidth]}));
 const sizes=await visible();
 assert.ok(await loc('.workhead').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'menu clipped');
 const stage=await loc('#stage').boundingBox();
 await pg.mouse.move(stage.x+30,stage.y+31);await pg.mouse.down();await pg.mouse.move(stage.x+165,stage.y+127,{steps:10});await pg.mouse.up();
 await pad(180);await snap('ink');console.log(sizes);assert(sizes.every(([w,h])=>w>0&&h>0));assert(sizes[2][2]<=sizes[2][0]+2);
 await loc('#divider').focus();await pg.keyboard.press(mobile?'ArrowDown':'ArrowRight');await pad(400);
 const resized=await visible();assert(resized[0][mobile?1:0]>sizes[0][mobile?1:0]);await pg.keyboard.press('Home');
 await go('writemode');await pad(140);await go('bothmode');await pad(360);
 assert(await loc('#base').evaluate(el=>{
   const g=el.getContext('2d'),p=g.getImageData(0,0,el.width,el.height).data;
   let ink=0;for(let i=0;i<p.length;i+=4)if(p[i]<80&&p[i+2]>150)ink++;return ink>30;
 }),'lost stroke');await go('readmode');await pad(580);
 await go('pdfnext');await go('pdfprev');await go('pdfnext');await go('pdfprev');await pad(800);assert(await loc('.bookSheet canvas').count()>0);await back();
 if(mobile)await go('more');await go('stats');await snap('stats');await loc('[data-week="1"]').click();await loc('[data-week="-1"]').click();await loc('.usageDay').nth(3).click();await snap('day');
 assert.equal(await loc('.usageDay[aria-pressed=true]').getAttribute('data-day'),'3');
 if(!mobile){
   const data=async()=>{await pad(260);return pg.evaluate(()=>JSON.parse(kv.get('meta:app')))};
   await go('note');await go('doc:D');await loc('#stage:not(.loading)').waitFor();
   await go('card');assert.equal(await loc('select[name=lesson]').inputValue(),'D');
   await loc('[name=q]').fill('Из доски');await loc('[name=a]').fill('Ответ');await loc('dialog [type=submit]').click();await go('back');
   await go('trash:D');
   const verify=async gone=>{const d=await data();assert.equal(!!d.cards.find(x=>x.sourceDoc==='D').trash,gone);assert.equal(!!d.lessons[0].trash,gone);assert.equal(!!d.cards.find(x=>x.id==='A').trash,gone);assert(!d.cards.find(x=>x.id==='C').trash);assert(d.cards.find(x=>x.id==='B').trash)};
   await verify(true);await pg.click('#notice button');await verify(false);
   await go('notes');await go('trash:L');await loc('dialog [type=submit]').click();await go('bin');await go('restore:L');await verify(false);
   await go('note');await go('trash:D');await go('bin');await go('restore:D');await verify(false);
   await go('note');await go('trash:D');await go('bin');await go('restore:A');await go('purge:D');await loc('dialog [type=submit]').click();
   await pad(400);const saved=await data();assert(!saved.lessons.length&&!saved.docs.some(o=>o.id==='D'));
   assert.deepEqual(saved.cards.map(x=>x.id).sort(),['A','B','C']);assert(!saved.cards.find(x=>x.id==='A').trash);
   console.log('PASS cascade, undo, selective restore, purge');
 }
 assert.deepEqual(errors,[]);console.log('PASS quality, split, motion, history',kind);
 }catch(e){console.log(errors,await pg.locator('body').innerText().then(s=>s.slice(-460)));await snap('error');throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
