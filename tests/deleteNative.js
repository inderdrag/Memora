(async()=>{
 const $=s=>document.querySelector(s),wait=async test=>{
   for(let i=0;i<350;i++){const node=typeof test==='string'?$(test):test();if(node)return node;await new Promise(r=>setTimeout(r,60))}
   throw Error('Missing '+test+' '+document.body.innerText.slice(-200));
 };
 const click=async selector=>(await wait(selector)).click(),go=a=>click('#app [data-go="'+a+'"]');
 await wait('.feature button');
 if(!$('#app [data-go=book]'))await go('more');
 await go('book');await wait('.shelfgrid');
 const name='Удаление тест '+Date.now();
 await go('importBook');
 const el=await wait('#bookFile'),dt=new DataTransfer();
 dt.items.add(new File([name+'\n'+'На озере наступил вечер, запели птицы. '.repeat(2100)+'\nПоследняя запись в книге'],name+'.txt',{type:'text/plain'}));
 el.files=dt.files;el.dispatchEvent(new Event('change'));
 await wait('#completeText');$('#completeText').click();await click('dialog footer [type=submit]');
 const volume=()=>[...document.querySelectorAll('.shelfBook')].find(o=>o.innerText.includes(name));
 const book=await wait(volume),id=book.dataset.book;
 if(!/^own-[0-9a-f]{64}$/.test(id))throw Error('wrong id');
 book.querySelector('.volume').click();await wait('.readingPage');
 await go('docMenu');await click('dialog [data-go=deleteBook]');await wait('.shelfLinked');await click('dialog [type=submit]');
 await wait('.shelfgrid');if(volume())throw Error('Not removed');await go('bookBin');
 const ref='shelf-h-'+id.slice(4);
 await go('restore:'+ref);if(!$('#app [data-go=book]'))await go('more');await go('book');
 (await wait(volume)).querySelector('.deleteVolume').click();await click('dialog [type=submit]');
 await wait('#notice button');await go('bookBin');await go('purge:'+ref);await click('dialog [type=submit]');
 await wait(()=>!$('#app').inert&&!$('#app [data-go="purge:'+ref+'"]'));
 if(!$('#app [data-go=book]'))await go('more');await go('book');await wait('.shelfgrid');
 if(volume())throw Error('Still on shelf');
 window.testStatus='OK Delete '+id;
})().catch(e=>window.testStatus='Failed '+e.message+' '+e.stack)
