import {b} from './lake';
import {header,dots} from './catalog';
import {ic,tool,esc,dialog,modal} from './shared';
import {rich} from './notes';

export const tasksOf=data=>(data?.sections||[]).flatMap(n=>n.practice||[]).filter(p=>p.q&&p.a);
export function indexNote(l,data){
  const sections=data?.sections||[];
  l.taskCount=tasksOf(data).length;
  l.topic=sections.length===1?sections[0].topic||l.title:l.title;
}
function variants(p){
  const correct=String(p.answer||'').trim();
  const options=[...new Set((p.choices||[]).map(v=>String(v).trim()).filter(Boolean))];
  if(options.length>=2&&options.length<=5&&options.includes(correct))return {options,correct};
  // Legacy exercises with a single number and unit can use unambiguous numeric alternatives.
  const m=p.a.trim().match(/^(?:ответ\s*[:.]\s*)?(-?\d{1,5})(\s*(?:кг|г|Н|м|с|м\/с²?|км\/ч|Дж|В|А|Ом)?)\.?$/i);
  if(!m)return null;
  const x=+m[1],values=x>0?[x===1?0:x-1,x,x+2]:[x-2,x,x+1];
  const shift=Array.from(p.q).reduce((s,c)=>s+c.charCodeAt(0),0)%3;
  return {options:[...values.slice(shift),...values.slice(0,shift)].map(v=>v+m[2]),correct:x+m[2]};
}
function choices(p,s){
  const v=variants(p);
  if(!v)return s.reveal?'<p>'+rich(p.a)+'</p><div class="mf-actions">'+b('judge:0','Повторить','mf-secondary')+b('judge:1',ic('Check')+'Решил','mf-primary')+'</div>':b('solution','Показать решение','mf-primary');
  const settled=Number.isInteger(s.pick);
  const buttons=v.options.map((o,i)=>{
    const right=settled&&o===v.correct;
    return '<button type="button" class="'+(right?'mf-right':'')+'" data-go="choose:'+i+'" aria-pressed="'+(s.pick===i)+'" '+(settled?'disabled':'')+'>'+rich(o)+'</button>';
  }).join('');
  const feedback=settled?'<p role="status"><strong>'+(v.options[s.pick]===v.correct?'Верно. ':'Правильный ответ — '+rich(v.correct)+'. ')+'</strong>'+rich(p.a===v.correct?'':p.a)+'</p>'+b('advance',s.i===s.total-1?'Завершить':'Следующая задача '+ic('ArrowRight'),'mf-primary'):'';
  return '<div class="mf-options">'+buttons+'</div>'+feedback;
}
export function exercise(l,data,subject){
  const tasks=tasksOf(data),a=l.attempt||{i:0,points:0},p=tasks[a.i];
  const related=b('lesson:'+l.id,ic('BookOpen')+'К конспекту','mf-related');
  const content=p?dots(a.i,tasks.length)+'<h2>'+rich(p.q)+'</h2>'+choices(p,{...a,total:tasks.length}):
    '<h2>'+(tasks.length?'Решено верно · '+a.points+' из '+tasks.length:'Пока нет заданий')+'</h2>'+(tasks.length?b('restart','Пройти заново','mf-primary'):'');
  return header(subject,p?'Задание '+(a.i+1)+' из '+tasks.length:'Практика',l.topic||l.title)+
    '<section class="mf-review practice">'+content+'</section><div class="bar exerciseFooter">'+related+'<span class="end"></span>'+
    (p?tool('taskEdit:'+a.i,'SquarePen','Исправить задание'):'')+b('newTask',ic('Plus')+'Задание','mf-related')+'</div>';
}
export function practiceAction(action,id,l,data,save,commit,show){
  const list=tasksOf(data),s=l.attempt??={i:0,points:0},p=list[s.i];
  const advance=right=>{l.attempt={i:s.i+1,points:s.points+Number(right)}};
  if(action==='newTask'||action==='taskEdit'){
    const existing=action==='taskEdit'?list[+id]:null;
    const field=(name,label,value,rows)=>'<label>'+label+'<textarea required name="'+name+'" rows="'+rows+'">'+esc(value)+'</textarea></label>';
    dialog(existing?'Изменить задание':'Задание для практики',field('q','Условие',existing?.q,3)+field('a','Решение и ответ',existing?.a,4),v=>{
      const q=v.q.trim(),a=v.a.trim();
      if(!q||!a){modal.querySelector('[name='+(q?'a':'q')+']').focus();return false}
      if(existing){
        if(existing.q!==q||existing.a!==a){Object.assign(existing,{q,a,manual:true});delete existing.verified;delete existing.choices;delete existing.answer;delete s.pick;s.reveal=false}
      }else (data.sections.at(-1).practice??=[]).push({q,a,manual:true});
      commit();
    },'Сохранить');
    return;
  }
  if(action==='restart')l.attempt={i:0,points:0};
  else if(!p)return;
  else if(action==='choose'){
    const v=variants(p);
    if(!v||s.pick!=null||v.options[+id]==null)return;
    s.pick=+id;
  }else if(action==='solution')s.reveal=true;
  else if(action==='judge'&&s.reveal)advance(id==='1');
  else if(action==='advance'&&s.pick!=null){
    const v=variants(p);if(!v)return;advance(v.options[s.pick]===v.correct);
  }else return;
  save();show();
}
