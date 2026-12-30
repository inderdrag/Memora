const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 const app=await browser.newPage({viewport:{width:1150,height:805}});
 const errors=[];
 app.on('pageerror',e=>errors.push(e.message));app.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 app.setDefaultTimeout(5000);
 await app.addInitScript(()=>{
   const kv=window.kv=new Map();let receiver;
   window.sizes=[];window.requests=0;
   const canvas=document.createElement('canvas');canvas.width=720;canvas.height=360;
   const pen=canvas.getContext('2d');
   setInterval(()=>{pen.fillStyle='#fff';pen.fillRect(0,0,720,360);pen.fillStyle='blue';pen.font='40px Arial';pen.fillText('y = x² - 3',150,100+Math.cos(Date.now()/800)*40)},100);
   Object.defineProperty(navigator,'mediaDevices',{value:{
    getDisplayMedia:async()=>{window.requests++;return canvas.captureStream(6)},
    getUserMedia:async()=>{window.requests++;const ctx=new AudioContext();const test=ctx.createMediaStreamDestination();const src=ctx.createConstantSource();src.offset.value=0;src.connect(test);src.start();return test.stream}
   }});
   window.chrome.webview={addEventListener:(k,f)=>receiver=f,postMessage:s=>{
     if(s==='ready')return;
     const {op,key,changes,id,chunk,offset,file}=JSON.parse(s);let result=true;
     if(op==='save')for(const [k,v] of Object.entries(changes))v===null?kv.delete(k):kv.set(k,v);
     if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
     if(op==='lessonChunk')window.sizes.push({offset,file,size:atob(chunk).length});
     if(op==='lessonStatus')result=JSON.stringify({state:'busy',message:'Проверка'});
     queueMicrotask(()=>receiver({data:{id,result}}));
   }}
 });
 const loc=s=>app.locator(s),go=name=>loc('[data-go="'+name+'"]').first().click();
 const snap=name=>app.screenshot({path:path.resolve('.impeccable/test/'+name+'.png')});
 await app.goto(require('url').pathToFileURL(path.resolve(process.env.MEMORA_UI||'build/app/ui','index.html')).href);
 await go('Video');await snap('lessons');await go('record');
 await loc('dialog [type=submit]').click();
 assert.equal(await app.evaluate(()=>requests),0);
 await loc('dialog [name=ok]').check();await loc('dialog [type=submit]').click();
 await loc('#monitor').waitFor();await app.waitForFunction(()=>document.querySelector('#monitor')?.videoWidth>0);
 await snap('record');await go('remember');await go('note');await loc('.line').first().click();
 await loc('#stage:not(.loading)').waitFor();await go('analyze');await loc('dialog [type=submit]').click();
 await app.waitForTimeout(3400);await go('stop');await app.waitForTimeout(450);await go('back');
 await go('Files');await go('uploadPdf');await loc('#pdfUpload').setInputFiles('.impeccable/tasks.pdf');
 await loc('dialog [type=submit]').click();await loc('#stage:not(.loading)').waitFor();await app.waitForTimeout(190);
 await app.mouse.move(380,280);await app.mouse.down();await app.mouse.move(540,375,{steps:25});await app.mouse.up();await snap('worksheet');
 await go('export');await loc('#paperPreview canvas').waitFor();await snap('cut');
 const log=await app.evaluate(()=>({sizes,requests,meta:JSON.parse(kv.get('meta:app')).lessons[0]}));
 console.log(log);
 const parts=log.sizes.filter(o=>o.file==='source.webm');
 assert.equal(log.requests,2);assert.equal(log.meta.stage,'busy');assert.equal(log.meta.photos,2);
 assert(parts.length>=2);assert.equal(parts[0].size,parts[1].offset);
 assert.equal(await loc('#firstN').inputValue(),'1');assert.equal(await loc('.cut:not(.auto)').count(),2);
 await loc('#paperPreview canvas').click({position:{x:220,y:180}});assert.equal(await loc('.cut:not(.auto)').count(),3);
 await loc('.cut:not(.auto)').first().click();assert.equal(await loc('.cut:not(.auto)').count(),2);
 assert.deepEqual(errors,[]);console.log('PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
