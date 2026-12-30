const {chromium}=require('playwright-core'),{zipSync,strToU8}=require('fflate'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir='.impeccable/test/';
const makeFile=(name,s,mimeType='text/plain')=>({name,mimeType,buffer:Buffer.from(s)});
const pad=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 const ids=JSON.parse(require('child_process').execFileSync('python',['-c',[
 "import json,os,pathlib,sqlite3",
 "db=sqlite3.connect((pathlib.Path(os.environ['LOCALAPPDATA'])/'Memora'/'Memora.db').as_uri()+'?mode=ro',uri=True)",
 "items=[json.loads(v) for v, in db.execute(\"select v from records where k like 'volume:i:%'\")]",
 "print(json.dumps([d['id'] for d in items if d.get('format')=='pdf']))"
 ].join('\n')]));
 assert(ids.length);
 for(const author of ids){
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
 "key=next(d['id'] for d in items if d['id']==sys.argv[1])",
 "data=b''.join(base64.b64decode(v) for v, in db.execute('select v from records where k like ? order by k',('volume:b:'+key+':%',)))",
 "assert 'own-'+hashlib.sha256(data).hexdigest()==key",
 "sys.stdout.buffer.write(data)"].join('\n'),mobile?'Claude':author],{maxBuffer:115*1024*1024});
 await pg.route('https://shelf.memora.local/pdf/green',r=>r.fulfill({body:file,contentType:'application/pdf',headers:{'Access-Control-Allow-Origin':'*'}}));
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 const info=await pg.evaluate(async()=>{
    const pdfjs=await import('./pdf.js');pdfjs.GlobalWorkerOptions.workerSrc='./pdf.worker.js';
    const pdf=await pdfjs.getDocument({data:await(await fetch('https://shelf.memora.local/pdf/green')).arrayBuffer(),isEvalSupported:false}).promise;
    const fail=[];const canvas=document.createElement('canvas'),canvasContext=canvas.getContext('2d',{alpha:false});
    for(let i=1;i<=pdf.numPages;i++){
      try{
        const p=await pdf.getPage(i);const viewport=p.getViewport({scale:215/p.getViewport({scale:1}).width});
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await p.render({canvasContext,viewport}).promise;p.cleanup();
      }catch(e){fail.push([i,e.message])}
    }
    await pdf.destroy();return [pdf.numPages,fail]
 });console.log('PDF',ids.indexOf(author)+1,info);assert(!info[1].length);await pg.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
