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
 const legacy=JSON.parse(require('child_process').execFileSync('python',['-c',`
import sqlite3,json,os,pathlib,sys
p=pathlib.Path(os.environ['LOCALAPPDATA'])/'Memora'/'Memora.db'
db=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
s=json.loads(db.execute("select v from records where k='meta:app'").fetchone()[0])
d=next(d for d in s['docs'] if d.get('exercises') and 'p39g1i9' in d['exercises'])
d['bookId']='green';d['layout']='read';d['at']=39;d['active']=0;d['pages']=['test'];d['sub']=0
sys.stdout.buffer.write(json.dumps(d).encode())
`],{maxBuffer:5e6}));
 await pg.addInitScript(d=>window.legacy=d,legacy);
 await pg.addInitScript(mobile=>{
 let now=new Date().setHours(14,0,0,0);Date.now=()=>now;window.jump=t=>now+=t;
 const kv=window.kv=new Map([['meta:app',JSON.stringify({subjects:['Тест'],docs:[window.legacy],cards:[],lessons:[],settings:{}})]]);let handle;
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
 "key=next(d['bookId'] for d in json.loads(db.execute(\"select v from records where k='meta:app'\").fetchone()[0])['docs'] if 'p39g1i9' in d.get('exercises',{}))",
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
 if(mobile)await go('more');await go('book');await loc('.volume').first().click();await loc('#pagenumber[max]').waitFor();await show(39);
 await pg.waitForFunction(()=>Object.values(JSON.parse(kv.get('meta:app')).docs[0].exercises).every(t=>t.extraction===2&&t.captured),null,{timeout:17000});
 const after=await pg.evaluate(()=>JSON.parse(kv.get('meta:app')).docs[0]);
 assert.deepEqual(after.programs,legacy.programs);
 const tasks=Object.values(after.exercises);
 assert.equal(tasks.length,35);assert(!tasks.some(t=>/Подсказки|Уровень /.test(t.text)));
 for(const t of tasks)assert.deepEqual(t.confirmed,legacy.exercises[t.id].confirmed);
 const t=after.exercises.p39g1i9;
 assert.equal(t.text,'Сожмите строку: aaabcc превращается в a3b1c2.');
 assert(t.crop[3]<.04);
 assert(after.exercises.p39g1i5.text.endsWith('иначе само число.'));
 console.log(kind,'MIGRATION',tasks.length,'unchanged programs',Object.keys(after.programs).length,'conditions updated',tasks.filter(t=>legacy.exercises[t.id].text!==t.text).length);
 await go('exercises');await loc('.exRow').first().waitFor();
 assert.equal(await loc('.exRow').count(),10);
 assert.equal(await loc('.exRow input:disabled').count(),10);
 assert(!(await loc('.exList').innerText()).includes('Подсказки'));
 await loc('[data-start="9"]').click();
 await edit.waitFor();await loc('.showSource').waitFor();
 assert.equal(await loc('.exCondition').innerText(),t.text);
 await loc('.exActive').screenshot({path:dir+'fixed-39-'+kind+'.png'});
 await click('.showSource');await loc('.exClip').waitFor();
 await loc('.exActive').screenshot({path:dir+'fixed-39-clip-'+kind+'.png'});
 await click('.exPrev');await loc('.exCondition img').waitFor({state:'attached'});
 assert.equal(await loc('.exCondition').innerText(),after.exercises.p39g1i8.text);
 await click('.exNext');await loc('.exCondition img').waitFor({state:'attached'});
 assert.equal(await loc('.exCondition').innerText(),t.text);
 await go('back');if(mobile&&!(await loc('[data-go=book]').isVisible()))await go('more');
 await go('book');await loc('.volume').first().click();await loc('#pagenumber[max]').waitFor();await show(40);await go('exercises');await loc('.exEmpty').waitFor();
 if(!mobile){
   await click('.exWhole');await loc('.exRow').first().waitFor({timeout:80000});
   console.log(kind,'Full book',await loc('.exRow').count());
   assert.equal(await loc('.exRow').count(),259);assert.equal(await loc('.exRow input:disabled').count(),35);
   assert(!(await loc('.exList').innerText()).includes('Подсказки'));
 }
 assert.deepEqual(errors,[]);console.log('PASS actual exercises',kind);
 }catch(e){console.log(errors.slice(0,5),await pg.evaluate(()=>[location.pathname.slice(-10),document.querySelectorAll('.exRow').length,document.querySelector('.exEmpty')?.textContent,Object.values(JSON.parse(kv.get('meta:app')).docs[0].exercises||{}).filter(t=>t.extraction).length]));throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err.message.slice(0,250),err.stack.split('\n').filter(l=>l.trim().startsWith('at ')).slice(0,2));process.exitCode=1});