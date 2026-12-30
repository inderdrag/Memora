const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try{
const pg=await browser.newPage({viewport:{width:1180,height:810}});
const errors=[],dir=path.resolve('.impeccable/test');fs.mkdirSync(dir,{recursive:true});
pg.on('pageerror',e=>errors.push(e.message));pg.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});pg.setDefaultTimeout(4400);
const example={topic:'Квадратное уравнение',summary:'На уроке обсуждается квадратное уравнение вида ax^2 + bx + c = 0. Рассматриваются коэффициенты a, b, c, вычисление дискриминанта D = b^2 - 4ac и формулы для нахождения корней: если D < 0, то корней нет; если D = 0, то x = -b / 2a; если D > 0, то x = (-b ± √D) / 2a.',
steps:['Определяем коэффициенты a, b, c.','Вычисляем дискриминант D = b^2 - 4ac.','Рассматриваем случаи: D < 0, D = 0, D > 0 и находим корни.','Пример: a = 1, b = 2, c = 4, D = 2^2 - 4 * 1 * 4 = 4 - 16 = -12. Корней нет.'],
formulas:['ax^2 + bx + c = 0','a = 1','b = 2','c = 4','D = b^2 - 4ac','x = -b / 2a (если D = 0); x = (-b ± √D) / 2a'],practice:[{q:'Решите уравнение x^2 + 3x + 2 = 0.',a:'Два корня.'},{q:'Найдите координаты вершины параболы y = 3x² + 12x + 11.',a:'(-2, -7)'}],code:'',plot:[],t:4};
const force={topic:'Второй закон Ньютона',summary:'Ускорение тела зависит от силы и массы тела.',formulas:['F = ma'],relations:[{condition:'Постоянная масса',effect:'Ускорение прямо пропорционально силе.'},{condition:'Постоянная сила',effect:'Ускорение обратно пропорционально массе.'}],problems:[{q:'На тележку массой 4 кг действует сила 12 Н. Найти ускорение.',steps:['a = F / m = 12 / 4 = 3 м/с²'],a:'3 м/с²'}],steps:[],practice:[{q:'На тело массой 2 кг действует сила 8 Н. Найдите ускорение.',a:'4 м/с²'}]};
const photo={text:'НЕ с глаголами\nЧастица НЕ с глаголами пишется раздельно. Например, не знаю, не читал. Исключение составляют слова, которые без НЕ не употребляются. Например, ненавидеть.',cards:[{q:'Как пишется частица НЕ с глаголами?',a:'Частица НЕ с глаголами пишется раздельно. Например, не знаю, не читал. Исключение составляют слова, которые без НЕ не употребляются. Например, ненавидеть.'}]};
await pg.addInitScript(({example,force,photo})=>{
 const lessons=[example,force].map((l,i)=>({id:'demo'+i,title:l.topic,created:new Date(2026,10,12,14,0).getTime(),stage:'done',sub:i}));
 const kv=window.kv=new Map([['meta:app',JSON.stringify({subjects:['Математика','Физика','Русский язык'],settings:{subjectsReady:true},docs:[],lessons,cards:[]})],...([example,force].map((n,i)=>['notes:demo'+i,JSON.stringify({sections:[n]})]))]);
 let handler;
 window.chrome.webview={addEventListener:(k,cb)=>handler=cb,postMessage(s){
 if(s==='ready')return;
 const {op,id,key,changes,config}=JSON.parse(s);let result=true;
 if(op==='save')for(const [k,v] of Object.entries(changes)){if(v==null)kv.delete(k);else kv.set(k,v)}
 if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
 if(op==='photoCards'){
   const input=JSON.parse(config);
   result=JSON.stringify(input.text?{text:input.text,cards:[{q:'Новый вопрос?',a:input.text},...photo.cards]}:photo);
 }
 queueMicrotask(()=>handler({data:{id,result}}));
 }};
},{example,force,photo});
await pg.goto(require('url').pathToFileURL(path.resolve(process.env.MEMORA_UI||'build/app/ui','index.html')).href);
const loc=s=>pg.locator(s),go=k=>loc('[data-go="'+k+'"]').first().click(),screen=async name=>{await pg.evaluate(()=>document.fonts.ready);await pg.waitForTimeout(280);await pg.screenshot({path:path.join(dir,name+'.png')})};
const confirm=()=>loc('#modal [type=submit]').click();
const narrow=async()=>{await pg.setViewportSize({width:620,height:580});await pg.waitForTimeout(100);assert(await pg.evaluate(()=>document.body.scrollWidth<=innerWidth && [...document.querySelectorAll('.summary,.photoMaker,.noteEditor')].every(e=>e.scrollWidth<=e.clientWidth+2)))};
const wide=()=>pg.setViewportSize({width:1180,height:810});
await go('notes');await screen('note-list');await go('lesson:demo0');await loc('.topic').waitFor();await screen('outline');
assert.equal(await loc('.roots').count(),3);assert.equal(await loc('.solved').count(),1);assert(!await loc('.resultLine').isVisible());await loc('.sample summary').click();assert.match(await loc('.resultLine').innerText(),/Действительных корней нет/);await loc('.sample summary').click();
await narrow();await screen('outline-narrow');await wide();
await go('drill:demo0');await loc('.mf-options').waitFor();assert.equal(await loc('.mf-options button').count(),3);await screen('eq-practice');
await go('choose:1');await go('advance');await loc('.mf-options').waitFor();await go('choose:0');
assert.match(await loc('.practice p').innerText(),/[−-]1/);assert.doesNotMatch(await loc('.practice p').innerText(),/[−-]7/);
await go('lesson:demo0');await loc('.topic').waitFor();
await go('correct:0');await loc('.noteEditor').waitFor();await screen('outline-editor');await confirm();
await pg.waitForTimeout(300);assert.equal(await loc('.roots').count(),3);
await go('notes');await go('lesson:demo1');await loc('.topic').waitFor();await screen('force');
await go('correct:0');await go('addRelation');await loc('[name=when2]').fill('При постоянной массе сила удвоилась');await loc('[name=then2]').fill('Ускорение удвоилось');await go('addProblem');await loc('[name=q1]').fill('Тест задачи');await loc('[name=a1]').fill('Получилось');await confirm();
await loc('.sample').nth(1).waitFor();await go('notes');await go('lesson:demo1');await loc('.topic').waitFor();
assert.equal(await loc('.relation').count(),3);assert.equal(await loc('.solved').count(),2);
await go('practice');await screen('practice-index');await go('drill:demo1');await screen('practice-one');assert.equal(await loc('.topic').count(),0);await go('choose:1');await go('advance');await go('lesson:demo1');await loc('.topic').waitFor();await go('cards');await go('photoCards');await screen('photo-empty');
const imageFile=fs.existsSync(path.join(dir,'rule.jpg'))?path.join(dir,'rule.jpg'):path.join(dir,'outline.png');
await loc('#cardFile').setInputFiles(imageFile);await loc('.pairEdit').waitFor();
assert.equal(await loc('.photoMaker select').inputValue(),'2');await screen('photo');await narrow();await screen('photo-narrow');await wide();
await loc('#ocrText').fill('Новый текст');await go('again');await loc('.pairEdit').nth(1).waitFor();
await loc('.pairEdit').nth(1).locator('input').uncheck();await loc('.pairEdit').first().locator('textarea').last().fill('Исправленный ответ');await confirm();
await pg.waitForTimeout(300);
const data=()=>pg.evaluate(()=>JSON.parse(window.kv.get('meta:app')));
let s=await data();assert.equal(s.cards.length,1);assert.equal(s.cards[0].a,'Исправленный ответ');assert.equal(s.cards[0].sub,2);assert.equal(s.lessons.length,2);
await go('topics');await go('sub2');await go('subTab:cards');await go('photoCards');
async function paste(){
 await pg.evaluate(encoded=>{
 const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))],'rule.jpg',{type:'image/jpeg'}));
 document.querySelector('#modal').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
 },fs.readFileSync(imageFile,'base64'));await loc('.pairEdit').waitFor();
}
await paste();await confirm();await pg.waitForTimeout(300);assert.equal((await data()).cards.length,2);
await go('photoCards');await paste();await confirm();assert.match(await loc('#photoStatus').innerText(),/уже есть/);await pg.keyboard.press('Escape');await pg.waitForTimeout(300);
assert.equal((await data()).cards.length,2);
await go('cards');
await pg.evaluate(encoded=>{
 const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(encoded),x=>x.charCodeAt(0))],'rule.jpg',{type:'image/jpeg'}));
 document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
 },fs.readFileSync(imageFile,'base64'));
await loc('.pairEdit').waitFor();await pg.keyboard.press('Escape');
await go('add');await loc('dialog [data-go="photoCards"]').click();await pg.waitForTimeout(200);await paste();await pg.keyboard.press('Escape');
await go('notes');await go('newNote');await screen('manual');
await loc('dialog [name=title]').fill('Моя тема');await loc('dialog [name=summary]').fill('Мой конспект без распознавания');await loc('dialog [name=subject]').selectOption('2');await confirm();
await loc('.topic').waitFor();assert.match(await loc('.topic').innerText(),/Мой конспект/);await go('focusMenu');assert(!await loc('.panel').isVisible());await pg.keyboard.press('Escape');
const id=(await data()).lessons[0].id;
await go('linkcard:'+id);await loc('dialog [name=q]').fill('Пример?');await loc('dialog [name=a]').fill('Ответ по теме');await confirm();
await go('newTask');await loc('dialog [name=q]').fill('Задание');await loc('dialog [name=a]').fill('Проверка по образцу');await confirm();
await go('drill:'+id);await go('solution');await go('judge:1');await go('lesson:'+id);
await go('studylesson:'+id);await go('show');assert.match(await loc('.mf-review').innerText(),/Ответ по теме/);await go('forgot');await go('retryCards');await go('show');await go('easy');await go('endStudy');await loc('.topic').waitFor();
await go('cards');await screen('groups');await go('deck:'+id);await screen('study-one');await go('endStudy');await go('allCards');await go('notes');await go('lesson:'+id);
await loc('.topic').waitFor();await go('correct:0');await loc('dialog [name=title]').fill('Отредактировано');await confirm();await pg.waitForTimeout(300);
await go('practice');assert.match(await loc('.pageContent').innerText(),/Отредактировано/);
await go('Video');assert(!/Отредактировано/.test(await loc('.pageContent').innerText()));
await go('notes');await go('lesson:demo0');await loc('.topic').waitFor();await go('linkcard:demo0');
await loc('[name=q]').fill('Как найти дискриминант?');await loc('[name=a]').fill('D = b² − 4ac');await confirm();await loc('.topic').waitFor();await screen('linked');
await go('studylesson:demo0');await screen('linked-study');await go('endStudy');await go('home');await screen('focus-home');await go('book');assert(!/Отредактировано/.test(await loc('.body').innerText()));
assert.deepEqual(errors,[]);console.log('PASS outline, legacy math, task editing, photo upload, paste, regenerate, select, deduplication and saving');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
