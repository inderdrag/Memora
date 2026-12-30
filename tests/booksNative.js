(async()=>{
 const $=sel=>document.querySelector(sel);
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const wait=async q=>{for(let i=0;i<240;i++){const e=typeof q==='function'?q():$(q);if(e)return e;await sleep(60)}throw Error('Missing '+q)};
 const click=async go=>(await wait('[data-go="'+go+'"]')).click();
 const choose=async f=>{const el=await wait('#bookFile'),d=new DataTransfer();d.items.add(f);el.files=d.files;el.dispatchEvent(new Event('change',{bubbles:true}))};
 await wait('.feature button');await click('book');await wait('.volume');await sleep(250);
 const count=document.querySelectorAll('.volume').length;
 const missing=[...document.querySelectorAll('.incomplete div')].length;
 if(missing!==0||count<55)throw Error('Unexpected counts '+count+' '+missing);
 const books=['Мастер и Маргарита','Собачье сердце','Вечера на хуторе близ Диканьки','Портрет','Записки сумасшедшего'];
 const get=t=>[...document.querySelectorAll('.volume strong')].find(x=>x.textContent===t)?.parentElement;
 for(const t of books){
   const el=await wait(()=>get(t));el.scrollIntoView({block:'center'});
   await wait(()=>el.querySelector('img')?.naturalWidth);el.click();
   await wait('.readingPage');
   const n=$('#pagenumber');
   if(+n.max<3||$('.readingPage').textContent.includes('�'))throw Error('Empty text or wrong encoding');
   n.value=n.max;n.dispatchEvent(new Event('change'));
   await wait(()=>$('.readingPage')?.textContent.length);
   await click('back');await wait('.volume');
 }
 await click('importBook');
 await choose(new File(['Книга. Конец ознакомительного фрагмента.'],'Example.txt'));
 await wait('.importHint.warn');
 const title='Проверка '+Date.now();
 await choose(new File([title,'\nПервая строка\n','Глава и строка. '.repeat(35000),'\nЭпилог в конце книги.'],title+'.txt'));
 await wait('.bookReview:not([hidden])');
 $('#completeText').click();$('dialog form').requestSubmit();
 const added=await wait(()=>get(title));added.click();
 await wait('.readingPage');
 const num=await wait('#pagenumber');num.value=num.max;num.dispatchEvent(new Event('change'));
 await wait(()=>$('.readingPage')?.textContent.includes('Эпилог в конце книги.'));
 await click('back');await wait('.volume');
 window.testStatus='OK '+count+' shelf, '+missing+' samples, Bulgakov FB2 and Gogol TXT covers + endings, rejected sample, imported multi-block book';
})().catch(e=>window.testStatus='Failed '+e.message+' '+e.stack)