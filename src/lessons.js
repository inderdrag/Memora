import {phone} from './shared';
import {app,$,modal,esc,ic,tool,uid,notify,dialog,showError,flush,put,call,read} from './shared';
import {b,lakeArt} from './lake';
import {imageBlob} from './worksheet';
import {outline} from './outline';
import {notes,sources} from './notes';
import {verifyExercises} from './algebra';
import {exercise,practiceAction,indexNote} from './practice';
import {header,shortDate} from './catalog';
import {record,remember,preview,playing,attachPhoto,writeBytes} from './capture';

const lessonTime=l=>new Date(l.created).toLocaleDateString('ru',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
const rows=(name,title,value='',n=3)=>`<label>${title}<textarea name="${name}" rows="${n}">${esc(value)}</textarea></label>`;
const titleField=(value='')=>`<label>Название<input name="title" maxlength="100" placeholder="Например, графики функций" value="${esc(value)}"></label>`;
const photoField='<label>Фото доски или тетради<input id="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>';
const label=l=>({recording:'Идёт запись',upload:'Сохранение',busy:'Разбор',done:'Готово',error:'Требует внимания'})[l.stage]||'Черновик';
export function lessonStudio({state,save,subOptions,subName,newCard,render,page}){
  const lessons=state.lessons??=[];
  let current,data,closed=false,checking=false,jump=null;
  const find=id=>lessons.find(l=>l.id===id);
  const show=l=>render('lesson:'+l.id);
  const updateIndex=async()=>{
    let changed=false;
    for(const l of lessons){
      if(l.stage!=='done'||l.taskCount!=null)continue;
      try{
        const saved=await read('notes:'+l.id);
        if(closed)return;
        if(saved[0]?.[1]){indexNote(l,saved[0][1]);changed=true}
      }catch(e){console.warn('Пропущен конспект',e.message)}
    }
    if(changed)save();
  };
  const track=l=>$('#progress-'+l.id);
  const refresh=l=>{
    if(closed)return;
    if(track(l))track(l).textContent=l.message||label(l);
  };
  const store=l=>{save();refresh(l)};
  function add(l){
    lessons.unshift(l);save();
    if(!app.classList.contains('workspace'))show(l);
    else notify('Материал добавлен в «Уроки»');
  }
  function issue(l,e){
    l.stage='error';l.message=e.message||String(e);store(l);
    if(current===l&&$('#lessonView'))show(l);
  }
  async function start(l){
    l.stage='busy';l.message='Подготовка';save();
    if(current===l&&$('#lessonView'))show(l);
    try{
      await flush();
      await call('lessonStart',{lesson:l.id,config:JSON.stringify({title:l.title,subject:subName(l.sub),text:l.text||'',photoTimes:l.photoTimes||[]})});
      l.sent=true;save();
    }catch(e){issue(l,e)}
  }
  async function poll(){
    if(closed||checking)return;
    checking=true;
    try{
      for(const l of lessons.filter(l=>l.stage==='busy'&&l.sent)){
        try{
          const status=JSON.parse(await call('lessonStatus',{lesson:l.id}));
          if(closed)return;
          if(l.trash||l.stage!=='busy')continue;
          if(status.state==='error'){issue(l,new Error(status.message));continue}
          if(status.state==='busy'){
            const changed=l.message!==status.message;l.message=status.message;refresh(l);
            if(phone&&changed&&/Ожидаем Memora|Подключите ПК/.test(l.message)){
              if(['Video','notes','home'].includes(page())&&!modal.open&&!app.classList.contains('workspace'))render(page());
              else if(current===l&&$('#lessonView'))show(l);
            }
            continue;
          }
          const result=JSON.parse(await call('lessonResult',{lesson:l.id}));
          if(l.trash||l.stage!=='busy'||closed)continue;
          if(!result?.sections?.length)throw Error('Конспект пуст. Проверьте материалы.');
          for(const n of result.sections){
            // If generation skipped a section, use only text from the finished note.
            n.cards=(n.cards||[]).filter(p=>p.q?.trim()&&p.a?.trim());
            n.practice=(n.practice||[]).filter(p=>p.q?.trim()&&p.a?.trim());
            const r=n.relations?.find(r=>r.condition&&r.effect),title=n.topic||l.title;
            const key=n.summary?.trim()||n.formulas?.[0]||n.steps?.[0];
            if(!n.cards.length){
              if(r)n.cards.push({q:title+' · Каков результат при условии «'+r.condition+'»?',a:r.effect});
              else if(key)n.cards.push({q:'Что важно запомнить по теме «'+title+'»?',a:key});
            }
            if(!n.practice.length){
              const example=n.problems?.find(p=>p.q&&p.a);
              if(example)n.practice.push({q:example.q,a:[...(example.steps||[]),example.a].join('\n')});
              else if(r)n.practice.push({q:'При каком условии верно утверждение «'+r.effect+'»?',a:r.condition});
              else if(key)n.practice.push({q:'Объясните своими словами тему «'+title+'».',a:key});
            }
          }
          verifyExercises(result);indexNote(l,result);put('notes:'+l.id,result);
          const seen=new Set(state.cards.filter(c=>c.lesson===l.id).map(c=>c.q.trim().toLowerCase()));
          let added=0;
          for(const section of result.sections)for(const pair of section.cards||[]){
            const q=pair.q.trim(),a=pair.a.trim(),key=q.toLowerCase();
            if(!q||!a||seen.has(key))continue;
            seen.add(key);state.cards.unshift({...newCard(q,a,l.sub),lesson:l.id});added++;
          }
          l.stage='done';l.message='Готово';store(l);await flush();
          if(!app.classList.contains('workspace')&&($('#lessonView')&&current===l||['Video','notes','home','cards','practice'].includes(page())))render(page());
          notify('Конспект готов · Карточек добавлено '+added+' · Заданий '+l.taskCount);
        }catch(e){if(!closed&&!l.trash&&l.stage==='busy')issue(l,e)}
      }
    }finally{checking=false}
  }
  for(const l of lessons)if(['upload','recording'].includes(l.stage)||l.stage==='busy'&&!l.sent)issue(l,Error('Запись или загрузка прервана. Можно разобрать сохранённую часть.'));
  const timer=setInterval(poll,2200);poll();
  function list(sub){
    const items=lessons.filter(l=>!l.trash&&(sub==null||l.sub===sub));
    return (items.length?'':'<p class="tips">По этому предмету пока нет конспектов.</p>')+items.map(l=>`<div class="bar row">${b('lesson:'+l.id,ic(l.file?'Video':'NotebookText')+'<span>'+esc(l.topic||l.title)+'<span class="meta">'+esc(subName(l.sub))+' · '+lessonTime(l)+'</span></span><span class="time" id="progress-'+l.id+'">'+esc(l.stage==='error'?label(l):l.message||label(l))+'</span>','line lessonRow')}</div>`).join('');
  }
  function view(){
    return playing()?b('lesson:'+playing().id,ic('Mic')+'К записи','primary'):b('record',ic('Mic')+'Записать урок','primary');
  }
  function manual(sub){
    const l={id:uid(),created:Date.now(),sub,manual:true,stage:'done',message:'Готово'};
    const section={topic:'',summary:'',formulas:[],steps:[],relations:[],problems:[],practice:[],cards:[],code:'',language:'',plot:[],edited:true};
    editNote(l,{sections:[section]},0,true);
  }
  async function detail(l,mode){

    const el=$('#lessonView');
    if(!el||!l)return;
    current=l;data=null;
    const progress=`<div class="statusCard"><strong id="progress-${l.id}">${esc(l.message||label(l))}</strong></div>`;
    el.innerHTML=l.stage==='done'?'':header(subName(l.sub),shortDate(l.created),l.title);
    if(l.stage==='recording'){
      el.insertAdjacentHTML('beforeend',`<div class="liveSession"><h3>Идёт запись</h3><p>${esc(l.sound)}</p>${l.noAudio?'<p class="noAudio">Звук преподавателя не передаётся. Чтобы его записать, завершите эту запись, начните новую и выберите весь экран с передачей системного звука.</p>':''}${l.video&&!phone?'<video id="monitor" autoplay muted playsinline></video>'+b('remember',ic('Camera')+'Сохранить важный кадр'):''}${b('note',ic('NotebookPen')+'К тетрадям')}<textarea id="liveNotes" placeholder="Что важно запомнить? Эти заметки войдут в разбор.">${esc(l.text)}</textarea></div>`);
      $('#liveNotes').oninput=e=>{l.text=e.target.value;save()};preview();return;
    }
    if(l.stage==='busy'||l.stage==='upload'){
      const player=phone&&l.stage==='busy'&&l.file?'<'+(l.video?'video':'audio')+' controls playsinline preload="metadata" style="width:100%;max-height:42vh;margin-top:12px;border-radius:12px" src="https://lessons.memora.local/'+esc(l.id)+'/'+esc(l.file)+'"></'+(l.video?'video':'audio')+'>':'';
      el.insertAdjacentHTML('beforeend',progress+player+(phone&&/Ожидаем Memora|Подключите ПК/.test(l.message)?'<div class="mf-actions">'+b('sync',ic('Monitor')+'Подключить ПК','mf-secondary')+b('trash:'+l.id,ic('Trash2')+'В корзину','remove')+'</div>':'')+'<p class="tips">Можно перейти в тетрадь. Когда разбор закончится, материалы появятся в «Конспектах», «Карточках» и «Практике».</p>');return;
    }
    if(l.stage==='error'){
      el.insertAdjacentHTML('beforeend',progress+b('retryLesson','Дополнить и повторить','primary'));
      const speech=JSON.parse(await call('lessonSpeech',{lesson:l.id})||'[]');
      if(el.isConnected)data={speech};
    }else{
      const record=await read('notes:'+l.id);if(!el.isConnected)return;
      data=record[0]?.[1];
      if(!l.manual)verifyExercises(data);
    }
    if(!el.isConnected)return;
    if(mode==='source'||l.stage==='error'){
      if(l.stage!=='error')el.innerHTML=header(subName(l.sub),shortDate(l.created),l.title);
      el.insertAdjacentHTML('beforeend','<div class="mf-actions">'+(l.stage==='done'?b('lesson:'+l.id,ic('BookOpen')+'К конспекту','mf-secondary'):'')+b('lessonFolder:'+l.id,ic('FolderOpen')+'Папка с материалами')+(l.file?b('removeRecording:'+l.id,ic('Trash2')+'Удалить запись','remove'):l.stage==='error'?b('trash:'+l.id,ic('Trash2')+'В корзину','remove'):'')+'</div>'+sources(l,data));
      if(jump?.id===l.id){const t=jump.t;jump=null;return action('seek',t)}
      return;
    }
    const cards=state.cards.filter(c=>c.lesson===l.id&&!c.trash);
    if(data?.sections?.length)indexNote(l,data);
    el.innerHTML=mode==='drill'&&data?.sections?.length?exercise(l,data,subName(l.sub)):notes(l,data,cards,subName(l.sub));
  }
  function make(values){
    const sub=+values.subject;
    return {id:uid(),created:Date.now(),title:values.title.trim()||subName(sub)+' · '+new Date().toLocaleDateString('ru'),sub,text:values.text?.trim()||'',stage:'upload'};
  }
  function setupRecord(){
    if(playing())return show(playing());
    dialog('Запись урока',titleField()+subOptions()+
      (phone?'<label class="toggle"><input name="screen" type="checkbox">Записывать экран</label><p class="tip">Звук записывается только через микрофон. Для разбора подключите ПК в разделе «Ещё».</p>':'<label class="toggle"><input name="screen" type="checkbox" checked>Экран преподавателя и звук</label><p class="tip">Выберите окно занятия или экран. Чтобы записать голос преподавателя, включите передачу звука в окне выбора.</p>')+'<label class="toggle"><input name="mic" type="checkbox" checked>Мой микрофон</label><label class="toggle"><input name="ok" type="checkbox" required>Все участники согласны на запись</label>',values=>{
      if(!values.mic&&!values.screen){notify('Выберите источник');return false}
      const l=make(values);l.stage='recording';
      record(l,!!values.screen,!!values.mic,()=>add(l),async error=>{
        if(error)issue(l,new Error(error));else await start(l);
      }).catch(showError);
    },'Начать запись');
  }
  function materials(snap,doc,retry){
    const sub=doc?.sub??retry?.sub??0;
    const attached=!!snap&&playing();
    const fields=attached?'<p>Добавить текущий лист к записываемому уроку «'+esc(playing().title)+'»?</p>':
      titleField(doc?doc.title+' · Лист '+(doc.active+1):retry?.title)+subOptions(sub)+
      (snap?'<p class="tip">Распознаю текущий лист вместе с фото, рукописью и печатным текстом.</p>':(retry?'':'<label>Аудио или видео<input type="file" id="mediaFile" accept=".webm,.mp4,.mkv,.mov,.wav,.mp3,.flac,.ogg,.m4a,.opus"></label>')+photoField)+
      rows('text','Текст или пояснение',retry?.text||'')+'<span class="tip" id="needContent">Разбор и создание карточек выполняются локально.</span>';
    dialog(attached?'Добавить лист':retry?'Повторить разбор':'Материалы урока',fields,values=>{
      const media=$('#mediaFile')?.files[0],photos=[...($('#photos')?.files||[])];
      if(!attached&&!snap&&!retry&&!media&&!photos.length&&!values.text.trim()){$('#needContent').textContent='Добавьте файл или текст.';return false}
      const l=attached||retry||make(values);
      if(!attached&&!retry&&doc&&snap)l.sourceDoc=doc.id;
      if(retry)Object.assign(l,{title:values.title.trim()||l.title,sub:+values.subject,text:values.text.trim(),stage:'upload',sent:false});
      async function load(){
        if(attached){await attachPhoto(l,snap);save();notify('Лист добавлен к уроку');return}
        if(!retry)add(l);
        await flush();
        if(media){
          const ext=media.name.split('.').at(-1).toLowerCase();
          l.file='source.'+ext;l.video=/^(mp4|webm|mov|mkv)$/.test(ext);save();
          await writeBytes(l,l.file,media,0,n=>{l.message='Загрузка · '+n+'%';refresh(l)});
        }
        if(snap)await attachPhoto(l,snap);
        for(const photo of photos){
          const img=await createImageBitmap(photo);
          const c=document.createElement('canvas'),k=Math.min(1,2600/Math.max(img.width,img.height));
          c.width=img.width*k;c.height=img.height*k;
          const pen=c.getContext('2d');pen.fillStyle='white';pen.fillRect(0,0,c.width,c.height);pen.drawImage(img,0,0,c.width,c.height);img.close();
          await attachPhoto(l,await imageBlob(c,'image/jpeg'));
        }
        await start(l);
      }
      load().catch(e=>attached?showError(e):issue(l,e));
    },attached?'Добавить':'Создать конспект');
  }
  function action(a,id){
    switch(a){
      case 'record':return setupRecord();
      case 'materials':return materials();
      case 'retryLesson':return materials(null,null,current);
      case 'remember':return remember().then(save);
      case 'lessonFolder':return call('lessonFolder',{lesson:id});
      case 'copycode':return navigator.clipboard.writeText(data.sections[id].code).then(()=>notify('Код скопирован'));
      case 'enlarge':return dialog('Оригинал','<img id="original" alt="Кадр урока" src="https://lessons.memora.local/'+current.id+'/'+esc(data.pictures[id].name)+'">');
      case 'jump':jump={id:current.id,t:id};return render('source:'+current.id);
      case 'seek':{
        const player=$('#playback');if(!player)return;
        player.closest('details').open=true;player.currentTime=+id;player.scrollIntoView({block:'center'});return player.play();
      }
      case 'solution':case 'judge':case 'choose':case 'advance':case 'restart':case 'newTask':case 'taskEdit':{
        const l=current,doc=data,route=page();
        if(!l||!doc?.sections?.length)return;
        const repaint=()=>{if(page()===route&&!app.classList.contains('workspace')){
          if(route.startsWith('drill:'))$('#lessonView').innerHTML=exercise(l,doc,subName(l.sub));
          else render(route);
        }};
        return practiceAction(a,id,l,doc,save,()=>{
          indexNote(l,doc);save();put('notes:'+l.id,doc);flush().then(repaint).catch(showError);
        },repaint);
      }
      case 'correct':return editNote(current,data,id,false);
    }
  }
  function editNote(l,doc,id,creating){
        const section=doc.sections[id];
        const view=outline(section);
        const field=(name,label,value='')=>'<label>'+label+'<input name="'+name+'" value="'+esc(value)+'"></label>';
        const source=section.originalText||[section.summary,...(section.formulas||[]),...(section.steps||[])].filter(Boolean).join('\n');
        const original=(section.originalText||!section.edited&&(!section.relations||view.quad))?source:'';
        let ri=0,pi=0;
        const relation=(r={})=>{
          const k=ri++;
          return '<fieldset data-r="'+k+'">'+field('when'+k,'Условие',r.condition)+field('then'+k,'Следствие',r.effect)+(r.math?field('eq'+k,'Формула',r.math):'')+tool('eraseBlock','Trash2','Удалить связь')+'</fieldset>';
        };
        const task=(p={})=>{
          const k=pi++;
          return '<fieldset data-p="'+k+'">'+rows('q'+k,'Условие задачи',p.q,2)+rows('way'+k,'Решение по шагам',(p.steps||[]).join('\n'),3)+rows('a'+k,'Ответ',p.a,1)+tool('eraseBlock','Trash2','Удалить задачу')+'</fieldset>';
        };
        dialog(creating?'Новый конспект':'Изменить конспект','<div class="noteEditor">'+field('title','Тема',section.topic)+
          (l.manual?subOptions(l.sub):'')+rows('summary','Главное',view.lead,creating?6:2)+
          (creating?'<details class="noteMore"><summary>Формулы, зависимости, задачи и код</summary>':'')+
          rows('formulas','Формулы LaTeX, каждая с новой строки',view.formulas.join('\n'),2)+
          '<div id="editRelations">'+view.relations.map(relation).join('')+'</div>'+b('addRelation',ic('Plus')+'Зависимость','outline')+
          rows('steps','Шаги, каждый с новой строки',view.steps.join('\n'),2)+
          '<div id="editProblems">'+view.tasks.map(task).join('')+'</div>'+b('addProblem',ic('Plus')+'Задача','outline')+
          '<details '+(section.code?'open':'')+'><summary>Код</summary>'+field('lang','Язык',section.language)+rows('code','Код',section.code,5)+'</details>'+(creating?'</details>':'')+(original?'<details><summary>Исходный конспект</summary><p class="originalText">'+esc(original)+'</p></details>':'')+'</div>',v=>{
          const split=s=>s.split('\n').map(t=>t.trim()).filter(Boolean);
          const relations=Array.from(modal.querySelectorAll('[data-r]'),el=>{
            const k=el.dataset.r,original=view.relations[k],condition=v['when'+k].trim();
            const r={condition,effect:v['then'+k].trim(),math:v['eq'+k]||''};
            if(original?.condition===condition&&original?.roots!=null)r.roots=original.roots;
            return r;
          }).filter(r=>r.condition||r.effect||r.math);
          const problems=Array.from(modal.querySelectorAll('[data-p]'),el=>{
            const k=el.dataset.p;
            return {q:v['q'+k].trim(),steps:split(v['way'+k]),a:v['a'+k].trim()};
          }).filter(p=>p.q||p.steps.length||p.a);
          if(relations.some(r=>!r.condition||!r.effect)||problems.some(p=>!p.q)){
            const empty=[...modal.querySelectorAll('fieldset')].find(f=>[...f.querySelectorAll('input,textarea')].some(e=>e.value.trim())&&[...f.querySelectorAll('[name^=when],[name^=then],[name^=q]')].some(e=>!e.value.trim()));
            const target=empty&&[...empty.querySelectorAll('[name^=when],[name^=then],[name^=q]')].find(e=>!e.value.trim());
            if(target){target.setCustomValidity('Заполните поле или удалите этот блок');target.reportValidity();target.setCustomValidity('')}return false;
          }
          if(l.manual){
            if(!v.title.trim()){const title=modal.querySelector('[name=title]');title.setCustomValidity('Введите тему');title.reportValidity();title.setCustomValidity('');return false}
            l.title=v.title.trim();l.sub=+v.subject;
            for(const c of state.cards)if(c.lesson===l.id)c.sub=l.sub;
          }
          Object.assign(section,{originalText:original,topic:v.title.trim()||l.title,summary:v.summary,steps:split(v.steps),formulas:split(v.formulas),code:v.code,language:v.lang,relations,problems,edited:true,mathLayout:view.quad&&split(v.formulas).slice(0,2).join()===view.formulas.slice(0,2).join()});
          indexNote(l,doc);
          if(creating)lessons.unshift(l);
          put('notes:'+l.id,doc);save();
          flush().then(()=>{if(!closed&&!app.classList.contains('workspace'))show(l)}).catch(showError);
        },'Сохранить');
        if(l.manual)modal.querySelector('[name=title]').required=true;
        $('.noteEditor').onclick=e=>{
          const btn=e.target.closest('button');if(!btn)return;
          if(btn.dataset.go==='eraseBlock'){btn.closest('fieldset').remove();return}
          const rel=btn.dataset.go==='addRelation',list=$(rel?'#editRelations':'#editProblems');
          list.insertAdjacentHTML('beforeend',rel?relation():task());
          list.lastElementChild.querySelector('input,textarea').focus();
        };
  }
  return {view,list,find,detail,action,manual,updateIndex,materials,close:()=>{closed=true;clearInterval(timer)}};
}
