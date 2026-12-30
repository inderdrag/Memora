import {exercisePanel} from './exercises';
import {app,ic,notify,flush,phone,clamp,showError} from './shared';
import {basicSetup} from 'codemirror';
import {EditorView,placeholder,keymap} from '@codemirror/view';
import {EditorState,Prec} from '@codemirror/state';
import {indentUnit} from '@codemirror/language';
import {python} from '@codemirror/lang-python';
import {javascript} from '@codemirror/lang-javascript';
import {sql,SQLite} from '@codemirror/lang-sql';
import {startCompletion} from '@codemirror/autocomplete';
import {setDiagnostics} from '@codemirror/lint';
import {helpers} from './codeHints';
import {libraries,dependencies,names,exportsFor} from './codeLibraries';

const languages={
 py:['Python 3.12',()=>python(),'from math import hypot\n\na = float(input("Первый катет: "))\nb = float(input("Второй катет: "))\nprint("Гипотенуза:", hypot(a, b))\n'],
 js:['JavaScript',()=>javascript(),'const n = Number(prompt("Введите число: "));\nconsole.log("Квадрат:", n ** 2);\n'],
 ts:['TypeScript',()=>javascript({typescript:true}),'function square(n: number): number {\n  return n ** 2;\n}\n\nconsole.log(square(12));\n'],
 sql:['SQL · SQLite',()=>sql({dialect:SQLite}),"CREATE TABLE scores (name TEXT, points INTEGER);\nINSERT INTO scores VALUES ('Аня', 8), ('Марк', 10);\n\nSELECT * FROM scores ORDER BY points DESC;"]
};
const btn=(a,icon,title,text='')=>'<button type="button" class="'+a+'" title="'+title+'" aria-label="'+title+'">'+ic(icon)+(text?'<span>'+text+'</span>':'')+'</button>';
const explain=s=>{
 for(const [re,t] of [
   [/ModuleNotFoundError|Модуль не добавлен/,'Проверьте имя модуля и подключите его через «Библиотеки».'],
   [/ZeroDivisionError/,'Знаменатель равен нулю. Проверьте его перед делением.'],
   [/IndentationError|TabError/,'Проверьте отступы внутри блока. В Python обычно используют 4 пробела.'],
   [/SyntaxError|Unexpected token/,'Проверьте скобки, кавычки и знаки в конце строки.'],
   [/NameError|ReferenceError/,'Имя не определено. Проверьте написание и порядок объявления переменных.'],
   [/IndexError/,'Такого индекса нет. Первый элемент имеет индекс 0.'],
   [/ValueError/,'Проверьте, подходит ли значение для этой операции.'],
   [/TypeError/,'Проверьте типы данных и аргументы функции.'],
   [/no such table/,'Создайте таблицу в этом же решении. При запуске база создаётся заново.'],
   [/no such column/,'Проверьте имя столбца.'],
   [/out of memory|memory access out of bounds/i,'Программа использовала слишком много памяти.']
 ])if(re.test(s))return t;
 return '';
};
export function codeLab({d,desk,save,close,reader,pinCode}){
 const grip=document.createElement('div'),root=document.createElement('section');
 grip.id='codeGrip';grip.tabIndex=0;grip.role='separator';grip.setAttribute('aria-label','Размер редактора');
 root.id='codeLab';root.setAttribute('aria-label','Код');
 root.innerHTML='<header><div class="langSelect">'+ic('CodeXml')+'<select aria-label="Язык программирования">'+Object.entries(languages).map(([v,l])=>'<option value="'+v+'">'+l[0]+'</option>').join('')+'</select>'+ic('ChevronDown')+'</div>'+
 btn('modules','FolderPlus','Библиотеки','Библиотеки')+'<span class="codeSpace"></span>'+btn('startCode','Play','Запустить · Ctrl+Enter','Запустить')+btn('zoomCode','Maximize','На весь экран')+btn('closeCode','X','Закрыть редактор')+'</header>'+
 '<section class="exActive" hidden></section><div class="codeTabs"><strong></strong>'+btn('nextFile','Plus','Новое решение')+'<select aria-label="Решение"></select><span class="codeSpace"></span><small class="where"></small>'+btn('sampleCode','FileText','Вставить пример','Пример')+btn('pinCode','ImagePlus','Перенести код на доску','На доску')+btn('approveCode','Check','Подтвердить решение','Подтвердить')+btn('hintCode','ListChecks','Подсказки · Ctrl+Пробел')+'</div>'+
 '<div class="editorSlot"></div><div class="consoleGrip" role="separator" tabindex="0" aria-orientation="horizontal" aria-valuemin="17" aria-valuemax="60" aria-label="Высота консоли"></div>'+
 '<div class="codeConsole"><header>'+ic('Terminal')+'<b>Консоль</b><span class="codeSpace"></span><span class="runState" role="status"></span>'+btn('replayCode','RotateCcw','Запустить с предыдущим вводом','Повторить ввод')+btn('clearCode','Trash2','Очистить консоль')+btn('toggleConsole','ChevronDown','Свернуть консоль')+'</header><div class="log" role="log" aria-live="polite"></div>'+
 '<form class="stdin" hidden><span>›</span><input aria-label="Ввод для программы" placeholder="Введите значение" autocomplete="off" autocapitalize="off" spellcheck="false">'+btn('eof','Square','Завершить ввод','EOF')+'<button type="submit" class="sendLine" aria-label="Отправить">'+ic('ArrowUp')+'</button></form></div>'+
 '<footer><span class="pos"></span><span class="codeSpace"></span><span class="codeShortcut">Ctrl + Пробел · Подсказки</span><span class="codeSave" aria-live="polite"></span></footer>';
 desk.append(grip,root);
 const $=s=>root.querySelector(s),langSelect=$('.langSelect select'),fileSelect=$('.codeTabs select'),out=$('.log'),status=$('.runState'),form=$('.stdin'),field=form.querySelector('input'),start=$('.startCode'),zoom=$('.zoomCode');
 let task=null;
 const display=()=>app.dataset.layout==='read'&&d.bookId;
 const page=()=>task?'t'+task.id:display()?'p'+(d.at||1):'s'+d.pages[d.active];
 let lang=Object.hasOwn(languages,d.codeLang)?d.codeLang:'py',location='',slot=1,view,session=null,disposed=false,savedTimer,saveSeq=0;
 const saved=$('.codeSave'),fold=$('.toggleConsole'),split=$('.consoleGrip');
 function saveLabel(text,problem=false){
   if(saved.textContent!==text)saved.textContent=text;
   saved.classList.toggle('failed',problem);
 }
 const retried=()=>{if(saved.classList.contains('failed'))saveLabel('Сохранено')};
 window.addEventListener('memoraRetrySaved',retried);
 function folded(value){
   root.classList.toggle('folded',value);
   fold.setAttribute('aria-expanded',String(!value));
   fold.title=value?'Развернуть консоль':'Свернуть консоль';
   fold.setAttribute('aria-label',fold.title);
 }
 folded(false);
 const docs=()=>d.programs??={};
 const key=()=>location+'_'+lang+'_'+slot;
 const pool=new Map(),runs=new Map(),inputs=new Map(),again=$('.replayCode');
 const keep=(store,k,v)=>{store.delete(k);store.set(k,v);if(store.size>16)store.delete(store.keys().next().value)};
 const matching=source=>{
   const previous=runs.get(key());
   if(previous?.source===source)return previous.output;
   const confirmed=task?.confirmed;
   return confirmed?.lang===lang&&confirmed.slot===slot&&source===confirmed.source?confirmed.output:undefined;
 };
 function replayLabel(){
   again.hidden=!!session||!inputs.get(key())?.length;
 }
 function outputStatus(){
   if(!task)return;
   const source=view.state.doc.toString(),confirmed=task.confirmed,approve=$('.approveCode');
   const same=confirmed?.lang===lang&&(confirmed.slot||1)===slot&&confirmed.source===source&&confirmed.output===matching(source);
   const broken=runs.get(key())?.failed===true&&runs.get(key()).source===source;
   approve.disabled=!!same||!source.trim()||!!session||broken;
   const label=same?'Подтверждено':confirmed?'Обновить':'Подтвердить';
   approve.querySelector('span').textContent=label;
   approve.title=broken?'Исправьте ошибку и запустите программу':same?'Решение сохранено в практике':label+' решение';
   approve.setAttribute('aria-label',approve.title);
 }
 function changed(){
   if(session)finish('Код изменён');
   if(out.textContent&&!session){status.className='runState';status.textContent='Прошлый запуск'}
 }
 function record(){
   const version=++saveSeq;
   d.updated=Date.now();save();saveLabel('Сохранение…');
   clearTimeout(savedTimer);savedTimer=setTimeout(async()=>{
     try{await flush();if(!disposed&&version===saveSeq)saveLabel('Сохранено')}
     catch{if(!disposed&&version===saveSeq)saveLabel('Ошибка записи',true)}
   },350);
 }
 function controls(){
   langSelect.value=lang;
   $('.langSelect').dataset.lang=lang;
   $('.modules').hidden=lang==='sql';
   $('.codeTabs strong').textContent=(slot===1?'main':'task'+slot)+'.'+lang;
   const n=d.codeSlots?.[location+'_'+lang]?.count||1;
   fileSelect.replaceChildren(...Array.from({length:n},(_,i)=>new Option('Решение '+(i+1),i+1)));
   fileSelect.value=String(slot);fileSelect.hidden=n<2;
   $('.where').textContent=display()?'Стр. '+(d.at||1):'Лист '+(d.active+1);
   if(!saved.classList.contains('failed'))saveLabel('');
 }
 function cursor(){
   const at=view.state.selection.main.head,line=view.state.doc.lineAt(at);
   $('.pos').textContent='Строка '+line.number+'  ·  Столбец '+(1+at-line.from);
   $('.sampleCode').hidden=view.state.doc.length>0||!!task;
   $('.pinCode').hidden=!view.state.doc.length;
   $('.where').hidden=!!task;
   const approve=$('.approveCode');approve.hidden=!task;
   outputStatus();
 }
 function state(){
   return EditorState.create({doc:docs()[key()]||'',extensions:[
     basicSetup,languages[lang][1](),indentUnit.of(lang==='py'?'    ':'  '),
     EditorState.tabSize.of(lang==='py'?4:2),placeholder('Начните писать код…'),
     helpers(lang,obj=>obj?exportsFor(d,lang==='py',obj):names(d,lang==='py'),toggle),
     Prec.highest(keymap.of([{key:'Mod-s',run(){flush().then(()=>notify('Сохранено')).catch(showError);return true}}])),
     EditorView.updateListener.of(u=>{
       if(u.docChanged){changed();docs()[key()]=u.state.doc.toString();record()}
       if(u.selectionSet||u.docChanged)cursor();
     })
   ]});
 }
 function load(next=page(),language=lang,index){
   if(view){
     pool.set(key(),view.state);if(pool.size>10)pool.delete(pool.keys().next().value);
     finish();clear();
   }
   location=next;lang=language;
   slot=index||d.codeSlots?.[location+'_'+lang]?.active||1;
   controls();
   const s=pool.get(key())||state();
   if(view)view.setState(s);
   else view=new EditorView({state:s,parent:$('.editorSlot')});
   cursor();replayLabel();
   const prior=matching(view.state.doc.toString());
   if(prior){log(prior);status.textContent='Последний запуск';status.className='runState ok'}
 }
 function runLabel(running){
   replayLabel();outputStatus();
   const t=running?'Стоп':'Запустить';
   start.innerHTML=ic(running?'Square':'Play')+'<span>'+t+'</span>';start.title=t+' · Ctrl+Enter';
   start.setAttribute('aria-label',start.title);start.classList.toggle('running',running);
 }
 function log(s,cls=''){
   if(!s)return;
   const node=document.createElement('span');node.textContent=s;node.className=cls;
   out.append(node);out.scrollTop=out.scrollHeight;
 }
 function clear(){out.replaceChildren();if(!session){status.textContent='';status.className='runState'}}
 function finish(label='',cls=''){
   if(session){session.worker?.terminate();clearTimeout(session.timeout);session=null}
   form.hidden=true;field.value='';runLabel(false);
   status.textContent=label;status.className='runState '+cls;
 }
 function failure(s){
   if(session)keep(runs,key(),{source:session.source,lang,failed:true});
   finish('Ошибка','failed');
   const msg=explain(s);
   if(out.textContent&&!out.textContent.endsWith('\n'))log('\n');
   if(msg)log(msg+'\n','problem');
   log(s.replaceAll('"<string>"','"main.py"'),'trace');
   const m=/File "<string>", line (\d+)|main\.(?:js|ts):(\d+)|\((\d+):\d+\)/.exec(s);
   const n=Number(m?.[1]||m?.[2]||m?.[3]);
   if(n>=1&&n<=view.state.doc.lines){
     status.textContent='Ошибка · строка '+n;
     const line=view.state.doc.line(n);
     view.dispatch(setDiagnostics(view.state,[{from:line.from,to:line.to,severity:'error',message:msg||s.slice(-240)}]));
     view.dispatch({selection:{anchor:line.from},scrollIntoView:true});
   }
   out.scrollTop=0;
 }
 function arm(job,ms){
   clearTimeout(job.timeout);
   job.timeout=setTimeout(()=>{if(job===session)failure('Лимит времени. Проверьте условие выхода из цикла.')},ms);
 }
 async function toggle(replay){
   if(session){finish('Остановлено');return}
   folded(false);clear();
   const source=view.state.doc.toString();
   if(!source.trim()){view.focus();log('Напишите код или вставьте пример.');return}
   if(source.length>200000){failure('Для запуска оставьте до 200 000 символов.');return}
   view.dispatch(setDiagnostics(view.state,[]));
   const job=session={source,typed:[],replay:Array.isArray(replay)?replay.slice():[]};
   keep(runs,key(),{source,lang});runLabel(true);status.textContent='Запуск…';arm(job,25000);
   try{
     const files=await dependencies(d,lang);
     if(job!==session)return;
     const w=job.worker=new Worker('codeRunner.js');
     w.onerror=e=>{if(session===job)failure(e.message||'Не удалось запустить среду')};
     w.onmessage=({data:{kind,text}})=>{
       if(session!==job)return;
       if(kind==='ask'){
         clearTimeout(job.timeout);folded(false);status.textContent='Ожидает ввод';form.hidden=false;
         if(job.replay.length)submit(job.replay.shift());else field.focus();
       }else if(kind==='out')log(text);
       else if(kind==='replace')out.replaceChildren();
       else if(kind==='done'){
         const full=out.textContent.trimEnd(),output=full.length>6000?full.slice(0,5999)+'…':full;
         keep(runs,key(),{source:job.source,lang,output:output||undefined});
         if(!job.typed?.length)inputs.delete(key());
         finish('Готово','ok');
         if(!full)log('Программа завершилась без вывода.'+(lang==='py'?' Используйте print(), чтобы увидеть результат.':''));
       }
       else if(kind==='error')failure(text);
     };
     w.postMessage({lang,source,files});status.textContent='Выполняется';arm(job,15000);
   }catch(e){if(session===job)failure(e.message)}
 }
 function submit(line){
   if(!session||form.hidden)return;
   form.hidden=true;field.value='';
   if(line!==null)log(line+'\n','echo');
   if(session.typed){
     if(session.typed.length>=100||session.typed.join('\n').length+(line?.length||0)>10000){
       session.typed=null;inputs.delete(key());
     }else{
       session.typed.push(line);
       keep(inputs,key(),session.typed.slice());
     }
   }
   status.textContent='Выполняется';session.worker.postMessage({line});arm(session,15000);
 }
 form.onsubmit=e=>{e.preventDefault();submit(field.value)};
 $('.eof').onclick=()=>submit(null);
 start.onclick=()=>toggle();
 again.onclick=()=>toggle(inputs.get(key()));
 $('.clearCode').onclick=clear;
 fold.onclick=()=>{if(form.hidden)folded(!root.classList.contains('folded'));else field.focus()};
 $('.closeCode').onclick=close;
 zoom.onclick=()=>{
   const large=app.classList.toggle('fullCode');
   zoom.innerHTML=ic(large?'Minimize':'Maximize');zoom.title=large?'Вернуться к заданию':'На весь экран';zoom.setAttribute('aria-label',zoom.title);
   view.requestMeasure();
 };
 $('.hintCode').onclick=()=>{view.focus();startCompletion(view)};
 $('.sampleCode').onclick=()=>{
   if(!view.state.doc.length)view.dispatch({changes:{from:0,insert:languages[lang][2]}});
   view.focus();
 };
 $('.modules').onclick=()=>libraries(d,lang,save,s=>{
   if(disposed||view.state.doc.toString().split('\n').includes(s))return;
   view.dispatch({changes:{from:0,insert:s+'\n'}});view.focus();
 });
 langSelect.onchange=()=>{load(page(),langSelect.value);d.codeLang=lang;save()};
 function switchFile(i){
   const info=(d.codeSlots??={})[location+'_'+lang]??={count:1};
   info.active=i;info.count=Math.max(i,info.count);save();load(page(),lang,i);
 }
 fileSelect.onchange=()=>switchFile(+fileSelect.value);
 $('.nextFile').onclick=()=>{
   if(!view.state.doc.length){view.focus();return}
   if(fileSelect.length>=40){notify('На одной странице можно сохранить до 40 решений для каждого языка');return}
   switchFile(fileSelect.length+1);view.focus();
 };
 root.onkeydown=e=>{
   if(e.key==='Escape'&&app.classList.contains('fullCode'))zoom.click();
   e.stopPropagation();
 };
 for(const name of ['paste','drop','dragover'])root.addEventListener(name,e=>{e.stopPropagation();if(name!=='paste')e.preventDefault()});
 function resize(){
   const stack=desk.clientWidth<790;
   desk.classList.toggle('stackCode',stack);
   const dim=stack?desk.clientHeight:desk.clientWidth;
   const min=stack?Math.min(42,13000/dim):Math.min(44,31500/dim);
   const pct=clamp((stack?d.labHeight:d.labWidth)||(stack?35:49),min,98-min);
   desk.style.setProperty('--sourceSize',pct+'%');
   grip.setAttribute('aria-orientation',stack?'horizontal':'vertical');
   grip.setAttribute('aria-valuenow',Math.round(pct));grip.setAttribute('aria-valuemin',Math.floor(min));grip.setAttribute('aria-valuemax',Math.ceil(98-min));
 }
 const heightKey=phone?'phoneConsole':'desktopConsole';
 function logHeight(value){
   const pct=Math.round(clamp(value,17,60));
   root.style.setProperty('--logHeight',pct+'%');
   split.setAttribute('aria-valuenow',pct);
   split.setAttribute('aria-valuetext',pct+' % окна кода');
 }
 logHeight(d[heightKey]||26);
 const rememberHeight=()=>{d[heightKey]=+split.getAttribute('aria-valuenow');save()};
 split.ondblclick=()=>{folded(false);logHeight(26);rememberHeight()};
 split.onkeydown=e=>{
   if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
   e.preventDefault();folded(false);
   logHeight(e.key==='Home'?17:e.key==='End'?60:+split.getAttribute('aria-valuenow')+(e.key==='ArrowUp'?4:-4));rememberHeight();
 };
 const ro=new ResizeObserver(resize);ro.observe(desk);
 function adjust(p){
   d[desk.classList.contains('stackCode')?'labHeight':'labWidth']=clamp(p,14,84);resize();
 }
 grip.ondblclick=()=>{adjust(49);save()};
 grip.onkeydown=e=>{
   const step={ArrowLeft:-3,ArrowUp:-3,ArrowRight:3,ArrowDown:3}[e.key];
   if(step){e.stopPropagation();e.preventDefault();adjust(+grip.getAttribute('aria-valuenow')+step);save()}
 };
 for(const bar of [grip,$('.consoleGrip')]){
   let frame=0,position;
   const drag=()=>{
     frame=0;if(disposed)return;
     const e=position;
     if(bar===grip){
       const r=desk.getBoundingClientRect();
       adjust(100*(desk.classList.contains('stackCode')?(e.clientY-r.top-7)/r.height:(e.clientX-r.left-7)/r.width));
     }else{
       folded(false);
       logHeight((root.getBoundingClientRect().bottom-e.clientY-28)/Math.max(1,root.clientHeight)*100);
     }
   };
   bar.onpointerdown=e=>{bar.setPointerCapture(e.pointerId);e.preventDefault()};
   bar.onpointermove=e=>{
     if(!bar.hasPointerCapture(e.pointerId))return;
     position=e;if(!frame)frame=requestAnimationFrame(drag);
   };
   bar.onlostpointercapture=()=>{
     if(frame){cancelAnimationFrame(frame);drag()}
     if(bar===split)rememberHeight();else save();
   };
 }
 function choose(t){
   task=t;
   const host=$('.exActive');
   host.hidden=!t;host.replaceChildren();
   if(t){
     if(t.page!==d.at)reader()?.go(t.page);
     const api=reader();
     exercisePanel(d,t,api,save,host,choose);
     load(page(),t.confirmed?.lang||lang,t.confirmed?.slot);
   }else load();
 }
 $('.pinCode').onclick=()=>{
   const range=view.state.selection.main;
   const source=range.empty?view.state.doc.toString():view.state.sliceDoc(range.from,range.to);
   if(source.trim()){
     const output=source===view.state.doc.toString()?matching(source):undefined;
     if(session)return notify('Дождитесь завершения программы или нажмите «Стоп».');
     pinCode({lang,source,output,number:task?.number,page:d.bookId?d.at:null});
   }
 };
 $('.approveCode').onclick=async()=>{
   const source=view.state.doc.toString();
   if(!task||!source.trim())return notify('Сначала напишите решение');
   task.confirmed={source,lang,slot,output:matching(source),time:Date.now()};
   save();cursor();
   try{await flush();notify('Решение сохранено · Практика → Из книг')}catch(e){showError(e)}
 };
 const refresh=()=>{
   if(disposed)return;
   if(task&&(!display()||d.at!==task.page))return choose(null);
   if(location!==page())load();
 };
 desk.addEventListener('codepage',refresh);
 resize();load();if(!phone)view.focus();
 return {refresh,choose,dispose(){
   disposed=true;window.removeEventListener('memoraRetrySaved',retried);finish();clearTimeout(savedTimer);ro.disconnect();desk.removeEventListener('codepage',refresh);
   view.destroy();grip.remove();root.remove();desk.classList.remove('stackCode');app.classList.remove('fullCode');
 }};
}
