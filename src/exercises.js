import {app,modal,dialog,ic,esc,uid,call,notify,flush,clamp,showError} from './shared';
import {b} from './lake';
import {identify,automaticTask,extractionVersion,reconcileTasks} from './taskPages';
import hljs from 'highlight.js/lib/core';
import ts from 'highlight.js/lib/languages/typescript';
hljs.registerLanguage('typescript',ts);
const kinds={py:'python',ts:'typescript',js:'javascript',sql:'sql'};
const codeHtml=(lang,code)=>hljs.highlight(code,{language:kinds[lang]||'plaintext',ignoreIllegals:true}).value;
const ttl=t=>'№ '+t.number+' · Стр. '+t.page;
const clipKey=(d,t)=>'work:'+(t.clipStore||d.exerciseStore)+':clip_'+t.id;
const all=d=>Object.values(d.exercises||{}).filter(t=>!t.hidden).sort((a,b)=>a.page-b.page||a.order-b.order);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function cropImage(raw,t){
 const [x,y,w,h]=t.crop,canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(w*raw.width));canvas.height=Math.max(1,Math.round(h*raw.height));
 canvas.getContext('2d').drawImage(raw,Math.round(x*raw.width),Math.round(y*raw.height),canvas.width,canvas.height,0,0,canvas.width,canvas.height);
 return canvas.toDataURL('image/webp',.94);
}
async function clipFor(d,t){
 if(!(t.clipStore||d.exerciseStore)||!t.crop)return '';
 const k=clipKey(d,t);return (await call('read',{key:k}))[k]||'';
}
async function capture(d,tasks,api,provided){
 if(!api.raw)return;
 const list=tasks.filter(t=>t.crop&&!t.captured);
 if(!list.length)return;
 const raw=provided||await api.raw(list[0].page);
 const changes={};
 for(const t of list)changes[clipKey(d,t)]=cropImage(raw,t);
 await call('save',{changes});
 for(const t of list)t.captured=true;
}
const pendingPages=new WeakMap();
function repairPage(d,p,api,save,signal){
 let jobs=pendingPages.get(d);
 if(!jobs)pendingPages.set(d,jobs=new Map());
 if(jobs.has(p))return jobs.get(p);
 const job=(async()=>{
   const page=await api.lines(p,false);
   if(signal?.aborted)return;
   const {changed}=reconcileTasks(d,identify(page,p));
   save();
   if(changed.length&&api.raw){
     await capture(d,changed,api);
     if(!signal?.aborted)save();
   }
 })().finally(()=>jobs.delete(p));
 jobs.set(p,job);return job;
}
const outdated=t=>automaticTask(t)&&(t.extraction||0)<extractionVersion;
export async function refreshExercises(d,api,save,signal,first){
 if(!api||!d.exercises)return;
 const pages=[...new Set(all(d).filter(outdated).map(t=>t.page))];
 if(first&&pages.includes(first))pages.unshift(...pages.splice(pages.indexOf(first),1));
 for(const page of pages){
   if(signal.aborted)return;
   try{await repairPage(d,page,api,save,signal)}
   catch(e){if(!signal.aborted)console.warn('Не удалось обновить условия на стр.',page,e.message)}
   await pause(60);
 }
}
export async function showClip(host,d,t,api,save){
 try{
   if(api&&(outdated(t)||pendingPages.get(d)?.has(t.page))){
     await repairPage(d,t.page,api,save);
     if(!host.isConnected)return;
     host.textContent=t.text;
   }
   if(!t.crop)return;
   let src=t.captured?await clipFor(d,t):'';
   if(!src&&api?.raw&&host.isConnected){
     await capture(d,[{...t,captured:false}],api);t.captured=true;save();src=await clipFor(d,t);
   }
   if(!src||!host.isConnected)return;
   const img=new Image();img.alt=t.text;img.className='exClip';img.src=src;
   if(host.classList.contains('exCondition')&&t.id.startsWith('p')){
     const toggle=host.parentElement.querySelector('.showSource');
     toggle.hidden=false;img.hidden=true;
     const text=document.createElement('span');text.textContent=t.text;
     host.replaceChildren(text,img);
     toggle.onclick=()=>{
       img.hidden=!img.hidden;text.hidden=!img.hidden;
       toggle.setAttribute('aria-pressed',String(!img.hidden));
       toggle.title=img.hidden?'Показать оригинал':'Показать текст';
       toggle.setAttribute('aria-label',toggle.title);
       if(host.hidden)host.parentElement.querySelector('.exFold').click();
     };
   }else if(host.clientWidth>0&&host.clientWidth<480&&t.crop&&t.id.startsWith('p')&&t.text){
     const details=document.createElement('details'),head=document.createElement('summary');
     head.textContent='Оригинал';details.className='exZoom';details.append(head,img);host.replaceChildren(document.createTextNode(t.text),details);
   }else host.replaceChildren(img);
 }catch{ /* The extracted text remains usable without the picture. */ }
}
export function collect(d,api,save,solve,practice){
 if(!api)return notify('Книга ещё открывается');
 const n=d.at||1;
 dialog('Задания из книги','<div class="exCollect"><div class="exTop"><button type="button" class="exCurrent">Стр. '+n+'</button><button type="button" class="exWhole">Вся книга</button>'+(api.raw?'<button type="button" class="exManual">'+ic('Scan')+'Вырезать</button>':'')+'</div><div class="exList"></div><div class="exFoot"><button type="button" class="exClear"></button><button type="button" class="exAdd primary"></button></div></div>',null);
 const root=modal.querySelector('.exCollect'),$=s=>root.querySelector(s),list=$('.exList'),add=$('.exAdd'),clear=$('.exClear'),foot=$('.exFoot');
 let seq=0,rows=[],chosen=new Set(),busy=false;
 const active=id=>seq===id&&root.isConnected&&modal.open;
 const known=t=>d.exercises?.[t.id]&&!d.exercises[t.id].hidden;
 function summary(){
   const newRows=rows.filter(t=>!known(t));
   clear.textContent=!newRows.length?'':chosen.size===newRows.length?'Снять выбор':'Выбрать все';
   clear.hidden=!newRows.length;
   add.textContent=chosen.size?'В практику · '+chosen.size:'Открыть практику';
   add.disabled=!chosen.size&&!all(d).length;
 }
 function paint(){
   foot.hidden=false;summary();
   if(!rows.length){
     list.innerHTML='<p class="exEmpty">Нумерованных заданий не найдено.'+(api.raw?' Нажмите «Вырезать» и выделите условие.':'')+'</p>';return;
   }
   let group='';
   list.innerHTML=rows.map((t,i)=>{
     const head='Стр. '+t.page+' · '+t.group,show=group!==head;group=head;
     return (show?'<h4>'+esc(head)+'</h4>':'')+'<div class="exRow"><label><input type="checkbox" data-index="'+i+'" '+(known(t)?'disabled checked':chosen.has(i)?'checked':'')+'><b>№ '+esc(t.number)+'</b><span>'+esc(t.text)+'</span></label><button type="button" data-start="'+i+'">'+(t.confirmed?'Решено':known(t)?'Открыть':'Решать')+ic('ChevronRight')+'</button></div>';
   }).join('');
 }
 async function scan(whole){
   if(busy)return;
   const id=++seq;rows=[];chosen.clear();foot.hidden=true;
   $('.exCurrent').classList.toggle('on',!whole);$('.exWhole').classList.toggle('on',whole);
   const from=whole?1:n,to=whole?api.count:n;
   let failures=0;
   for(let p=from;p<=to;p++){
     if(!active(id))return;
     if(p===from||p%3===0)list.textContent='Ищу задания · '+p+' из '+api.count;
     try{
       const candidates=identify(await api.lines(p,whole),p,whole);
       if(!active(id))return;
       const {rows:found}=reconcileTasks(d,candidates);

       for(const t of all(d).filter(t=>t.page===p))if(!found.some(v=>v.id===t.id))found.push(t);
       for(const t of found){if(!known(t))chosen.add(rows.length);rows.push(known(t)?d.exercises[t.id]:t)}
     }catch{failures++}
     if(whole)await pause(12);
   }
   if(active(id)){paint();if(failures)list.insertAdjacentHTML('afterbegin','<p>Пропущено страниц с ошибками — '+failures+'</p>')}
 }
 async function store(items,then,raw){
   if(busy)return;
   busy=true;root.inert=true;
   try{
     d.exerciseStore??=uid();
     const pageItems=items.filter(t=>t.page===n);
     if(pageItems.length)await capture(d,pageItems,api,raw);
     for(const t of items){
       const old=(d.exercises??={})[t.id];
       if(old)delete old.hidden;else d.exercises[t.id]=t;
     }
     save();await flush();
     if(!root.isConnected||!modal.open)return;
     modal.close();then();
   }catch(e){notify('Не удалось сохранить задания. '+e.message)}
   finally{root.inert=false;busy=false}
 }
 list.onchange=e=>{const i=+e.target.dataset.index;if(e.target.checked)chosen.add(i);else chosen.delete(i);summary()};
 list.onclick=e=>{
   const button=e.target.closest('[data-start]');if(!button)return;
   const t=rows[+button.dataset.start];
   store([t],()=>solve(d.exercises[t.id]));
 };
 clear.onclick=()=>{
   const ids=rows.map((t,i)=>known(t)?null:i).filter(i=>i!=null);
   chosen=new Set(ids.length===chosen.size?[]:ids);paint();
 };
 add.onclick=()=>{
   if(!chosen.size){modal.close();practice();return}
   const items=[...chosen].map(i=>rows[i]);
   store(items,()=>{notify('В практике · '+items.length);practice()});
 };
 $('.exCurrent').onclick=()=>scan(false);$('.exWhole').onclick=()=>scan(true);
 if(api.raw)$('.exManual').onclick=async()=>{
   const id=++seq;foot.hidden=true;list.textContent='Открываю страницу…';
   $('.exCurrent').classList.remove('on');$('.exWhole').classList.remove('on');
   try{
     const raw=await api.raw(n);if(!active(id))return;
     list.innerHTML='<p>Обведите задание на странице</p><div class="exCrop"><i hidden></i></div>';
     const box=$('.exCrop'),marker=$('.exCrop i');box.append(raw);
     const point=e=>{const r=raw.getBoundingClientRect();return [clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1)]};
     let start,rect;
     const controls=document.createElement('div');controls.className='manualFoot';
     controls.innerHTML='<label>№ <input maxlength="12" value="'+(all(d).filter(t=>t.page===n).length+1)+'"></label><button type="button" class="primary" disabled>Сохранить и решить</button>';
     root.append(controls);const btn=controls.querySelector('button');
     box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);start=point(e);btn.disabled=true;marker.hidden=true};
     box.onpointermove=e=>{
       if(!start)return;
       const [x,y]=point(e),[a,b]=start;
       rect=[Math.min(a,x),Math.min(b,y),Math.abs(a-x),Math.abs(b-y)];
       marker.hidden=false;
       ['left','top','width','height'].forEach((key,i)=>marker.style[key]=rect[i]*100+'%');
       btn.disabled=rect[2]<.05||rect[3]<.012;
     };
     box.onlostpointercapture=()=>start=null;
     btn.onclick=()=>{
       const number=controls.querySelector('input').value.trim()||'1';
       const t={page:n,number,id:'manual'+uid(),order:1000+all(d).length,crop:rect,group:'Выделено вручную',text:'Задание № '+number};
       store([t],()=>solve(t),raw);
     };
   }catch(e){if(active(id))list.textContent='Страница недоступна. '+e.message}
 };
 root.querySelector('.exTop').addEventListener('click',()=>$('.manualFoot')?.remove(),true);
 scan(false);
}
export function practiceBooks(docs){
 const books=docs.filter(d=>!d.trash&&all(d).length);
 if(!books.length)return '<div class="zero"><h2>Задания из книг</h2><p>Откройте нужную страницу и нажмите «Задачи».</p>'+b('book','Выбрать книгу','primary')+'</div>';
 const filters=books.reduce((n,d)=>n+all(d).length,0)>5?
   '<div class="exFilters"><label>'+ic('Search')+'<input type="search" aria-label="Найти задание" placeholder="Задача, страница, книга"></label><select aria-label="Статус решения"><option value="">Все задачи</option><option value="open">К решению</option><option value="done">Решены</option></select></div><p class="exNoResults" hidden>Ничего не найдено</p>':'';
 return '<div class="exBooks">'+filters+books.map(d=>{
   const items=all(d);let group='';
   return '<section><header><strong>'+esc(d.title)+'</strong><span>Решено '+items.filter(t=>t.confirmed).length+' из '+items.length+'</span></header>'+
   items.map(t=>{
     const tag='Стр. '+t.page+' · '+t.group,show=tag!==group;group=tag;
     const ref=d.id+':'+t.id;
     return (show?'<h4>'+esc(tag)+'</h4>':'')+'<details class="exRecord" data-ref="'+esc(ref)+'"><summary><b class="'+(t.confirmed?'done':'')+'">'+esc(t.number)+'</b><span>'+esc(t.text)+'</span>'+(t.confirmed?ic('Check'):'')+ic('ChevronDown')+'</summary><div class="exBody"></div></details>';
   }).join('')+'</section>';
 }).join('')+'</div>';
}
export function bindBooks(docs,save){
 const root=app.querySelector('.exBooks'),filter=root?.querySelector('.exFilters');
 if(filter){
   const input=filter.querySelector('input'),status=filter.querySelector('select');
   const books=Array.from(root.querySelectorAll('section'),node=>{
     const title=node.querySelector('strong').textContent;
     let group;
     const groups=[];
     for(const el of node.children){
       if(el.tagName==='H4'){group={head:el,rows:[]};groups.push(group)}
       if(!el.matches('.exRecord'))continue;
       const name=(title+' '+group.head.textContent+' №'+el.querySelector('b').textContent+' '+el.querySelector('summary span').textContent).toLowerCase().replaceAll('ё','е');
       group.rows.push({el,name,done:el.querySelector('b').classList.contains('done')});
     }
     return {node,groups};
   });
   const search=()=>{
     const terms=input.value.toLowerCase().replaceAll('ё','е').trim().split(/\s+/);
     let any=false;
     for(const {node,groups} of books){
       let visible=false;
       for(const {head,rows} of groups){
         let found=false;
         for(const {el,name,done} of rows){
           const show=(!status.value||done===(status.value==='done'))&&terms.every(w=>name.includes(w));
           el.hidden=!show;found||=show;
         }
         head.hidden=!found;visible||=found;
       }
       node.hidden=!visible;any||=visible;
     }
     root.querySelector('.exNoResults').hidden=any;
   };
   input.oninput=search;status.onchange=search;
 }
 for(const el of app.querySelectorAll('.exRecord')){
   el.ontoggle=()=>{
     if(!el.open||el.querySelector('.exBody').childElementCount)return;
     const ref=el.dataset.ref,[id,key]=ref.split(':'),d=docs.find(doc=>doc.id===id),t=d.exercises[key];
     const body=el.querySelector('.exBody');
     body.innerHTML='<div class="exOriginal">'+esc(t.text)+'</div>'+(t.confirmed?'<h4>Моё решение · '+esc(kinds[t.confirmed.lang])+'</h4><pre><code>'+codeHtml(t.confirmed.lang,t.confirmed.source)+'</code></pre>'+(t.confirmed.output?'<div class="exOutput"><b>'+ic('Terminal')+'Консоль</b><samp>'+esc(t.confirmed.output)+'</samp></div>':''):'')+
     '<div class="exButtons">'+b('solveBook:'+ref,ic('CodeXml')+(t.confirmed?'Открыть код':'Решить'),'primary')+b('sourceBook:'+ref,'Стр. '+t.page,'outline')+b('hideBookTask:'+ref,ic('Trash2'),'','Убрать из практики')+'</div>';
     if(t.captured)showClip(body.querySelector('.exOriginal'),d,t);
   };
 }
}
export function exercisePanel(d,t,api,save,host,choose){
 const items=all(d),idx=items.indexOf(t);
 host.innerHTML='<div class="exStrip"><button class="exChoose" type="button">'+ic('ListChecks')+esc(ttl(t))+ic('ChevronDown')+'</button><span></span><button type="button" hidden class="showSource" title="Показать оригинал" aria-label="Показать оригинал" aria-pressed="false">'+ic('Scan')+'</button><button type="button" class="exFold" aria-expanded="true" aria-label="Свернуть условие" title="Свернуть условие">'+ic('ChevronUp')+'</button><button type="button" class="exPrev" aria-label="Предыдущая задача">'+ic('ChevronLeft')+'</button><button type="button" class="exNext" aria-label="Следующая задача">'+ic('ChevronRight')+'</button><button type="button" class="exExit" aria-label="Вернуться к коду страницы">'+ic('X')+'</button></div><div class="exCondition">'+esc(t.text)+'</div>';
 const prev=host.querySelector('.exPrev'),next=host.querySelector('.exNext');
 host.classList.remove('onlyStrip');
 const fold=host.querySelector('.exFold'),condition=host.querySelector('.exCondition');
 fold.onclick=()=>{
   condition.hidden=!condition.hidden;
   host.classList.toggle('onlyStrip',condition.hidden);
   fold.setAttribute('aria-expanded',String(!condition.hidden));
   fold.title=condition.hidden?'Развернуть условие':'Свернуть условие';fold.setAttribute('aria-label',fold.title);
   fold.innerHTML=ic(condition.hidden?'ChevronDown':'ChevronUp');
 };
 prev.hidden=next.hidden=items.length<2;
 prev.disabled=idx<=0;next.disabled=idx>=items.length-1;
 prev.onclick=()=>choose(items[idx-1]);next.onclick=()=>choose(items[idx+1]);host.querySelector('.exExit').onclick=()=>choose(null);
 host.querySelector('.exChoose').onclick=()=>{
   dialog('Задания этой книги','<div class="pickExercise">'+items.map((v,i)=>'<button type="button" data-at="'+i+'" class="'+(v===t?'current':'')+'"><b>'+esc(ttl(v))+'</b><span>'+esc(v.text)+'</span>'+(v.confirmed?ic('Check'):'')+'</button>').join('')+'</div>',null);
   modal.querySelector('.pickExercise').onclick=e=>{const b=e.target.closest('button');if(b){modal.close();choose(items[+b.dataset.at])}};
 };
 showClip(host.querySelector('.exCondition'),d,t,api,save);
}

export function codePicture({lang,source,number,page,output}){
 const wrap=document.createElement('div');
 if(source.length>18000||source.split('\n').length>180)throw Error('Для доски выделите фрагмент кода до 180 строк.');
 wrap.innerHTML=codeHtml(lang,source.replaceAll('\t','    '));
 const lines=[[]],colors={keyword:'#cfb2ff',number:'#ffc190',built_in:'#79ceff',string:'#a2e8c1',title:'#8accff',comment:'#92a6c2',literal:'#fbc09a',attr:'#a1d5ff',function:'#86cdff',operator:'#84cfff'};
 let col=0;
 function add(node,color){
   if(node.nodeType!==3){
     const shade=colors[node.classList[0]?.replace('hljs-','')]||color;
     for(const child of node.childNodes)add(child,shade);
   }else for(const c of node.data){
     if(c==='\n'){col=0;lines.push([]);continue}
     if(col>=94){col=0;lines.push([])}
     lines.at(-1).push([c,color]);col++;
   }
 }
 add(wrap,'#e2edff');
 if(lines.length>190)throw Error('Выделите фрагмент покороче.');
 const results=output?output.replaceAll('\t','    ').split(/\r?\n/).flatMap(s=>s.match(/.{1,94}/gu)||['']):[];
 if(results.length>12)results.splice(11,results.length-11,'…  Ещё строк — '+(results.length-11));
 const w=Math.max(290,Math.max(...lines.map(a=>a.length),...results.map(s=>[...s].length))*10+46);
 const separator=67+lines.length*25,h=separator+(results.length?43+results.length*24:0);
 const c=document.createElement('canvas'),g=c.getContext('2d');
 c.width=w*2;c.height=h*2;g.scale(2,2);
 g.fillStyle='#142238';g.beginPath();g.roundRect(0,0,w,h,13);g.fill();
 g.fillStyle='#293e58';g.fillRect(0,39,w,1);
 g.font='bold 14px Segoe UI, sans-serif';g.fillStyle='#80cdff';g.fillText((number?'№ '+number+'    ·    ':'')+kinds[lang].toUpperCase(),18,25);
 if(page){g.textAlign='right';g.fillStyle='#a8bed9';g.fillText('стр. '+page,w-16,25);g.textAlign='left'}
 g.font='17px Consolas, monospace';
 lines.forEach((row,i)=>row.forEach(([ch,color],j)=>{g.fillStyle=color;g.fillText(ch,20+j*10,66+i*25)}));
 if(results.length){
   g.fillStyle='#324b69';g.fillRect(1,separator-5,w-2,1);
   g.font='600 13px Segoe UI, sans-serif';g.fillStyle='#8dbde5';g.fillText('>_  Консоль',20,separator+19);
   g.font='16px Consolas, monospace';g.fillStyle='#90ebd2';
   results.forEach((s,i)=>g.fillText(s,20,separator+45+i*24,w-40));
 }
 return {data:c.toDataURL(),width:w,height:h};
}
