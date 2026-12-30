(async()=>{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const until=async f=>{
 for(let i=0;i<160;i++){if(f())return f();await delay(50)}
 throw Error('Timeout '+String(f)+' '+document.body.innerText.slice(-290));
};
const wait=s=>until(()=>$(s));
const click=async k=>(await wait((document.querySelector('dialog[open]')?'dialog ':'#app ')+'[data-go="'+k+'"]')).click();
const submit=()=>$('#modal form').requestSubmit();
const check=(v,m)=>{if(!v)throw Error(m)};
const hit=async selector=>(await wait(selector)).click();
const notes=async()=>{
 await click('note');await wait('.pageTop');
 if($('.selectionbar'))await click('selectRows');
 if($('[data-go="filter:all"]'))await click('filter:all');
};
const create=async name=>{
 await click('new');(await wait('dialog [name=title]')).value=name;submit();
 await wait('#stage:not(.loading)');
};
const photo=async()=>{
 const c=document.createElement('canvas');c.width=84;c.height=50;
 const ctx=c.getContext('2d');ctx.fillStyle='#3a6fff';ctx.fillRect(0,0,84,50);
 const dt=new DataTransfer();dt.items.add(new File([await new Promise(r=>c.toBlob(r))],'note.png',{type:'image/png'}));
 document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true}));
 await wait('#selection:not([hidden])');await delay(180);
};
const search=async q=>{
 const f=await wait('#filterText');f.value=q;f.dispatchEvent(new Event('input'));
};
await wait('.pageTop');
const name='Уборка '+Date.now();
await notes();await create(name+' А');await photo();await click('docMenu');await click('clearPage');submit();
await until(()=>!$('#hint').hidden);await click('undo');await until(()=>$('#hint').hidden);await click('back');
await wait('.organizer');await create(name+' Б');await click('docMenu');await click('rename');
$('dialog [name=title]').value=name+' В';submit();check($('.worktitle strong').textContent.endsWith('В'),'Rename failed');
await click('back');await search(name);
check($$('.resource').length===2,'Two rows expected');
await hit('#rows [data-go^="pin:"]');await click('filter:star');check($$('.resource').length===1,'Star filter');
await click('filter:all');await click('selectRows');await click('markall');await click('trashMany');await hit('#notice button');
await search(name);check($$('.resource').length===2,'Undo failed');
await click('selectRows');await click('markall');await click('trashMany');await click('bin');await search(name);
check($$('.resource').length===2,'Bin count');
await hit('#rows [data-go^="restore:"]');check($$('.resource').length===1,'Restore one');
await hit('#rows [data-go^="purge:"]');await click('cancel');check($$('.resource').length===1,'Cancel delete');
await hit('#rows [data-go^="purge:"]');submit();await until(()=>!$('#app').inert);
await notes();await search(name);check($$('.resource').length===1,'Removed only one');
await click('selectRows');await click('markall');await click('trashMany');await click('cards');if($('[data-go=allCards]'))await click('allCards');
if($('#rows [data-go^="trashcard:"]'))await hit('#rows [data-go^="trashcard:"]');
await click('bin');await click('emptyBin');submit();await until(()=>!$('#app').inert&&$('.zero'));
check(!$('.resource'),'Empty bin');
await click('book');await wait('.volume');
const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))};
const id=$('.shelfBook').dataset.book;
const book=()=>$('.shelfBook[data-book="'+id+'"]');
set(book().querySelector('select'),'finished');await click('bookFilter:finished');check(book(),'Finished filter');
await click('reloadShelf');await wait('.volume');check(book().querySelector('select').value==='finished','Status on refresh');
set(book().querySelector('select'),'unread');await click('bookFilter:unread');
book().querySelector('.volume').click();await wait('#paperpage canvas');check($('.pdfbar select').value==='reading','Begin reading');
const pn=$('#pagenumber');pn.value=1;pn.dispatchEvent(new Event('change'));await click('pdfnext');await delay(450);check(pn.value==='2','Page 2 before reopening');
set($('.pdfbar select'),'unread');await click('back');await wait('.volume');
check(book().querySelector('select').value==='unread','Manual unread');
book().querySelector('.volume').click();await wait('#paperpage canvas');check($('#pagenumber').value==='2','Position retained');
set($('.pdfbar select'),'finished');await click('back');await wait('.bookFilters');await click('bookFilter:all');await wait('.volume');await delay(800);
window.testStatus='OK bin, purge, restore, undo, batch, star, rename, sheet clear + undo, reading filters/status, position, refresh';
})().catch(e=>window.testStatus=e.message+' '+e.stack);
