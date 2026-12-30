const {chromium}=require('playwright-core'),assert=require('assert'),path=require('path');
(async()=>{
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try{for(const phone of [false,true]){
const pg=await browser.newPage({viewport:phone?{width:360,height:800}:{width:1160,height:800}});
pg.setDefaultTimeout(5000);
await pg.addInitScript(m=>{
window.alarms=[];window.rings=[];window.demos=0;const kv=window.kv=new Map();let handle;let now=Date.now();now=new Date(now).setHours(13,0,0,0);Date.now=()=>now;window.advance=x=>now+=x;
const bridge={addEventListener:(_,cb)=>handle=cb,postMessage(s){
if(s==='ready')return;
let {op,id,key,changes}=JSON.parse(s),result=true;
if(op==='pomoAlarm')window.alarms.push(JSON.parse(s).end);
if(op==='pomoPreview')window.demos++;
if(op==='pomoDue')window.rings.push(JSON.parse(s).end);
if(op==='save')for(const [k,v] of Object.entries(changes))kv.set(k,v);
if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
if(op==='phoneStatus')result={paired:false,active:false};
queueMicrotask(()=>m?window.__memoraReceive({id,result}):handle({data:{id,result}}))
}};
if(m)window.MemoraAndroid=bridge;else window.chrome.webview=bridge;
},phone);
pg.on('pageerror',console.error);
await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
const go=a=>pg.locator('[data-go="'+a+'"]').first().click(),submit=()=>pg.click('.pActions .primary'),jump=async x=>{await pg.evaluate(x=>advance(x),x);await pg.waitForTimeout(650)};
const due=()=>pg.evaluate(()=>window.alarms.at(-1)-Date.now());
const silent=async()=>assert.equal(await pg.evaluate(()=>window.alarms.at(-1)),0);
await go('pomo');await silent();await pg.click('.toneDemo');assert.equal(await pg.evaluate(()=>window.demos),1);
await pg.fill('[name=work]','2');await pg.fill('[name=rest]','1');await submit();
assert.equal(await due(),120000);
await go('pomo');await pg.click('.toneToggle');await silent();
await pg.click('.toneToggle');assert.equal(await due(),120000);await pg.click('#modal [data-go=cancel]');
await jump(30000);await go('pomo');await submit();await silent();await jump(61000);assert.equal(await pg.innerText('.dial strong'),'01:30');
await submit();assert.equal(await due(),90000);await jump(91000);assert.equal(await pg.evaluate(()=>window.rings.length),1);if(phone)await go('more');await go('stats');
assert.equal(await pg.innerText('.pomoTotal strong'),'2 мин');
await go('pomo');assert.equal(await pg.innerText('.dial strong'),'01:00');
await submit();assert.equal(await due(),60000);await jump(62000);assert.equal(await pg.evaluate(()=>window.rings.length),2);assert.equal(await pg.innerText('.pomoTotal strong'),'2 мин');
await pg.screenshot({path:'.impeccable/test/timer'+phone+'.png'});
await go('pomo');assert.equal(await pg.innerText('.dial strong'),'02:00');await pg.waitForTimeout(300);await pg.screenshot({path:'.impeccable/test/dial'+phone+'.png'});
await submit();await go('pomo');await pg.click('.resetPhase');await silent();
await pg.click('.toneToggle');await submit();await silent();await jump(122000);assert.equal(await pg.evaluate(()=>window.rings.length),2);
await go('pomo');assert.equal(await pg.getAttribute('.toneToggle','aria-checked'),'false');
await pg.click('.resetPhase');await pg.click('.toneToggle');
console.log('PASS timer',phone);await pg.close();
}}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})