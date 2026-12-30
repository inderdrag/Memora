// Real bundled UI with a standalone fixture. Never opens a personal database.
const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
function setup(mobile){
 Date.prototype.getHours=function(){return window.hour??12};
 const names=['Python. С нуля до проекта. Полный самоучитель с задачами и решениями','Производная функции','Законы движения','Графики и функции'];
 const docs=names.map((title,i)=>({title,sub:i===2?1:0,id:'pad'+i,pages:['page'+i],active:0,updated:Date.now()-i*60000,...(!i?{at:27,total:138,bookId:'demo'}:{})}));
 const data={subjects:['Математика','Физика'],settings:{subjectsReady:true},docs,cards:[{q:'Как найти дискриминант уравнения?',a:'D = b² − 4ac',id:crypto.randomUUID(),sub:0,due:0,step:0}],lessons:[]};
 const kv=new Map([['meta:app',JSON.stringify(data)]]);
 let handler;const api={addEventListener:(type,cb)=>handler=cb,postMessage(s){
   if(s==='ready')return;
   const {op,id,key,changes}=JSON.parse(s);let result=true;
   if(op==='save')for(const [k,v] of Object.entries(changes))kv.set(k,v);
   if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
   if(op==='library')result=[{name:names[0],id:'demo'}];
   queueMicrotask(()=>mobile?window.__memoraReceive({id,result}):handler({data:{id,result}}))
 }};
 if(mobile)window.MemoraAndroid=api;else window.chrome.webview=api;
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 const dir=path.resolve('.impeccable/test'),ui=path.resolve(process.env.MEMORA_UI||'build/app/ui');
 fs.mkdirSync(dir,{recursive:true});
 const errors=[];
 try{
 for(const mobile of [false,true]){
  const pg=await browser.newPage({viewport:mobile?{width:360,height:800}:{width:1350,height:890},isMobile:mobile,hasTouch:mobile,reducedMotion:'no-preference'});
  pg.setDefaultTimeout(4500); pg.on('pageerror',e=>errors.push(e.message));
  pg.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await pg.addInitScript(setup,mobile);await pg.goto(pathToFileURL(path.join(ui,'index.html')).href);
  const el=s=>pg.locator(s),go=k=>el('#app [data-go="'+k+'"]').first().click(),snap=async name=>{await pg.waitForTimeout(300);await pg.screenshot({path:path.join(dir,'lake-'+(mobile?'phone-':'')+name+'.png')})};
  await el('.traveller').waitFor();
  await pg.evaluate(async()=>{await document.fonts.ready;await document.querySelector('.shore img').decode()});
  const boat=()=>el('.traveller').evaluate(e=>e.getCTM().e);
  const x=await boat();await snap('day');assert.ok(await boat()>x,'boat advances');
  assert.equal(await el('.studyArt').count(),2);
  const nav=await el(mobile?'.phoneDock':'.panel').elementHandle(),anchor=mobile?'.phoneDock [data-go=more]':'.panel [data-go=prefs]';
  const position=await el(anchor).boundingBox();
  await go('note');
  assert(await nav.evaluate(n=>n.isConnected),'navigation retained');
  assert.deepEqual(await el(anchor).boundingBox(),position,'stationary settings');
  assert.ok(await el('.tabArriving').count(),'active section animated');
  await snap('note');
  for(const [hour,theme] of [[18,'dusk'],[22,'night']]){
   await pg.evaluate(h=>window.hour=h,hour);await go('home');await el('.feature[data-sky='+theme+']').waitFor();await snap(theme);if(theme==='dusk')await go('note');
  }
  await pg.emulateMedia({reducedMotion:'reduce'});await go('note');await go('home');
  assert.equal(await el('.tabArriving').count(),0);
  assert.equal(await el('.panorama').evaluate(e=>e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length),0);
  const still=await boat();await pg.waitForTimeout(220);assert.equal(await boat(),still);
  for(const width of (mobile?[320,360,412,480,580,640,768]:[620,740,860,980,1100,1190,1440,1920])){
   await pg.setViewportSize({width,height:mobile?810:900});await pg.waitForTimeout(50);if([320,480,860].includes(width))await snap(width);
   const layout=await pg.evaluate(()=>{
    let rect=s=>document.querySelector(s).getBoundingClientRect();
    let hero=rect('.feature'),boat=rect('.keel'),button=rect('.resume button'),text=rect('.resume h2'),meta=rect('.resume small');
    return [document.documentElement.scrollWidth-innerWidth,hero.right-boat.right,boat.left-button.right,boat.left-meta.right,text.right-hero.right,button.bottom-hero.bottom].map(Math.round)
   });
   console.log(width,...layout);
   assert.ok(layout[0]<2&&layout[1]>=0&&layout[2]>0&&layout[4]<=0&&layout[5]<=0,'layout '+width+' '+layout);
  }
  await pg.close();
 }
 assert.deepEqual(errors,[]);console.log('PASS day, dusk, night, animation, reduced motion, narrow and wide layouts');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
