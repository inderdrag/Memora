const {chromium}=require('playwright-core'),{zipSync,strToU8}=require('fflate'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir='.impeccable/test/';
const makeFile=(name,s,mimeType='text/plain')=>({name,mimeType,buffer:Buffer.from(s)});
const pad=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 for(const author of ['Claude','phone']){
 const mobile=author==='phone',kind=author;
 const pg=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1410,height:890},isMobile:mobile,hasTouch:mobile});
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
   if(op==='library')result=[{id:'green',name:'Python: от первой строки до собственных проектов',author:'Claude',format:'pdf'}];
   queueMicrotask(()=>mobile?window.__memoraReceive({id,result}):handle({data:{id,result}}));
 }};
 if(mobile)window.MemoraAndroid=bridge;else window.chrome.webview=bridge;
 },mobile);
 const loc=s=>pg.locator(s),go=k=>loc('#app [data-go="'+k+'"]').first().click(),snap=async s=>{await pad(230);await pg.screenshot({path:dir+'books-'+kind+'-'+s+'.png'})};
 const file=require('child_process').execFileSync('python',['-c',[
 "import sqlite3,os,json,pathlib,base64,sys,hashlib",
 "path=pathlib.Path(os.environ['LOCALAPPDATA'])/'Memora'/'Memora.db'",
 "db=sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)",
 "items=[json.loads(v) for v, in db.execute(\"select v from records where k like 'volume:i:%'\")]",
 "key=next(d['id'] for d in items if d['author']==sys.argv[1] and 'Python' in d.get('name',''))",
 "data=b''.join(base64.b64decode(v) for v, in db.execute('select v from records where k like ? order by k',('volume:b:'+key+':%',)))",
 "assert 'own-'+hashlib.sha256(data).hexdigest()==key",
 "sys.stdout.buffer.write(data)"].join('\n'),mobile?'Claude':author],{maxBuffer:48*1024*1024});
 await pg.route('https://shelf.memora.local/pdf/green',r=>r.fulfill({body:file,contentType:'application/pdf',headers:{'Access-Control-Allow-Origin':'*'}}));
 const show=async n=>{let input=loc('#pagenumber');await input.fill(String(n));await input.press('Enter');await loc('.bookSheet canvas[aria-label="Страница '+n+'"]').waitFor({timeout:26000});await pad(650)};
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 await loc('.feature').waitFor();
 const click=s=>loc(s).first().click(),edit=loc('#codeLab .cm-content'),enter=async text=>{
   await edit.click();await pg.keyboard.press('Control+a');if(text)await pg.keyboard.insertText(text);else await pg.keyboard.press('Backspace');await pad(150);
 },run=()=>click('.startCode'),wait=async(s='Готово')=>loc('.runState').filter({hasText:s}).waitFor(),result=()=>loc('.log').innerText();
 try{
 if(mobile)await go('more');await go('book');await loc('.volume').first().click();await loc('#pagenumber[max]').waitFor();
 const revised=(await loc('#pagenumber').getAttribute('max'))==='196',taskPage=revised?16:15,taskCount=revised?10:16;
 await show(taskPage);
 await go('bothmode');await pad(1500);await snap('wide');
 const checkWidth=async()=>{
   let metric=await pg.evaluate(()=>{let s=document.querySelector('.bookSheet'),p=s.parentElement;return [s.offsetWidth,p.clientWidth,p.scrollWidth-p.clientWidth,s.offsetHeight,p.clientHeight]});
   console.log(kind,'fit',metric);assert(metric[0]>=metric[1]*.90&&metric[2]<=1);
 };
 await checkWidth();await go('pdffit');await pad(1100);assert(await loc('#paperpage').evaluate(p=>p.scrollHeight<=p.clientHeight+1));
 await go('pdffit');await pad(1050);
 await loc('#pagenumber').evaluate(async el=>{for(let n=17;n<=28;n++){el.value=''+n;el.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,25))}});
 await loc('.bookSheet canvas[aria-label="Страница 28"]').waitFor();await pad(500);
 await show(17);await snap('wide17');await checkWidth();
 await show(taskPage);await go('exercises');await loc('.exRow').first().waitFor();await snap('exercises');
 assert.equal(await loc('.exRow').count(),taskCount);
 if(!mobile){
   await click('.exWhole');await loc('.exRow').first().waitFor({timeout:75000});
   const n=await loc('.exRow').count();console.log('WHOLE',n);assert(n>70);
   if(revised){
     assert.equal(n,259);
     const prompts=await loc('.exRow span').allInnerTexts();
     assert(prompts.includes('Сожмите строку: aaabcc превращается в a3b1c2.'));
     assert(!prompts.some(s=>/Подсказки|Уровень \d/.test(s)));
   }
   await click('.exCurrent');await loc('.exRow').first().waitFor();
 }
 await click('.exAdd');await loc('.exRecord').first().waitFor();assert.equal(await loc('.exRecord').count(),taskCount);
 await loc('.exFilters input').fill('прямоугольника');assert.equal(await loc('.exRecord:visible').count(),1);await loc('.exFilters input').fill('');
 await loc('.exRecord summary').nth(revised?1:0).click();if(mobile)await click('.exOriginal .exZoom summary');await loc('.exOriginal img').waitFor();await pad(300);await snap('practice');await click('[data-go^="solveBook:"]');await edit.waitFor();
 await enter('a, b = map(int, input().split())\nprint(a * b, 2 * (a + b))');await run();await loc('.stdin input').fill('3 5');await loc('.stdin input').press('Enter');await wait();assert((await result()).includes('15 16'));
 await click('.exFold');assert(await loc('.exCondition').isHidden());await click('.exFold');
 await click('.showSource');assert(await loc('.exCondition img').isVisible());await click('.showSource');
 await edit.click();await pg.keyboard.press('Control+a');await pad(300);await snap('selected');
 assert.equal(await edit.locator('.cm-line').first().evaluate(el=>getComputedStyle(el,'::selection').color),'rgb(255, 255, 255)');
 await pg.keyboard.press('ArrowRight');
 await click('.replayCode');await wait();assert((await result()).includes('15 16'));
 await click('.approveCode');await pad(3500);await snap('solved');
 assert(await loc('.approveCode').isDisabled());
 const sameSource=await edit.innerText();await click('.nextFile');await enter(sameSource);
 assert(!await loc('.approveCode').isDisabled());
 await enter('print(1/0)');await run();await loc('.runState.failed').waitFor();
 assert(await loc('.approveCode').isDisabled());
 await loc('.codeTabs select').selectOption('1');assert(await loc('.approveCode').isDisabled());
 await click('.exNext');assert(!(await edit.innerText()).includes('a * b'));await click('.exPrev');assert((await edit.innerText()).includes('a * b'));
 assert((await result()).includes('15 16'));await click('.pinCode');await loc('.pinTip').waitFor();await pad(650);
 const box=await loc('#stage').boundingBox();
 await pg.mouse.click(box.x+34,box.y+83);await loc('#selection:not([hidden])').waitFor();await pad(950);await snap('pin');
 await go('back');await loc('.exFilters select').selectOption('done');assert.equal(await loc('.exRecord:visible').count(),1);await click('.exRecord:visible summary');await loc('.exBody pre').waitFor();assert((await loc('.exBody pre').innerText()).includes('print'));assert((await loc('.exOutput samp').innerText()).includes('15 16'));await snap('exercise-saved');
 await click('[data-go^="sourceBook:"]');await loc('.bookSheet canvas').first().waitFor();await go('exercises');await click('.exManual');
 const canvas=loc('.exCrop canvas');await canvas.waitFor();const bounds=await canvas.boundingBox();
 await pg.mouse.move(bounds.x+13,bounds.y+55);await pg.mouse.down();await pg.mouse.move(bounds.x+bounds.width*.92,bounds.y+120,{steps:5});await pg.mouse.up();
 await click('.manualFoot button');await loc('.exCondition img').waitFor();await snap('manual');
 await go('back');await pad(350);assert.equal(await loc('.exRecord').count(),taskCount+1);assert.deepEqual(errors,[]);
 console.log('PASS practice',kind);
 }catch(e){console.log(errors.slice(0,5),await pg.locator('body').innerText().then(s=>s.slice(-460)));await snap('task-fail');throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
