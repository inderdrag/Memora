import {BlobReader,BlobWriter,ZipReader} from '@zip.js/zip.js/index-native.js';
import {call,uid,ic,esc,dialog,modal,flush,notify} from './shared';
const maxBytes=6*1024*1024;
const key=id=>'work:'+id+':lab';
const ext=py=>py?/\.py$/i:/\.(?:m?js|ts)$/i;
const matches=(d,py)=>Object.entries(d.codeLibs||{}).filter(([,v])=>v.py===py);
export const names=(d,py)=>matches(d,py).flatMap(([,v])=>v.names);
export const exportsFor=(d,py,name)=>matches(d,py).flatMap(([,v])=>v.symbols?.[name]||[]);
function symbols(files,py){
 const result=Object.create(null),decoder=new TextDecoder();
 for(const [path,bytes] of Object.entries(files)){
   if(path.includes('/')&&!path.endsWith('/__init__.py'))continue;
   const name=path.replace(/(?:\/__init__)?\.(?:py|js|ts|mjs)$/,'');
   const members=new Map();
   const pattern=py?/^(?:async )?(?:def|class)\s+([a-zA-Z]\w*)\s*\(([^)\n]{0,100})\)/gm:/^export\s+(?:async )?function\s+([a-zA-Z]\w*)\s*\(([^)\n]{0,100})\)/gm;
   for(const m of decoder.decode(bytes.subarray(0,60000)).matchAll(pattern)){
     members.set(m[1],m[2]);
     if(members.size>=70)break;
   }
   if(members.size)result[name]=Array.from(members);
 }
 return result;
}
const tooLarge='До 6 МБ распакованных файлов и 600 модулей на одну библиотеку.';
async function unpack(file,name,py){
 if(file.size>maxBytes)throw Error(tooLarge);
 const files=Object.create(null);
 function add(path,data){
   if(path.length>230||path.split('/').some(s=>!s||s==='..'||s==='.'||s==='__proto__'||s.includes('\\')||/[\0-\x1f:]/.test(s)))throw Error('Недопустимый путь в библиотеке');
   if(Object.hasOwn(files,path))throw Error('Повторяется файл '+path);
   files[path]=new Uint8Array(data);
 }
 if(ext(py).test(name))add(name,await file.arrayBuffer());
 else if(/\.(zip|whl)$/i.test(name)){
   if(/\.whl$/i.test(name)&&(!py||!/-none-any\.whl$/i.test(name)))throw Error('Нужен пакет на чистом Python с окончанием -none-any.whl');
   const archive=new ZipReader(new BlobReader(file),{useWebWorkers:false});
   try{
     let total=0;
     const all=await archive.getEntries();
     if(all.length>2500)throw Error(tooLarge);
     if(all.some(v=>/\.(pyd|so|dll|dylib)$/i.test(v.filename)))throw Error('Пакет содержит нативные модули. Нужна версия на чистом Python или JavaScript.');
     const entries=all.filter(v=>!v.directory&&ext(py).test(v.filename)&&!/(^|\/)(?:__MACOSX|__pycache__|node_modules|\.|[^/]*\.dist-info)\//.test(v.filename));
     if(entries.length>600)throw Error(tooLarge);
     let prefix='';
     if(/\.zip$/i.test(name)&&entries.length){
       const folder=entries[0].filename.split('/')[0]+'/';
       if(entries.every(e=>e.filename.startsWith(folder))&&!entries.some(e=>e.filename===folder+'__init__.py'))prefix=folder;
     }
     for(const e of entries){
       if(!Number.isSafeInteger(e.uncompressedSize)||e.uncompressedSize<0||(total+=e.uncompressedSize)>maxBytes)throw Error(tooLarge);
       if(e.encrypted)throw Error('Архив с паролем не поддерживается.');
       const out=await e.getData(new BlobWriter(),{checkSignature:true,onprogress:n=>{if(n>e.uncompressedSize)throw Error(tooLarge)}});
       if(out.size!==e.uncompressedSize)throw Error('Ошибка распаковки');
       add(e.filename.slice(prefix.length),await out.arrayBuffer());
     }
   }finally{await archive.close()}
 }else throw Error(py?'Выберите .py, .zip или .whl':'Выберите .js, .ts, .mjs или .zip');
 const roots=[...new Set(Object.keys(files).map(path=>py?path.split('/')[0].replace(/\.py$/i,''):path))];
 if(!roots.length)throw Error('В архиве нет подходящих модулей.');
 if(py&&roots.some(s=>!/^[_\p{L}][_\p{L}\d]*$/u.test(s)))throw Error('Для импорта Python имя модуля должно быть без пробелов и дефисов.');
 return {files,roots,size:Object.values(files).reduce((s,v)=>s+v.length,0)};
}
const encode=file=>new Promise((resolve,reject)=>{
 const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);
});
export async function dependencies(d,lang){
 const result=Object.create(null);
 if(lang==='sql')return result;
 for(const [id,lib] of matches(d,lang==='py')){
   const k=key(id),raw=(await call('read',{key:k}))[k];
   if(!raw)throw Error('Нет файла '+lib.name+'. Проверьте синхронизацию.');
   const bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));
   const {files}=await unpack(new Blob([bytes]),lib.name,lib.py);
   Object.assign(result,files);
 }
 return result;
}
export function libraries(d,lang,save,insert){
 const py=lang==='py',accept=py?'.py,.zip,.whl':'.js,.ts,.mjs,.zip';
 const example=name=>py?'import '+name:'import * as lib from '+JSON.stringify('./'+name)+';';
 dialog('Библиотеки','<div class="libBox"><p>'+(py?'Модули math, random, itertools и другие встроены. Добавьте свой .py или пакет на чистом Python в .zip или .whl.':'Добавьте модули .js, .mjs, .ts или архив .zip с исходниками.')+'</p><input type="file" accept="'+accept+'" multiple hidden><button type="button" class="libAdd">'+ic('Plus')+'Добавить с устройства</button><div class="libError" role="status"></div><div class="libItems"></div><small>Доступны на всех '+(d.bookId?'страницах этой книги':'листах этой тетради')+'.</small></div>',null);
 const root=modal.querySelector('.libBox'),items=root.querySelector('.libItems'),pick=root.querySelector('input'),status=root.querySelector('.libError');
 function refresh(){
   items.innerHTML=matches(d,py).map(([id,v])=>'<section><div><strong>'+esc(v.name)+'</strong><button type="button" data-remove="'+esc(id)+'" title="Отключить библиотеку">'+ic('Trash2')+'</button></div>'+v.names.map(n=>'<button type="button" class="libUse" data-name="'+esc(n)+'" title="Вставить импорт"><code>'+esc(example(n))+'</code>'+ic('Plus')+'</button>').join('')+'</section>').join('');
 }
 refresh();
 root.querySelector('.libAdd').onclick=()=>pick.click();
 items.onclick=async e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.name){modal.close();insert(example(b.dataset.name));return}
   if(!b.dataset.ok){b.dataset.ok='1';b.textContent='Убрать?';return}
   const id=b.dataset.remove;
   try{delete d.codeLibs[id];save();refresh();await flush();await call('save',{changes:{[key(id)]:null}})}
   catch(err){notify(err.message)}
 };
 pick.onchange=async()=>{
   const batch=[...pick.files];pick.value='';status.textContent='Проверяю файлы…';
   root.inert=true;const errors=[];
   try{
     for(const file of batch){
       try{
         const {roots,size,files}=await unpack(file,file.name,py);
         if(!root.isConnected||!modal.open)return;
         if(roots.some(n=>names(d,py).includes(n)))throw Error('Модуль уже добавлен. Уберите старую версию перед заменой.');
         if(Object.values(d.codeLibs||{}).reduce((n,v)=>n+v.size,0)+size>12*1024*1024)throw Error('До 12 МБ библиотек на документ.');
         const id=uid();await call('save',{changes:{[key(id)]:await encode(file)}});
         (d.codeLibs??={})[id]={py,name:file.name,names:roots,size,symbols:symbols(files,py)};
         save();await flush();refresh();
       }catch(e){errors.push(file.name+' · '+e.message)}
     }
   }finally{root.inert=false;status.textContent=errors.join('\n')}
 };
}
