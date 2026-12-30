import {inspectPages,reportOf,bindInspection} from './pageAudit';
import {call,ic,esc,dialog,modal,phone} from './shared';
import {pageSources,folderPages,droppedFolder,arrange,photoDraft,publishPages} from './photoBook';
import {readText,decodeBytes,unboxFb2} from './bookText';

const blockSize=512*1024,limit=96*1024*1024;
const key=(id,n)=>'volume:b:'+id+':'+String(n).padStart(4,'0');
const types=['pdf','epub','fb2','txt'];
export const fields=r=>r.title?[r.title,r.author||(r.format==='photos'?'Книга из фото':r.format.toUpperCase())]:guess(r.name,r.format);
function guess(name,format='pdf'){
  const m=name.match(/^([А-ЯЁ])\.\s*([А-ЯЁа-яё-]+)\.?\s+(.+)$/);
  return m?[m[3],m[1]+'. '+m[2]]:[name,format.toUpperCase()];
}
export const identified=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');
const compact=s=>String(s||'').replace(/\s+/g,' ').trim();
const titleSample=/(?:^|[\s([_.—-])(?:отрывок|фрагмент|пробная версия|демоверсия|сокращ[её]нн(?:ый текст|ая версия|ое издание)|в сокращении|пересказ|краткое содержание|sample|preview|excerpt|abridged)(?=$|[\s)\]_.—-])/iu;
const explicit=/(?:конец (?:бесплатного|ознакомительного|пробного) (?:фрагмента|отрывка)|ознакомительный (?:фрагмент|отрывок)|конец фрагмента книги|end of (?:this )?(?:free )?sample|(?:купить|приобрести) полную версию книги)/iu;
export function isSample(title,first,last){
  return titleSample.test(title)||explicit.test(compact(first)+' '+compact(last))||
    /^(?:краткое содержание|в сокращении|сокращ[её]нное издание)(?:\s|[.:»]|$)/iu.test(compact(first));
}
const sampleError='Это отрывок или сокращённое издание. Выберите файл с полным текстом.';
const fingerprint=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
export async function savedBooks(){
  const raw=await call('read',{key:'volume:i:'});
  const out=[];
  for(const [k,v] of Object.entries(raw)){
    const row=JSON.parse(v);
    if(k==='volume:i:'+row.id&&/^own-[a-f0-9]{64}$/.test(row.id)&&(types.includes(row.format)||row.format==='photos'&&Array.isArray(row.sizes)))
      out.push({...row,own:true,hash:row.id.slice(4)});
  }
  return out;
}
function encode(data){
  let s='';
  for(let i=0;i<data.length;i+=16384)s+=String.fromCharCode(...data.subarray(i,i+16384));
  return btoa(s);
}
export async function loadBook(r,signal){
  if(!r.own){
    const res=await fetch('https://shelf.memora.local/pdf/'+r.id,{signal});
    if(!res.ok)throw Error('Файл недоступен');
    return new Uint8Array(await res.arrayBuffer());
  }
  if(!(r.size>0&&r.size<=limit))throw Error('Неверный размер файла.');
  const bytes=new Uint8Array(r.size);
  for(let i=0;i*blockSize<bytes.length;i++){
    signal.throwIfAborted();
    const k=key(r.id,i),data=(await call('read',{key:k}))[k];
    if(!data)throw Error('Отсутствует часть книги. Повторите синхронизацию.');
    bytes.set(decodeBytes(data),i*blockSize);
  }
  if('own-'+await fingerprint(bytes)!==r.id)throw Error('Файл книги повреждён. Повторите синхронизацию.');
  return bytes;
}
export async function pdfTask(data){
  const pdfjs=await import('./pdf.js');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.js',location.href).href;
  const asset=path=>new URL('./'+path+'/',location.href).href;
  return pdfjs.getDocument({data,isEvalSupported:false,enableXfa:false,useWasm:false,standardFontDataUrl:asset('standard_fonts'),cMapUrl:asset('cmaps'),cMapPacked:true});
}
export async function pdfEdges(pdf){
  const get=async n=>{
    const pg=await pdf.getPage(n);
    const text=(await pg.getTextContent()).items.map(x=>x.str||'').join(' ');
    pg.cleanup();return compact(text);
  };
  const n=pdf.numPages,head=[],tail=[];
  for(let i=1;i<=Math.min(n,4);i++)head.push(await get(i).catch(()=>''));
  for(let i=Math.max(5,n-3);i<=n;i++)tail.push(await get(i).catch(()=>''));
  return {start:head.join(' ').trim(),end:(tail.join(' ').trim()||head.join(' ').trim())};
}
async function pdfInfo(bytes,progress,signal){
  const task=await pdfTask(bytes.slice());
  try{
    const pdf=await task.promise,n=pdf.numPages;
    const {info}=await pdf.getMetadata().catch(()=>({info:{}}));
    const edges=await pdfEdges(pdf);
    if(isSample(info.Title||'',edges.start,edges.end))throw Error(sampleError);
    async function render(num,max){
      const pg=await pdf.getPage(num),view=pg.getViewport({scale:1});
      const viewport=pg.getViewport({scale:max/Math.max(view.width,view.height)});
      const surface=document.createElement('canvas');
      surface.width=Math.ceil(viewport.width);surface.height=Math.ceil(viewport.height);
      await pg.render({canvasContext:surface.getContext('2d'),viewport}).promise;
      const result=await new Promise(ok=>surface.toBlob(ok,'image/jpeg',.95));
      surface.width=surface.height=0;pg.cleanup();return result;
    }
    const audit=await inspectPages({pdf},progress,signal);
    const kept=audit.filter(o=>!o.skip),cover=await render(kept[0].num,1920);
    return {...edges,cover,audit,finalPage:kept.length>1?await render(kept.at(-1).num,1152):cover,count:kept.length,title:info.Title,author:info.Author};
  }finally{await task.destroy()}
}
async function images(file){
  if(!file)return null;
  if(file.size>40*1024*1024)throw Error('Выберите обложку до 40 МБ.');
  const src=URL.createObjectURL(file),img=new Image();
  try{
    img.src=src;await img.decode();
    const jpeg=(max,quality)=>{
      const s=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(img.naturalWidth*s));c.height=Math.max(1,Math.round(img.naturalHeight*s));
      const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
      ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,c.width,c.height);
      const url=c.toDataURL('image/jpeg',quality);c.width=c.height=0;return url;
    };
    return {full:jpeg(2200,.95),thumb:jpeg(570,.92)};
  }catch{throw Error('Не удалось открыть обложку. Выберите JPG, PNG или WebP.')}
  finally{URL.revokeObjectURL(src)}
}
async function prepare(file,books,progress,signal){
  const suffix=file.name.split('.').pop().toLowerCase();
  const ext=suffix==='zip'?'fb2':suffix;
  if(!types.includes(ext))throw Error('Выберите книгу в формате PDF, EPUB, FB2 или TXT.');
  if(!file.size)throw Error('Файл пуст. Выберите другой.');
  if(file.size>limit)throw Error('Для импорта выберите книгу до 96 МБ.');
  const stem=file.name.slice(0,-suffix.length-1).replace(/\.fb2$/i,'').replace(/_/g,' ');
  const input=new Uint8Array(await file.arrayBuffer()),bytes=suffix==='zip'?unboxFb2(input):input,hash=await fingerprint(bytes),id='own-'+hash;
  const same=books.find(x=>x.hash===hash||x.id===id);
  if(same?.sample)throw Error(sampleError);
  if(same)return {existing:same};
  if(isSample(stem,'',''))throw Error(sampleError);
  progress('Проверяю начало и конец…');
  let data;
  try{data=ext==='pdf'?await pdfInfo(bytes,progress,signal):readText(bytes,ext)}
  catch(e){
    if(e.message===sampleError||e.name==='AbortError'||e.message?.includes('проверка качества')||e.message?.startsWith('Нет читаемых страниц'))throw e;
    if(e.name==='PasswordException')throw Error('PDF защищён паролем. Нужен файл без защиты.');
    if(ext==='pdf')throw Error('Не удалось открыть PDF. Проверьте, что файл скачан полностью.');
    if(ext==='epub')throw Error('Не удалось прочитать все главы EPUB. Выберите полное издание без защиты в другом файле.');
    throw e;
  }
  if(isSample(data.title||'',data.start,data.end))throw Error(sampleError);
  const [base,who]=guess(stem,ext);
  const title=compact(data.title&&!/^(untitled|без названия|microsoft word|document\d*)/i.test(data.title)?data.title:base).slice(0,180);
  const author=compact(data.author|| (who!==ext.toUpperCase()?who:'')).slice(0,130);
  const alt=books.find(r=>r.sample&&r.cover&&identified(fields(r)[0])===identified(title));
  let cover;
  if(alt)try{const res=await fetch(alt.cover);if(res.ok)cover=await images(await res.blob())}catch{}
  cover??=await images(data.cover).catch(()=>null);
  return {id,format:ext,bytes,title,author,cover,audit:data.audit,count:data.count||data.pages.length,
    headings:data.pages?.flatMap(page=>page.filter(n=>n.kind==='h3').map(n=>n.text)).filter(Boolean)||[],
    start:compact(data.start).slice(0,380),end:compact(data.end).slice(-380),
    firstImage:data.finalPage?(await images(data.cover))?.thumb:null,lastImage:data.finalPage?(await images(data.finalPage))?.thumb:null};
}
async function commit(draft,author,title,progress,books,signal){
  const {bytes,format,cover}=draft;
  const rollback={};
  try{
    const pack=draft.items?await publishPages(draft,books,progress,encode,rollback,signal):null;
    if(pack?.existing)return pack;
    const id=pack?.id||draft.id;
    const pageMap=format==='pdf'&&draft.audit?.some(o=>o.skip)?draft.audit.filter(o=>!o.skip).map(o=>o.num):undefined;
    const meta={id,format,title,author,pageMap,report:reportOf(draft.audit),name:[author,title].filter(Boolean).join(' · '),cover:cover?.thumb,size:pack?.total||bytes.length,sizes:pack?.sizes,confirmed:true};
    for(let i=0;bytes&&i*blockSize<bytes.length;i++){
      signal.throwIfAborted();
      const k=key(id,i);rollback[k]=null;
      await call('save',{changes:{[k]:encode(bytes.subarray(i*blockSize,(i+1)*blockSize))}});
      progress('Сохраняю книгу · '+Math.min(100,Math.round((i+1)*blockSize*100/bytes.length))+'%');
    }
    // Publish the index last, in the same transaction as the large jacket.
    signal.throwIfAborted();
    const changes={['volume:i:'+id]:JSON.stringify(meta)};
    if(cover)changes['volume:a:'+id]=cover.full;
    await call('save',{changes});return meta;
  }catch(e){await call('save',{changes:rollback}).catch(()=>{});throw e}
}
let publishing;
export const finishBook=()=>publishing;
export function importBook(books,complete){
  dialog('Добавить книгу','<div class="bookImport">'+
    '<input hidden type="file" id="bookFile" '+(phone?'':'accept=".pdf,.epub,.fb2,.zip,.cbz,.txt"')+'>'+
    '<input hidden type="file" id="bookImage" accept="image/jpeg,image/png,image/webp,image/avif">'+
    '<input hidden type="file" id="bookPhotos" accept="image/*" multiple><input hidden type="file" id="bookFolder" webkitdirectory multiple>'+
    '<div class="bookChoices"><button type="button" class="pickBook">'+ic('BookOpen')+'<strong>Выбрать файл</strong><small>PDF, EPUB, FB2, TXT или ZIP со страницами</small></button>'+
    '<div class="pickScans"><button type="button" class="fromPhotos">'+ic('ImagePlus')+'Фотографии</button><button type="button" class="fromFolder">'+ic('FolderOpen')+'Папка</button></div><small>Страницы из фото и ZIP сортируются по имени файла.</small></div>'+
    '<div class="bookReview" hidden></div><div class="importHint" role="status"></div></div>',null);
  const form=modal.querySelector('form'),el=s=>form.querySelector(s),box=el('.bookImport'),pick=el('.pickBook'),review=el('.bookReview'),hint=el('.importHint');
  const file=el('#bookFile'),picture=el('#bookImage');
  const choices=el('.bookChoices'),photos=el('#bookPhotos'),folder=el('#bookFolder');
  let draft=null,busy=false,inspection;
  modal.addEventListener('close',()=>{if(!modal.open||!form.isConnected)inspection?.abort()},{once:true});
  const progress=(text,error=false)=>{hint.classList.toggle('warn',error);hint.textContent=text};
  function showCover(){
    const art=el('.reviewCover');
    art.innerHTML=draft.cover?'<img alt="Обложка" src="'+draft.cover.thumb+'">':ic('BookOpen');
    el('.chooseJacket').textContent=draft.cover?'Заменить обложку':'Своя обложка';
  }
  async function changeImage(img){
    if(!draft||busy||!img)return;
    busy=true;progress('Готовлю обложку…');el('footer .primary').disabled=true;
    try{draft.cover=await images(img);draft.custom=true;showCover();progress('')}
    catch(e){progress(e.message,true)}
    finally{busy=false;el('footer .primary').disabled=!el('#completeText').checked}
  }
  const edge=(label,content,pic)=>'<section><strong>'+label+'</strong>'+(content?'<p>'+esc(content)+'</p>':pic?'<img alt="'+label+'" src="'+pic+'">':'<p>Проверьте страницу в исходном файле.</p>')+'</section>';
  async function choose(selection){
    if(busy||!selection.length)return;
    const files=[...selection],book=files.find(f=>[...types,'zip'].includes(f.name.split('.').pop().toLowerCase()));
    const image=files.find(f=>f.type?.startsWith('image/'));
    if(!book&&image&&draft&&files.length===1)return changeImage(image);
    if(book&&files.length>(image?2:1)&&!files[0].webkitRelativePath&&!files[0].open)return progress('Добавляйте по одной книге. Можно приложить обложку.',true);
    busy=true;draft=null;pick.disabled=true;review.hidden=true;progress('Открываю файл…');
    try{
      inspection?.abort();inspection=new AbortController();
      const set=await pageSources(files);
      if(set){
        const audit=await inspectPages(set,progress,inspection.signal);
        const items=audit.filter(o=>!o.skip).map(o=>o.item);
        draft=await photoDraft({...set,items},images);draft.audit=audit;
      }else draft=await prepare(book||files[0],books,progress,inspection.signal);
      if(!form.isConnected||!modal.open)return;
      if(draft.existing){
        modal.close();complete(draft.existing.id,true);return;
      }
      if(image&&!draft.items)draft.cover=await images(image);
      progress('');choices.hidden=true;
      review.innerHTML='<div class="reviewTop"><div class="coverSide"><div class="reviewCover"></div><button type="button" class="chooseJacket"></button></div>'+
        '<div class="bookData"><small>'+(draft.items?'Фото':draft.format.toUpperCase())+' · '+draft.count+' стр.</small>'+
        '<label>Название<input id="bookTitle" maxlength="180" required value="'+esc(draft.title)+'"></label>'+
        '<label>Автор<input id="bookAuthor" maxlength="130" placeholder="Не указан" value="'+esc(draft.author)+'"></label></div></div>'+
        '<div class="pageAudit"></div>'+(draft.items?'<details class="bookEnds arrangePages"></details>':'')+
        '<details class="bookEnds"><summary>Начало и конец книги</summary>'+edge('Начало',draft.start,draft.firstImage)+edge('Конец',draft.end,draft.lastImage)+'</details>'+
        (draft.headings.length?'<details class="bookEnds"><summary>Заголовки в книге · '+draft.headings.length+'</summary><section>'+draft.headings.map(h=>'<p>'+esc(h)+'</p>').join('')+'</section></details>':'')+
        '<label class="completeText"><input type="checkbox" id="completeText" required><span>Это полное издание<small>Проверьте главы и тома. По файлу нельзя точно определить полноту текста.</small></span></label>'+
        '<footer><button type="button" class="anotherBook">Другой файл</button><button type="submit" class="primary" disabled>На полку</button></footer>';
      review.hidden=false;showCover();
      const order=()=>{if(draft.items)arrange(draft,el('.arrangePages'),images,showCover,progress)};
      order();
      if(draft.audit)bindInspection(el('.pageAudit'),draft,async()=>{
        const included=draft.audit.filter(o=>!o.skip),active=draft;
        draft.count=included.length;
        el('.bookData small').textContent=(draft.items?'Фото':'PDF')+' · '+draft.count+' стр.';
        if(!draft.items)return;
        // Keep manual reordering for retained photos. Insert reinstated pages after the previous original.
        const allowed=new Set(included.map(o=>o.item));
        draft.items=draft.items.filter(o=>allowed.has(o));
        for(const [i,{item}] of included.entries()){
          if(!draft.items.includes(item))draft.items.splice(i?draft.items.indexOf(included[i-1].item)+1:0,0,item);
        }
        order();busy=true;el('footer .primary').disabled=true;
        const batch=draft.items;
        try{
          const cover=await images(await batch[0].open()),last=await images(await batch.at(-1).open());
          if(draft!==active||draft.items!==batch)return;
          if(!draft.custom){draft.cover=cover;showCover()}
          const ends=review.querySelectorAll('.bookEnds section img');
          if(ends.length===2){ends[0].src=cover.thumb;ends[1].src=last.thumb}
        }catch(e){progress(e.message,true)}
        finally{if(draft===active&&draft.items===batch){busy=false;el('footer .primary').disabled=!el('#completeText').checked}}
      },inspection.signal);
      el('.chooseJacket').onclick=()=>picture.click();
      el('.anotherBook').onclick=()=>{if(busy)return;inspection.abort();review.hidden=true;choices.hidden=false;review.replaceChildren();draft=null;progress('')};
      el('#completeText').onchange=e=>el('footer .primary').disabled=!e.target.checked||busy;
    }catch(e){progress(e.message,true);choices.hidden=false}
    finally{busy=false;pick.disabled=false}
  }
  file.onchange=()=>{choose(file.files);file.value=''};
  picture.onchange=()=>{changeImage(picture.files[0]);picture.value=''};
  pick.onclick=()=>file.click();
  photos.onchange=()=>{choose(photos.files);photos.value=''};
  folder.onchange=()=>{choose(folder.files);folder.value=''};
  el('.fromPhotos').onclick=()=>photos.click();
  el('.fromFolder').onclick=async()=>{
    if(!phone||!window.MemoraAndroid?.bookFolders)return folder.click();
    try{const files=await folderPages();if(form.isConnected&&modal.open)await choose(files)}catch(e){progress(e.message,true)}
  };
  box.ondragover=e=>{e.preventDefault();box.classList.add('drag')};
  box.ondragleave=()=>box.classList.remove('drag');
  box.ondrop=async e=>{
    e.preventDefault();box.classList.remove('drag');
    const entry=e.dataTransfer.items[0]?.webkitGetAsEntry?.();
    try{if(entry?.isDirectory)await choose(await droppedFolder(entry));else await choose(e.dataTransfer.files)}
    catch(err){progress(err.message,true)}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy||!draft||!el('#completeText')?.checked)return;
    const title=compact(el('#bookTitle').value),author=compact(el('#bookAuthor').value);
    if(!title)return progress('Укажите название книги.',true);
    if(isSample(title,'',''))return progress(sampleError,true);
    const abort=new AbortController(),cancel=el('header button');
    busy=true;review.inert=true;modal.dataset.publishing='1';
    cancel.onclick=()=>abort.abort();modal.oncancel=e=>{e.preventDefault();abort.abort()};
    try{
      publishing=commit(draft,author,title,progress,books,abort.signal);const r=await publishing;
      modal.close();complete(r.id,!!r.existing,r.report?.filter(o=>o.skip).length||0);
    }catch(e){if(abort.signal.aborted)modal.close();else progress('Не удалось сохранить книгу. '+e.message,true)}
    finally{publishing=null;delete modal.dataset.publishing;review.inert=false;busy=false;modal.oncancel=null;cancel.onclick=()=>modal.close()}
  };
}
