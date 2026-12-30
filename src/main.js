import {phone} from './shared';
import {dock,dockKey,mobileHeader,more,connect,showConnection,pairing,connected} from './connection';
import {b,cats,items,colors} from './lake';
import {panel,panelKey,top,labels,amount,problems,cardGroups,decks,practiceList,entry,dots,header} from './catalog';
import {icon} from './landscape';
import {vista,continueList,lightAt,activityArt} from './vista';
import {beforeNavigation,replaceView,arrive} from './motion';
import {app,$,modal,uid,esc,ic,tool,dialog,confirmAction,formField,notify,read,put,flush,initHost,call,ready,showError} from './shared';
import {library,findBook,bookIndex,addBook,bookEntry,useCatalog} from './shelf';
import {lessonStudio} from './lessons';
import {finishCapture,playing} from './capture';
import {importPdf} from './worksheet';
import {rich} from './notes';
import {photoCards} from './photoCards';
import {practiceBooks,bindBooks} from './exercises';
import {openBoard} from './board';
import {makeStroke,wrap} from './drawing';

import {organize} from './organize';
import {finishBook} from './bookImport';
import {bookStatus,setBookStatus} from './shelf';
import {initActivity,activityView,stopActivity,checkpointActivity} from './activity';
import {initPomo,showPomo,statistics} from './pomodoro';
let totalQuestions=0,studyPage='cards',studyTitle='',studySource=null,again=[],focused=false,filterMode=false,subjectTab='note',toolbarBack=null;
let shelves,studio,state,board,page='home',study,answer=false,closing=false;
const due=()=>state.cards.filter(c=>!c.trash&&c.due<=Date.now());
const subName=i=>state.subjects[i]||'Без предмета';
const newDoc=(title,sub)=>({id:uid(),title,sub,updated:Date.now(),pages:[uid()],active:0});
const recent=()=>state.docs.filter(d=>!d.trash).sort((a,b)=>b.updated-a.updated);
const save=()=>put('meta:app',state);
const newCard=(q,a,sub)=>({id:uid(),q,a,sub,due:0,step:0});
function sample(){
  const data={subjects:[...cats],settings:{},docs:[],cards:[]};
  const texts=[
    'При одинаковой массе чем больше сила, тем больше ускорение.\n\nF = ma\n\nЕсли массу удвоить, ускорение уменьшится вдвое при той же силе.',
    'Производная показывает, как быстро меняется функция.\n\nf(x) = x²\nf′(x) = 2x',
    'Клеточная мембрана регулирует обмен веществ между клеткой и внешней средой.'];
  texts.forEach((txt,i)=>{
    const d=newDoc(items[i],i);d.example=i;d.updated-=i*86400000;data.docs.push(d);
    let z=0;
    const add=o=>{o.id=uid();o.order=++z;put('page:'+d.pages[0]+':'+o.id,o)};
    const label=(text,x,y,w,size)=>{
      const obj={type:'text',x,y,w,size,font:'hand',color:'#235ace',text};
      obj.h=wrap(obj).length*size*1.5;add(obj);return y+obj.h;
    };
    if(i){label(txt,44,48,380,21);return}
    const [first,formula,last]=txt.split('\n\n');
    const end=label(first,38,34,385,20);
    const y=label(formula,38,end+18,190,31)+42;
    const draw=pts=>add(makeStroke(pts.map(([x,dy])=>[x,dy+y,.5]),{size:2.3,color:'#235ace',smoothing:.25,opacity:1,pen:false}));
    const segment=(ax,ay,bx,by)=>draw(Array.from({length:22},(_,j)=>[ax+(bx-ax)*j/21,ay+(by-ay)*j/21]));
    segment(58,81,384,81);
    segment(112,12,222,12);segment(112,12,112,58);segment(112,58,222,58);segment(222,58,222,12);
    for(const x of [136,198])draw(Array.from({length:50},(_,j)=>[x+11*Math.cos(j*Math.PI/24),69+11*Math.sin(j*Math.PI/24)]));
    segment(222,35,340,35);segment(340,35,323,24);segment(340,35,323,46);
    label('m',156,y+15,44,21);label('F',276,y-5,44,21);
    label(last,38,y+114,385,20);
  });
  const questions=[
    ['Как звучит второй закон Ньютона?','Ускорение тела равно равнодействующей сил, делённой на массу тела.'],
    ['В чём измеряют силу в СИ?','В ньютонах. 1 Н = 1 кг · м/с².'],
    ['Что означает буква a в F = ma?','Ускорение тела.'],
    ['Какая сила нужна, чтобы разогнать 2 кг с ускорением 3 м/с²?','6 Н. Умножаем 2 кг на 3 м/с².'],
    ['Какая величина характеризует инертность тела?','Масса.'],
    ['Как называется изменение скорости за единицу времени?','Ускорение.'],
    ['Как найти среднюю путевую скорость?','Весь путь разделить на всё время движения.'],
    ['Что происходит со скоростью, когда равнодействующая сил равна нулю?','В инерциальной системе отсчёта скорость остаётся постоянной.'],
    ['Чему равна производная x²?','2x.'],['Чему равна производная постоянной?','Нулю.'],
    ['Как найти площадь круга?','S = πr².'],['Как найти длину окружности?','L = 2πr.']];
  data.cards=questions.map(([q,a],i)=>newCard(q,a,i<8?0:1));return data;
}
const subOptions=(chosen=0)=>'<label>Предмет<select name="subject">'+state.subjects.map((s,i)=>'<option value="'+i+'" '+(i===chosen?'selected':'')+'>'+esc(s)+'</option>').join('')+'<option value="-1" '+(chosen<0||!state.subjects.length?'selected':'')+'>Без предмета</option></select></label>';
function editDoc(doc,sub=0){
  dialog(doc?'Свойства тетради':'Новая тетрадь',formField('title','Название',doc?.title||('Тетрадь '+(state.docs.filter(x=>!x.bookId&&!x.worksheet).length+1)))+subOptions(doc?.sub??sub),({title,subject})=>{
    title=title.trim();if(!title)return false;
    if(doc){doc.title=title;doc.sub=+subject;save();if(board){$('.worktitle strong').textContent=title;$('#workSubject').textContent=subName(doc.sub)}else render(page)}
    else {const d=newDoc(title,+subject);state.docs.push(d);save();open(d)}
  },doc?'Сохранить':'Создать');
  modal.querySelector('[name=title]').select();
}
function editCard(sub=0,c,lesson,doc){
  const notes=state.lessons.filter(o=>!o.trash&&o.stage==='done'),books=state.docs.filter(o=>!o.trash);
  const links=[...notes,...books],linked=lesson||doc||links.find(o=>o.id===(c?.lesson||c?.sourceDoc));
  const options=links.length?'<label>Связать с материалом<select name="lesson"><option value="">Не связывать</option>'+[[notes,'Конспекты'],[books,'Тетради и PDF']].filter(([rows])=>rows.length).map(([rows,title])=>'<optgroup label="'+title+'">'+rows.map(o=>'<option value="'+o.id+'" '+(o===linked?'selected':'')+'>'+esc(o.topic||o.title)+'</option>').join('')+'</optgroup>').join('')+'</select></label>':'';
  dialog(c?'Изменить карточку':'Новая карточка',subOptions(linked?.sub??c?.sub??sub)+options+'<label>Вопрос<textarea name="q" placeholder="Например, как вычислить силу?" rows="2" maxlength="600" required>'+esc(c?.q)+'</textarea></label><label>Ответ<textarea name="a" placeholder="Например, F = ma" rows="4" maxlength="3000" required>'+esc(c?.a)+'</textarea></label>',({subject,q,a,lesson})=>{
    q=q.trim();a=a.trim();if(!q||!a)return false;
    const link=links.find(o=>o.id===lesson);
    const card=c||newCard(q,a,+subject);
    Object.assign(card,{q,a,sub:link?.sub??+subject,lesson:link?.stage?link.id:undefined,sourceDoc:link?.pages?link.id:undefined});
    if(!c)state.cards.unshift(card);
    save();notify('Карточка сохранена');if(!board)render(page);
  },'Сохранить');
  const picker=modal.querySelector('[name=lesson]'),subject=modal.querySelector('[name=subject]');
  if(picker){
    picker.onchange=()=>{const l=links.find(o=>o.id===picker.value);if(l)subject.value=l.sub};
    subject.onchange=()=>{const l=links.find(o=>o.id===picker.value);if(l&&l.sub!==+subject.value)picker.value=''};
  }
  modal.querySelector('[name=q]').focus();
}
function menu(sub=0){
  const links=[['new','NotebookPen','Тетрадь'],['newNote','NotebookText','Конспект вручную'],['uploadPdf','FileText','Задания из PDF'],['newcard','cards','Карточку'],['photoCards','ImagePlus','Карточки по фото'],['record','Mic','Запись урока'],['materials','FilePlus','Конспект из файла или текста'],['newsub','FolderPlus','Предмет']];
  dialog('Создать',links.map(([key,icon,title])=>b(key,ic(icon)+title,'menuitem')).join(''));
  modal.querySelectorAll('.menuitem').forEach(el=>el.onclick=()=>{modal.close();handle(el.dataset.go).catch(showError)});
}
function subjectDialog(index){
  const edit=index!=null;
  dialog(edit?'Изменить предмет':'Новый предмет',formField('title','Название',edit?state.subjects[index]:'')+'<p class="validation" role="alert"></p>',({title})=>{
    title=title.trim();
    if(!title||title.toLowerCase()==='без предмета'||state.subjects.some((v,i)=>i!==index&&v.toLowerCase()===title.toLowerCase())){
      $('.validation').textContent=title?'Этот предмет уже есть':'Введите название';return false;
    }
    if(edit)state.subjects[index]=title;else{index=state.subjects.length;state.subjects.push(title)}
    if(phone)state.settings.customSubjects=true;
    state.settings.folded=false;save();render('sub'+index);
  },edit?'Сохранить':'Создать');
}
function subjectMaterials(){
  return [...state.docs,...state.cards,...state.lessons];
}
function dropSubject(index){
  if(!Number.isInteger(index)||index<0||index>=state.subjects.length)return;
  const name=state.subjects[index],linked=subjectMaterials().filter(o=>o.sub===index);
  const targets=state.subjects.map((s,i)=>i===index?'':'<option value="'+i+'">'+esc(s)+'</option>').join('');
  let desc='<p>В этом предмете нет материалов.</p>';
  if(linked.length){
    desc='<p>Материалы сохранятся. Всего с учётом корзины — '+linked.length+'.</p>'+
      (targets?'<label>Куда перенести материалы<select name="dest"><option value="-1">Оставить без предмета</option>'+targets+'</select></label>':'<p class="tip">Они останутся в разделе «Без предмета».</p>');
  }
  dialog('Удалить предмет «'+name+'»?',desc,({dest})=>{
    const to=dest==null?-1:Number(dest);
    if(state.subjects[index]!==name||to===index||to < -1||to>=state.subjects.length||!Number.isInteger(to))return false;
    const remap=i=>i===index?(to>index?to-1:to):i>index?i-1:i;
    const route=p=>!/^sub-?\d+$/.test(p)?p:p==='sub'+index?'home':'sub'+remap(+p.slice(3));
    // Resolve linked records at confirmation time. A running lesson may just have created cards.
    for(const o of subjectMaterials())o.sub=remap(o.sub);
    if(name==='Литература')state.settings.skipLibrarySubject=true;
    if(phone)state.settings.customSubjects=true;
    state.subjects.splice(index,1);
    studyPage=route(studyPage);shelves.reset();save();render(route(page));
    notify('Предмет «'+name+'» удалён'+(linked.length?' · Материалы сохранены':''));
  },'Удалить предмет');
  modal.querySelector('[type=submit]').classList.add('danger');
  modal.querySelector('footer [data-go=cancel]').focus();
}
function subjectSettings(){
  const free=subjectMaterials().some(o=>o.sub===-1&&!o.trash)?'<div class="bar topicSetting">'+b('sub-1','Без предмета','openTopic')+'</div>':'';
  return free+state.subjects.map((name,i)=>'<div class="bar topicSetting">'+b('sub'+i,'<span class="dot" style="background:'+colors[i%4]+'"></span>'+esc(name),'openTopic')+tool('editSubject:'+i,'SquarePen','Переименовать предмет','outline')+b('removeSubject:'+i,ic('Trash2')+'Удалить','remove','Удалить предмет «'+esc(name)+'»')+'</div>').join('')||'<p class="tips">Предметов пока нет. Записи можно создавать и без них.</p>';
}
const row=(o,controls=false)=>shelves.row(o,!controls);
function home(){
  const d=recent()[0],l=state.lessons.filter(o=>!o.trash&&o.stage==='done').sort((a,b)=>(b.viewed||b.created)-(a.viewed||a.created))[0];
  const useNote=l&&(!d||(l.viewed||l.created)>d.updated);
  const title=useNote?l.topic||l.title:d?.title||'Первая тетрадь';
  const sub=useNote?l.sub:d?.sub;
  const meta=useNote?'Последний конспект':d?.bookId?'Книга':d?.worksheet?'Задания PDF':d?'Последняя тетрадь':'Тетради';
  const action=useNote?'lesson:'+l.id:d?'doc:'+d.id:'new';
  const follow=useNote||d?.bookId?'Продолжить чтение':d?'Продолжить':'Создать тетрадь';
  const light=lightAt(new Date().getHours());
  const position=!useNote&&d?.bookId&&d.at?' · <span class="placeInBook">Стр. '+esc(String(d.at))+(d.total?' из '+esc(String(d.total)):'')+'</span>':'';
  const feature='<div class="feature mf-today" data-sky="'+light+'">'+vista(light)+'<div class="resume"><h2 class="big">'+esc(title)+'</h2><small>'+meta+(sub!=null&&sub>=0?' · '+esc(subName(sub)):'')+position+'</small><div class="mf-actions">'+b(action,follow+' '+icon('arrow'),'mf-primary')+'</div></div></div>';
  const n=due().length,total=state.lessons.filter(o=>!o.trash).reduce((sum,o)=>sum+(o.taskCount||0),0);
  const painted=(slot,markup)=>markup.replace(/<i class="hue-\w+">.*?<\/i>/,activityArt(slot));
  const pending=state.lessons.find(o=>!o.trash&&['busy','upload','recording','error'].includes(o.stage));
  return feature+(pending?entry('lesson:'+pending.id,'audio',pending.title,pending.stage==='error'?'Проверить материалы':pending.message||'Идёт запись',subName(pending.sub)):'')+
    '<div class="launchers">'+painted('cards',entry(n?'study':'cards','cards',n?'Повторить карточки':'Карточки',n?amount(n)+' на сегодня':state.cards.some(c=>!c.trash)?'На сегодня всё повторено':'Добавить вопрос или фото','Математика','reviewLink'))+
    painted('practice',entry('practice','practice','Решить задачи',total?problems(total)+' по темам':'Задания к конспектам','Физика'))+'</div>'+
    continueList(state,useNote?l:d,subName);
}
function list(documents){
  return documents.map(d=>row(d,true)).join('')||'<p class="tips">Пока нет тетрадей по этому предмету.</p>';
}
const photoButton=()=>b('photoCards',ic('ImagePlus')+'По фото','outline photoButton','Создать карточки по фото');
function cards(filter){
  const cards=state.cards.filter(c=>!c.trash&&(filter===undefined||filter===c.sub));
  const n=cards.filter(c=>c.due<=Date.now()).length;
  return '<div class="headline">Карточки <span class="end"></span>'+(n?b('study','Повторить · '+n,'primary'):'')+photoButton()+b('newcard',ic('plus')+'Карточка','outline')+'</div>'+cards.map(c=>shelves.row(c)).join('');
}
function beginStudy(items,from,title='',lesson=null){
  study=items.slice();totalQuestions=study.length;again=[];answer=false;studyPage=from;studyTitle=title;studySource=lesson;return render('study');
}
function studyView(){
  const c=study[0],done=totalQuestions-study.length;
  const link=studySource&&studyPage!=='lesson:'+studySource.id?b('lesson:'+studySource.id,ic('BookOpen')+'К конспекту','mf-related'):'';
  const info=c?header(subName(c.sub),'Карточка '+(done+1)+' из '+totalQuestions,studyTitle||'Повторение'):'';
  const actions=answer?'<p>'+rich(c?.a)+'</p><div class="answers mf-actions">'+b('forgot','Ещё раз','mf-secondary','Ещё раз · 1')+b('easy',ic('Check')+'Знаю','mf-primary','Знаю · 3')+'</div>':b('show','Показать ответ','mf-primary','Показать ответ · Пробел');
  const end='<h2>'+(again.length?'Осталось повторить · '+again.length:'Все карточки пройдены')+'</h2><div class="mf-actions">'+(again.length?b('retryCards',ic('RotateCcw')+'Повторить сложные','mf-primary'):'')+
    (studySource?.taskCount?b('drill:'+studySource.id,'Решить задачи','mf-primary'):'')+b('endStudy','К списку','mf-secondary')+'</div>';
  return info+'<section class="mf-review">'+(c?dots(done,totalQuestions)+'<h2>'+rich(c.q)+'</h2>'+actions:end)+'</section>'+link;
}
const settingsRow=(icon,title,help,action)=>'<div class="option bar">'+ic(icon)+'<div><div class="em">'+title+'</div><div class="meta">'+help+'</div></div><span class="end"></span>'+action+'</div>';
function settings(){
  return settingsRow(phone?'Monitor':'Smartphone','Синхронизация',phone?'Обмен с Memora на компьютере':'Обмен с приложением на Android',b('sync','Открыть','outline'))+
    (phone?'':settingsRow('FilePenLine','Программирование','Пока открыта книга или тетрадь, учитывать активность в VS Code, PyCharm и других редакторах. Содержимое окон и нажатые клавиши не сохраняются.',b('editorTime',state.settings.editorTime===false?'Выключено':'Включено','outline')))+
    settingsRow('folder','Предметы','Создавайте, переименовывайте и удаляйте предметы.',b('topics','Управлять'))+
    settingsRow('DatabaseBackup','Резервные копии','Копии с фотографиями за последние 7 дней работы и ручные копии.',b('backups','Открыть'))+
    settingsRow('Trash2','Корзина','Удалённые тетради и карточки можно восстановить.',b('bin','Открыть'))+
    settingsRow('SlidersHorizontal',phone?'Перо и касания':'Перо и мышь','Режим пера оставляет пальцам только навигацию.',b('penOnly',state.settings.penOnly?'Только перо':'Все устройства'))+
    (phone&&!state.docs.some(o=>o.example!=null&&!o.trash)?'':settingsRow('BookMarked','Примеры','Три учебные тетради и набор карточек. Материалы можно вернуть из корзины.',b('hideExamples','Убрать в корзину')));
}
async function backups(){
  await flush();const names=await call('copies');
  if(page!=='backups')return;
  $('#copies').innerHTML=names.map(name=>settingsRow('DatabaseBackup',esc(name.replace('.db','').replace(' auto',' · Автоматическая')),'Тетради, карточки и фото',b('load:'+esc(name),'Восстановить'))).join('')||'Копий пока нет';
}
let practiceTab='lessons';
function render(target){
  const origin=beforeNavigation(app,target);
  if(page!==target){
    shelves.reset();filterMode=false;
    if(target.startsWith('sub'))subjectTab='note';
  }
  page=target;
  activityView(({lesson:'notes',drill:'tasks',source:'lesson',study:study?.length?'cards':null})[page.split(':')[0]]);
  const [route,id]=target.split(':'),detail=['lesson','source','drill'].includes(route);
  const l=detail?studio.find(id):null;
  if(detail&&(!l||l.trash))return render('notes');
  if(detail&&l.stage==='done'&&route==='lesson'){l.viewed=Date.now();save()}
  let title=labels[page],body='',actions='',back=null;
  if(page==='home'){
    body=home();actions=studio.view();
    if(phone){
      body=body+
        (connected()?'':entry('sync','pad','Подключить ПК','Синхронизация по Wi-Fi','Русский'));
    }
  }
  if(page==='sync'){title='Синхронизация';body='<div id="pairPane"></div>';back=phone?['more','Ещё']:['prefs','Настройки']}
  if(page==='more'&&phone){title='Ещё';body=more()}
  if(page==='note'||page==='recent'){
    if(page==='note')actions=b('Files',ic('FileText')+'Задания PDF','outline');
    if(shelves.records().length)actions+=(phone?tool('manageNotes',filterMode?'X':'SlidersHorizontal','Фильтры и выбор','outline'):'')+b('new',ic('Plus')+'Новая тетрадь','primary');
    body=shelves.body();
  }
  if(page==='topics'){
    title='Предметы';actions=b('newsub',ic('Plus')+'Новый предмет','primary');body=subjectSettings();
  }
  if(page.startsWith('sub')){
    const n=+page.slice(3);title=subName(n);
    if(n>=0)actions=tool('editSubject','SquarePen','Переименовать предмет','outline')+b('removeSubject',ic('Trash2')+'Удалить предмет','removeTopic');
    const topics=state.lessons.filter(o=>!o.trash&&o.sub===n);
    const tabs='<div class="switcher subTabs">'+['note','notes','cards','practice'].map(k=>b('subTab:'+k,labels[k],subjectTab===k?'chosen':'')).join('')+'</div>';
    body=tabs+(subjectTab==='note'?'<div class="headline">'+b('new',ic('plus')+'Новая тетрадь')+'</div>'+list(recent().filter(d=>d.sub===n)):
      subjectTab==='cards'?cards(n):subjectTab==='practice'?practiceList(topics,subName):
      '<div class="headline">'+b('newNote',ic('Plus')+'Новый конспект')+'</div>'+studio.list(n));
  }
  if(page==='Files'){
    actions=b('uploadPdf',ic('FilePlus')+'Добавить PDF','primary');
    body=shelves.records().length?shelves.body():'<div class="zero">'+ic('FilePenLine')+'<h2>Пишите прямо на PDF</h2><p>Откройте лист с заданиями, решите их и скачайте отдельными картинками. Исходный файл останется прежним.</p></div>';
  }
  if(page==='Video'){
    actions=(shelves.records().length?tool('manageNotes',filterMode?'X':'SlidersHorizontal','Фильтры и выбор','outline'):'')+studio.view()+b('materials',ic('FilePlus')+'Из файла','outline');
    body=shelves.records().length?shelves.body():'<div class="zero soundEmpty"><div class="soundWave" aria-hidden="true">'+[8,19,32,14,48,70,42,18,28,47,24,12,34,56,31,20,7].map(h=>'<i style="height:'+h+'px"></i>').join('')+'</div><h2>Запишите первый урок</h2><p>Запишите занятие или выберите аудио и видео из файлов. Конспект, карточки и задачи появятся в своих разделах.</p></div>';
  }
  if(page==='notes'){
    actions=(shelves.records().length?tool('manageNotes',filterMode?'X':'SlidersHorizontal',filterMode?'Скрыть фильтры':'Фильтры и выбор','outline'):'')+
      b('materials',ic('FilePlus')+'Из файла','outline','Создать из файла, фото или текста')+b('newNote',ic('Plus')+'Новый конспект','primary');
    body=shelves.records().length?shelves.body():'<div class="zero">'+ic('BookOpen')+'<h2>Первый конспект</h2><p>Напишите сами или запишите занятие, и Memora подготовит конспект.</p>'+studio.view()+'</div>';
  }
  if(detail){
    back=route==='drill'?['practice','Все задачи']:route==='source'?['Video','Записи уроков']:['notes','Все конспекты'];
    body='<div id="lessonView"></div>';
  }
  if(page==='stats'){actions=b('pomo',ic('Clock')+'Помодоро','primary');body=statistics()}
  if(page==='book'){
    actions=b('importBook',ic('Plus')+'Добавить книгу','primary');
    body='<div id="library">Собираю книги…</div>';
  }
  if(page==='practice'){
    actions=b('Files',ic('FileText')+'Задания PDF','outline');
    body='<div class="switcher subTabs exerciseTabs">'+b('practiceTab:lessons','Из уроков',practiceTab==='lessons'?'chosen':'')+b('practiceTab:books','Из книг',practiceTab==='books'?'chosen':'')+'</div>'+
      (practiceTab==='books'?practiceBooks(state.docs):practiceList(state.lessons,subName));
  }
  if(page==='cards'){
    const n=due().length;
    actions=photoButton()+b('newcard',ic('Plus')+'Карточка','primary');
    body=(state.cards.some(c=>!c.trash)?'<div class="bar deckActions">'+(n?b('study',ic('RotateCcw')+'Повторить сегодня · '+n,'mf-secondary'):'<span class="meta">На сегодня всё повторено</span>')+'<span class="end"></span>'+b('allCards','Все карточки '+ic('ChevronRight'),'allLink')+'</div>':'')+decks(state,subName);
  }
  if(page==='allCards'){
    back=['cards','Наборы карточек'];actions=photoButton()+(shelves.records().length?b('newcard',ic('Plus')+'Карточка','primary'):'');
    body=(due().length?'<div class="bar deckActions review"><div class="em"></div><span class="end"></span>'+b('study','Повторить','outline')+'</div>':'')+shelves.body();
  }
  if(page==='study'){
    back=['endStudy',studyPage.startsWith('lesson:')?'К конспекту':studyPage==='home'?'Сегодня':studyPage.startsWith('sub')?'К предмету':'Все карточки'];body=studyView();
  }
  if(page==='prefs')body=settings();
  if(page==='bin'){
    const count=shelves.bin().length;
    if(count)actions=b('restoreAll',ic('RotateCcw')+'Вернуть всё','outline')+b('emptyBin',ic('Trash2')+'Очистить корзину','danger');
    body=shelves.body();
  }
  if(page==='backups')body='<div class="headline">'+b('backup','Создать копию','primary')+b('folder','Папка копий')+'</div><div id="copies"></div>';
  if(page==='search')body='<input id="query" placeholder="Книги, тетради, уроки и карточки" aria-label="Поиск"><div id="results"></div>';
  delete app.dataset.layout;app.className='mm lake journal'+(focused?' hideNav':'')+(filterMode?' manageMode':'');
  app.dataset.route=route;
  const heading=title?'<div class="pageTop bar"><h1 class="heading">'+esc(title)+'</h1><span class="end"></span>'+actions+'</div>':'';
  toolbarBack=back;
  const content=(phone?mobileHeader(page,back):top(page,focused,back))+'<div class="pageContent">'+heading+body+'</div>';
  replaceView(app,phone,phone?dockKey(page):panelKey(page),()=>phone?dock(page):panel(page),content);
  shelves.bind();
  const shore=app.querySelector('.sideScene');
  if(shore)shore.dataset.sky=lightAt(new Date().getHours());
  arrive(app,origin);
  if(page==='practice'&&practiceTab==='books')bindBooks(state.docs,save);
  if(page==='sync')showConnection();
  if(detail)studio.detail(l,route).catch(showError);
  if(page==='book')library($('#library'),state,save);
  if(page==='backups')backups();
  if(page==='search'){
    const field=$('#query');let books=[];
    bookIndex().then(list=>{if(field.isConnected){books=Array.isArray(list)?list:[];field.oninput()}}).catch(()=>{});
    field.oninput=()=>{
      const q=field.value.trim().toLowerCase();
      $('#results').innerHTML=recent().filter(d=>(d.title+' '+subName(d.sub)).toLowerCase().includes(q)).map(d=>row(d)).join('')+
        books.filter(o=>q&&o.name.toLowerCase().includes(q)&&!state.docs.some(d=>!d.trash&&d.bookId===o.id&&d.title.toLowerCase().includes(q))).map(o=>b('readbook:'+o.id,ic('BookOpen')+esc(o.name),'line')).join('')+
        state.lessons.filter(l=>!l.trash&&(l.title+' '+(l.topic||'')+' '+subName(l.sub)).toLowerCase().includes(q)).map(l=>b('lesson:'+l.id,ic('BookOpen')+esc(l.topic||l.title),'line')).join('')+
        state.cards.filter(c=>!c.trash&&q&&(c.q+' '+c.a).toLowerCase().includes(q)).map(c=>b('question:'+c.id,ic('cards')+esc(c.q),'line')).join('')||'Ничего не найдено';
    };field.oninput();field.onkeydown=e=>{if(e.key==='Enter')$('#results button')?.click()};field.focus();
  }
}
async function open(d,initialTask=null){
  if(board||!d||d.trash)return;
  d.updated=Date.now();
  if(d.bookId&&bookStatus(state,d.bookId)==='unread')setBookStatus(state,d.bookId,'reading');
  save();
  activityView(d.bookId&&d.layout!=='write'?'read':d.worksheet?'tasks':'write');
  board=openBoard({d,initialTask,toPractice:async()=>{await board.close();board=null;practiceTab='books';render('practice')},readingStyle:d.bookId?(state.readingStyle??={}):null,bookState:()=>bookStatus(state,d.bookId),changeStatus:value=>{setBookStatus(state,d.bookId,value);save()},
    deleteBook:()=>shelves.deleteBook(bookEntry(d.bookId),async()=>{await board.close();board=null}),
    rename:()=>editDoc(d),remove:async()=>{if(!shelves.canMove([d]))return;await board.close();board=null;shelves.moved([d])},analyze:studio.materials,settings:state.settings,save,subject:subName(d.sub),card:()=>editCard(d.sub,null,null,d),back:async()=>{
    const old=board;await old.close();board=null;render(page==='search'?'home':page);
  }});
}
async function handle(action,initialPhoto){
  if(action==='pomo')return showPomo();
  if(board)return board.action(action);
  const [a,id]=action.split(':');
  const d=state.docs.find(d=>d.id===id),c=state.cards.find(c=>c.id===id),sub=page.startsWith('sub')?+page.slice(3):0;
  if(shelves.act(a,id))return;
  switch(a){
    case 'practiceTab':practiceTab=id;return render('practice');
    case 'solveBook':case 'sourceBook':case 'hideBookTask':{
      const task=d?.exercises?.[action.split(':')[2]];
      if(!task||d.trash)return;
      if(a==='hideBookTask'){
        task.hidden=true;save();render('practice');
        return notify('Задание скрыто',()=>{delete task.hidden;save();if(!board)render('practice')});
      }
      d.at=task.page;d.layout='read';d.scroll=0;d.textOffset=0;d.readPart=0;
      return open(d,a==='solveBook'?task:null);
    }
    case 'syncNow':case 'pair':case 'pairText':case 'unpair':return pairing(a);
    case 'focusMenu':{
      focused=!focused;app.classList.toggle('hideNav',focused);
      $('.mf-top').outerHTML=top(page,focused,toolbarBack);
      $('.mf-hide').focus({preventScroll:true});return;
    }
    case 'manageNotes':filterMode=!filterMode;shelves.reset();return render(page);
    case 'subTab':subjectTab=id;return render(page);
    case 'newNote':return studio.manual(page.startsWith('sub')?sub:-1);
    case 'linkcard':return editCard(studio.find(id).sub,null,studio.find(id));
    case 'favorites':render('recent');shelves.act('filter','star');return;
    case 'toggleSubjects':state.settings.folded=!state.settings.folded;save();return render(page);
    case 'newsub':return subjectDialog();
    case 'removeSubject':return dropSubject(id==null?sub:+id);
    case 'editSubject':return subjectDialog(id==null?sub:+id);
    case 'uploadPdf':return dialog('Добавить задания','<label>PDF с заданиями<input id="pdfUpload" type="file" accept=".pdf" required></label>'+subOptions(),fields=>{
      const file=$('#pdfUpload').files[0];if(!file)return false;
      const work=newDoc(file.name.replace(/\.pdf$/i,''),+fields.subject);
      app.inert=true;notify('Открываю PDF…');
      importPdf(file,work).then(()=>{state.docs.push(work);save();notify('');return open(work)}).catch(showError).finally(()=>app.inert=false);
    },'Открыть');
    case 'jump':case 'choose':case 'judge':case 'advance':case 'solution':case 'restart':case 'newTask':
    case 'record':case 'materials':case 'remember':case 'lessonFolder':case 'seek':case 'correct':case 'taskEdit':case 'enlarge':case 'copycode':case 'retryLesson':return studio.action(a,id);
    case 'deck':{
      const group=cardGroups(state,subName).get(id);if(!group)return;
      return beginStudy(group.cards,page,group.name,group.link);
    }
    case 'studylesson':{
      const lesson=studio.find(id);
      return beginStudy(state.cards.filter(c=>c.lesson===id&&!c.trash),page,lesson.topic||lesson.title,lesson);
    }
    case 'retryCards':return beginStudy(again,studyPage,studyTitle,studySource);
    case 'endStudy':return render(studyPage);
    case 'deleteBook':return shelves.deleteBook(bookEntry(id));
    case 'bookBin':render('bin');return shelves.act('filter','volume');
    case 'importBook':return addBook(()=>{save();render('book')},old=>shelves.moved([old],false));
    case 'readbook':{
      const item=findBook(id);if(!item)return;
      let doc=recent().find(r=>r.bookId===id);
      if(!doc){
        if(!state.settings.skipLibrarySubject&&!state.subjects.includes('Литература'))state.subjects.push('Литература');
        doc={...newDoc(item.name,state.subjects.indexOf('Литература')),bookId:id,at:1,layout:'read'};
        state.docs.push(doc);save();
      }
      return open(doc);
    }
    case 'doc':return open(d);
    case 'add':return menu(sub);
    case 'new':return editDoc(null,sub);
    case 'edit':return editDoc(d);
    case 'photoCards':{
      const filter=$('#subjectFilter')?.value;
      const selected=page.startsWith('sub')?sub:filter&&filter!=='*'?+filter:-1;
      return photoCards({initialPhoto,select:subOptions(selected),existing:()=>state.cards,commit:(pairs,subject)=>{
        state.cards.unshift(...pairs.map(c=>newCard(c.q,c.a,subject)));
        save();shelves.reset();
        render(page.startsWith('sub')&&subject===sub?page:'cards');
        notify('Добавлено в повторение · '+pairs.length);
      }});
    }
    case 'newcard':return editCard(page==='allCards'&&$('#subjectFilter')?.value&&$('#subjectFilter').value!=='*'?+$('#subjectFilter').value:sub);
    case 'editcard':return editCard(c.sub,c);
    case 'study':case 'question':{
      const set=c?[c]:page==='allCards'?shelves.practice():due().filter(c=>!page.startsWith('sub')||c.sub===sub);
      const lesson=c?.lesson?state.lessons.find(o=>o.id===c.lesson&&!o.trash):null;
      return beginStudy(set,page,lesson?.topic||'',lesson);
    }
    case 'show':answer=true;return render('study');
    case 'forgot':case 'hard':case 'easy':{
      if(!study?.length||!answer)return;
      const current=study.shift(),days=[1,3,7,14,30,60,90];
      const next=new Date();next.setHours(0,0,0,0);
      if(a==='forgot'){current.step=0;again.push(current)}
      if(a==='hard')current.step=Math.max(0,current.step-1);
      next.setDate(next.getDate()+days[current.step]);
      if(a==='easy')current.step=Math.min(days.length-1,current.step+1);
      current.due=+next;answer=false;save();notify('Следующий показ '+next.toLocaleDateString('ru'));return render('study');
    }
    case 'editorTime':state.settings.editorTime=state.settings.editorTime===false;save();return render(page);
    case 'penOnly':state.settings.penOnly=!state.settings.penOnly;save();return render(page);
    case 'hideExamples':return confirmAction('Убрать примеры?','Учебные примеры вместе с внесёнными изменениями перейдут в корзину.',()=>{
      state.docs.filter(d=>d.example!=null).forEach(d=>d.trash=true);
      state.cards.filter(c=>c.example).forEach(c=>c.trash=true);save();render('home');
    },'Убрать');
    case 'backup':await flush();await call('backup');notify('Копия создана');return backups();
    case 'folder':return call('folder');
    case 'load':if(playing()||state.lessons.some(l=>['upload','busy'].includes(l.stage)))return notify('Дождитесь окончания записи и разбора уроков');return confirmAction('Восстановить копию?','Сначала Memora создаст копию текущих данных. Затем откроется версия от '+id.slice(0,10)+'.',async()=>{
      await flush();app.inert=true;
      try{await call('restore',{name:id});await start();notify('Данные восстановлены')}
      finally{app.inert=false}
    },'Восстановить');
    default:return render(['lesson','source','drill'].includes(a)?action:a);
  }
}
app.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-go]');if(btn&&!closing)handle(btn.dataset.go).catch(showError);
});
document.addEventListener('paste',e=>{
  if(board||modal.open||closing||!['cards','allCards'].includes(page)||e.target.matches('textarea,input,[contenteditable]'))return;
  const image=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));
  if(image){e.preventDefault();handle('photoCards',image).catch(showError)}
});
document.addEventListener('keydown',e=>{
  if(board||modal.open||!state)return;
  if(e.key==='Escape'&&focused){e.preventDefault();handle('focusMenu');return}
  if(page==='study'&&!e.ctrlKey&&!e.altKey&&!e.repeat){
    const action=e.key==='Escape'?'endStudy':!study?.length?null:answer?{1:'forgot',2:'hard',3:'easy'}[e.key]:e.code==='Space'?'show':null;
    if(action){e.preventDefault();handle(action).catch(showError);return}
  }
  if(e.ctrlKey&&e.code==='KeyK'){e.preventDefault();render('search')}
  if(e.ctrlKey&&e.code==='KeyN'){e.preventDefault();editDoc()}
  if(e.key==='Escape'){
    if(page.startsWith('lesson:')||page.startsWith('drill:')||page.startsWith('source:')||page==='allCards')return $('.mf-top button').click();
    if($('#filterText')||$('#rows')){
      if($('.selectionbar')){shelves.act('selectRows');return}
      if($('#filterText')?.value){shelves.act('clearFilter');return}
    }
    render('home');
  }
});
initHost(async()=>{closing=true;stopActivity();try{await finishBook();await finishCapture();if(board)await board.prepareClose();await flush()}catch(e){closing=false;throw e}});
window.addEventListener('memoraBack',()=>{
  if(app.inert)return;
  if(modal.open){if(!modal.dataset.publishing)modal.close();return}
  if(board){if(app.classList.contains('fullCode')){$('.zoomCode').click();return}if(app.classList.contains('coding')){handle('code').catch(showError);return}if(app.classList.contains('focus')){app.classList.remove('focus');return}if(!$('#textedit').hidden)$('#textedit').blur();else if(!$('#flyout').hidden)$('#flyout').hidden=true;else handle('back').catch(showError);return}
  if(page==='home')call('background');
  else if(toolbarBack)handle(toolbarBack[0]).catch(showError);
  else render(page.startsWith('sub')?'topics':'home');
});
async function start(target='home',first=true){
  const records=await read('meta:app');
  if(records.length)state=records[0][1];
  else{state=phone?{subjects:[...cats],docs:[],lessons:[],cards:[],settings:{}}:sample();state.cards.forEach(c=>c.example=true);save();await flush()}
  if(!state.settings.subjectsReady){
    for(const name of ['Информатика','Русский язык','Профильная математика · ЕГЭ'])if(!state.subjects.includes(name))state.subjects.push(name);
    state.settings.subjectsReady=true;save();
  }
  useCatalog(state);
  initActivity(state,save);initPomo(state,save);
  shelves=organize({state,save,render,page:()=>page,subName,due});
  studio?.close();studio=lessonStudio({state,save,subOptions,subName,newCard,render,page:()=>page});
  await studio.updateIndex();await flush();
  render(target);
  if(first){
    ready();
    connect({
      safe:()=>!app.inert&&!board&&!modal.open&&!playing()&&!closing&&!['study','search'].includes(page)&&
        !/^(lesson|drill|source):/.test(page)&&!$('.selectionbar')&&!$('#notice.interactive')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&
        !state.lessons.some(l=>['upload','busy','recording'].includes(l.stage)),
      checkpoint:checkpointActivity,
      reload:()=>start(page.startsWith('sub')?'topics':page,false)
    });
  }
}
start().catch(e=>{app.innerHTML='<div class="empty">Не удалось открыть тетради. '+esc(e.message)+'</div>';console.error(e)});
