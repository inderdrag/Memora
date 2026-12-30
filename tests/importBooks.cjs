const {chromium}=require('playwright-core'),{zipSync,strToU8}=require('fflate'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const jacket=fs.readFileSync('Design/Memora-256.png');
const dir='.impeccable/test/';
const makeFile=(name,s,mimeType='text/plain')=>({name,mimeType,buffer:Buffer.from(s)});
const fb=makeFile('prose.fb2','<?xml version="1.0"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink"><description><title-info><author><first-name>Лев</first-name><last-name>Озеров</last-name></author><book-title>Тихий берег</book-title><coverpage><image l:href="#pic"/></coverpage></title-info></description><body><section><title><p>У озера</p></title><p>Вечерний свет скользнул по воде, и на мгновение всё озеро стало золотым.</p><image l:href="#pic"/><p>Рассвет на другом берегу</p></section></body><body name="notes"><section><p>ПОСЛЕДНЕЕ ПРИМЕЧАНИЕ</p></section></body><binary content-type="image/png" id="pic">'+jacket.toString('base64')+'</binary></FictionBook>','application/octet-stream');
const entries={
 'mimetype':strToU8('application/epub+zip'),
 'META-INF/container.xml':strToU8('<container><rootfiles><rootfile full-path="Book/Text/main.opf"/></rootfiles></container>'),
 'Book/Text/main.opf':strToU8('<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Дальние острова</dc:title><dc:creator>Михаил Берегов</dc:creator></metadata><manifest><item id="cover" href="../Images/art.png" properties="cover-image"/><item id="z" href="one.xhtml"/><item id="m" href="two.xhtml"/><item id="b" href="end%203.xhtml"/></manifest><spine><itemref idref="z"/><itemref idref="m"/><itemref idref="b" linear="no"/></spine></package>'),
 'Book/Images/art.png':new Uint8Array(jacket),
 'Book/Text/one.xhtml':strToU8('<html><body><h1>Первый том</h1><p>Первая строка</p><script>window.bad=true</script><img src="../Images/art.png"/></body></html>'),
 'Book/Text/two.xhtml':strToU8('<html><body><h1>Второй том</h1><p>Строка &amp; конец</p></body></html>'),
 'Book/Text/end 3.xhtml':strToU8('<html><body><p>Эпилог из последнего файла</p></body></html>')};
const ep=makeFile('edition.epub',zipSync(entries),'application/epub+zip');
fs.writeFileSync(dir+'MemoraTest.epub',ep.buffer);
const broken={...entries};delete broken['Book/Text/two.xhtml'];
const bad=makeFile('broken.epub',zipSync(broken),'application/epub+zip');
const txt=makeFile('А. Иванов Письма.txt','Письмо первое\n'+('На озере наступил вечер, запели птицы. '.repeat(18500))+'\nПоследняя запись в книге');
const sample=makeFile('Чтение.txt','Часть первая\n'+('Текст '.repeat(3000))+'Конец ознакомительного фрагмента.');
const pad=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 for(const mobile of [false,true]){
 const kind=mobile?'phone':'pc';
 const pg=await browser.newPage({viewport:mobile?{width:360,height:800}:{width:1210,height:840},isMobile:mobile,hasTouch:mobile});
 pg.setDefaultTimeout(7500);
 const errors=[];
 pg.on('pageerror',err=>errors.push(err.message));
 pg.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,250))});
 await pg.addInitScript(mobile=>{
 const kv=window.kv=new Map();let handle;
 const bridge={addEventListener:(k,cb)=>handle=cb,postMessage(s){
   if(s==='ready')return;
   const {op,id,key,changes}=JSON.parse(s);let result=true;
   if(op==='save')for(const [k,v] of Object.entries(changes)){if(v==null)kv.delete(k);else kv.set(k,v)}
   if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
   if(op==='phoneStatus')result={paired:false,active:false};
   if(op==='library')result=[{id:'sample1',name:'А. Автор Старая книга',sample:true,format:'pdf'}];
   queueMicrotask(()=>mobile?window.__memoraReceive({id,result}):handle({data:{id,result}}));
 }};
 if(mobile)window.MemoraAndroid=bridge;else window.chrome.webview=bridge;
 },mobile);
 const loc=s=>pg.locator(s),go=k=>loc('#app [data-go="'+k+'"]').first().click(),snap=async s=>{await pad(230);await pg.screenshot({path:dir+'books-'+kind+'-'+s+'.png'})};
 const start=async file=>{await go('importBook');await loc('#bookFile').setInputFiles(file)};
 const review=async file=>{await start(file);await loc('.bookReview:not([hidden]),.importHint.warn').waitFor();assert(!await loc('.importHint.warn').count(),await loc('.importHint').textContent())};
 const add=async title=>{
   assert(await loc('#modal footer .primary').isDisabled());
   await loc('#completeText').check();await loc('#modal footer .primary').click();
   await loc('.volume strong').filter({hasText:title}).first().waitFor();
 };
 const open=async title=>{await loc('.volume strong').filter({hasText:title}).first().click();await loc('.readingPage').waitFor()};
 const back=async()=>{await go('back');await loc('.shelfgrid').waitFor()};
 const fit=async()=>assert(await pg.evaluate(()=>[...document.querySelectorAll('dialog[open],.bookReview,.reviewTop,dialog form,.pageTop,.shelfgrid,.pdfbar')].every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+3)));
 try{
 await pg.goto(require('url').pathToFileURL(path.resolve('build/app/ui/index.html')).href);
 await loc('.feature').waitFor();if(mobile)await go('more');await go('book');await loc('.incomplete').waitFor();
 assert.equal(await loc('.volume').count(),0);
 await start(sample);await loc('.importHint.warn').waitFor();assert.match(await loc('.importHint').textContent(),/отрывок/);await snap('blocked');
 await loc('#bookFile').setInputFiles(bad);await pg.waitForFunction(()=>document.querySelector('.importHint').textContent.includes('EPUB'));
 await loc('dialog [data-go=cancel]').click();
 await review(fb);assert.equal(await loc('#bookTitle').inputValue(),'Тихий берег');assert.equal(await loc('#bookAuthor').inputValue(),'Лев Озеров');
 await loc('.reviewCover img').waitFor();await fit();await snap('review');
 await loc('.bookEnds summary').first().click();assert.match(await loc('.bookEnds').first().textContent(),/ПОСЛЕДНЕЕ ПРИМЕЧАНИЕ/);
 await fit();await snap('preview');await add('Тихий берег');await open('Тихий берег');
 assert.match(await loc('.readingPage').textContent(),/У озера/);await loc('.readingPage img').waitFor();
 await go('pdfnext');await loc('.readingPage').filter({hasText:'ПОСЛЕДНЕЕ ПРИМЕЧАНИЕ'}).waitFor();await back();
 await start(makeFile('prose.fb2.zip',zipSync({'novel.fb2':fb.buffer}),'application/zip'));await loc('dialog[open]').waitFor({state:'hidden'});
 await review(ep);assert.match(await loc('.bookEnds').last().textContent(),/Первый томВторой том/);await add('Дальние острова');await open('Дальние острова');
 assert.match(await loc('.readingPage').textContent(),/Первый том/);assert(!await pg.evaluate(()=>!!window.bad));
 await go('pdfnext');assert.match(await loc('.readingPage').textContent(),/Второй том/);
 await go('pdfnext');assert.match(await loc('.readingPage').textContent(),/Эпилог из последнего файла/);
 await back();await start({...ep,name:'renamed.epub'});await loc('dialog[open]').waitFor({state:'hidden'});
 await loc('.volume').first().waitFor();assert.equal(await loc('.volume').count(),2);await open('Дальние острова');
 assert.equal(await loc('#pagenumber').inputValue(),'3');await back();
 await review(txt);await loc('#bookImage').setInputFiles(makeFile('jacket.png',jacket,'image/png'));await loc('.reviewCover img').waitFor();await add('Письма');
 const raw=await pg.evaluate(()=>[...window.kv].filter(([k])=>k.startsWith('volume:i:')).map(([,v])=>JSON.parse(v)).find(x=>x.format==='txt'));
 assert(raw.cover.startsWith('data:image/jpeg'));
 const parts=await pg.evaluate(id=>[...window.kv].filter(([k])=>k.startsWith('volume:b:'+id+':')).sort().map(([,v])=>v),raw.id);
 assert(parts.length>=2);assert(Buffer.concat(parts.map(t=>Buffer.from(t,'base64'))).equals(txt.buffer));
 await open('Письма');await fit();await snap('read');
 const fontSize=()=>loc('.readingPage').evaluate(e=>getComputedStyle(e).fontSize);
 assert.equal(await fontSize(),'22px');
 if(!mobile){
   await loc('.openVolume').waitFor();
   const pieces=await loc('.openVolume').getAttribute('data-folio');assert.match(pieces,/Разворот 1 из/);
   await go('pdfnext');await pad(400);assert.equal(await loc('#pagenumber').inputValue(),'1');
   assert.match(await loc('.openVolume').getAttribute('data-folio'),/Разворот 2 из/);
   await snap('second-spread');
   await go('bothmode');await pad(500);
   assert(await loc('#paperpage').evaluate(x=>x.scrollTop>100),'Split lost reading anchor');
   await go('readmode');await pad(480);
   assert.match(await loc('.openVolume').getAttribute('data-folio'),/Разворот 2 из/);
   await go('pdfprev');await pad(310);
   await loc('.partNumber').waitFor();
   await go('pdfnext');await go('bothmode');await pad(500);
   assert(await loc('#paperpage').evaluate(x=>x.scrollTop>100),'Split during slide lost reading anchor');
   await go('readmode');await pad(480);
   assert.match(await loc('.openVolume').getAttribute('data-folio'),/Разворот 2 из/);
   await go('pdfprev');await pad(320);
 }
 await go('pdfoptions');await loc('[data-tone=night]').click();await loc('#leading').check();await snap('appearance');
 await loc('dialog [data-go=cancel]').first().click();await snap('night');
 assert.equal(await loc('.readingPage').getAttribute('data-appearance'),'night');
 assert(await pg.evaluate(()=>document.fonts.check('420 20px "Literata Variable"','Книга')));
 const num=loc('#pagenumber');await num.fill(await num.getAttribute('max'));await num.press('Enter');
 assert.match(await loc('.readingPage').textContent(),/Последняя запись в книге/);await go('pdfin');await back();
 await review(path.resolve('.impeccable/tasks.pdf'));await loc('#bookTitle').fill('Сборник задач');await add('Сборник задач');
 await loc('.volume strong').filter({hasText:'Сборник задач'}).click();await loc('#paperpage canvas').waitFor();await back();
 await snap('shelf');assert.equal(await loc('.volume').count(),4);await fit();
 const prose=[
   'В тот июнь мы с дедом взялись починить старую пристань. Доски на ней посерели и стали мягкими, а последнюю ступеньку ещё весной унесло льдом. Дед уверял, что за день управимся. Сегодня шёл шестой.',
   'Из дома мы вышли в половине пятого. На тропинке было так тихо, что я слышал, как в кармане у деда перекатываются гвозди.',
   '— Ты хоть помнишь, где у нас глубоко?',
   'Я указал на дальний край пристани.',
   '— Там теперь по колено. Пойдём, покажу.',
   'Он раздвинул камыши, и мы спустились к маленькой бухте. Здесь остались две сваи от прежней купальни. Между ними, привязанная за нос, стояла наша зелёная лодка. Вчера я сам вытащил её на песок и перевернул вверх дном.',
   '— А кто её сюда привёл?',
   'Вместо ответа дед протянул мне весло. На дне лодки лежала жестяная коробка из-под чая. Из-под крышки торчал сложенный вчетверо листок.',
   'Пока дед отвязывал верёвку, я развернул бумагу на коленях. Это была карта озера. По берегу тянулись крошечные домики, у каждого своя крыша, своя калитка. На месте нашей пристани синел аккуратный крестик.',
   '— Вот отсюда и начнём, — сказал дед.',
   'Я опустил весло в воду. В нескольких шагах от берега дно вдруг пропало. Под нами медленно плыло розовое облако, а за ним ещё одно.',
   'Мы делали промеры до полудня. Дед опускал за борт старую гирьку на длинной бечёвке, а я ставил на карте точки и выводил рядом цифры. С каждой новой отметкой очертания подводного берега становились яснее.',
   'К вечеру я уже знал, где прячется под водой песчаная коса и с какой стороны к ней можно подойти в лодке. На обратном пути дед дал мне выбрать место для последней ступеньки.',
   'Пристань мы закончили в воскресенье. На самой нижней доске дед вырезал две буквы и дату. Я положил карту обратно в коробку. Теперь у меня тоже был ключ от сарая, где хранились вёсла.'
 ];
 const story=makeFile('Бухта.fb2','<?xml version="1.0"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0"><description><title-info><book-title>Тихая бухта</book-title></title-info></description><body><section><title><p>Карта озера</p></title>'+prose.map(t=>'<p>'+t+'</p>').join('')+'</section></body></FictionBook>','application/octet-stream');
 await review(story);await add('Тихая бухта');await open('Тихая бухта');
 assert.equal(await fontSize(),'24px');
 assert.equal(await loc('.readingPage').getAttribute('data-appearance'),'night');
 assert(await loc('.readingPage.roomy').count());
 await go('pdfout');await go('pdfoptions');
 assert(await loc('.readerScope').first().textContent()==='Для всей библиотеки');
 await loc('[data-tone=paper]').click();await loc('#leading').uncheck();
 await loc('dialog [data-go=cancel]').first().click();
 await pg.evaluate(()=>document.fonts.ready);await pad(3600);
 assert.match(await loc('.readingPage').textContent(),/шестой/);
 if(!mobile){
   await loc('.openVolume').waitFor();
   await loc('#paperpage').hover();await pg.mouse.wheel(0,100);await pad(510);
   assert.match(await loc('.openVolume').getAttribute('data-folio'),/Разворот 2 из/);
   await pg.mouse.wheel(0,-100);await pad(520);
   assert.match(await loc('.openVolume').getAttribute('data-folio'),/Разворот 1 из/);
 }
 await fit();await snap('folio');
 await go('pdfoptions');await loc('[data-tone=night]').click();await loc('dialog [data-go=cancel]').first().click();await snap('folio-night');
 assert.equal(await loc('.readingPage').getAttribute('data-appearance'),'night');
 await back();await open('Дальние острова');
 assert.equal(await fontSize(),'22px');
 assert.equal(await loc('.readingPage').getAttribute('data-appearance'),'night');
 assert.equal(await loc('.readingPage.roomy').count(),0);
 assert.equal(await loc('#pagenumber').inputValue(),'3');
 await back();await pad(360);
 const prefs=await pg.evaluate(()=>JSON.parse(window.kv.get('meta:app')).readingStyle);
 assert.equal(prefs.appearance,'night');assert.equal(prefs.typeSize,22);
 console.log('PASS',kind,'library-wide defaults on old and newly imported books, positions kept apart');
 assert.deepEqual(errors,[]);console.log('OK',kind,'EPUB spine + images + last file, FB2 notes, TXT bytes, PDF, duplicates, cover, sample, missing chapter');
 }catch(e){console.log(errors,await pg.locator('body').innerText().then(s=>s.slice(-460)));await snap('error');throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
