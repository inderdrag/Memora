import {b,cover,colors} from './lake';
import {entry,shortDate} from './catalog';
import {phone,app,$,ic,esc,tool,call,flush,dialog,modal,notify,showError} from './shared';

const kind=o=>o.shelfKey?'Книга':o.recording?'Запись урока':o.pages?o.worksheet?'Задания PDF':o.bookId?'Тетрадь книги':'Тетрадь':o.q!=null?'Карточка':o.file?(o.stage==='done'?'Урок с записью':'Запись урока'):'Конспект';
const name=o=>o.topic||o.title||o.q||'Без названия';
const normalize=s=>s.toLocaleLowerCase('ru').replaceAll('ё','е').trim();
const time=t=>{
  if(!t)return '';
  const d=new Date(t),now=new Date();now.setHours(0,0,0,0);
  return t>=now?d.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'}):t>=+now-86400000?'Вчера':d.toLocaleDateString('ru',{day:'numeric',month:'short'});
};
const waiting=o=>phone&&o.stage==='busy'&&/Ожидаем Memora|Подключите ПК/.test(o.message);
const pickable=o=>!o.stage||['done','error'].includes(o.stage)||waiting(o);
export function organize({state,save,render,page,subName,due}){
  const entries=()=>state.lessons.filter(l=>l.recordingBin).map(l=>l.recordingBin);
  const volumes=()=>Object.values(state.bookBin||{});
  const all=()=>[...state.docs,...state.cards,...state.lessons,...entries(),...volumes()];
  const bin=()=>{
    const grouped=new Set(volumes().map(o=>o.id));
    return all().filter(o=>o.trash&&(!o.pages||!grouped.has(o.trashParent)));
  };
  const item=id=>all().find(o=>o.id===id);
  const selected=new Set();
  let selecting=false,query='',filter='all',sort='recent',subFilter='*',hostPage,visible=[];
  function reset(){
    selected.clear();selecting=false;query='';filter='all';subFilter='*';sort='recent';
  }
  // Only descendants that followed their parent participate in restore/purge.
  function family(rows,trash){
    const members=new Map(rows.filter(Boolean).map(o=>[o.id,o]));
    for(const d of state.docs){
      if(trash||!d.trash||!d.trashParent||!members.has(d.trashParent))continue;
      members.set(d.id,d);
    }
    for(const o of [...state.lessons,...state.cards]){
      const parent=trash?(o.lesson||o.sourceDoc):o.trashParent;
      if(parent&&members.has(parent)&&!!o.trash!==trash)members.set(o.id,o);
    }
    return [...members.values()];
  }
  function canMove(rows){
    if(family(rows,true).some(o=>!pickable(o))){
      notify('У этого материала ещё идёт разбор. Дождитесь его завершения.');return false;
    }
    return true;
  }
  function discard(rows,fromRecordings=false){
    const lessons=rows.filter(l=>l?.stage&&pickable(l));
    if(!lessons.length)return moved(rows);
    const audioOnly=fromRecordings&&lessons.every(l=>l.stage==='done'&&l.file);
    const cards=family(lessons,true).filter(o=>o.q!=null);
    const many=lessons.length>1,token=many?'записи':'запись';
    const intro=many?'Уроков выбрано · '+lessons.length:esc(lessons[0].title);
    const choices=audioOnly?
      '<label class="discardOption"><input type="radio" name="scope" value="file" checked><span>Только '+token+'<small>Конспекты, расшифровки, задания и карточки останутся.</small></span></label>'+
      '<label class="discardOption"><input type="radio" name="scope" value="all"><span>'+(many?'Уроки целиком':'Весь урок')+'<small>Вместе с конспектом, расшифровкой и заданиями.</small></span></label>':
      '<p class="tip">'+(lessons.some(waiting)?'Разбор будет отложен. После восстановления его можно запустить снова.':lessons.some(l=>l.file||l.recordingBin)?'Записи, конспекты и задания этих уроков тоже попадут в корзину.':'Задания будут перемещены вместе с конспектом.')+'</p>';
    dialog(audioOnly?'Что убрать в корзину?':many?'Убрать уроки?':'Убрать урок?', '<p class="discardTitle">'+intro+'</p>'+choices+
      (cards.length?'<p id="includeLinked" class="tip" '+(audioOnly?'hidden':'')+'>Вместе с конспектом в корзину попадут связанные карточки · '+cards.length+'</p>':''),
      fields=>{
        $('#playback')?.pause();
        if(audioOnly&&fields.scope==='file'){
          const movedFiles=lessons.map(l=>{
            const r={id:'rec-'+l.id,recording:l.id,file:l.file,title:l.title,sub:l.sub,trash:Date.now()};
            l.recordingBin=r;delete l.file;return r;
          });
          save();reset();render('Video');
          notify(many?'Записи в корзине':'Запись в корзине',()=>moved(movedFiles,false));return;
        }
        moved(rows);
      },'В корзину');
    const linked=$('#includeLinked');
    if(linked)for(const input of modal.querySelectorAll('[name=scope]'))input.onchange=()=>{
      linked.hidden=input.value!=='all';
    };
    modal.querySelector('[type=submit]').classList.add('danger');
    modal.querySelector('footer [data-go=cancel]').focus();
  }
  function deleteBook(book,close){
    if(!book)return notify('Книга ещё открывается. Попробуйте через секунду.');
    const docs=state.docs.filter(d=>!d.trash&&book.bookIds.includes(d.bookId));
    const dependents=family(docs,true);
    if(!canMove(docs))return;
    const counts=[
      ['Тетради',docs.length],
      ['Задания из книги',docs.reduce((n,d)=>n+Object.keys(d.exercises||{}).length,0)],
      ['Конспекты',dependents.filter(o=>o.stage).length],
      ['Карточки',dependents.filter(o=>o.q!=null).length]
    ].filter(([,n])=>n).map(([label,n])=>label+' · '+n);
    dialog('Удалить книгу?', '<p class="shelfTitle">'+esc(book.title)+'</p>'+
      (counts.length?'<div class="shelfLinked">В корзину вместе с книгой попадут связанные материалы.<strong>'+counts.join(' &nbsp; ')+'</strong></div>':'')+
      '<p class="tip">Всё можно восстановить из корзины. Исходный файл на устройстве останется на месте.</p>',()=>{
        const move=async()=>{
          if(close)await close();
          (state.bookBin??={})[book.shelfKey]=book;
          moved([book,...docs],true,'book');
        };
        move().catch(showError);
      },'В корзину');
    modal.querySelector('[type=submit]').classList.add('danger');
    modal.querySelector('footer [data-go=cancel]').focus();
  }
  function moved(rows,trash=true,target){
    if(trash&&!canMove(rows))return;
    if(!trash)rows=[...rows,...rows.filter(o=>o.recording).map(o=>item(o.recording)).filter(o=>o?.trash)];
    if(!trash){
      const ids=new Set(rows.filter(o=>o?.bookId&&!o.shelfKey).map(o=>o.bookId));
      rows=[...rows,...volumes().filter(book=>book.bookIds.some(id=>ids.has(id)))];
    }
    const changed=family(rows,trash).filter(o=>o&&pickable(o)&&!!o.trash!==trash);
    const ids=new Set(changed.map(o=>o.id)),stamp=Date.now();
    if(!changed.length)return;
    for(const o of changed){
      if(o.recording&&!trash){
        const owner=state.lessons.find(l=>l.id===o.recording);
        if(owner){owner.file=o.file;delete owner.recordingBin;owner.trash=false}
      }else{
        if(waiting(o)){o.sent=false;o.stage='error';o.message='Разбор отложен. Нажмите «Дополнить и повторить».'}
        if(o.shelfKey&&!trash)delete state.bookBin[o.shelfKey];
        const parent=o.lesson||o.sourceDoc||(o.pages&&o.bookId&&rows.find(v=>v.shelfKey&&v.bookIds.includes(o.bookId))?.id);
        if(trash&&parent&&ids.has(parent))o.trashParent=parent;
        else delete o.trashParent;
        o.trash=trash?stamp:false;
      }
    }
    save();selected.clear();selecting=false;
    if(target||!app.classList.contains('workspace')||trash)render(target||(app.classList.contains('workspace')?'note':page().startsWith('source:')?'Video':page().startsWith('lesson:')?'notes':page()));
    if(changed[0].shelfKey&&trash){
      const book=changed[0];
      notify('Книга в корзине',()=>{if(item(book.id)===book&&book.trash===stamp)moved([book],false)});
      return;
    }
    const what=changed.length===1?'«'+name(changed[0]).slice(0,45)+'»':'Выбрано · '+changed.length;
    notify(trash?(changed.length===1?what+' в корзине':'Перемещено в корзину · '+changed.length):'Восстановлено · '+changed.length,trash?()=>{
      moved(changed.filter(o=>item(o.id)===o&&o.trash===stamp),false);
    }:null);
  }
  function remove(rows){
    const list=family(rows,false).filter(o=>o?.trash&&pickable(o));if(!list.length)return;
    const count=rows.length,hasBooks=list.some(o=>o.shelfKey),hasLessons=list.some(o=>o.stage),hasMedia=list.some(o=>o.recording);
    const title=hasBooks&&filter==='volume'&&count>1?'Удалить книги навсегда?':count===bin().length&&count>1?'Очистить корзину?':count===1?'Удалить навсегда?':'Удалить выбранное?';
    const desc=count===1?'«'+esc(name(list[0]).slice(0,140))+'»':'Материалов для удаления — '+count;
    dialog(title,'<p>'+desc+'</p><p class="tip">Вернуть из корзины уже не получится. '+(hasBooks?'Книги и связанные с ними материалы будут удалены из Memora. ':'')+(hasLessons?'Записи и снимки этих уроков тоже удалятся. Карточки, перемещённые вместе с ними, тоже будут удалены. ':'')+(hasMedia&&!hasLessons?'Аудио и видео удалятся и на связанном устройстве после обмена. Конспект и карточки сохранятся. ':'')+'Оригиналы книг, исходные PDF и старые резервные копии сохранятся.</p>',()=>{
      purge(list).catch(showError);
    },count===1?'Удалить навсегда':'Удалить навсегда · '+count);
    modal.querySelector('[type=submit]').classList.add('danger');
    modal.querySelector('footer [data-go=cancel]').focus();
  }
  async function purge(list){
    app.inert=true;notify('');
    try{
      await flush();
      const ids=new Set(list.filter(o=>o.trash&&item(o.id)===o).map(o=>o.id));
      if(ids.size!==list.length)throw Error('Состав корзины изменился. Откройте её ещё раз.');
      const keep=o=>!ids.has(o.id);
      const detach=o=>{
        const update={};
        for(const k of ['sourceDoc','lesson','trashParent'])if(ids.has(o[k]))update[k]=undefined;
        return Object.keys(update).length?{...o,...update}:o;
      };
      const books=list.filter(o=>o.shelfKey);
      const bookBin={...state.bookBin},excludedBooks={...state.excludedBooks},bookMarks={...state.bookMarks};
      const bookIds=new Set(books.flatMap(o=>o.bookIds));
      for(const book of books){
        delete bookBin[book.shelfKey];
        excludedBooks[book.shelfKey]=true;
        for(const id of book.bookIds)delete bookMarks[id];
      }
      // A notebook moved to the bin before this book must remain independently recoverable.
      const docs=state.docs.filter(keep).map(d=>bookIds.has(d.bookId)?{...d,bookId:undefined,layout:'write'}:d),lessons=state.lessons.filter(keep).map(detach);
      const cards=state.cards.filter(keep).map(detach);
      const media=new Set(list.filter(o=>o.recording&& !ids.has(o.recording)).map(o=>o.recording));
      function strip(l){
        delete l.recordingBin;delete l.file;delete l.video;delete l.sound;delete l.noAudio;
        l.recordingDeleted=Date.now();return l;
      }
      const data={...state,docs,bookBin,excludedBooks,bookMarks,lessons:lessons.map(l=>media.has(l.id)?strip({...l}):l),cards};
      const left=await call('purge',{meta:JSON.stringify(data),volumes:JSON.stringify(books.filter(o=>o.own).map(o=>o.bookId)),recordings:JSON.stringify([...media]),pages:JSON.stringify(list.flatMap(o=>o.pages||[])),
        works:JSON.stringify(list.flatMap(o=>[...(o.worksheet?[o.id]:[]),...Object.keys(o.codeLibs||{}),...(o.exerciseStore?[o.exerciseStore]:[]),...new Set(Object.values(o.exercises||{}).map(t=>t.clipStore).filter(Boolean))])),notes:JSON.stringify(list.filter(o=>o.stage).map(o=>o.id))});
      for(const l of lessons)if(media.has(l.id))strip(l);
      Object.assign(state,{docs,bookBin,excludedBooks,bookMarks});
      state.cards=state.cards.filter(keep).map(detach);
      state.lessons.splice(0,state.lessons.length,...state.lessons.filter(keep).map(detach));
      save();await flush();reset();render(page());
      if(left?.length){
        if(phone)return notify('Часть медиафайлов занята. Закройте проигрыватель.');
        dialog('Часть файлов занята','<p>Записи удалены из списка. Закройте проигрыватель и проверьте папки оставшихся файлов.</p>'+left.map(id=>b('left:'+id,ic('FolderOpen')+'Папка урока','menuitem')).join(''));
        modal.querySelectorAll('[data-go^="left:"]').forEach(btn=>btn.onclick=()=>call('lessonFolder',{lesson:btn.dataset.go.split(':')[1]}));
      }else notify(bin().length?'Удалено · '+ids.size:'Корзина очищена');
    }finally{app.inert=false}
  }
  function row(o,compact=false){
    const gone=!!o.trash,doc=!!o.pages,card=o.q!=null,check=selecting&&!compact,selectedNow=selected.has(o.id);
    const source=page()==='Video'&&o.stage==='done';
    const label=source?o.title:name(o),ref=doc?'doc':card?'question':source?'source':'lesson';
    if(o.stage==='done'&&!gone&&!check&&(page()==='notes'||source)){
      const subject=subName(o.sub);
      const duration=Number(o.duration)||0;
      const info=[subject,shortDate(o.created),source?(o.video?'Видео':'Аудио')+(duration?' · '+Math.floor(duration/60)+':'+String(duration%60).padStart(2,'0'):''):''].filter(Boolean).join(' · ');
      return '<div class="resource bar journalRow" data-item="'+o.id+'">'+entry(ref+':'+o.id,source?'audio':'notes',label,info,subject,'lessonRow')+
        (source?tool('removeRecording:'+o.id,'Trash2','Удалить запись','remove'):tool('trash:'+o.id,'Trash2','В корзину','remove'))+'</div>';
    }
    const symbol=doc&&!o.worksheet&&!o.bookId?cover(Math.max(0,o.sub)%4,true):'<span class="fileKind">'+ic(o.worksheet?'FileText':o.bookId?'BookOpen':card?'cards':'Video')+'</span>';
    const details=o.shelfKey?[]:[subName(o.sub)];
    if(gone||compact||page()==='recent'||page().startsWith('sub'))details.push(kind(o));
    if(o.shelfKey){
      const n=state.docs.filter(d=>d.trashParent===o.id).length;
      if(n)details.push('Тетради: '+n);
    }
    if(!gone&&doc)details.push(o.bookId?'Стр. '+o.at:'Лист '+(o.active+1)+' из '+o.pages.length);
    if(!gone&&card)details.push(o.due<=Date.now()?'К повторению':new Date(o.due).toLocaleDateString('ru'));
    if(!gone&&o.example!=null)details.push('Пример');
    const tick=check?'<span class="tick">'+ic(selectedNow?'SquareCheck':'Square')+'</span>':'';
    const inside=tick+symbol+'<span class="rowText"><strong>'+esc(label)+'</strong><span class="meta">'+esc(details.join(' · '))+'</span></span>'+
      (o.stage&&!gone?'<span class="time" id="progress-'+o.id+'">'+esc(o.stage==='done'?'Готово':o.stage==='error'?'Проверить':o.message||'В работе')+'</span>':
      '<span class="time">'+(gone?(typeof o.trash==='number'?time(o.trash):''):time(o.updated||o.created))+'</span>');
    const button=gone&&!check?'<div class="line">'+inside+'</div>':b((check?'mark':ref)+':'+o.id,inside,'line'+(o.stage?' lessonRow':''),esc(label));
    let actions='';
    if(compact)actions=tool('doc:'+o.id,'ChevronRight','Открыть','goRow');
    else if(!check){
      if(gone)actions=b('restore:'+o.id,ic('RotateCcw')+'<span class="wideLabel">Вернуть</span>','outline','Восстановить')+tool('purge:'+o.id,'Trash2','Удалить навсегда','remove');
      else{
        if(doc)actions+=tool('pin:'+o.id,'Star',o.pin?'Убрать из избранного':'В избранное',o.pin?'starred':'');
        if(card&&o.sourceDoc&&state.docs.some(d=>d.id===o.sourceDoc&&!d.trash))actions+=tool('doc:'+o.sourceDoc,'NotebookPen','Открыть тетрадь');
        if(card&&o.lesson&&state.lessons.some(l=>l.id===o.lesson&&!l.trash))actions+=tool('lesson:'+o.lesson,'NotebookText','Открыть конспект');
        if(doc||card)actions+=tool((card?'editcard:':'edit:')+o.id,'SquarePen',card?'Изменить карточку':'Изменить название или предмет');
        if(pickable(o))actions+=tool((card?'trashcard:':'trash:')+o.id,'Trash2','В корзину','remove');
      }
    }
    return `<div class="row bar resource ${selectedNow&&check?'checked':''}" data-item="${o.id}">${button}${actions}</div>`;
  }
  function records(){
    const p=page();
    if(p==='bin')return bin().sort((a,b)=>+b.trash- +a.trash);
    if(p==='allCards')return state.cards.filter(o=>!o.trash);
    if(p==='Video')return state.lessons.filter(o=>!o.trash&&!o.manual&&(o.file||o.stage!=='done'));
    if(p==='notes')return state.lessons.filter(o=>!o.trash);
    return state.docs.filter(o=>!o.trash&&(p==='Files'?o.worksheet:p==='recent'?true:!o.worksheet));
  }
  function body(){
    const p=page();if(p!==hostPage){reset();hostPage=p}
    if(p==='bin'&&filter==='volume'&&!volumes().length)filter='all';
    const rows=records(),gone=p==='bin',cards=p==='allCards',lessons=p==='Video'||p==='notes';
    if(!rows.length){
      visible=[];
      if(gone)return '<div class="zero">'+ic('Trash2')+'<h2>Корзина пуста</h2><p>Удалённые материалы появятся здесь. Вы сможете вернуть их или удалить навсегда.</p></div>';
      if(p==='Files'||lessons)return '';
      return '<div class="zero">'+ic(cards?'cards':'NotebookPen')+'<h2>'+(cards?'Пока нет карточек':'Здесь появятся ваши тетради')+'</h2><p>'+(cards?'Добавьте первый вопрос и ответ для самопроверки.':'Откройте чистый лист и начните писать.')+'</p>'+b(cards?'newcard':'new',ic('Plus')+(cards?'Создать карточку':'Новая тетрадь'),'primary')+'</div>';
    }
    const options=gone?[['all','Все'],...(volumes().length?[['volume','Книги']]:[]),['doc','Тетради'],['Files','PDF'],['cards','Карточки'],['Video','Уроки']]:cards?[['all','Все'],['today','К повторению'],['later','На потом']]:p==='note'?[['all','Все'],['star','Избранное'],['plain','Мои тетради'],['book','Из книг']]:[];
    const subjects=[...new Set(rows.map(o=>o.sub))].sort((a,b)=>a-b);
    if(!subjects.includes(+subFilter))subFilter='*';
    const tabs=options.map(([k,t])=>b('filter:'+k,(k==='star'?ic('Star'):'')+t,filter===k?'chosen':'')).join('');
    const fields='<div class="find">'+ic('Search')+'<input type="search" id="filterText" placeholder="'+(cards?'Найти вопрос или ответ':lessons?'Найти по теме':'Найти по названию')+'" aria-label="Фильтр списка" value="'+esc(query)+'"></div>'+
      (subjects.length>1?'<select id="subjectFilter" aria-label="Фильтр по предмету"><option value="*">Все предметы</option>'+subjects.map(i=>'<option value="'+i+'" '+(+subFilter===i?'selected':'')+'>'+esc(subName(i))+'</option>').join('')+'</select>':'')+
      (!gone?'<select id="sort" aria-label="Сортировка"><option value="recent">Сначала новые</option><option value="name" '+(sort==='name'?'selected':'')+'>По алфавиту</option><option value="old" '+(sort==='old'?'selected':'')+'>Сначала старые</option></select>':'');
    return `<div class="organizer ${lessons?'lessonShelf':''}"><div class="bar findbar">${fields}</div><div class="bar listnav"><div class="switcher">${tabs}</div><span class="end"></span>${b('selectRows',selecting?'Отмена':ic('ListChecks')+'Выбрать','outline')}</div><div id="rows"></div></div>`;
  }
  function paint(){
    const root=$('.organizer #rows');if(!root)return;
    const p=page(),gone=p==='bin',filterText=normalize(query);
    visible=records().filter(o=>{
      if(subFilter!=='*'&&o.sub!==+subFilter)return false;
      if(!normalize([o.title,o.topic,o.q,o.a,subName(o.sub)].join(' ')).includes(filterText))return false;
      return filter==='all'||({volume:!!o.shelfKey,star:o.pin,plain:o.pages&&!o.bookId&&o.example==null,book:!!o.bookId,doc:o.pages&&!o.worksheet,Files:o.worksheet,Video:o.stage||o.recording,cards:o.q!=null,today:o.due<=Date.now(),later:o.due>Date.now()})[filter];
    });
    if(sort==='name')visible.sort((a,b)=>name(a).localeCompare(name(b),'ru',{numeric:true}));
    else if(!gone&&p!=='allCards')visible.sort((a,b)=>(sort==='old'?1:-1)*((a.updated||a.created)-(b.updated||b.created)));
    else if(sort==='old')visible.reverse();
    if(p==='allCards'){
      const n=visible.filter(o=>o.due<=Date.now()).length,btn=$('.review [data-go=study]');
      if(btn){btn.disabled=!n;btn.innerHTML='Повторить · '+n+ic('arrow');$('.review .em').textContent=n?'Карточки на сегодня':'В этом списке всё повторено'}
    }
    if(gone&&filter==='volume'){
      for(const [key,icon,title] of [['restoreAll','RotateCcw','Вернуть книги'],['emptyBin','Trash2','Удалить книги']]){
        const btn=app.querySelector('[data-go="'+key+'"]');
        if(btn){btn.innerHTML=ic(icon)+title;btn.disabled=!visible.length}
      }
    }
    const choices=visible.filter(pickable),allChecked=choices.length&&choices.every(o=>selected.has(o.id));
    const bar=selecting?'<div class="bar selectionbar">'+b('markall',allChecked?'Снять выделение':'Выбрать все','outline')+'<strong>Выбрано · '+selected.size+'</strong><span class="end"></span>'+(gone?b('restoreMany','Вернуть','outline')+b('purgeMany','Удалить навсегда','danger'):b('trashMany',ic('Trash2')+'В корзину','danger'))+'</div>':'';
    root.innerHTML=bar+(visible.length?visible.map(o=>row(o)).join(''):'<div class="zero"><p>По этим условиям ничего не найдено.</p>'+b('clearFilter','Сбросить фильтры','outline')+'</div>');
    root.querySelectorAll('.selectionbar button:not([data-go=markall])').forEach(el=>el.disabled=!selected.size);
    for(const el of root.querySelectorAll('[data-go^="mark:"]')){
      const id=el.dataset.go.slice(5);el.disabled=!pickable(item(id));el.setAttribute('aria-pressed',selected.has(id));
    }
  }
  function bind(){
    if(!$('#rows')||!$('#filterText'))return;
    $('#filterText').oninput=e=>{query=e.target.value;selected.clear();paint()};
    if($('#subjectFilter'))$('#subjectFilter').onchange=e=>{subFilter=e.target.value;selected.clear();paint()};
    if($('#sort'))$('#sort').onchange=e=>{sort=e.target.value;paint()};
    paint();
  }
  function act(a,id){
    const o=item(id),many=[...selected].map(item).filter(Boolean);
    switch(a){
      case 'pin':o.pin=!o.pin;save();paint();notify(o.pin?'Добавлено в избранное':'Убрано из избранного');break;
      case 'clearFilter':reset();render(page());break;
      case 'filter':filter=id;selected.clear();render(page());break;
      case 'selectRows':selecting=!selecting;selected.clear();render(page());break;
      case 'mark':if(selected.has(id))selected.delete(id);else selected.add(id);paint();break;
      case 'markall':{
        const choices=visible.filter(pickable),clear=choices.every(o=>selected.has(o.id));
        choices.forEach(o=>clear?selected.delete(o.id):selected.add(o.id));paint();break;
      }
      case 'removeRecording':discard([o],true);break;
      case 'trash':case 'trashcard':discard([o],page()==='Video');break;
      case 'trashMany':discard(many,page()==='Video');break;
      case 'restore':moved([o],false);break;
      case 'restoreMany':moved(many,false);break;
      case 'restoreAll':moved(filter==='volume'?visible:bin(),false);break;
      case 'purge':remove([o]);break;
      case 'purgeMany':remove(many);break;
      case 'emptyBin':remove(filter==='volume'?visible:bin());break;
      default:return false;
    }
    return true;
  }
  return {body,bind,act,bin,row,reset,moved,canMove,records,deleteBook,practice:()=>visible.filter(o=>o.q&&!o.trash&&o.due<=Date.now())};
}
