import {lakeArt,frameLake} from './lake';
import {app,modal,ic,call,phone} from './shared';
const groups={
 code:['Программирование','FilePenLine','#7457b5'],read:['Чтение','BookOpen','#2469db'],write:['Тетради','NotebookPen','#148479'],
 cards:['Карточки','Layers','#8860cd'],notes:['Конспекты','NotebookText','#b86a21'],
 tasks:['Задачи','ListChecks','#c15473'],lesson:['Уроки','Video','#3d7899']
};
const gap={code:60000,read:150000,notes:120000,write:45000,tasks:90000,cards:75000,lesson:120000};
let state,save,enabled=true,context=null,last=null,span=null,dirty=false,delay,bound=false;
function commit(){
 clearTimeout(delay);delay=null;
 if(dirty){dirty=false;save()}
}
let editorTimer=0,epoch=0;
function endEditor(){
 epoch++;clearTimeout(editorTimer);editorTimer=0;
}
export function stopActivity(){
 endEditor();last=null;span=null;commit();
}
function watchEditor(){
 if(phone||state?.settings?.editorTime===false||!context||!app.classList.contains('workspace')||modal.open)return;
 const generation=epoch,begin=Date.now();
 let previous=null;
 async function check(){
   if(generation!==epoch||enabled||!context)return;
   const now=Date.now();
   const idle=await call('editorPulse').catch(()=>-1);
   if(generation!==epoch||enabled)return;
   if(!Number.isFinite(idle)||idle<0||idle>gap.code){
     previous=null;last=span=null;
   }else{
     const input=Math.max(begin,now-idle);
     if(previous===null||input-previous>gap.code){last=span=null;record('code',input);previous=input}
     else if(input>previous+120){record('code',input);previous=input}
   }
   editorTimer=setTimeout(check,2200);
 }
 editorTimer=setTimeout(check,360);
}
function mark(kind,now=Date.now()){
 if(!enabled||document.hidden||app.inert||!state||!kind)return;
 record(kind,now);
}
function record(kind,now){
 if(last&&now>last.time&&now-last.time<=gap[last.kind]){
   const log=state.activityLog??={};
   if(span&&span.kind===last.kind&&span.end===last.time&&now-span.start<600000)span.end=now;
   else{
     span={kind:last.kind,start:last.time,end:now};
     log[crypto.randomUUID()]=span;
   }
   dirty=true;
   if(!delay)delay=setTimeout(commit,4000);
 }else if(last&&now!==last.time)span=null;
 last={kind,time:now};
}
export function activityView(kind){
 if(context!==kind)stopActivity();
 context=kind||null;
 if(context)mark(context);
}
export function checkpointActivity(){commit()}
export function initActivity(data,fn){
 state=data;save=fn;last=span=context=null;dirty=false;clearTimeout(delay);delay=null;
 if(bound)return;
 bound=true;
 const pause=()=>{
   if(!enabled)return;
   if(last&&context&&app.classList.contains('workspace')&&!modal.open)mark(last.kind);
   enabled=false;stopActivity();watchEditor();
 };
 const resume=()=>{
   if(document.hidden||enabled)return;
   stopActivity();enabled=true;
   if(context&&app.classList.contains('workspace')&&!modal.open)mark(app.dataset.layout==='write'?'write':app.dataset.layout==='both'||app.dataset.layout==='read'?'read':context);
 };
 window.addEventListener('blur',pause);
 window.addEventListener('focus',resume);
 window.addEventListener('memoraResume',resume);
 window.addEventListener('pagehide',()=>{enabled=false;stopActivity()});
 window.addEventListener('pageshow',resume);
 document.addEventListener('visibilitychange',()=>document.hidden?pause():resume());
 modal.addEventListener('close',()=>{stopActivity();if(context&&!modal.open)mark(context)});
 let lastMotion=0;
 function track(e){
   if(!e.isTrusted||!enabled||document.hidden)return;
   if(e.type==='pointermove'&&!e.buttons)return;
   if(e.type==='pointermove'||e.type==='wheel'||e.type==='input'){
     const now=Date.now();
     if(now>=lastMotion&&now-lastMotion<320)return;
     lastMotion=now;
   }
   if(e.type==='keydown'&&(e.repeat||['Control','Shift','Meta','Alt','Tab'].includes(e.key)))return;
   const node=e.target instanceof Element?e.target:null;
   if(modal.open){
     const kind=modal.querySelector('.noteEditor')?'notes':modal.querySelector('textarea[name=q],.photoMaker')?'cards':null;
     if(kind)mark(kind);else stopActivity();
     return;
   }
   let kind=context;
   if(!kind)return;
   if(app.classList.contains('workspace')&&document.querySelector('#reader')){
     if(app.dataset.layout==='both')kind=node?.closest('#reader')||['ArrowRight','ArrowLeft'].includes(e.key)?'read':'write';
     else kind=app.dataset.layout==='write'?'write':'read';
   }
   if(app.dataset.layout==='both'&&node?.closest('.bookmodes'))kind='read';
   if(node?.closest('#codeLab,[data-go=code]'))kind='code';
   mark(kind);
 }
 for(const evt of ['pointerdown','pointermove','pointerup','wheel','keydown','input'])document.addEventListener(evt,track,{capture:true,passive:true});
}
export function dailyUsage(s,now,week=0){
 const days=Array.from({length:7},(_,i)=>{
   const date=new Date(now);date.setDate(date.getDate()+i-6-week*7);date.setHours(0,0,0,0);
   const name=date.toLocaleDateString('ru',{weekday:'short'}),from=date.getTime();
   return {name,from,until:date.setDate(date.getDate()+1),sum:0,by:{},pomo:0,sessions:[]};
 });
 const t=s.settings.pomo;
 const active=Object.values(s.activityLog||{}).filter(a=>groups[a.kind]&&a.end>days[0].from);
 const timed=Object.values(s.focusLog||{}).filter(a=>a.end>days[0].from);
 if(t.end&&!t.break)timed.push({start:t.start,end:Math.min(now,t.end)});
 // Count simultaneous work on two paired devices just once, splitting at local midnight.
 for(const spans of [active,timed]){
   spans.sort((a,b)=>a.start-b.start||a.end-b.end);
   for(const d of days){
     let cursor=d.from;
     for(const a of spans){
       if(a.start>=d.until)break;
       const start=Math.max(cursor,a.start),end=Math.min(now,d.until,a.end);
       if(!(end>start))continue;
       if(spans===timed)d.pomo+=end-start;
       else{
         d.sum+=end-start;d.by[a.kind]=(d.by[a.kind]||0)+end-start;
         const last=d.sessions.at(-1);
         if(last&&a.kind===last.kind&&start-last.end<120000){last.end=end;last.sum+=end-start}
         else d.sessions.push({kind:a.kind,start,end,sum:end-start});
       }
       cursor=end;
     }
   }
 }
 return days;
}
const duration=n=>n>0&&n<1000?'меньше 1 с':n<60000?Math.floor(n/1000)+' с':
 n>=3600000?Math.floor(n/3600000)+' ч'+(Math.floor(n/60000%60)?' '+Math.floor(n/60000%60)+' мин':''):Math.floor(n/60000)+' мин';
const precise=n=>duration(n)+(n>=60000&&n<600000&&Math.floor(n/1000)%60?' '+Math.floor(n/1000)%60+' с':'');
const timeLabel=d=>d.toLocaleDateString('ru',{day:'numeric',month:'long'});
const hour=n=>new Date(n).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'});
const interval=a=>hour(a.start)===hour(a.end)?hour(a.start):hour(a.start)+' – '+hour(a.end);
let chosen=6,week=0;
function chart(days){
 const max=Math.max(60000,...days.map(d=>d.sum)),y=days.map(d=>142-106*d.sum/max);
 let path='M50 '+y[0];
 for(let i=1;i<7;i++)path+=' C'+(i*100)+' '+y[i-1]+' '+(i*100)+' '+y[i]+' '+(i*100+50)+' '+y[i];
 const svg='<svg aria-hidden="true" viewBox="0 0 700 150" preserveAspectRatio="none"><defs><linearGradient id="tide" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#3386ec" stop-opacity=".28"/><stop offset="1" stop-color="#3386ec" stop-opacity=".015"/></linearGradient></defs>'+
 '<path d="M50 36H650M50 89H650M50 142H650" stroke="#7195c4" opacity=".27" stroke-dasharray="3 5" vector-effect="non-scaling-stroke"/>'+
 '<path d="'+path+'V150H50Z" fill="url(#tide)"/><path d="'+path+'" stroke="#2464cf" vector-effect="non-scaling-stroke" stroke-width="2.6" fill="none"/></svg>';
 return '<div class="timeDays">'+svg+days.map((day,i)=>{
   const date=new Date(day.from);
   return '<button type="button" class="usageDay" data-day="'+i+'" aria-pressed="'+(i===chosen)+'" aria-label="'+timeLabel(date)+' · '+precise(day.sum)+'" style="--level:'+y[i]/1.5+'%">'+
     '<span class="pointArea"><span class="usageNode"><small>'+(day.sum?(day.sum<1000?'&lt;1 с':day.sum>=3600000?Math.floor(day.sum/3600000)+' ч'+(Math.floor(day.sum/60000%60)?' '+Math.floor(day.sum/60000%60)+' м':''):duration(day.sum)):'')+'</small></span></span>'+
     '<span class="shortDate">'+day.name+' <b>'+date.getDate()+'</b></span></button>';
 }).join('')+'</div>';
}
export function statsMarkup(now=Date.now()){
 const days=dailyUsage(state,now,week),d=days[chosen],total=days.reduce((a,b)=>a+b.sum,0);
 const rows=Object.entries(d.by).sort((a,b)=>b[1]-a[1]);
 const label=chosen===6&&!week?'Сегодня':chosen===5&&!week?'Вчера':new Date(d.from).toLocaleDateString('ru',{weekday:'long'});
 const range=timeLabel(new Date(days[0].from))+' – '+timeLabel(new Date(days[6].from));
 const sessions=d.sessions.slice().reverse().map(a=>'<li><i style="background:'+groups[a.kind][2]+'"></i><span>'+groups[a.kind][0]+'</span><time>'+interval(a)+'</time><b>'+precise(a.sum)+'</b></li>');
 const hasOlder=[state.activityLog,state.focusLog].some(log=>Object.values(log||{}).some(s=>s.start<days[0].from));
 requestAnimationFrame(frameLake);
 return '<section class="timeStats" data-day="'+new Date(now).setHours(0,0,0,0)+'">'+
 '<div class="weekHead"><h2>За 7 дней <strong>'+precise(total)+'</strong></h2><div class="weekNav"><button type="button" data-week="1" aria-label="На неделю назад" '+(hasOlder?'':'disabled')+'>'+ic('ChevronLeft')+'</button><button type="button" data-week="0" title="К текущей неделе">'+range+'</button><button type="button" aria-label="На неделю вперёд" data-week="-1" '+(week?'':'disabled')+'>'+ic('ChevronRight')+'</button></div></div>'+
 chart(days)+'<div class="dayReport"><section class="usagePanel"><header class="timeHero"><span>'+label+'<small>'+timeLabel(new Date(d.from))+'</small></span><strong aria-live="polite">'+precise(d.sum)+'</strong></header>'+
 (rows.length?'<div class="usageStack">'+rows.map(([k,n])=>'<i style="width:'+100*n/d.sum+'%;background:'+groups[k][2]+'"></i>').join('')+'</div>'+
 rows.map(([k,n])=>'<div class="usageLine"><i style="color:'+groups[k][2]+'">'+ic(groups[k][1])+'</i><span>'+groups[k][0]+'</span><strong>'+precise(n)+'</strong></div>').join(''):
 '<p>'+(chosen===6&&!week?'Листайте книгу, пишите в тетради или повторяйте карточки. Время учёбы появится здесь автоматически.':'За этот день нет записанных занятий.')+'</p>')+
 '<div class="usageLine pomoTotal"><i>'+ic('Clock')+'</i><span>По таймеру</span><strong>'+duration(d.pomo)+'</strong></div></section>'+
 (sessions.length?'<section class="dayLog"><h2>Ход дня</h2><ol>'+sessions.slice(0,5).join('')+'</ol>'+(sessions.length>5?'<details><summary>Ещё · '+(sessions.length-5)+'</summary><ol>'+sessions.slice(5).join('')+'</ol></details>':'')+'</section>':'<div class="quietLake">'+lakeArt()+'</div>')+'</div>'+
 '<details class="usageHelp"><summary>Как считается время</summary><p>Между действиями в открытом занятии. Движение мыши без нажатия не учитывается. При смене окна отсчёт прерывается. На ПК, пока открыта книга или тетрадь, отдельно учитывается работа в редакторе кода между действиями с паузой до минуты. При сворачивании Memora этот учёт останавливается. Для чтения допускается до 2 мин 30 с между действиями, для тетради 45 с, для карточек 75 с, для задач 90 с, для конспектов и уроков 2 мин. Более длинные промежутки пропускаются целиком. Помодоро показывается отдельно.</p></details></section>';
}
export function refreshStats(now){
 const el=app.querySelector('.timeStats');if(!el)return;
 if(+el.dataset.day!==new Date(now).setHours(0,0,0,0)){chosen=6;week=0;el.outerHTML=statsMarkup(now);return}
 const t=state.settings.pomo;
 if(!week&&chosen===6&&t&&t.end&&!t.break){
   const out=el.querySelector('.pomoTotal strong');
   if(out)out.textContent=duration(dailyUsage(state,now)[6].pomo);
 }
}
export function statistics(){
 chosen=6;week=0;return statsMarkup();
}
document.addEventListener('click',e=>{
 const btn=e.target.closest?.('.usageDay,.weekNav button');if(!btn)return;
 const el=btn.closest('.timeStats'),help=el.querySelector('.usageHelp').open;
 if(btn.dataset.week!==undefined){const delta=+btn.dataset.week;week=delta?Math.max(0,week+delta):0;chosen=6}
 else chosen=+btn.dataset.day;
 el.outerHTML=statsMarkup();
 app.querySelector('.usageHelp').open=help;
 app.querySelector('.usageDay[aria-pressed=true]').focus({preventScroll:true});
});
