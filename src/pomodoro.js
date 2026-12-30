import {app,modal,dialog,ic,notify,call} from './shared';
import {b} from './lake';
import {refreshStats} from './activity';
export {statistics} from './activity';
let state,save,interval;
const pad=n=>String(n).padStart(2,'0');
const time=n=>pad(Math.floor(Math.ceil(n/1000)/60))+':'+pad(Math.ceil(n/1000)%60);
const timer=()=>state.settings.pomo;
const left=()=>Math.max(0,timer().end?timer().end-Date.now():timer().left);
function armSound(){
 const t=timer();
 // The native clock keeps running even when the WebView throttles its JS timers.
 const end=t.sound!==false&&t.end>Date.now()?t.end:0;
 call('pomoAlarm',{end}).catch(()=>{if(end)notify('Не удалось включить сигнал таймера')});
}
export function initPomo(s,commit){
 state=s;save=commit;
 state.settings.pomo??={work:25,rest:5,left:1500000};
 state.focusLog??={};
 clearInterval(interval);interval=setInterval(tick,500);armSound();tick();
}
function record(stop){
 const t=timer();
 if(!t.end)return;
 if(!t.break&&t.start<stop)state.focusLog[crypto.randomUUID()]={start:t.start,end:stop};
 t.left=Math.max(0,t.end-stop);delete t.start;delete t.end;
}
function reset(rest){
 const t=timer();t.break=rest;t.left=(rest?t.rest:t.work)*60000;
}
function tick(){
 const t=timer();
 if(t.end&&Date.now()>=t.end){
   const end=t.end;
   if(t.sound!==false&&Date.now()-end<60000)
     call('pomoDue',{end}).catch(()=>notify('Не удалось воспроизвести сигнал таймера'));
   record(end);reset(!t.break);save();
   notify(t.break?'Время отдохнуть · '+t.rest+' мин':'Перерыв окончен');
   if(modal.open&&modal.querySelector('.pomo'))showPomo();
 }
 const label=t.break?'Перерыв':'Учёба';
 document.querySelectorAll('.clockText').forEach(el=>{
   if(el.closest('.dial')&&!t.end&&t.left===(t.break?t.rest:t.work)*60000&&modal.querySelector('.minutes input:focus'))return;
   const value=time(left());if(el.textContent!==value)el.textContent=value;
 });
 for(const el of app.querySelectorAll('[data-go=pomo]')){
   const active=t.end||t.break||t.left<t.work*60000;
   el.classList.toggle('onClock',!!active);
   el.title='Помодоро · '+label+' '+time(left());
   el.setAttribute('aria-label',el.title);
 }
 const ring=modal.querySelector('.dial');
 if(ring)ring.style.setProperty('--arc',360*left()/((t.break?t.rest:t.work)*60000)+'deg');
 refreshStats(Date.now());
}
export const clockBtn=()=>b('pomo',ic('Clock')+'<span class="clockText">'+(state?time(left()):'')+'</span>','clockBtn'+(state&&(timer().end||timer().break||timer().left<timer().work*60000)?' onClock':''),'Помодоро');
export function showPomo(){
 const t=timer(),paused=!t.end&&t.left<(t.break?t.rest:t.work)*60000;
 const input=(key,title,max)=>'<label>'+title+'<input type="number" required min="1" max="'+max+'" step="1" name="'+key+'" value="'+t[key]+'" '+(t.end||paused?'readonly':'')+'></label>';
 dialog('Помодоро','<div class="pomo"><div class="dial"><div><strong class="clockText">'+time(left())+'</strong><span>'+(t.break?'Перерыв':'Учёба')+'</span></div></div><div class="minutes">'+input('work','Учёба, мин',180)+input('rest','Перерыв, мин',60)+'</div><div class="pomoSound"><button type="button" class="toneDemo" aria-label="Прослушать сигнал">'+ic('AudioLines')+'<span>Послушать</span></button><button type="button" class="toneToggle" role="switch" aria-checked="'+(t.sound!==false)+'">Звук таймера<i></i></button></div><div class="pActions"><button type="button" class="resetPhase">'+(paused||t.end?'Сбросить':t.break?'К учёбе':'К перерыву')+'</button><button type="submit" class="primary">'+(t.end?'Пауза':paused?'Продолжить':'Начать')+'</button></div></div>',null);
 const form=modal.querySelector('form');
 const toggle=form.querySelector('.toneToggle');
 toggle.onclick=()=>{
   t.sound=t.sound===false;toggle.setAttribute('aria-checked',String(t.sound));armSound();save();
 };
 form.querySelector('.toneDemo').onclick=()=>call('pomoPreview').catch(()=>notify('Не удалось воспроизвести сигнал'));
 const configure=()=>{t.work=+form.elements.work.value;t.rest=+form.elements.rest.value;reset(t.break)};
 form.onsubmit=e=>{
   e.preventDefault();
   if(t.end&&Date.now()>=t.end){tick();return}
   if(t.end){record(Date.now());armSound();save();showPomo()}
   else{
     if(!paused)configure();
     t.start=Date.now();t.end=t.start+t.left;armSound();save();modal.close();
   }
   tick();
 };
 form.querySelector('.resetPhase').onclick=()=>{
   if(!form.reportValidity())return;
   if(t.end&&Date.now()>=t.end){tick();return}
   if(t.end||paused){record(Math.min(t.end||Date.now(),Date.now()));reset(t.break)}
   else{configure();reset(!t.break)}
   armSound();save();showPomo();
 };
 for(const el of form.querySelectorAll('input'))el.oninput=()=>{
   if(form.checkValidity())form.querySelector('.clockText').textContent=time(+form.elements[t.break?'rest':'work'].value*60000);
 };
 form.querySelector('.primary').focus();tick();
}
