const {chromium}=require('playwright-core'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
  const pg=await browser.newPage({viewport:{width:360,height:800},hasTouch:true,isMobile:true});
  const errors=[],dir=path.resolve('.impeccable/android');pg.on('pageerror',e=>errors.push(e.message));pg.setDefaultTimeout(4000);
  await pg.addInitScript(()=>{
    const docs=Array.from({length:5},(_,i)=>({id:crypto.randomUUID(),sub:i%2,pages:[crypto.randomUUID()],active:0,updated:Date.now(),title:'Алгебра и начала анализа · '+(i+1)}));
    const data={subjects:['Математика','Физика'],settings:{subjectsReady:true},docs,cards:[{q:'Как найти дискриминант уравнения?',a:'D = b² − 4ac',id:crypto.randomUUID(),sub:0,due:0,step:0}],lessons:[]};
    const kv=new Map([['meta:app',JSON.stringify(data)]]);
    window.MemoraAndroid={postMessage(s){
      if(s==='ready')return;
      const {id,op,key,changes}=JSON.parse(s);let result=true;
      if(op==='save')for(const [k,v] of Object.entries(changes))kv.set(k,v);
      if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
      if(op==='phoneStatus')result={paired:false,active:false};
      if(op==='copies')result=['2026-12-27 21-40-21.db'];
      if(op==='library')result=['А. Чехов Чайка','Л. Толстой Анна Каренина','Ф. Достоевский Преступление и наказание'].map((name,i)=>({name,id:'demo'+i}));
      queueMicrotask(()=>window.__memoraReceive({id,result}));
    }};
  });
  const loc=s=>pg.locator(s),go=k=>loc('#app [data-go="'+k+'"]').first().click(),snap=async n=>pg.screenshot({path:path.join(dir,n+'.png')});
  await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
  await loc('.feature').waitFor();
  const broken=[];
  async function check(name,width){
   await pg.waitForTimeout(70);
   const issues=await pg.evaluate(()=>[...document.querySelectorAll('.body,.pageContent,.bar,.pageTop,.phoneDock,.mf-top,.mf-today,.organizer,.resource,.findbar,.switcher,.volume,.workfoot,.workhead,.mf-review,.shelfgrid,dialog[open],dialog[open] form,.photoSplit,.phoneMenu')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+3&&getComputedStyle(el).overflowX!=='auto').map(el=>[el.className||el.tagName,el.scrollWidth-el.clientWidth]));
   if(issues.length)broken.push([name,width,issues]);
   if(width===360)await snap('phone-'+name);
  }
  for(const width of [320,360,412,768]){
   await pg.setViewportSize({width,height:width===768?390:780});
   for(const name of ['home','note','notes','cards','more','book','practice','topics','stats','Video','Files','prefs','backups','sync','bin','allCards']){
    if(name==='allCards')await go('cards');
    else if(!['home','note','notes','cards','more'].includes(name)){await go('more');if(name==='backups')await go('prefs')}
    await go(name);await check(name,width);
   }
   await go('cards');await go('photoCards');await check('photo',width);
   await loc('dialog [data-go=cancel]').first().click();
   await go('notes');await go('newNote');await check('newNote',width);await loc('dialog [data-go=cancel]').first().click();
   await go('note');await loc('[data-go^="doc:"]').first().click();await loc('#stage:not(.loading)').waitFor();await check('board',width);await go('back');
  }
  console.log(JSON.stringify({errors,broken}).slice(0,2000));assert(!errors.length&&!broken.length);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

