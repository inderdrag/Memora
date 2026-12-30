import {BlobReader,BlobWriter,ZipReader} from '@zip.js/zip.js/index-native.js';
import {esc,call,ic} from './shared';
import {decodeBytes} from './bookText';
const MiB=1048576;
const imageName=/\.(jpg|jpeg|png|webp|avif|bmp)$/i;
const order=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
const basename=x=>x.split('/').pop();
const base=key=>'volume:pg:'+key+':';
const part=(id,n)=>base(id)+String(n).padStart(5,'0')+':';
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
const yieldUI=()=>new Promise(r=>setTimeout(r,0));

export async function folderPages(){
 const result=await call('pickBookTree');
 if(!result?.files?.length)return [];
 return result.files.map(f=>({name:f.path,size:f.size,async open(){
   const res=await fetch('https://memora.local/scans/'+f.key);
   if(!res.ok)throw Error('Не удалось открыть '+basename(f.path));
   return res.blob();
 }}));
}
export async function droppedFolder(entry){
 const files=[];
 async function visit(item){
   if(files.length>2000)throw Error('В одной книге может быть до 2 000 страниц.');
   if(item.isFile){
     if(imageName.test(item.name)){
       const f=await new Promise((ok,no)=>item.file(ok,no));
       files.push({name:item.fullPath.slice(1),size:f.size,open:()=>f});
     }
   }else if(item.isDirectory){
     const dir=item.createReader();
     while(true){
       const batch=await new Promise((ok,no)=>dir.readEntries(ok,no));
       if(!batch.length)break;
       for(const child of batch)await visit(child);
     }
   }
 }
 await visit(entry);
 if(!files.length)throw Error('В папке нет страниц JPG, PNG или WebP.');
 return files;
}
export async function pageSources(files){
 let title,items=[];
 if(files.length===1&&/\.(zip|cbz)$/i.test(files[0].name)){
   const archive=new ZipReader(new BlobReader(files[0]),{useWebWorkers:false});
   const list=await archive.getEntries();
   if(list.some(x=>/\.fb2$/i.test(x.filename)&&!x.filename.includes('__MACOSX/')))return null;
   title=files[0].name.replace(/\.(zip|cbz)$/i,'');
   const pages=list.filter(e=>!e.directory&&imageName.test(e.filename)&&!/(?:^|\/)(?:__MACOSX\/|\.)/.test(e.filename));
   for(const e of pages){
     items.push({problem:e.encrypted?'Файл защищён паролем':'',name:e.filename,size:e.uncompressedSize,open:async()=>{
       const out=await e.getData(new BlobWriter(),{checkSignature:true,onprogress:loaded=>{
         if(loaded>40*MiB)throw Error('Слишком большая фотография');
       }});
       if(out.size!==e.uncompressedSize)throw Error('Ошибка распаковки '+e.filename);
       return out;
     }});
   }
 }else{
   if(files.some(f=>/\.(pdf|epub|fb2|txt|zip|cbz)$/i.test(f.name)&&!f.webkitRelativePath&&!f.open))return null;
   for(const f of files){
     const name=f.webkitRelativePath||f.name;
     if(imageName.test(name)&&!/(?:^|\/)\./.test(name))items.push({name,size:f.size,open:f.open?()=>f.open():()=>f});
   }
   title=items[0]?.name.includes('/')?items[0].name.split('/')[0]:(items.length===1?items[0].name.replace(/\.[^.]+$/,''):'Книга из фотографий');
 }
 if(!items.length)throw Error('Страницы не найдены. Выберите JPG, PNG, WebP, AVIF или BMP.');
 if(items.length>2000||items.reduce((sum,o)=>sum+o.size,0)>3*1024*MiB)throw Error('Разделите книгу на части до 2 000 страниц и 3 ГБ.');
 for(const row of items){
   if(row.size===0)row.problem='Пустой файл';
   if(row.size>40*MiB)row.problem='Размер страницы превышает 40 МБ';
 }
 items.sort((a,b)=>order.compare(a.name,b.name)||a.name.localeCompare(b.name));
 return {title,items};
}
async function load(item){
 const blob=await item.open();
 if(!blob.size||blob.size>40*MiB)throw Error('Проверьте размер страницы '+item.name);
 return blob;
}
export async function photoDraft(set,images){
 const {items,title}=set;
 const cover=await images(await load(items[0]));
 const last=items.length>1?await images(await load(items.at(-1))):cover;
 return {format:'photos',items,title,author:'',headings:[],count:items.length,cover,firstImage:cover.thumb,lastImage:last.thumb};
}
export function arrange(draft,root,images,refresh,hint){
 const items=draft.items;
 root.innerHTML='<summary>Порядок страниц · '+items.length+'</summary><div class="pageOrder"><img alt="Страница"><div><select aria-label="Страница для перемещения"></select><div class="orderTools"><button type="button" title="Раньше">'+ic('ArrowLeft')+'</button><button type="button" title="Позже">'+ic('ArrowRight')+'</button><button type="button" title="Обратный порядок">'+ic('ArrowDownAZ')+'</button></div></div></div>';
 const select=root.querySelector('select'),[prev,next,reverse]=root.querySelectorAll('button');
 let serial=0;
 const paint=async i=>{
   const stamp=++serial;
   select.innerHTML=items.map((item,k)=>'<option value="'+k+'">'+(k+1)+' · '+esc(basename(item.name))+'</option>').join('');
   select.selectedIndex=i;prev.disabled=i===0;next.disabled=i===items.length-1;
   try{
     const preview=await images(await load(items[i]));
     if(stamp===serial)root.querySelector('img').src=preview.thumb;
   }catch{hint('Не удалось открыть '+basename(items[i].name),true)}
 };
 select.onchange=()=>paint(select.selectedIndex);
 root.ontoggle=()=>{if(root.open)paint(Math.max(0,select.selectedIndex))};
 if(root.open)paint(0);
 async function move(dir){
   const i=select.selectedIndex;
   if(i<0)return;
   let target=i+dir;
   if(!dir){items.reverse();target=items.length-i-1}
   else [items[i],items[target]]=[items[target],items[i]];
   paint(target);
   const first=items[0],last=items.at(-1);
   try{
     const a=await images(await load(first)),z=await images(await load(last));
     if(first!==items[0]||last!==items.at(-1)||items!==draft.items||!root.isConnected)return;
     if(!draft.custom)draft.cover=a;
     refresh();const pics=root.parentNode.querySelectorAll('.bookEnds section img');
     if(pics.length===2){pics[0].src=a.thumb;pics[1].src=z.thumb}
   }catch(e){hint(e.message,true)}
 }
 prev.onclick=()=>move(-1);next.onclick=()=>move(1);reverse.onclick=()=>move(0);
}
async function pack(file){
 const img=await createImageBitmap(file);
 try{
   const max=Math.max(img.width,img.height);
   if(file.size<850000&&max<=3200)return file;
   const scale=Math.min(1,2700/max);
   const surface=new OffscreenCanvas(Math.max(1,Math.round(img.width*scale)),Math.max(1,Math.round(img.height*scale)));
   const ctx=surface.getContext('2d',{alpha:false});
   ctx.fillStyle='#fff';ctx.fillRect(0,0,surface.width,surface.height);
   ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,surface.width,surface.height);
   const packed=await surface.convertToBlob({type:'image/jpeg',quality:.932});
   surface.width=surface.height=1;
   return max<=3200&&packed.size>=file.size?file:packed;
 }finally{img.close()}
}
export async function publishPages(draft,books,progress,encode,rollback,signal){
 const items=draft.items,parts=[];
 for(let i=0;i<items.length;i++){
   signal.throwIfAborted();progress('Проверяю страницы · '+(i+1)+' из '+items.length);
   const hash=items[i].checkedHash||await digest(await (await load(items[i])).arrayBuffer());parts.push(hash);
   if(i%8===0)await yieldUI();
 }
 const id='own-'+await digest(new TextEncoder().encode('photos1:'+parts.join(':')));
 if(books.some(b=>b.id===id))return {existing:true,id};
 let total=0;const sizes=[];
 for(let i=0;i<items.length;i++){
   signal.throwIfAborted();progress('Собираю книгу · '+(i+1)+' из '+items.length);
   const f=await load(items[i]);
   if(await digest(await f.arrayBuffer())!==parts[i])throw Error('Одна из страниц изменилась во время импорта.');
   let data;
   try{data=new Uint8Array(await (await pack(f)).arrayBuffer())}
   catch{throw Error('Не читается страница '+(i+1)+' · '+basename(items[i].name))}
   total+=data.length;
   if(total>360*MiB)throw Error('Книга после обработки больше 360 МБ. Разделите страницы на два тома.');
   const changes={};sizes.push(data.length);
   for(let p=0,j=0;p<data.length;p+=524288,j++){
     const k=part(id,i+1)+String(j).padStart(3,'0');
     rollback[k]=null;changes[k]=encode(data.subarray(p,p+524288));
     if(j%3===2||p+524288>=data.length){
       signal.throwIfAborted();await call('save',{changes});
       for(const key of Object.keys(changes))delete changes[key];
     }
   }
   await yieldUI();
 }
 return {id,sizes,total};
}
export async function pageBlob(row,n,signal){
 const prefix=part(row.id,n),size=row.sizes[n-1];
 if(!(size>0&&size<=40*MiB))throw Error('Отсутствует страница '+n);
 const pieces=[];
 for(let j=0;j*524288<size;j++){
   signal.throwIfAborted();
   const key=prefix+String(j).padStart(3,'0');
   const part=(await call('read',{key}))[key];
   if(!part)throw Error('Не удалось загрузить страницу '+n+'. Повторите синхронизацию.');
   pieces.push(decodeBytes(part));
 }
 const blob=new Blob(pieces);
 if(blob.size!==size)throw Error('Неполная страница '+n);
 return blob;
}
