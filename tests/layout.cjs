const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try{
const pg=await browser.newPage({viewport:{width:1200,height:825}});
const errors=[],dir=path.resolve('.impeccable/test');fs.mkdirSync(dir,{recursive:true});
pg.on('pageerror',e=>errors.push(e.message));pg.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});pg.setDefaultTimeout(4000);
await pg.addInitScript(()=>{
 const kv=window.kv=new Map();let handler;
 window.chrome.webview={addEventListener:(k,cb)=>handler=cb,postMessage(s){
 if(s==='ready')return;
 const {op,id,key,changes}=JSON.parse(s);let result=true;
 if(op==='save')for(const [k,v] of Object.entries(changes)){if(v==null)kv.delete(k);else kv.set(k,v)}
 if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
 if(op==='library')result=['М. Булгаков Мастер и Маргарита','А. Чехов Чайка','Л. Толстой Анна Каренина','Ф. Достоевский Преступление и наказание'].map((name,i)=>({name,id:'demo'+i}));
 queueMicrotask(()=>handler({data:{id,result}}));
 }};
});
await pg.goto(require('url').pathToFileURL(path.resolve(process.env.MEMORA_UI||'build/app/ui','index.html')).href);
const loc=s=>pg.locator(s),go=k=>loc('#app [data-go="'+k+'"]').first().click(),screen=async name=>{await pg.waitForTimeout(350);await pg.screenshot({path:path.join(dir,name+'.png')})};
await loc('.feature').waitFor();await screen('today');await go('note');await screen('notebooks');
await go('selectRows');await go('markall');await screen('select');await go('trashMany');await go('bin');await screen('bin');
await go('restoreAll');await go('note');await go('new');
await loc('dialog [name=title]').fill('Математика · '+('Очень длинное название со словами '.repeat(3)).slice(0,75));
await loc('dialog [type=submit]').click();await loc('#stage:not(.loading)').waitFor();
await screen('canvas');
const widths=[620,740,745,820,861,960,1030,1175,1240,1380,1920],broken=[];
async function check(key,w){
 const issues=await pg.evaluate(()=>[...document.querySelectorAll('.body,.bar,.panel,.subPanel,.shelfgrid,.resource,.pageTop,.tools,.panel button,.shortcut,.switcher,.volume,.workhead,.workfoot,.worktitle,.filterbar,.top,.studyHero,.selectionbar,.bookFilters')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.className+' '+(el.scrollWidth-el.clientWidth)));
 if(issues.length)broken.push([key,w,[...new Set(issues)]]);
}
for(const w of widths){
 await pg.setViewportSize({width:w,height:700});await check('board',w);
}
await go('back');
for(const k of ['home','note','notes','practice','book','Video','Files','cards','sub1','prefs','bin']){
 await pg.setViewportSize({width:1220,height:825});if(k==='sub1')await go('topics');await go(k);
 if(k==='note')await go('selectRows');
 if(k==='book')await loc('.volume').first().waitFor();
 if(k==='cards')await screen('cards');
 if(k==='Video')await screen('sessions');
 if(k==='sub1')await screen('subject');
 for(const w of widths){
  await pg.setViewportSize({width:w,height:650});
  if(w===620&&['home','note','Video','book'].includes(k))await screen('small'+k);
  await check(k,w);
 }
}
await pg.setViewportSize({width:1240,height:820});await go('home');await pg.keyboard.press('Control+k');
await loc('#query').fill('длинное');assert(await loc('#results .line').count()>=1);
await loc('#query').fill('Толстой');await loc('#results [data-go^="readbook:"]').waitFor();
await go('cards');await go('study');await pg.keyboard.press('Space');await loc('.answers').waitFor();await screen('quiz');await pg.keyboard.press('3');await loc('[data-go=show]').waitFor();await pg.keyboard.press('Escape');
await loc('#rows').waitFor();await go('topics');await go('newsub');await loc('dialog input').fill('Тестовый предмет');await loc('dialog [type=submit]').click();
await go('subTab:cards');await go('newcard');await loc('dialog [name=q]').fill('Сохранился ли вопрос?');await loc('dialog [name=a]').fill('Да');await loc('dialog [type=submit]').click();
await go('removeSubject');await loc('dialog select').selectOption('0');await loc('dialog [type=submit]').click();
await go('topics');await go('sub0');await go('subTab:cards');assert((await loc('.body').innerText()).includes('Сохранился ли вопрос?'));
await go('topics');await screen('subject-actions');
const confirm=async()=>loc('dialog [type=submit]').click();
const data=async()=>{await pg.waitForTimeout(180);return pg.evaluate(()=>JSON.parse(kv.get('meta:app')))};
await go('removeSubject:0');await screen('subject-delete');await pg.keyboard.press('Escape');
assert.equal((await data()).subjects[0],'Физика');
await go('removeSubject:0');await loc('dialog select').selectOption('2');await confirm();
let s=await data();assert.equal(s.subjects[0],'Математика');assert.equal(s.subjects[1],'Биология');
assert.equal(s.docs.find(o=>o.title==='Законы движения').sub,1);
assert.equal(s.docs.find(o=>o.title==='Производная функции').sub,0);
await go('removeSubject:0');await confirm();s=await data();
assert.equal(s.docs.find(o=>o.title==='Производная функции').sub,-1);
assert.equal(s.cards.find(c=>c.q.includes('производная')).sub,-1);
await go('topics');await go('sub-1');assert((await loc('.body').innerText()).includes('Производная функции'));
await pg.setViewportSize({width:620,height:625});await go('prefs');await go('topics');
while(await loc('.topicSetting .remove').count()){await loc('.topicSetting [data-go="removeSubject:0"]').click();await confirm()}
s=await data();assert.equal(s.subjects.length,0);
assert([...s.docs,...s.cards].every(o=>o.sub===-1));
await go('note');await go('new');assert.equal(await loc('dialog select').inputValue(),'-1');await confirm();
await loc('#stage:not(.loading)').waitFor();await go('back');await loc('#rows').waitFor();
assert(!(await loc('.body').innerHTML()).includes('undefined'));
await pg.setViewportSize({width:1200,height:820});await go('topics');await go('newsub');await loc('dialog input').fill('Новый');await confirm();
assert((await data()).docs.every(d=>d.sub===-1));
console.log({broken,errors});if(broken.length)console.log(JSON.stringify(broken));
assert.equal(errors.length,0);assert.equal(broken.length,0);console.log('PASS');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
