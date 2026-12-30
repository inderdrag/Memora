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
 for(const mobile of [false]){
  const pg=await browser.newPage({viewport:mobile?{width:360,height:800}:{width:1350,height:890},isMobile:mobile,hasTouch:mobile,reducedMotion:'no-preference'});
  pg.setDefaultTimeout(4500); pg.on('pageerror',e=>errors.push(e.message));
  pg.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await pg.addInitScript(setup,mobile);await pg.goto(pathToFileURL(path.join(ui,'index.html')).href);
  const el=s=>pg.locator(s),go=k=>el('#app [data-go="'+k+'"]').first().click(),snap=async name=>{await pg.waitForTimeout(300);await pg.screenshot({path:path.join(dir,'lake-'+(mobile?'phone-':'')+name+'.png')})};
  await el('.traveller').waitFor();
  await pg.evaluate(async()=>{await document.fonts.ready;await document.querySelector('.shore img').decode()});

  await pg.emulateMedia({reducedMotion:'reduce'});
  const rail=el('.panel'),art=el('.sideScene');
  const box=()=>pg.evaluate(()=>{
    const panel=document.querySelector('.panel'),scene=panel.querySelector('.sideScene');
    const page=panel.getBoundingClientRect(),r=scene.getBoundingClientRect();
    const settings=panel.querySelector('[data-go=prefs]').getBoundingClientRect();
    return {extra:panel.scrollHeight-panel.clientHeight,width:r.width,available:panel.clientWidth,delta:r.bottom-page.bottom,gap:r.top-settings.bottom,h:r.height,left:r.left-page.left};
  });
  for(const height of [600,700,715,716,720,723,740,768,780,800,819,820,824,827,900,1008,1080]){
    for (const width of [860,861,1280,1920]){
      await pg.setViewportSize({width,height});
      const b=await box();
      assert.equal(b.extra,0,'unexpected scrollbar at '+width+'x'+height);
      if(width<=860||height<=715){assert.equal(b.h,0);continue}
      assert.equal(b.width,b.available);
      assert.equal(b.left,0);
      assert(Math.abs(b.delta)<1,'bottom edge');
      assert(b.h>=115&&b.gap>=6,JSON.stringify(b));
    }
  }
  console.log('68 viewport combinations without sidebar clipping');
  await pg.setViewportSize({width:1280,height:1008});
  for(const [hour,theme] of [[22,'night'],[18,'dusk'],[12,'day']]){
    await pg.evaluate(h=>window.hour=h,hour);await go('note');await go('home');
    await el('.feature[data-sky='+theme+']').waitFor();
    await pg.evaluate(async()=>document.querySelector('.shore img').decode());
    assert.equal(await art.getAttribute('data-sky'),theme);
    const image=await art.screenshot({path:dir+'/sidebar-'+theme+'.png'});
    await go('note');
    assert(image.equals(await art.screenshot()),'scene changed on route '+theme);
    await go('prefs');
    assert(image.equals(await art.screenshot()),'settings crop '+theme);
    if(theme==='night') await rail.screenshot({path:dir+'/sidebar-prefs.png'});
    await go('home');
  }
  await pg.close();
 }
 assert.deepEqual(errors,[]);console.log('PASS fixed framing on home, notebooks and settings in all three lights');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
