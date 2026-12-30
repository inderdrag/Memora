import {esc,ic} from './shared';
const pause=()=>new Promise(ok=>setTimeout(ok,0));
async function thumbnail(pdf,num){
 const pg=await pdf.getPage(num);
 try{
   const unit=pg.getViewport({scale:1}),view=pg.getViewport({scale:560/Math.max(unit.width,unit.height)});
   const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(view.width));c.height=Math.max(1,Math.ceil(view.height));
   await pg.render({canvasContext:c.getContext('2d'),viewport:view}).promise;
   const bitmap=await createImageBitmap(c);c.width=c.height=1;
   return bitmap;
 }finally{pg.cleanup()}
}
export async function inspectPages({items,pdf},progress,signal){
 const count=items?.length||pdf.numPages,results=[];
 const worker=new Worker(new URL('./auditWorker.js',location.href));
 let rejectActive;
 const cancel=()=>{worker.terminate();rejectActive?.(new DOMException('Отмена','AbortError'))};
 signal.addEventListener('abort',cancel,{once:true});
 try{
   for(let i=0;i<count;i++){
     signal.throwIfAborted();
     progress('Проверяю страницы · '+(i+1)+' из '+count);
     const item=items?.[i],num=i+1,label=item?.name||'Страница '+num;
     let verdict;
     if(item?.problem){results.push({label,num,item,bad:true,skip:true,reason:item.problem});continue}
     try{
       const input=item?{blob:await item.open(),num}:{bitmap:await thumbnail(pdf,num),num};
       signal.throwIfAborted();
       verdict=await new Promise((ok,no)=>{
         rejectActive=no;
         worker.onmessage=e=>ok(e.data);
         worker.onerror=()=>no(Error('Не запустилась проверка качества. Попробуйте открыть файл снова.'));
         worker.postMessage(input,input.bitmap?[input.bitmap]:[]);
       });
     }catch(e){
       signal.throwIfAborted();
       if(e.message?.includes('проверка качества'))throw e;
       verdict={bad:true,skip:true};
     }
     if(verdict.bad)verdict.reason='Не удалось прочитать страницу. Проверьте файл';
     if(verdict.dup)verdict.reason='Точная копия · '+results[verdict.dup-1].label;
     if(item&&verdict.digest)item.checkedHash=verdict.digest;
     const row={...verdict,label,num,item};
     results.push(row);
     if(i%4===0)await pause();
   }
   if(!results.some(o=>!o.skip))throw Error('Нет читаемых страниц. '+results.slice(0,4).map(o=>o.label+' — '+o.reason).join('. '));
   return results;
 }finally{worker.terminate();signal.removeEventListener('abort',cancel)}
}
export function reportOf(rows){
 return rows?.filter(o=>o.reason).map(({label,num,reason,skip})=>({label,num,reason,skip:!!skip}));
}
export function reportHtml(rows){
 return '<div class="pageReport">'+rows.map(o=>'<div><strong>'+esc(o.label)+'</strong><span>'+(o.skip?'Пропущена':'Добавлена')+' · '+esc(o.reason)+'</span></div>').join('')+'</div>';
}
export function bindInspection(root,draft,sync,signal){
 const rows=draft.audit,checks=rows.filter(o=>o.reason);
 let pos=0,urls=[];
 const release=()=>{urls.forEach(s=>URL.revokeObjectURL(s));urls=[]};
 signal.addEventListener('abort',release,{once:true});
 if(!checks.length){root.innerHTML='<span class="auditGood">'+ic('Check')+'Проверено страниц · '+rows.length+'</span>';return}
 root.innerHTML='<details class="auditIssues" open><summary></summary><div class="auditList"></div></details>';
 const list=root.querySelector('.auditList'),summary=root.querySelector('summary');
 function tally(){
   const kept=rows.filter(o=>!o.skip);
   summary.textContent='Проверить · '+checks.length+'   /   Пропущено · '+(rows.length-kept.length);
   for(const node of list.querySelectorAll('input')){
     node.disabled=!!rows[+node.dataset.index].bad||node.checked&&kept.length===1;
     node.closest('label').classList.toggle('skipped',!node.checked);
     node.nextElementSibling.textContent=node.checked?'В книге':'Пропуск';
   }
 }
 function paint(){
   release();
   list.innerHTML=checks.slice(pos,pos+5).map(o=>{
     const src=o.preview?URL.createObjectURL(o.preview):null;
     if(src)urls.push(src);
     return '<label>'+(src?'<img alt="" src="'+src+'">':ic(o.bad?'Info':'Files'))+'<span><b>'+esc(o.label)+'</b><small>'+esc(o.reason)+'</small></span><span class="auditChoice"><input type="checkbox" aria-label="Добавить '+esc(o.label)+'" data-index="'+(o.num-1)+'" '+(o.skip?'':'checked')+'><small></small></span></label>';
   }).join('')+(checks.length>5?'<div class="auditNav"><button type="button" '+(pos===0?'disabled':'')+' aria-label="Назад">'+ic('ChevronLeft')+'</button><span>'+(pos+1)+'–'+Math.min(pos+5,checks.length)+' из '+checks.length+'</span><button type="button" '+(pos+5>=checks.length?'disabled':'')+' aria-label="Дальше">'+ic('ChevronRight')+'</button></div>':'');
   const [prev,next]=list.querySelectorAll('button');
   if(prev){prev.onclick=()=>{pos-=5;paint()};next.onclick=()=>{pos+=5;paint()}}
   tally();
 }
 list.onchange=e=>{
   const row=rows[+e.target.dataset.index];if(!row||row.bad)return;
   row.skip=!e.target.checked;
   if(rows.every(o=>o.skip)){row.skip=false;e.target.checked=true;return}
   tally();sync();
 };
 paint();
}
