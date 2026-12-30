const {chromium}=require('playwright-core'),{zipSync,strToU8}=require('fflate'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir='.impeccable/test/';
const makeFile=(name,s,mimeType='text/plain')=>({name,mimeType,buffer:Buffer.from(s)});
const pad=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 for(const author of ['Claude','Gemini Press','DeepSeek']){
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
   assert(m[0]<2&&m[1]<2&&m[6]===(k==='pair'||k==='unequal'?2:1)&&m[7]==='none',JSON.stringify(m));
   assert(m[2]>m[4]*.78||m[3]>m[5]*.76);
 };
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 const measure=fs.readFileSync('src/pdfFlow.js','utf8').split('function withoutMargins')[0].replaceAll('export ','');
 const output=await pg.evaluate(async(s)=>{
   const pdfjs=await import('./pdf.js');pdfjs.GlobalWorkerOptions.workerSrc='./pdf.worker.js';
   const pdf=await pdfjs.getDocument({data:await (await fetch('https://shelf.memora.local/pdf/green')).arrayBuffer(),isEvalSupported:false}).promise;
   const out=[];
   for(let n=1;n<=Math.min(pdf.numPages,45);n++){
     const pg=await pdf.getPage(n);const data=await pg.getTextContent();
     out.push({data,view:pg.view,n});pg.cleanup();
   }
   return out;
 },measure);
 const measured=output.map(({data,view,n})=>new Function('data','view','n',measure+';return measurePage(data,view,n)')(data,view,n));
 const identify=new Function(fs.readFileSync('src/taskPages.js','utf8').replace('export ','')+';return identify')();
 for(const page of measured){const items=identify(page,page.n,true);if(!items.length)continue;
 console.log(kind,page.n,items.length,items[0].number,items.at(-1).number,items[0].text.slice(0,20),items.at(-1).text.slice(-21));if(page.n===15&&author==='Claude')console.log(items.map(o=>o.number+' '+o.text.slice(-12)));
 }
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
