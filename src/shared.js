import {icons,originalIcon,b} from './lake';
import {CodeXml,Play,Terminal,Expand,CopyPlus,ArrowUp,Smartphone,Monitor,QrCode,RefreshCw,Wifi,Video,Files,Mic,Square,Camera,Clock,AudioLines,NotebookText,Star,CheckCheck,ChevronUp,SquareCheck,BookmarkCheck,BookOpenCheck,Book,RotateCcw,Trash,Rows3,Pin,PinOff,FolderPlus,ArrowDownAZ,ArrowLeft,ArrowRight,FilePlus2,ListChecks,ChevronLast,Bookmark,History,Info,LayoutGrid,Home,Search,GraduationCap,Undo2,Redo2,Hand,MousePointer2,PenTool,Eraser,Highlighter,ImagePlus,Type,Minus,Plus,Maximize,Minimize,Trash2,Download,MoreHorizontal,Check,X,FilePlus,ChevronLeft,ChevronRight,NotebookPen,Grid2X2,ZoomIn,RotateCw,Scan,Layers,Save,Copy,BookOpen,PanelLeft,Ellipsis,Lock,Unlock,FilePenLine,Settings2,BringToFront,SendToBack,Link2,Unlink2,ChevronDown,Palette,GripVertical,Move,ArrowUpRight,FolderOpen,ArchiveRestore,SlidersHorizontal,CloudOff,Image,PenLine,SquarePen,Paperclip,FileText,AlignLeft,Globe,Columns2,BookMarked,DatabaseBackup} from 'lucide';
const names={CodeXml,Play,Terminal,Expand,CopyPlus,ArrowUp,Smartphone,Monitor,QrCode,RefreshCw,Wifi,Video,Files,Mic,Square,Camera,Clock,AudioLines,NotebookText,Star,CheckCheck,ChevronUp,SquareCheck,BookmarkCheck,BookOpenCheck,Book,RotateCcw,Trash,Rows3,Pin,PinOff,FolderPlus,ArrowDownAZ,ArrowLeft,ArrowRight,FilePlus2,ListChecks,ChevronLast,Bookmark,History,Info,LayoutGrid,Home,Search,GraduationCap,Undo2,Redo2,Hand,MousePointer2,PenTool,Eraser,Highlighter,ImagePlus,Type,Minus,Plus,Maximize,Minimize,Trash2,Download,MoreHorizontal,Check,X,FilePlus,ChevronLeft,ChevronRight,NotebookPen,Grid2X2,ZoomIn,RotateCw,Scan,Layers,Save,Copy,BookOpen,PanelLeft,Ellipsis,Lock,Unlock,FilePenLine,Settings2,BringToFront,SendToBack,Link2,Unlink2,ChevronDown,Palette,GripVertical,Move,ArrowUpRight,FolderOpen,ArchiveRestore,SlidersHorizontal,CloudOff,Image,PenLine,SquarePen,Paperclip,FileText,AlignLeft,Globe,Columns2,BookMarked,DatabaseBackup};
const svg=([tag,attrs,children=[]])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'>'+children.map(svg).join('')+'</'+tag+'>';
export const ic=k=>icons[k]?originalIcon(k):svg(names[k]).replace('<svg ','<svg class="ic" aria-hidden="true" ');
export const $=s=>document.querySelector(s);
export const app=$('#app'),modal=$('#modal');
export const uid=()=>crypto.randomUUID();
export const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const tool=(action,icon,title,cls='')=>b(action,ic(icon),cls,title);
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const formField=(name,title,value='')=>'<label>'+title+'<input name="'+name+'" maxlength="100" required value="'+esc(value)+'"></label>';
let noteTimer;
export function notify(s,undo){
  const el=$('#notice');clearTimeout(noteTimer);el.textContent=s;
  el.classList.toggle('interactive',!!undo);
  if(undo){
    const btn=document.createElement('button');btn.textContent='Отменить';
    btn.onclick=()=>{notify('');undo()};el.append(btn);
  }
  noteTimer=setTimeout(()=>{el.textContent='';el.classList.remove('interactive')},undo?6500:3300);
}
export function dialog(title,content,submit,ok='Готово'){
  if(modal.open)modal.close();
  modal.innerHTML='<form><header><strong>'+esc(title)+'</strong>'+tool('cancel','X','Закрыть')+'</header>'+content+(submit?'<footer>'+b('cancel','Отмена')+'<button type="submit" class="primary">'+ok+'</button></footer>':'')+'</form>';
  modal.querySelectorAll('[data-go=cancel]').forEach(x=>x.onclick=()=>modal.close());
  modal.querySelector('form').onsubmit=e=>{
    e.preventDefault();const fields=Object.fromEntries(new FormData(e.target));
    if(submit && submit(fields)!==false)modal.close();
  };
  modal.showModal();
  modal.querySelector('input,textarea')?.focus();
}
export const confirmAction=(title,message,go,ok)=>dialog(title,'<p>'+esc(message)+'</p>',go,ok);
export const phone=!!window.MemoraAndroid;
if(phone)document.body.classList.add('mobile');
const web=phone?{addEventListener:(_,fn)=>window.__memoraReceive=data=>fn({data}),postMessage:s=>window.MemoraAndroid.postMessage(s)}:window.chrome.webview;
let id=0, calls=new Map(), queued=new Map(), saving=false, error=null, timer=0;
export const call=(op,data={})=>new Promise((resolve,reject)=>{
  const seq=++id;calls.set(seq,{resolve,reject});
  web.postMessage(JSON.stringify({id:seq,op,...data}));
});
export const read=async key=>Object.entries(await call('read',{key})).map(([k,v])=>[k,JSON.parse(v)]);
export async function loadImage(key) {
  const values=await call('read',{key:'image:'+key});
  const url=values['image:'+key];
  if(!url)throw Error('Не найден оригинал фотографии');
  const image=new window.Image();image.src=url;await image.decode();return image;
}
export const imageSave=(key,url)=>call('save',{changes:{['image:'+key]:url}});
function report(){
  const el=$('#saved'); if(el) {
    const label=error?'Ошибка записи':saving||queued.size?'Сохранение…':'Сохранено';
    if(el.textContent!==label)el.textContent=label;
    el.classList.toggle('bad',!!error);
  }
}
export function put(k,v){
  const first=!queued.size;
  queued.set(k,v);if(first)report();
  if(!timer&&!saving&&!error)timer=setTimeout(()=>flush().catch(()=>{}),120);
}
export function showError(e){notify('Ошибка. '+e.message);console.error(e)}
export function flush(){
  clearTimeout(timer);timer=0;
  if(saving)return saving.then(flush);
  if(!queued.size)return Promise.resolve();
  const batch=queued;queued=new Map();
  const changes=Object.fromEntries([...batch].map(([k,v])=>[k,v==null?null:JSON.stringify(v)]));
  saving=call('save',{changes}).then(()=>{
    const retried=!!error;
    error=null;$('#error').hidden=true;
    if(retried)window.dispatchEvent(new Event('memoraRetrySaved'));
  }).catch(e=>{
    error=e;queued=new Map([...batch,...queued]);
    $('#error').hidden=false;
    $('#error').innerHTML='Не удалось сохранить. '+esc(e.message)+' '+b('retry','Повторить');
    $('#error button').onclick=()=>flush().catch(()=>{});
    throw e;
  }).finally(()=>{saving=false;report()});
  report();return saving.then(flush);
}
export function initHost(onClose) {
  web.addEventListener('message',async ({data})=>{
    if(data.event==='close'){
      try{await onClose();await flush();web.postMessage('exit')}
      catch(e){showError(e);web.postMessage('stay')}
    } else if(data.warning)notify('Не удалось создать копию. '+data.warning);
    else if(calls.has(data.id)){
      const task=calls.get(data.id);calls.delete(data.id);
      if(data.error)task.reject(new Error(data.error));else task.resolve(data.result);
    }
  });
  window.addEventListener('unhandledrejection',e=>showError(e.reason));
  const checkpoint=()=>flush().catch(()=>{});
  window.addEventListener('blur',checkpoint);
  window.addEventListener('pagehide',checkpoint);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint()});
  window.addEventListener('keydown',e=>{
    if(e.key==='F5'||(e.ctrlKey&&e.code==='KeyR')) e.preventDefault();
  });
  setInterval(()=>call('daily').catch(showError),3600000);
}
export function ready(){web.postMessage('ready')}
