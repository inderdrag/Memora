const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 const app=await browser.newPage({viewport:{width:1024,height:716},deviceScaleFactor:1.5});
 const errors=[];
 app.on('pageerror',e=>errors.push(e.message));
 app.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 app.setDefaultTimeout(3800);
 await app.addInitScript(()=>{
   const kv=window.kv=new Map();let receiver;
   window.chrome.webview={
     addEventListener:(k,f)=>receiver=f,postMessage:s=>{
       if(s==='ready')return;
       const {op,key,changes,id}=JSON.parse(s);let result;
       if(op==='save'&&window.rejectWrite){window.rejectWrite=false;queueMicrotask(()=>receiver({data:{id,error:'Тест записи'}}));return}
       if(op==='save'){for(const [k,v] of Object.entries(changes))v===null?kv.delete(k):kv.set(k,v);result=true}
       if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
       queueMicrotask(()=>receiver({data:{id,result}}));
     }
   }
 });
 const dir=path.resolve('.impeccable/test');fs.mkdirSync(dir,{recursive:true});
 const snap=async name=>app.screenshot({timeout:15000,path:path.join(dir,name+'.png')});
 const loc=s=>app.locator(s);
 const go=name=>loc('[data-go="'+name+'"]').first().click();
 const key=k=>app.keyboard.press(k);
 const wait=async()=>app.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const save=async()=>{await key('Control+s');await wait()};
 const records=async()=>app.evaluate(()=>{
   const pages=JSON.parse(kv.get('meta:app')).docs.at(-1).pages;
   return [...kv].filter(([k])=>k.startsWith('page:')&&pages.includes(k.split(':')[1])).map(([,v])=>JSON.parse(v)).filter(o=>o.type==='stroke'||o.type==='image'||o.text==='Моя заметка')
 });
 const drag=async(x,y,dx,dy,n=8)=>{
   await app.mouse.move(x,y);await app.mouse.down();await app.mouse.move(x+dx,y+dy,{steps:n});await app.mouse.up();await wait();
 };
 try{
 await app.goto(require('url').pathToFileURL(path.resolve(process.env.MEMORA_UI||'app/ui','index.html')).href);
 await loc('.feature button').waitFor();await snap('home');
 console.log('home',await loc('.feature').boundingBox());
 await loc('.feature button').click();await loc('#stage:not(.loading)').waitFor();await wait();await snap('lesson');
 await go('back');await go('study');await go('show');await go('easy');await go('home');
 assert.match(await loc('.reviewLink').textContent(),/11 карточек/);
 await go('add');await loc('dialog [data-go=new]').click();
 await loc('dialog input').fill('Фото и рисунки');await loc('dialog button[type=submit]').click();
 await loc('#stage:not(.loading)').waitFor();await wait();
 const box=await loc('#stage').boundingBox();const x=box.x+box.width/2,y=box.y+box.height/2;
 const img=path.resolve('Design/01-Lake.png');
 await loc('#files').setInputFiles(img);await loc('#selection:not([hidden])').waitFor();
 await key('p');await drag(x-73,y-17,108,49,30);
 await key('v');await drag(x,y,70,30);
 await save();
 const first=await records();console.log('positions',first.map(o=>[o.type,o.x,o.y,o.w,o.h]));
 const [picture,line]=first;assert.equal(line.parent,picture.id);
 assert(Math.abs(picture.x+picture.w/2-(box.width/2-1+70))<2);
 assert(Math.abs(line.x+line.w/2-(box.width/2-1+51))<3);
 const handle=await loc('[data-resize=se]').boundingBox();
 await drag(handle.x+9,handle.y+9,-81,-75);await save();
 const [after,aLine]=await records();assert(after.w<picture.w);
 assert(Math.abs(aLine.w/line.w-after.w/picture.w)<.001);
 await key('Control+z');await save();assert.equal((await records())[0].w,picture.w);
 await key('Control+y');await save();assert.equal((await records())[0].w,after.w);
 await snap('image');
 await key('Delete');await save();assert.equal((await records()).length,0);
 await key('Control+z');await key('t');await app.mouse.click(box.x+80,box.y+65);
 await loc('#textedit').fill('Моя заметка');await key('Control+s');await wait();assert.equal((await records()).length,3);
 assert(await loc('#textedit').isHidden());
 await key('p');await app.evaluate(()=>window.rejectWrite=true);
 await drag(box.x+64,box.y+159,74,16,6);await loc('#error button').waitFor();
 assert.equal((await records()).length,3);
 await drag(box.x+94,box.y+199,74,16,6);
 await loc('#error button').click();await loc('#error').waitFor({state:'hidden'});
 assert.equal((await records()).length,5);await key('Control+z');await key('Control+z');await save();
 assert.equal((await records()).length,3);
 console.log('PASS text shortcut, rejected save, intervening edits, retry and undo');
 await go('append');await loc('#stage:not(.loading)').waitFor();await wait();
 await app.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=200;canvas.height=100;const dt=new DataTransfer();
   dt.items.add(new File([await new Promise(r=>canvas.toBlob(r))],'pic.png',{type:'image/png'}));
   document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true}));
 });
 await loc('#selection:not([hidden])').waitFor();await save();assert.equal((await records()).length,4);
 await app.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=120;canvas.height=140;const dt=new DataTransfer();
   dt.items.add(new File([await new Promise(r=>canvas.toBlob(r))],'pic.png',{type:'image/png'}));
   document.querySelector('#stage').dispatchEvent(new DragEvent('drop',{clientX:340,clientY:340,dataTransfer:dt,bubbles:true}));
 });
 await app.waitForFunction(()=>document.querySelector('#selection').offsetHeight===140);await save();assert.equal((await records()).length,5);
 await go('prev');await loc('#stage:not(.loading)').waitFor();
 await go('in');await go('paper');await go('grid:dots');await key('Escape');await go('back');
 await loc('.feature button').click();await loc('#stage:not(.loading)').waitFor();await wait();
 assert.equal(await loc('[data-go=reset]').textContent(),'120%');
 await key('p');await go('options');await snap('tools');await key('Escape');
 await key('h');await drag(x,y,-40,-100);
 await go('fit');await go('append');await loc('#stage:not(.loading)').waitFor();
 await key('p');await drag(x-100,y,200,0);await key('e');await drag(x,y-20,0,40);await save();assert.equal((await records()).length,5);
 await key('Control+z');await save();assert.equal((await records()).length,6);
 await key('F11');assert.equal(await loc('.workhead').isVisible(),false);await key('Escape');
 for(const w of [620,760,1366,1920]){
  await app.setViewportSize({width:w,height:700});await wait();
  assert(await app.evaluate(()=>[...document.querySelectorAll('.tools,.workhead,.workfoot')].every(el=>el.scrollWidth<=el.clientWidth+1)),'overflow '+w);
 }
 await app.setViewportSize({width:1180,height:810});
 await go('append');await loc('#stage:not(.loading)').waitFor();
 // Wait for the new active page to be persisted before constructing the fixture.
 await save();
 await app.waitForFunction(()=>{const d=JSON.parse(kv.get('meta:app')).docs.at(-1);return d.active===d.pages.length-1});
 // Populate a whole page, then measure incremental input on top of it.
 await app.evaluate(()=>{
   const state=JSON.parse(kv.get('meta:app')),d=state.docs.at(-1),prefix='page:'+d.pages[d.active]+':';
   window.stressPage=d.pages[d.active];
   const media=[...kv.keys()].find(k=>k.startsWith('image:')).slice(6);
   for(let i=0;i<4;i++)kv.set(prefix+'photo'+i,JSON.stringify({type:'image',id:'photo'+i,key:media,w:370,h:249,x:80+i%2*590,y:30+(i>>1)*270,order:i}));
   for(let i=0;i<2500;i++){
     let points=Array.from({length:24},(_,j)=>[j*1.1,10+6*Math.sin((i+j)*.3),.5]);
     kv.set(prefix+'str'+i,JSON.stringify({type:'stroke',id:'str'+i,points,x:i*41%1090,y:i*83%590,w:30,h:20,bw:30,bh:20,color:'#235ace',size:1.8,smoothing:.6,order:10+i}));
   }
 });
 await go('prev');await loc('#stage:not(.loading)').waitFor();await go('next');await loc('#stage:not(.loading)').waitFor();await wait();
 await key('p');
 assert(await app.evaluate(()=>{const d=JSON.parse(kv.get('meta:app')).docs.at(-1);return d.pages[d.active]===window.stressPage&&[...kv.keys()].filter(k=>k.startsWith('page:'+window.stressPage+':str')).length===2500}));
 const bench=await app.evaluate(async()=>{
   const el=document.querySelector('#stage'),r=el.getBoundingClientRect();
   const send=(type,n)=>el.dispatchEvent(new PointerEvent(type,{pointerId:99,pointerType:'pen',clientX:r.left+50+n*.9,clientY:r.top+300+Math.sin(n/18)*84,pressure:.5,buttons:1,bubbles:true}));
   el.setPointerCapture=()=>{};
   let times=[],prev=performance.now();send('pointerdown',0);
   for(let i=0;i<94;i++){
     for(let j=0;j<10;j++)send('pointermove',i*10+j);
     await new Promise(requestAnimationFrame);let t=performance.now();times.push(t-prev);prev=t;
   }
   send('pointerup',940);delete el.setPointerCapture;times=times.slice(4).sort((a,b)=>a-b);
   return {frames:times.length,p50ms:times[45],p95ms:times[85],max:times.at(-1)};
 });console.log('2500 strokes, 4 images',bench);
 await save();const count=(await records()).length;
 assert(await app.evaluate(()=>[...kv.keys()].filter(k=>k.startsWith('page:'+window.stressPage+':')).length>=2505));
 await key('e');const stage=await loc('#stage').boundingBox();
 await drag(stage.x+30,stage.y+210,stage.width*.8,40,16);await save();
 assert((await records()).length<count-2,'eraser affected nearby ink');
 await key('Control+z');await save();assert.equal((await records()).length,count);
 console.log('PASS large eraser undo');
 await go('back');await wait();await snap('wide');
 assert.deepEqual(errors,[]);console.log('PASS');
 }catch(e){console.log(errors);await snap('error');throw e}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
