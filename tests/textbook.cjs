const {chromium}=require('playwright-core'),{zipSync,strToU8}=require('fflate'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir='.impeccable/test/';
const makeFile=(name,s,mimeType='text/plain')=>({name,mimeType,buffer:Buffer.from(s)});
const pad=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 for(const author of ['Claude','Gemini Press','DeepSeek','phone']){
 const mobile=author==='phone',kind=author;
 const pg=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1910,height:990},isMobile:mobile,hasTouch:mobile});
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
   const wide=['side','smaller','stacked','narrow','large'].includes(k);
   assert(m[0]<2&&(wide?m[2]>=m[4]*.90:m[1]<2)&&m[6]===(k==='pair'||k==='unequal'?2:1)&&m[7]==='none',JSON.stringify(m));
   assert(m[2]>m[4]*.78||m[3]>m[5]*.76);
 };
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 await loc('.feature').waitFor();if(mobile)await go('more');await go('book');await loc('.volume').first().click();await loc('#pagenumber[max]').waitFor();
 if(mobile){
   await show(14);await check('mobile');await go('bothmode');await pad(1200);await check('stacked');
   await go('pdffit');await pad(1200);await check('auto'); await go('pdffit');await pad(1200);await snap('phoneWidth');
   assert(await loc('.bookSheet').evaluate(s=>s.clientWidth>s.parentElement.clientWidth*.8));
   assert.deepEqual(errors,[]);await pg.close();continue;
 }
 await show(13);await check('unequal');
 await show(14);await check('pair');
 await show(16);await go('bothmode');await pad(1200);await check('side');
 await pg.setViewportSize({width:1210,height:762});await pad(1050);await check('smaller');
 await go('pdffit');await pad(1000);await check('auto');await go('pdffit');await pad(1100);await check('large');
 await pg.setViewportSize({width:390,height:810});await pad(900);await check('narrow');
 assert(await loc('.bookSheet').evaluate(s=>s.clientWidth>s.parentElement.clientWidth*.8));
 assert.deepEqual(errors,[]);await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
