import {b} from './lake';
import {ic,esc,tool} from './shared';
import {brand,icon} from './landscape';
import {clockBtn} from './pomodoro';
export const labels={stats:'Статистика',home:'Сегодня',note:'Тетради',notes:'Конспекты',cards:'Карточки',practice:'Практика',book:'Библиотека',Files:'Задания PDF',Video:'Записи уроков',allCards:'Все карточки',recent:'Недавние',prefs:'Настройки',search:'Поиск',bin:'Корзина',backups:'Резервные копии',topics:'Предметы'};
const icons={home:'today',note:'pad',notes:'notes',cards:'cards',practice:'practice',book:'books'};
export function tone(subject){
  return /физик/i.test(subject)?'mint':/русск|литератур/i.test(subject)?'violet':'blue';
}
export const numberWord=(n,one,two,many)=>n%10===1&&n%100!==11?one:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?two:many;
export const amount=n=>n+' '+numberWord(n,'карточка','карточки','карточек');
export const problems=n=>n+' '+numberWord(n,'задача','задачи','задач');
export const shortDate=t=>new Date(t).toLocaleDateString('ru',{day:'numeric',month:'long'});
export function panelKey(page){
  const key=page.split(':')[0];
  return ({lesson:'notes',study:'cards',allCards:'cards',drill:'practice',source:'Video',recent:'note',sync:'prefs',backups:'prefs'})[key]||key;
}
export function panel(page){
  const active=panelKey(page);
  const rows=Object.keys(icons).map((k,i)=>{
    const label=labels[k];
    return (i===1||i===5?'<div class="mf-rule"></div>':'')+'<button type="button" data-go="'+k+'" '+(active===k?'aria-current="page" class="selected"':'')+' aria-label="'+label+'" title="'+label+'">'+icon(icons[k],19)+'<span class="label">'+label+'</span></button>';
  }).join('');
  const aux=[['Video','Video'],['Files','FileText'],['topics','GraduationCap'],['stats','AudioLines'],['bin','Trash2'],['prefs','gear']];
  const extra=aux.map(([k,i])=>'<button type="button" data-go="'+k+'" '+(active===k?'aria-current="page" class="selected"':'')+' aria-label="'+labels[k]+'" title="'+labels[k]+'">'+ic(i)+'<span class="label">'+labels[k]+'</span></button>');
  return '<aside class="panel">'+brand+'<nav aria-label="Разделы">'+rows+extra.slice(0,4).join('')+'</nav><div class="mf-space"></div><nav class="systemNav" aria-label="Управление">'+extra.slice(4).join('')+'</nav><div aria-hidden="true" class="mf-lake sideScene"></div></aside>';
}
export function top(page,focus,back){
  const detail=!!back;
  return '<div class="mf-top">'+(detail?b(back[0],icon('left',16)+back[1]):page==='home'?'<span class="date">'+shortDate(Date.now())+'</span>':b('home',icon('left',16)+'Сегодня'))+
    '<span class="end"></span>'+clockBtn()+(!detail?b('search',ic('Search')+'<span>Поиск</span><kbd>Ctrl K</kbd>','quickSearch','Поиск · Ctrl+K')+b('add',ic('Plus')+'Создать','createMini'):'')+
    b('focusMenu',icon(focus?'show':'focus',17)+'<span>'+(focus?'Показать меню':'Без меню')+'</span>','mf-hide',focus?'Показать меню':'Без меню')+'</div>';
}
export function entry(go,kind,title,info,subject,cls=''){
  return b(go,'<i class="hue-'+tone(subject)+'">'+icon(kind,21)+'</i><span>'+esc(title)+'<small>'+esc(info)+'</small></span>'+icon('right',17),'mf-entry '+cls,esc(title));
}
export function cardGroups(state,subName){
  const lessons=new Map(state.lessons.filter(l=>!l.trash&&l.stage==='done').map(l=>[l.id,l]));
  const groups=new Map();
  for(const card of state.cards){
    if(card.trash)continue;
    const link=lessons.get(card.lesson);
    const id=link?.id||'sub'+card.sub;
    if(!groups.has(id))groups.set(id,{id,link,name:link?.topic||link?.title||subName(card.sub),cards:[],sub:link?.sub??card.sub});
    groups.get(id).cards.push(card);
  }
  return groups;
}
export function decks(state,subName){
  const groups=cardGroups(state,subName);
  if(!groups.size)return '<div class="zero">'+ic('cards')+'<h2>Пока нет карточек</h2><p>Добавьте вопрос и ответ вручную или выберите снимок.</p></div>';
  return '<div class="mf-entries" id="rows">'+Array.from(groups.values(),g=>{
    const n=g.cards.filter(c=>c.due<=Date.now()).length;
    const info=[g.link?subName(g.sub):'',amount(g.cards.length)+(n===g.cards.length?' на сегодня':n?' · На сегодня '+n:' · Повторено')].filter(Boolean).join(' · ');
    return entry('deck:'+g.id,'cards',g.name,info,subName(g.sub));
  }).join('')+'</div>';
}
export function practiceList(lessons,subName){
  const available=lessons.filter(l=>!l.trash&&l.stage==='done'&&l.taskCount);
  if(!available.length)return '<div class="zero">'+ic('SquarePen')+'<h2>Пока нет заданий</h2><p>Откройте конспект и добавьте задание или загрузите материал урока.</p>'+b('notes','К конспектам','primary')+'</div>';
  return '<div class="mf-entries">'+available.map(l=>entry('drill:'+l.id,'practice',l.topic||l.title,
    subName(l.sub)+' · '+problems(l.taskCount)+(l.attempt?.i===l.taskCount?' · Пройдено':l.attempt?.i?' · Решено '+l.attempt.i:''),subName(l.sub))).join('')+'</div>';
}
export const dots=(i,total)=>total<=12?'<div class="mf-dotrow" aria-hidden="true">'+Array.from({length:total},(_,j)=>'<i class="'+(j<=i?'on':'')+'"></i>').join('')+'</div>':'<progress max="'+total+'" value="'+Math.min(i+1,total)+'"></progress>';
export function header(sub,meta,name){
  return '<div class="mf-eyebrow hue-'+tone(sub)+'"><b>'+esc(sub)+'</b> · '+esc(meta)+'</div><h1 class="topicTitle">'+esc(name)+'</h1>';
}
