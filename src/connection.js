import qrcode from 'qrcode-generator';
import {b} from './lake';
import {brand,icon} from './landscape';
import {phone,app,modal,$,ic,esc,tool,call,flush,notify,confirmAction,showError} from './shared';

const tabs=[['home','today','Сегодня'],['note','pad','Тетради'],['notes','notes','Конспекты'],['cards','cards','Карточки'],['more','','Ещё']];
import {clockBtn} from './pomodoro';
const items=[['practice','ListChecks','Практика'],['book','BookOpen','Библиотека'],['Files','FilePenLine','Задания PDF'],['Video','Video','Записи уроков'],['topics','GraduationCap','Предметы'],['stats','AudioLines','Статистика'],['recent','History','Недавние'],['sync','Monitor','Синхронизация'],['bin','Trash2','Корзина'],['prefs','SlidersHorizontal','Настройки']];
export function dockKey(page){
  let key=page.split(':')[0];key=({lesson:'notes',study:'cards',allCards:'cards'})[key]||key;
  if(!tabs.some(([k])=>k===key))key='more';
  return key;
}
export function dock(page){
  const key=dockKey(page);
  return '<nav class="phoneDock">'+tabs.map(([k,i,label])=>b(k,(i?icon(i,23):ic('Ellipsis'))+'<span>'+label+'</span>',k===key?'on':'')).join('')+'</nav>';
}
export function mobileHeader(page,back){
  const front=page==='home';
  return '<div class="mf-top">'+(front?brand:b(back?.[0]||(items.some(([k])=>k===page)?'more':'home'),ic('ChevronLeft')+(back?.[1]||'Назад')))+
    '<span class="end"></span>'+clockBtn()+(back?'':tool('search','Search','Поиск')+tool('add','Plus','Создать','createMini'))+'</div>';
}
export const more=()=>'<div class="phoneMenu">'+items.map(([go,i,label])=>b(go,ic(i)+label+'<span class="end"></span>'+ic('ChevronRight'))).join('')+'</div>';

let status={},message='',address='',running=false,booted=false,context,lastTry=0;
const code=()=>[address,status.port,status.pin,status.challenge].join(':');
export const connected=()=>!!status.paired;
const badge=()=>status.last?'Последний обмен · '+new Date(status.last).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Ожидаем первый обмен';
function paint(){
  const target=$('#pairPane');if(!target)return;
  const {paired,challenge,hosts=[]}=status;
  if(!hosts.includes(address))address=hosts[0]||'';
  const qr=!phone&&challenge&&address?qrcode(0,'M'):null;
  if(qr){qr.addData(code());qr.make()}
  const title=paired?(phone?'Компьютер подключён':'Телефон подключён'):phone?'Подключить компьютер':'Подключить телефон';
  const info=paired?badge():phone?'На ПК откройте «Настройки» → «Синхронизация» и покажите QR-код.':'Подключите телефон и компьютер к одной сети Wi-Fi. На телефоне откройте «Ещё» → «Синхронизация».';
  const controls=phone?(paired?b('syncNow',ic('RefreshCw')+'Синхронизировать','primary'):
      b('pair',ic('QrCode')+'Сканировать QR-код','primary')+'<details><summary>Ввести код вручную</summary><input id="pairCode" aria-label="Код подключения" placeholder="Вставьте код с ПК" autocomplete="off" spellcheck="false">'+b('pairText','Подключить','outline')+'</details>'):
      (challenge?(!hosts.length?'<p>Подключитесь к домашней сети и обновите код.</p>':
      (hosts.length>1?'<select id="hostPick" aria-label="Сеть">'+hosts.map(x=>'<option '+(x===address?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select>':'')+
      '<div class="syncQR">'+qr.createSvgTag(5,4*5)+'</div><p>Код действует 5 минут. Не передавайте его другим людям.</p><details><summary>Код для ручного ввода</summary><input readonly id="rawCode" value="'+esc(code())+'"></details>'):'')+
      b('pair',ic('QrCode')+(challenge?'Обновить код':paired?'Заменить телефон':'Показать QR-код'),paired?'outline':'primary');
  target.innerHTML='<section class="pairCard"><i>'+ic(phone?'Monitor':'Smartphone')+'</i><h2>'+title+'</h2><p>'+info+'</p>'+
    (message?'<p class="syncMsg">'+esc(message)+'</p>':'')+controls+(paired||(!phone&&status.active)?b('unpair',paired?'Отключить устройство':'Отменить подключение','unpair'):'')+'</section>'+
    '<p class="syncInfo">При подключении записи объединятся. Обмен идёт по общей сети Wi-Fi, когда Memora открыта на обоих устройствах. Выйдите из редактора для обмена. Добавленные файлы книг передаются в обе стороны. Книги из папки ПК и записи уроков скачиваются при открытии. Для распознавания нужен ПК.</p>';
  if($('#hostPick'))$('#hostPick').onchange=e=>{address=e.target.value;paint()};
  if($('#rawCode'))$('#rawCode').onclick=e=>e.target.select();
}
async function refresh(){
  const old=status;
  status=await call('phoneStatus')||{};
  if(phone&&status.paired&&app.dataset.route==='home')$('.mf-entry[data-go=sync]')?.remove();
  if(JSON.stringify(old)!==JSON.stringify(status))paint();
}
async function sync(force=false){
  if(running||!context||(!phone&&!status.active)||(phone&&!status.paired))return;
  if(!context.safe()){
    if(force)notify('Завершите запись или разбор урока и закройте редактор');
    return;
  }
  running=true;
  let locked=false;
  try{
    if(!phone){
      if($('#pairPane')||!status.paired&&Date.now()-lastTry>5000){
        lastTry=Date.now();await refresh();
        if(!status.paired&&!status.challenge){status=await call('phoneStop');paint();return}
      }
      if(!await call('phonePending'))return;
    }else{
      if(!force&&Date.now()-lastTry<20000)return;
      lastTry=Date.now();
      if(force){message='Проверяю подключение…';paint()}
      const shouldSync=await call('phonePing');
      if(!status.paired)return;
      if(!shouldSync&&!force){if(message){message='';paint()}return}
    }
    if(!context.safe()){if(force){message='Повторите обмен после закрытия редактора';paint()}return;}
    locked=true;app.inert=true;
    if(phone&&$('#pairPane')){message='Синхронизация…';paint()}
    context.checkpoint?.();await flush();
    const res=await call('phonePoll');
    message=res.blocked?'Часть файлов пока занята. Закройте проигрыватель.':res.conflicts?'Обнаружены одновременные правки. Сохранены обе версии.':'';
    await refresh();
    if(res.changed)await context.reload();
    if(message||force)notify(message||'Данные синхронизированы');
    paint();
  }catch(e){if(!phone||status.paired){message=e.message;paint();if(force)notify(message)}}
  finally{if(locked)app.inert=false;running=false}
}
export async function connect(ctx){
  if(booted)return;
  booted=true;context=ctx;
  try{await refresh()}catch(e){message=e.message}
  if(phone){
    setTimeout(sync,900);
    window.addEventListener('memoraResume',()=>setTimeout(sync,400));
    window.addEventListener('online',()=>{lastTry=0;sync()});
  }
  setInterval(()=>{if(!phone||!document.hidden)sync()},phone?5000:800);
}
export function showConnection(){paint();refresh().catch(e=>{message=e.message;paint()})}
export async function pairing(action){
  if(running&&action!=='unpair')return notify('Уже проверяю подключение');
  if(action==='syncNow')return sync(true);
  if(action==='unpair'){
    const stop=async()=>{status=await call('phoneStop');message='';paint()};
    if(!status.paired)return stop();
    return confirmAction('Отключить устройство?','Локальные записи останутся на месте. Для нового подключения потребуется QR-код.',()=>stop().catch(showError),'Отключить');
  }
  running=true;
  try{
    const code=$('#pairCode')?.value.trim();
    status=await call('phonePair',action==='pairText'?{code}:{});
    message='';paint();
  }catch(e){message=e.message;paint();return}
  finally{running=false}
  if(phone)await sync(true);
}
