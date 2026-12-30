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
 pg.setDefaultTimeout(11500);
 const errors=[];
 pg.on('pageerror',err=>errors.push(err.message));
 pg.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,250))});
 await pg.addInitScript(mobile=>{
 const kv=window.kv=new Map(JSON.parse(sessionStorage.getItem('test-book-session')||'[]'));let handle;
 const bridge={addEventListener:(k,cb)=>handle=cb,postMessage(s){
   if(s==='ready')return;
   const {op,id,key,changes}=JSON.parse(s);let result=true;
   if(op==='save')for(const [k,v] of Object.entries(changes)){if(v==null)kv.delete(k);else kv.set(k,v)}
   if(op==='read')result=Object.fromEntries([...kv].filter(([k])=>k.startsWith(key)));
   if(op==='phoneStatus')result={paired:false,active:false};
   if(op==='purge'){
      const m=JSON.parse(s);kv.set('meta:app',m.meta);
      for(const volume of JSON.parse(m.volumes))for(const k of [...kv.keys()])if(k.startsWith('volume:')&&k.includes(volume))kv.delete(k);
      result=[];
   }
   if(op==='library')result=[{id:'ext',hash:'9'.repeat(64),name:'Внешняя книга',format:'pdf'},{id:'sample1',name:'А. Автор Старая книга',sample:true,format:'pdf'}];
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
 await review(fb);await add('Тихий берег');
 await review(ep);await add('Дальние острова');
 await loc('.shelfBook .statusSelect').first().waitFor();
 const item=t=>loc('.shelfBook').filter({hasText:t}),btn=t=>item(t).locator('.deleteVolume');
 const ok=()=>loc('dialog[open] [type=submit]').click();
 const cells=async n=>pg.waitForFunction(n=>document.querySelectorAll('.shelfBook').length===n&&document.querySelector('.shelfgrid'),n);
 const library=async()=>{if(mobile)await go('more');await go('book');await loc('.shelfgrid').waitFor()};
 const rm=async t=>{await btn(t).click();await loc('.shelfTitle').filter({hasText:t}).waitFor();await ok();await item(t).waitFor({state:'detached'});await loc('.shelfgrid').waitFor()};
 const snapshot=async()=>{await pad(370);return pg.evaluate(()=>JSON.parse(kv.get('meta:app')))};
 const memory=async()=>{await pad(330);await pg.evaluate(()=>sessionStorage.setItem('test-book-session',JSON.stringify([...kv])));await pg.reload();await loc('.feature').waitFor();await library()};
 const bin=async()=>{await go('bookBin');await loc('#rows .resource').first().waitFor()};
 await cells(3);await fit();await snap('trash-shelf');
 const id=await item('Тихий берег').getAttribute('data-book');
 await btn('Тихий берег').click();await loc('dialog footer [data-go=cancel]').click();await cells(3);
 await rm('Тихий берег');await cells(2);await loc('#notice button').click();await cells(3);
 await open('Дальние острова');await go('pdfnext');await pad(450);
 const num=await loc('#pagenumber').inputValue();assert.equal(num,'2');
 await go('docMenu');await loc('dialog [data-go=deleteBook]').click();await loc('.shelfLinked').waitFor();
 await snap('trash-confirm');await ok();await cells(2);
 assert.equal((await snapshot()).docs.filter(d=>d.trash&&d.bookId).length,1);
 await go('reloadShelf');await cells(2);
 await pg.evaluate(()=>{
   const s=JSON.parse(kv.get('meta:app'));
   s.cards.push({id:'extra-card',q:'Независимая карточка',a:'Пример',sub:-1,trash:12345});
   kv.set('meta:app',JSON.stringify(s));
 });
 await memory();await cells(2);
 assert.equal(await item('Дальние острова').count(),0);
 await bin();await snap('trash-bin');await loc('[data-go^="restore:shelf-"]').click();await library();await cells(3);
 await open('Дальние острова');assert.equal(await loc('#pagenumber').inputValue(),num);await back();
 await rm('Тихий берег');await start(fb);await cells(3);assert.equal(Object.keys((await snapshot()).bookBin).length,0);
 await rm('Тихий берег');await bin();await loc('[data-go^="purge:shelf-"]').click();await ok();
 await loc('#app [data-item="extra-card"]').waitFor();
 assert(await pg.evaluate(id=>![...kv.keys()].some(k=>k.startsWith('volume:')&&k.includes(id)),id));
 await library();await cells(2);
 await rm('Внешняя книга');await bin();assert.equal(await loc('[data-go=emptyBin]').innerText(),'Удалить книги');await go('emptyBin');await ok();await loc('#app [data-item="extra-card"]').waitFor();
 await memory();await cells(1);assert.equal(await item('Внешняя книга').count(),0);
 await review(fb);await add('Тихий берег');await cells(2);
 await rm('Дальние острова');await rm('Тихий берег');await cells(0);await snap('trash-empty');
 await bin();await go('restoreAll');await library();await cells(2);
 assert((await snapshot()).cards.some(c=>c.id==='extra-card'&&c.trash===12345));
 assert.deepEqual(errors,[]);console.log('PASS',kind,'delete, cancel, undo, reader, reload, restore, position, purge, reimport, folder, batch');
 }catch(e){console.log(errors,await pg.locator('body').innerText().then(s=>s.slice(-460)));await snap('trash-error');throw e}
 await pg.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
