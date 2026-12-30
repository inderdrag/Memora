import {outline} from './outline';
import {shortDate,tone} from './catalog';
import {icon} from './landscape';
import katex from 'katex';
import hljs from 'highlight.js/lib/core';
import python from 'highlight.js/lib/languages/python';
import cpp from 'highlight.js/lib/languages/cpp';
import js from 'highlight.js/lib/languages/javascript';
import sql from 'highlight.js/lib/languages/sql';
import pascal from 'highlight.js/lib/languages/delphi';
import java from 'highlight.js/lib/languages/java';
import cs from 'highlight.js/lib/languages/csharp';
import {esc,ic,tool} from './shared';
import {b} from './lake';
import {clock} from './capture';
for(const [name,module] of Object.entries({python,cpp,javascript:js,sql,pascal,java,csharp:cs}))hljs.registerLanguage(name,module);
function formula(s,displayMode=false){
  try{
    const normalized=s.trim().replace(/^\$+|\$+$/g,'').replaceAll('²','^{2}').replaceAll('³','^{3}').replaceAll('±','\\pm ').replaceAll('−','-').replaceAll('·','\\cdot ').replaceAll('≤','\\le ').replaceAll('≥','\\ge ').replace(/√([a-zA-Z0-9]+)/g,'\\sqrt{$1}');
    return katex.renderToString(normalized,{throwOnError:true,displayMode,trust:false,maxExpand:180,maxSize:8,strict:'ignore',output:'html'})}
  catch{return esc(s)}
}
export const rich=s=>String(s||'').split(/(\$[^$\n]{1,500}\$|\\\(.{1,500}?\\\))/g).map((t,i)=>i%2?formula(t.replace(/^\\\(|\\\)$/g,'')):esc(t)).join('');
function code(note,i){
  let lang=(note.language||'').toLowerCase().trim();
  if(!hljs.getLanguage(lang))lang='plaintext';
  const html=lang==='plaintext'?esc(note.code):hljs.highlight(note.code,{language:lang,ignoreIllegals:true}).value;
  return `<div class="codeBlock"><div class="bar">${esc(note.language||'Код')}<span class="end"></span>${tool('copycode:'+i,'Copy','Скопировать код')}</div><pre><code class="hljs">${html}</code></pre></div>`;
}
function graph(n){
  if(!n.plot?.length)return '';
  const points=n.plot.filter(Number.isFinite),low=Math.min(0,...points),high=Math.max(0,...points);
  const span=Math.max(.001,high-low),step=10**Math.floor(Math.log10(span/6));
  const major=step*([1,2,2.5,5,10].find(m=>m*step*6>=span)||10);
  const lo=Math.min(-1,Math.floor(low/major)),hi=Math.max(1,Math.ceil(high/major)),height=major*(hi-lo);
  const x=i=>Math.round(100*(45+1.5*i))/100,y=v=>Math.round(100*(27+(hi*major-v)*251/height))/100;
  let line='',grid='',labels='',prev=null;
  for(let j=-3;j<=3;j++){
    grid+=`M${x(180+j*60)} 20V284`;
    labels+=`<text x="${x(180+j*60)}" y="302" text-anchor="middle">${j*2}</text>`;
  }
  for(let j=lo;j<=hi;j++){
    grid+='M45 '+y(j*major)+'H585';
    labels+='<text x="36" y="'+(y(j*major)+4)+'" text-anchor="end">'+ +(j*major).toPrecision(3)+'</text>';
  }
  n.plot.forEach((v,i)=>{
    if(!Number.isFinite(v)){prev=null;return}
    line+=(prev===null||Math.abs(v-prev)>height?'M':'L')+x(i)+' '+y(v);prev=v;
  });
  return `<figure class="graph"><figcaption>${formula("y = "+n.graph.replace(/^\s*(?:y|f\(x\))\s*=\s*/,"").replaceAll("**","^").replace(/\^(-?\d+)/g,"^{$1}").replaceAll("*","\\cdot "))}</figcaption><svg role="img" aria-label="График функции" viewBox="0 0 618 316"><g fill="none"><path stroke="#dae5f6" d="${grid}"/><path stroke="#92aaca" d="M45 ${y(0)}H595M315 20V284"/><path d="${line}" stroke="#235ace" stroke-width="3" stroke-linejoin="round"/></g><g fill="#506782" font-size="12">${labels}<text x="600" y="${y(0)+4}">x</text><text x="322" y="17">y</text></g></svg></figure>`;
}
function prose(text){
  const s=String(text||'').trim();
  if(s.includes('$')||s.includes('\\('))return rich(s);
  if(/^[a-zA-ZА-Яа-я0-9][\w_{}()+\-^ ,.]*\s*(?:=|[<>]|≤|≥)/.test(s)&&!/[а-яё]{3,}/i.test(s)){
    const units=s.match(/\s+([а-яёА-ЯЁ]{1,3}(?:\/[а-яёА-ЯЁ]{1,3})?[²³]?)$/);
    const eq=(units?s.slice(0,-units[0].length):s).replace(/\b([A-Za-z0-9]+)\s*\/\s*([A-Za-z0-9]+)\b/g,'\\frac{$1}{$2}').replaceAll('*','\\cdot ');
    return formula(eq)+(units?'&nbsp;'+esc(units[1]):'');
  }
  return rich(s).replace(/\^([23])(?!\d)/g,'<sup>$1</sup>');
}
function sketch(roots){
  const y=[36,28,18][roots],mid=28;
  let dots='';
  if(roots===1)dots='<circle cx="36" cy="28" r="3"/>';
  if(roots===2){
    const dx=24*Math.sqrt((mid-y)/24);
    dots='<circle cx="'+(36-dx)+'" cy="'+y+'" r="3"/><circle cx="'+(36+dx)+'" cy="'+y+'" r="3"/>';
  }
  return '<svg class="roots" aria-hidden="true" viewBox="0 0 72 42"><path d="M3 '+y+'H69M36 2V40" fill="none" stroke="#bccde3"/><path d="M12 4Q36 52 60 4" stroke="currentColor" stroke-width="2.25" fill="none" stroke-linecap="round"/><g fill="currentColor">'+dots+'</g></svg>';
}
function relationBlock(list){
  if(!list.length)return '';
  return '<div class="relations">'+list.map(r=>{
    const hasCurve=Number.isInteger(r.roots);
    return '<div class="relation'+(hasCurve?' mathCase':'')+'">'+(hasCurve?sketch(r.roots):'')+
      '<div class="condition">'+prose(r.condition)+'</div>'+(!hasCurve?ic('ArrowRight'):'')+
      '<div class="effect">'+prose(r.effect)+'</div>'+(r.math?'<div class="rootExpr">'+formula(r.math)+'</div>':'')+'</div>';
  }).join('')+'</div>';
}
function solution(p,j,total){
  const prefix=p.q.match(/^(?=задача|задание|пример|№)(задача|задание|пример)?\s*(№\s*\d+)?[.:]\s+/i);
  const label='<h3>'+(prefix?esc([prefix[1]||'Задача',prefix[2]].filter(Boolean).join(' ')):'Задача'+(total>1?' '+(j+1):''))+'</h3>';
  return '<section class="solved">'+label+'<div class="problemText">'+prose(prefix?p.q.slice(prefix[0].length):p.q)+'</div>'+
    (p.steps.length?'<div class="working">'+p.steps.map(v=>'<div><span>'+prose(v)+'</span></div>').join('')+'</div>':'')+
    (p.a?'<div class="resultLine">'+ic('Check')+'<strong>Ответ</strong><span>'+prose(p.a.replace(/^ответ\s*[:.]\s*/i,''))+'</span></div>':'')+'</section>';
}
function problem(p,j,total){
  const title=total===1?'Разбор задачи':'Разбор задачи '+(j+1);
  const label=p.q.replace(/^решить уравнение\s*/i,'');
  const short=label.length<60?'<span class="sampleLabel">'+prose(label)+'</span>':'';
  return '<details class="sample"><summary>'+icon('example')+'<strong>'+title+'</strong>'+short+icon('down',16)+'</summary>'+solution(p,j,total)+'</details>';
}
function sectionHTML(n,i,l,when){
  const {lead,relations,tasks,steps,formulas,quad}=outline(n);
  const math=formulas.length?'<div class="laws">'+formulas.map((f,j)=>'<div class="law">'+formula(f,true)+'</div>').join('')+'</div>':'';
  return '<section class="topic"><div class="bar topicHead"><h2>'+esc(n.topic||l.title)+'</h2><span class="end"></span>'+
    (l.file?when(n.t):'')+tool('correct:'+i,'SquarePen','Изменить конспект')+'</div>'+
    (lead?'<p class="lead">'+prose(lead)+'</p>':'')+math+relationBlock(relations)+
    (steps.length?'<ol class="method">'+steps.map(s=>'<li>'+prose(s)+'</li>').join('')+'</ol>':'')+
    (n.code?code(n,i):'')+graph(n)+tasks.map((p,j)=>problem(p,j,tasks.length)).join('')+
    (n.check?'<p class="caution">'+esc(n.check)+'</p>':'')+'</section>';
}
export function notes(l,data,cards,subject){
  const sections=data?.sections||[],tasks=l.taskCount||0;
  const when=t=>t==null?'':b('jump:'+t,clock(t),'stamp','К моменту записи');
  const meta='<div class="mf-eyebrow hue-'+tone(subject)+'"><b>'+esc(subject)+'</b> · '+shortDate(l.created)+
    (l.manual?'':b('source:'+l.id,ic(l.file?'Video':'Paperclip')+(l.file?'Запись':'Материалы'),'sourceLink'))+'</div>';
  if(!sections.length)return '<p class="caution">Не удалось открыть конспект.</p>'+b('source:'+l.id,'Проверить материалы','outline');
  const links='<div class="mf-actions">'+
    (cards.length?b('studylesson:'+l.id,icon('cards')+'Карточки · '+cards.length,'mf-primary'):b('linkcard:'+l.id,icon('cards')+'Добавить карточку','mf-secondary'))+
    (tasks?b('drill:'+l.id,icon('practice')+'Практика · '+tasks,'mf-secondary'):b('newTask',icon('practice')+'Добавить задание','mf-secondary'))+
    (cards.length?tool('linkcard:'+l.id,'Plus','Добавить карточку к конспекту','extraCard'):'')+'</div>';
  return '<article class="summary">'+meta+
    (data.warnings||[]).map(w=>'<p class="caution">'+esc(w)+'</p>').join('')+
    (sections.length>1?'<h1 class="topicTitle">'+esc(l.title)+'</h1>'+(data.overview?'<details class="source"><summary>Краткий итог</summary><p>'+prose(data.overview)+'</p></details>':''):'')+
    sections.map((n,i)=>sectionHTML(n,i,l,when)).join('')+links+'</article>';
}
export function sources(l,data){
  const mediaBase='https://lessons.memora.local/'+l.id+'/';
  const sections=data?.sections||[],speech=data?.speech||[],pics=data?.pictures||[];
  const when=t=>t==null?'Лист':l.file?b('seek:'+t,clock(t),'stamp'):clock(t);
  return `<article class="summary originals">
   ${l.file?`<details open class="recordingSource"><summary>Запись урока</summary><${l.video?'video':'audio'} controls preload="metadata" id="playback" src="${mediaBase+l.file}"></${l.video?'video':'audio'}></details>`:''}
   ${pics.length?`<details class="source"><summary>Изображения и распознанный текст · ${pics.length}</summary>${pics.map((p,i)=>`<figure>${when(p.t)}${b('enlarge:'+i,'Развернуть')}<img alt="Исходный кадр" loading="lazy" src="${mediaBase+esc(p.name)}"><p>${esc(p.text)}</p></figure>`).join('')}</details>`:''}
   ${speech.length?`<details class="source"><summary>Расшифровка · ${speech.length} фрагментов</summary>${speech.map(([t,s])=>`<p>${when(t)} ${esc(s)}</p>`).join('')}</details>`:''}
   ${l.text?'<details class="source"><summary>Мои заметки</summary><p>'+esc(l.text)+'</p></details>':''}
  </article>`;
}
