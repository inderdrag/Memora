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
   if(op==='library')result=[{id:'green',name:'Python textbook',format:'pdf'}];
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
 "key=next(d['id'] for d in items if d['author']==sys.argv[1])",
 "data=b''.join(base64.b64decode(v) for v, in db.execute('select v from records where k like ? order by k',('volume:b:'+key+':%',)))",
 "assert 'own-'+hashlib.sha256(data).hexdigest()==key",
 "sys.stdout.buffer.write(data)"].join('\n'),mobile?'Claude':author],{maxBuffer:48*1024*1024});
 await pg.route('https://shelf.memora.local/pdf/green',r=>r.fulfill({body:file,contentType:'application/pdf',headers:{'Access-Control-Allow-Origin':'*'}}));
 const show=async n=>{let input=loc('#pagenumber');await input.fill(String(n));await input.press('Enter');await loc('.bookSheet canvas[aria-label="Страница '+n+'"]').waitFor({timeout:26000});await pad(650)};
 const check=async k=>{
   const m=await pg.evaluate(()=>{
     const host=document.querySelector('#paperpage'),sheet=host.querySelector('.bookSheet');
     return [host.scrollWidth-host.clientWidth,host.scrollHeight-host.clientHeight,sheet.offsetWidth,sheet.offsetHeight,host.clientWidth,host.clientHeight,sheet.children.length,getComputedStyle(sheet,'::before').backgroundImage];
   });
   console.log(kind,k,m.slice(0,7));await snap(k);
   assert(m[0]<2&&m[1]<2&&m[6]===(k==='pair'||k==='unequal'?2:1)&&m[7]==='none',JSON.stringify(m));
   assert(m[2]>m[4]*.78||m[3]>m[5]*.76);
 };
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 await loc('.feature').waitFor();
 const click=s=>loc(s).first().click(),edit=loc('#codeLab .cm-content'),enter=async text=>{
   await edit.click();await pg.keyboard.press('Control+a');if(text)await pg.keyboard.insertText(text);else await pg.keyboard.press('Backspace');await pad(150);
 },run=()=>click('.startCode'),wait=async(s='Готово')=>loc('.runState').filter({hasText:s}).waitFor(),result=()=>loc('.log').innerText();
 try{
 if(mobile)await go('more');await go('book');await loc('.volume').first().click();await loc('#pagenumber[max]').waitFor();await show(15);
 await go('code');await edit.waitFor();await pad(800);await snap('code-open');
 const splitter=loc('.consoleGrip');await splitter.focus();await pg.keyboard.press('ArrowUp');
 assert.equal(await splitter.getAttribute('aria-valuenow'),'30');
 await click('.toggleConsole');assert.equal(await loc('.toggleConsole').getAttribute('aria-expanded'),'false');
 await click('.toggleConsole');await click('.closeCode');await go('code');await edit.waitFor();
 assert.equal(await splitter.getAttribute('aria-valuenow'),'30');await splitter.dblclick();
 assert.equal(await splitter.getAttribute('aria-valuenow'),'26');
 await edit.click();await pg.keyboard.type('pri');await loc('.cm-tooltip-autocomplete').first().waitFor();await pg.keyboard.press('Tab');await pad(240);
 console.log('accepted',await edit.innerText());assert((await edit.innerText()).includes('print('));await enter('');
 await click('.sampleCode');await run();
 const stdin=loc('.stdin input');
 for(const n of [3,4]){await stdin.fill(String(n));await stdin.press('Enter')}
 await wait();assert((await result()).includes('5.0'));await snap('code-run');
 await enter('x = int(input())\ny = int(input())\nprint(x * y)');await click('.replayCode');await wait();
 assert((await result()).includes('12'));assert(!await stdin.isVisible());
 await enter('name="Артем"\nprint(f"Привет {name}!")');await run();await wait();assert((await result()).includes('Привет Артем!'));
 await enter('import math\n\nx = 25\nprint(math.sqrt(x))\nmath.');
 await pg.keyboard.press('Control+Space');await loc('.cm-tooltip-autocomplete').first().waitFor();await pad(300);await snap('code-hints');await pg.keyboard.press('Escape');
 await enter('print(1/0)');await run();await wait('Ошибка');assert((await result()).includes('Знаменатель'));await snap('code-error');assert((await loc('.runState').textContent()).includes('строка 1'));
 await enter('while True: pass');await run();await pad(700);await run();await wait('Остановлено');
 await click('.modules');const file=async(name,buffer)=>{await loc('input[type=file][accept*=".py"]').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});await pad(350)};
 await file('geometry.py','def square(x):\n    return x*x');
 await file('helpers-1-py3-none-any.whl',zipSync({'helpers/__init__.py':strToU8('def triple(x):return x*3')}));
 await file('classic.zip',zipSync({'classic/__init__.py':strToU8('x=123')}));
 const wheel=dir+'more_itertools-10.6.0-py3-none-any.whl';
 if(fs.existsSync(wheel))await file('more_itertools-10.6.0-py3-none-any.whl',fs.readFileSync(wheel));
 await file('bad-1-cp311-win64.whl',zipSync({'module.pyd':strToU8('mock')}));
 assert((await loc('.libError').innerText()).includes('none-any'));
 assert.equal(await loc('.libUse').count(),fs.existsSync(wheel)?4:3);await snap('code-modules');await click('.libUse');assert((await edit.innerText()).includes('import geometry'));
 if(fs.existsSync(wheel)){
   await enter('from more_itertools import chunked\nprint(list(chunked(range(6), 2)))');await run();await wait();assert((await result()).includes('[4, 5]'));
   console.log('OK real wheel',await result());
 }
 await enter('from geometry import square\nimport helpers, classic\nprint(helpers.triple(square(4)) + classic.x)');await run();await wait();assert.equal((await result()).trim(),'171');
 await go('pdfnext');await pad(700);assert(!(await edit.innerText()).includes('geometry'));
 await go('pdfprev');await pad(550);assert((await edit.innerText()).includes('geometry'));
 await click('.nextFile');await enter('print(23)');await run();await wait();
 await loc('.codeTabs select').selectOption('1');assert((await edit.innerText()).includes('geometry'));
 for(const lang of ['ts','js','sql']){
   await loc('.langSelect select').selectOption(lang);await click('.sampleCode');await run();
   if(lang==='js'){await stdin.fill('5');await stdin.press('Enter')}
   await wait();console.log(lang,await result());
 }
 await loc('.langSelect select').selectOption('py');await click('.zoomCode');await snap('code-full');await click('.zoomCode');
 await go('writemode');await pad(500);await snap('code-notes');assert(await loc('#stage').isVisible());
 await enter('print(4321)');await click('.closeCode');await go('code');assert((await edit.innerText()).includes('4321'));
 await go('append');await pad(500);assert(!(await edit.innerText()).includes('4321'));await go('prev');await pad(500);assert((await edit.innerText()).includes('4321'));
 await go('readmode');await pad(500);assert((await edit.innerText()).includes('geometry'));
 await go('back');await loc('.volume').first().click();await loc('#pagenumber[max]').waitFor();await go('code');await edit.waitFor();await run();await wait();assert.equal((await result()).trim(),'171');
 assert.deepEqual(errors,[]); console.log('PASS',kind);
 }catch(e){console.log(errors.slice(0,5),await pg.locator('body').innerText().then(s=>s.slice(-460)));await snap('code-fail');throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
