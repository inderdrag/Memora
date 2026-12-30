import {phone} from './shared';
import {ic,tool,esc,call,clamp,notify} from './shared';
import {b} from './lake';
import {importBook,fields,savedBooks,loadBook,pdfTask,pdfEdges,isSample,identified} from './bookImport';
import {mountReader} from './pageReader';
import {readText} from './bookText';
let books=[],samples=[],scroll=0,filter='',reveal='';
let aliases=new Map(),catalog=[],shelfState={};
export function useCatalog(state){
  shelfState=state;books=[];samples=[];aliases.clear();catalog=[];
}
const identity=r=>r.hash?'h-'+r.hash:'f-'+r.id;
const visible=r=>!shelfState.bookBin?.[identity(r)]&&!shelfState.excludedBooks?.[identity(r)];
export function bookEntry(id){
  const r=findBook(id);if(!r)return;
  const key=identity(r),ids=new Set(catalog.filter(x=>identity(x)===key).map(x=>x.id));
  for(const [alt,book] of aliases)if(book.id===r.id)ids.add(alt);
  return {id:'shelf-'+key,shelfKey:key,bookId:r.id,bookIds:[...ids],title:r.name,sub:-1,own:!!r.own,hash:r.hash||null};
}
export function findBook(id){
  const r=catalog.find(o=>o.id===id)||aliases.get(id);
  return r&&visible(r)?r:undefined;
}
export async function bookIndex(snapshot){
  const [folder,own,blocked]=await Promise.all([snapshot??call('library',{cached:phone}).catch(()=>[]),savedBooks(),call('read',{key:'volume:s:'})]);
  const all=Array.isArray(folder)?folder:[];
  const known=new Set(own.map(r=>r.hash));
  samples=all.filter(r=>r.sample||blocked?.['volume:s:'+r.hash]||isSample(r.name,'',''));
  aliases=new Map(all.filter(r=>known.has(r.hash)).map(r=>[r.id,own.find(b=>b.hash===r.hash)]));
  catalog=[...own,...all.filter(r=>!samples.includes(r)&&!known.has(r.hash))];
  books=catalog.filter(visible);
  return books;
}
export function addBook(refresh,restore){
  importBook([...catalog,...samples],(id,exists,skipped)=>{
    const row=catalog.find(r=>r.id===id),key=row?identity(row):'h-'+id.slice(4);
    const old=shelfState.bookBin?.[key],hidden=shelfState.excludedBooks?.[key];
    filter='';statusFilter='all';scroll=0;reveal=id;
    if(hidden)delete shelfState.excludedBooks[key];
    if(old){restore(old);return}
    refresh();
    notify(hidden?'Книга снова на полке':exists? 'Уже на полке. Место чтения сохранено.':skipped?'Книга добавлена · Пропущено страниц — '+skipped:'Книга добавлена');
  });
}
function fragments(){
  const missing=samples.filter(r=>!books.some(b=>identified(fields(r)[0])===identified(fields(b)[0])));
  if(!missing.length)return '';
  return '<details class="incomplete"><summary>'+ic('Info')+'Скрыты отрывки · '+missing.length+'</summary>'+
    missing.map(r=>'<div><span>'+esc(fields(r)[0])+'</span>'+b('importBook','Добавить целиком','outline')+'</div>').join('')+
    '<p>Выберите полное издание. Старый файл и записи останутся на месте.</p></details>';
}
export const statuses={unread:'Не прочитана',reading:'Читаю',finished:'Прочитана',later:'На потом'};
let statusFilter='all',ordering='title';
export const bookStatus=(state,id)=>state.bookMarks?.[id]??(state.docs.some(d=>d.bookId===id&&!d.trash&&d.at>1)?'reading':'unread');
export function setBookStatus(state,id,value){
  if(id&&Object.hasOwn(statuses,value))(state.bookMarks??={})[id]=value;
}
export function statusSelect(value,label){
  return '<select class="statusSelect" data-status="'+value+'" aria-label="'+esc(label)+'">'+Object.entries(statuses).map(([id,name])=>'<option value="'+id+'" '+(value===id?'selected':'')+'>'+name+'</option>').join('')+'</select>';
}
export async function library(host,state,save,snapshot){
  const parent=host.closest('.body');
  try {
    const cached=phone&&!snapshot?await call('library',{cached:true}).catch(()=>[]):snapshot;
    const next=await bookIndex(cached);
    if(!host.isConnected)return;
    books=next;
    if(phone&&!snapshot){
      call('library').then(rows=>{
        if(host.isConnected&&Array.isArray(rows)&&JSON.stringify(rows)!==JSON.stringify(cached)&&!host.contains(document.activeElement))
          library(host,state,save,rows);
      }).catch(()=>{});
    }
    const progress=new Map();
    for(const d of state.docs.filter(r=>r.bookId&&!r.trash))if(!progress.has(d.bookId)||progress.get(d.bookId).updated<d.updated)progress.set(d.bookId,d);
    const binSize=Object.keys(state.bookBin||{}).length;
    host.innerHTML='<div class="bar findbar"><div class="find">'+ic('Search')+'<input id="booksearch" type="search" aria-label="Поиск по книгам" placeholder="Название или автор"></div><select id="bookOrder" aria-label="Сортировка"><option value="title">По названию</option><option value="author">По автору</option><option value="recent">Недавно открытые</option></select>'+b('reloadShelf',ic('RotateCw')+'Обновить','outline','Обновить книги и обложки из папки «Библиотека»')+'</div><div class="shelfTabs"><div class="bookFilters switcher"></div>'+(binSize?b('bookBin',ic('Trash2')+'В корзине · '+binSize,'shelfBin','Удалённые книги'):'')+'</div>'+fragments()+'<div class="shelfgrid"></div>';
    const area=host.querySelector('.shelfgrid'),field=host.querySelector('input'),order=host.querySelector('#bookOrder'),tabs=host.querySelector('.bookFilters');
    field.value=filter;order.value=ordering;
    function paint(keep=false){
      const old=parent.scrollTop;
      const all=books.filter(r=>r.name.toLocaleLowerCase().replaceAll('ё','е').includes(filter.trim().toLocaleLowerCase().replaceAll('ё','е')));
      const count=k=>all.filter(r=>k==='all'||bookStatus(state,r.id)===k).length;
      tabs.innerHTML=Object.entries({all:'Все',...statuses}).map(([id,name])=>b('bookFilter:'+id,name+' <span>'+count(id)+'</span>',statusFilter===id?'chosen':'')).join('');
      const rows=all.filter(r=>statusFilter==='all'||bookStatus(state,r.id)===statusFilter);
      rows.sort((a,b)=>ordering==='recent'?(progress.get(b.id)?.updated||0)-(progress.get(a.id)?.updated||0):fields(a)[ordering==='author'?1:0].localeCompare(fields(b)[ordering==='author'?1:0],'ru',{numeric:true}));
      area.innerHTML=rows.map(r=>{
        const [title,author]=fields(r),d=progress.get(r.id),status=bookStatus(state,r.id);
        const art='<span class="jacket"><span class="bound"><span class="coverTitle">'+esc(title)+'</span></span>'+(r.cover?'<img loading="lazy" decoding="async" alt="" src="'+esc(r.cover)+'">':'')+'</span>';
        const label=d?.total&&status==='reading'?'<small class="position">Стр. '+d.at+' из '+d.total+'</small><progress value="'+d.at+'" max="'+d.total+'"></progress>':'';
        return '<div class="shelfBook" data-book="'+r.id+'">'+b('readbook:'+r.id,art+'<strong>'+esc(title)+'</strong><small>'+esc(author)+'</small>'+label,'volume',esc(r.name))+'<div class="shelfActions">'+statusSelect(status,'Статус книги «'+title+'»')+tool('deleteBook:'+r.id,'Trash2',esc('Удалить книгу «'+title+'»'),'deleteVolume')+'</div></div>';
      }).join('');
      if(!rows.length)area.innerHTML=books.length?'<div class="zero"><h2>Здесь пока нет книг</h2>'+b('resetShelf','Показать все','outline')+'</div>':'<div class="zero">'+ic('BookOpen')+'<h2>Добавьте первую книгу</h2><p>Нажмите «Добавить книгу» и выберите книгу, ZIP или фотографии страниц.</p></div>';
      area.querySelectorAll('img').forEach(img=>{
        img.onload=()=>{
          // Match the spine and varnish to the contained image, including extra-tall books.
          const ratio=img.naturalWidth/img.naturalHeight/.68;
          img.parentElement.style.setProperty('--binding-w',Math.min(1,ratio)*100+'%');
          img.parentElement.style.setProperty('--binding-h',Math.min(1,1/ratio)*100+'%');
          img.previousElementSibling.hidden=true;
        };
        img.onerror=()=>img.hidden=true;
        if(img.complete&&img.naturalWidth)img.onload();
      });
      parent.scrollTop=keep?old:0;
    }
    area.onchange=e=>{
      const block=e.target.closest('[data-book]');if(!block)return;
      const id=block.dataset.book;setBookStatus(state,id,e.target.value);
      save();
      if(statusFilter==='all'){
        e.target.dataset.status=e.target.value;
        const d=progress.get(id),vol=block.querySelector('.volume');
        vol.querySelectorAll('progress,.position').forEach(el=>el.remove());
        if(e.target.value==='reading'&&d?.total)vol.insertAdjacentHTML('beforeend','<small class="position">Стр. '+d.at+' из '+d.total+'</small><progress value="'+d.at+'" max="'+d.total+'"></progress>');
        for(const tab of tabs.querySelectorAll('button')){
          const k=tab.dataset.go.split(':')[1];
          tab.querySelector('span').textContent=books.filter(o=>(k==='all'||bookStatus(state,o.id)===k)&&o.name.toLocaleLowerCase().replaceAll('ё','е').includes(filter.trim().toLocaleLowerCase().replaceAll('ё','е'))).length;
        }
      }else paint(true);
      const control=area.querySelector('[data-book="'+id+'"] select');
      if(control)control.focus({preventScroll:true});else tabs.querySelector('.chosen')?.focus({preventScroll:true});
      notify('Статус изменён · '+statuses[e.target.value]);
    };
    host.onclick=e=>{
      const btn=e.target.closest('button');if(!btn||btn.classList.contains('volume')||btn.dataset.go==='importBook'||btn.dataset.go==='bookBin'||btn.dataset.go?.startsWith('deleteBook:'))return;
      const [a,id]=btn.dataset.go.split(':');e.stopPropagation();
      if(a==='reloadShelf'){
        btn.disabled=true;btn.textContent='Обновляю…';
        if(phone)call('library').then(rows=>library(host,state,save,rows)).catch(()=>{btn.disabled=false;btn.textContent='Обновить';notify('Не удалось связаться с ПК')});
        else library(host,state,save);return;
      }
      if(a==='bookFilter')statusFilter=id;
      else if(a==='resetShelf'){statusFilter='all';field.value=filter=''}
      paint();
    };
    field.oninput=()=>{filter=field.value;paint()};
    order.onchange=()=>{ordering=order.value;paint()};
    paint();parent.scrollTop=scroll;parent.onscroll=()=>scroll=parent.scrollTop;
    if(reveal){
      const row=area.querySelector('[data-book="'+CSS.escape(reveal)+'"]');reveal='';
      row?.scrollIntoView({block:'nearest'});row?.querySelector('button').focus({preventScroll:true});
    }
  }catch(e){host.textContent='Не удалось открыть папку «Библиотека». '+e.message}
}

export const readerShell=()=>'<section id="reader"><div class="bar pdfbar">'+tool('pdfpages','LayoutGrid','Страницы и поиск')+
   tool('pdfprev','ChevronLeft','Предыдущая страница · ←')+'<input type="number" id="pagenumber" min="1" aria-label="Номер страницы"><span class="meta" id="count"></span>'+
   tool('pdfnext','ChevronRight','Следующая страница · →')+'<span class="end"></span>'+b('pdftext','Аа','readerType','Читать текст')+
   tool('pdffit','Scan','Страница целиком')+tool('pdfout','Minus','Уменьшить')+tool('pdfin','Plus','Увеличить')+tool('pdfoptions','SlidersHorizontal','Вид книги и распознавание')+'</div>'+
   '<div id="paperpage" tabindex="0" aria-label="Страница книги"><p>Открываю книгу…</p></div></section><div id="divider" role="separator" aria-label="Ширина книги"></div>';

export function attachReader(d,save,signal,style){
  let reader,task,local=false;
  const host=document.querySelector('#paperpage');
  signal.addEventListener('abort',()=>task?.destroy()?.catch(()=>{}));
  (async()=>{
    // A new process can resume a book directly from Today, before visiting the shelf.
    if(!findBook(d.bookId))await bookIndex();
    if(phone&&!findBook(d.bookId)&&!d.bookId.startsWith('own-'))await bookIndex(await call('library'));
    const r=findBook(d.bookId);
    if(!r){
      if(samples.some(x=>x.id===d.bookId))throw Object.assign(Error('В этом файле только отрывок. Добавьте полное издание в библиотеку. Тетрадь сохранена.'),{fragment:true});
      throw Error('Файл отсутствует');
    }
    local=!!r.own;
    const data=r.format==='photos'?null:await loadBook(r,signal);
    if(signal.aborted)return;
    const check=async edges=>{
      if(!r.own&&isSample(r.name,edges.start,edges.end)){
        if(r.hash)await call('save',{changes:{['volume:s:'+r.hash]:'1'}});
        throw Object.assign(Error('Обнаружен отрывок. Выберите полное издание в библиотеке. Тетрадь сохранена.'),{fragment:true});
      }
    };
    let pages,pdf;
    if(r.format==='photos'){
      if(!r.sizes.length)throw Error('Книга без страниц.');
    }else if(r.format&&r.format!=='pdf'){
      const book=readText(data,r.format);
      await check(book);
      pages=book.pages;
    }else{
      task=await pdfTask(data);
      if(signal.aborted){await task.destroy();return}
      const doc=await task.promise;
      if(!r.own)await check(await pdfEdges(doc));
      pdf=doc;
    }
    if(signal.aborted)return;
    reader=mountReader({r,d,save,signal,pages,pdf,style});
    host.dispatchEvent(new Event('readerready',{bubbles:true}));
  })().catch(err=>{
    if(signal.aborted)return;
    const p=document.createElement('p');
    p.textContent=local||err.fragment?err.message:phone?'Для первой загрузки из папки ПК откройте Memora на компьютере и проверьте сеть.':'Не удалось открыть книгу. Проверьте файл в папке «Библиотека».';
    host.replaceChildren(p);
  });
  return action=>reader?.(action);
}
