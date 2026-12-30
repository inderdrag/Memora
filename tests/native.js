(async()=>{
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 const $=s=>document.querySelector(s);
 const wait=async selector=>{for(let i=0;i<150;i++){if($(selector))return $(selector);await delay(50)}throw Error('Missing '+selector+' '+document.body.innerText.slice(0,180))};
 const click=async name=>(await wait('[data-go="'+name+'"]')).click();
 window.addEventListener('error',e=>window.testStatus=e.message);
 await wait('.feature button');
 if(document.querySelector('.feature .big').textContent!=='Заметка — тест'){
   await click('note');await wait('.line');
   const test=[...document.querySelectorAll('.line')].find(el=>el.textContent.includes('Заметка — тест'));
   if(test){test.click();await wait('#stage:not(.loading)');await click('back');await click('home')}
   else await click('home');
 }
 const enter=await wait('.feature button');
 if(!enter)throw Error('No home');
 const newPage=enter.closest('.feature').querySelector('.big').textContent!=='Заметка — тест';
 if(newPage){
  await click('add');(await wait('dialog [data-go=new]')).click();
  const title=await wait('dialog input');title.value='Заметка — тест';$('dialog form').requestSubmit();
 }else enter.click();
 await wait('#stage:not(.loading)');await delay(220);
 let box=$('#stage').getBoundingClientRect();
 const fire=(type,x,y)=>$('#stage').dispatchEvent(new PointerEvent(type,{pointerId:1,pointerType:'mouse',buttons:1,clientX:box.x+x,clientY:box.y+y,bubbles:true}));
 if(newPage||!$('#hint').hidden){
   const c=document.createElement('canvas');c.width=340;c.height=220;let g=c.getContext('2d');
   g.fillStyle='#83bbfc';g.fillRect(0,0,340,220);
   const data=new DataTransfer();data.items.add(new File([await new Promise(r=>c.toBlob(r))],'test.png',{type:'image/png'}));
   document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data}));
   await wait('#selection:not([hidden])');await delay(200);
   await click('pen');
   // Synthetic input has no OS pointer to capture.
   $('#stage').setPointerCapture=()=>{};
   fire('pointerdown',box.width/2-100,box.height/2);
   for(let i=0;i<200;i++)fire('pointermove',box.width/2-100+i,box.height/2+Math.sin(i*.08)*32);
   fire('pointerup',box.width/2+100,box.height/2);await delay(600);
   await click('back');await click('prefs');await click('backups');await click('backup');
   await wait('#copies .option');await click('home');(await wait('.feature button')).click();
   await wait('#stage:not(.loading)');await delay(240);
 }
 const validate=async()=>{
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const canvas=$('#base'),ctx=canvas.getContext('2d');
 const px=ctx.getImageData(canvas.width/2,canvas.height/2-50,1,1).data;
 if(px[0]!==131)throw Error('Missing image '+px);
 if($('#error:not([hidden])'))throw Error($('#error').textContent);
 const img=ctx.getImageData(0,0,canvas.width,canvas.height).data;
 let blue=0;for(let n=0;n<img.length;n+=4)if(img[n]<80&&img[n+2]>180)blue++;
 if(blue<100)throw Error('Lost drawing data');
 };
 await validate();
 await click('back');await click('prefs');await click('backups');await click('backup');
 await wait('#copies .option');await delay(350);
 const copy=document.querySelector('#copies button').dataset.go;
 if(copy.includes('auto'))throw Error('Expected most recent manual backup');
 await click('home');(await wait('.feature button')).click();
 await wait('#stage:not(.loading)');await click('append');await wait('#stage:not(.loading)');await click('back');
 await click('prefs');await click('backups');await click(copy);
 document.querySelector('dialog form').requestSubmit();
 await wait('.feature button');(await wait('.feature button')).click();
 await wait('#stage:not(.loading)');await delay(200);
 if($('[data-go=pages]').textContent!=='Лист 1 / 1')throw Error('Restore lost page count');
 await validate();
 const frames=async()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const checkPaper=(expectedInk)=>{
   const c=$('#base'),g=c.getContext('2d');
   const a=g.getImageData(0,0,c.width,c.height).data;
   let light=0,ink=0;
   for(let i=0;i<a.length;i+=4){
     if(a[i]>200&&a[i+1]>200&&a[i+2]>200&&a[i+3]===255)light++;
     if(a[i]<110&&a[i+1]<155&&a[i+2]>145&&a[i+3]>230)ink++;
   }
   if(light<a.length/4*.94)throw Error('Black or missing paper '+light);
   if(expectedInk&&ink<60)throw Error('Stroke disappeared '+ink);
 };
 const drawLine=async()=>{
   box=$('#stage').getBoundingClientRect();
   $('#stage').setPointerCapture=()=>{};
   await frames();checkPaper(false);
   fire('pointerdown',45,60);
   for(let i=1;i<156;i++){
     fire('pointermove',45+i,60+Math.sin(i*.08)*24);
     if(i===55||i===105){await frames();checkPaper(true)}
   }
   fire('pointerup',201,60);await frames();checkPaper(true);
 };
 await click('append');await wait('#stage:not(.loading)');await drawLine();
 await click('undo');await frames();checkPaper(false);
 await click('redo');await frames();checkPaper(true);
 await click('back');(await wait('.feature button')).click();
 await wait('#stage:not(.loading)');await frames();checkPaper(true);
 await click('back');await click('prefs');await click('backups');await click(copy);
 document.querySelector('dialog form').requestSubmit();await wait('.feature button');
 await click('book');const first=await wait('.volume');
 const count=document.querySelectorAll('.volume').length;
 await wait('.volume img');await delay(600);
 if(!document.querySelector('.volume img').naturalWidth)throw Error('Cover not loaded');
 first.click();await wait('#paperpage .bookSheet canvas, #paperpage .readingPage .printBody');await frames();
 const pn=$('#pagenumber');pn.value=1;pn.dispatchEvent(new Event('change'));
 await wait('#paperpage .bookSheet canvas[aria-label="Страница 1"]');
 await click('pdfnext');await delay(450);
 if($('#pagenumber').value!=='2')throw Error('page switch');
 await click('bothmode');await frames();
 if($('#stage').clientWidth<200)throw Error('split');
 await click('append');await wait('#stage:not(.loading)');await drawLine();
 await click('card');await wait('dialog textarea');
 $('textarea[name=q]').value='Тест';$('textarea[name=a]').value='Ответ';$('dialog form').requestSubmit();
 await click('back');await wait('.volume');await click('cards');await click('allCards');
 if(!document.querySelector('.body').textContent.includes('Тест'))throw Error('card creation');
 await click('book');(await wait('.volume')).click();
 await wait('#paperpage .bookSheet canvas[aria-label="Страница 2"], #paperpage .readingPage .printBody');await frames();
 if($('#pagenumber').value!=='2')throw Error('page restore');
 checkPaper(true);
 await delay(250);
 window.testStatus='OK paper live + after + reopen, image, backup, restore, cards, '+count+' books, PDF page 2, split note';
})().catch(e=>window.testStatus=e.message+' '+e.stack);
