// PDF numbers can be drawn after all the paragraphs. Rebuild baselines in visual order.
const clean=s=>s.replace(/\s+/g,' ').trim();
const numbered=/^(?:[★☆*]\s*)?(?:№\s*)?(\d{1,4}(?:\.\d{1,3}){0,2})[.)](?!\d)\s*(.*)$/u;
const named=/^(?:[★☆*✎✏]\s*)?(?:задача|задание|упражнение|task|exercise|problem)\s*№?\s*(\d{1,4}(?:\.\d{1,3}){0,2})(?:[.):—–-]|\s|$)\s*(.*)/iu;
const heading=/^(?:задачи|задания|тренировка|упражнения|домашн(?:ее|яя)|практикум|самостоятельная работа|проверь(?:те)? себя|practice|exercises|problems)(?:\s|[.:]|$)/iu;
const end=/^(?:решения?\s*(?:[—–:-]|в приложении|задач|$)|ответы(?:\s|$)|содержание$|итоги главы|глава\s+\d+|оглавление$|разбор задач|ключи к|answers\b)/iu;
const level=/^(?:уровень|level)\s*(?:№\s*)?(?:\d+|[IVX]+)(?:[.:\s—–-]|$)/iu;
const appendix=/^(?:ответы и решения|решения задач|ответы к (?:задачам|упражнениям)|answer key|solutions)(?:\s*(?:[.:\-–—]|\d+)|$)/iu;
const tips=/^(?:подсказк[аи]|подсказок|указания|советы к задачам|ответ[ы]?|решени[ея]|пример решения|hints?|answers?|solutions?)(?:\s*(?:[.:—–-]|$)|\s+(?:к\s+|для\s+|и решения|в приложении|\d+[.)]))/iu;
const plain=s=>s.replace(/^[^\p{L}\d№★*]+/u,'').trim();
const marker=s=>named.exec(s)||numbered.exec(s);
export const extractionVersion=2;
export const automaticTask=t=>/^p\d+g\d+i\d+(?:v\d+)?$/.test(t.id);
export function continuesHints(prev,page){
 const first=baselines(page)[0];
 const next=first&&numbered.exec(plain(first.s));
 if(!next||Number(next[1])<=1)return false;
 let last;
 for(const l of baselines(prev).reverse()){
   const s=plain(l.s);
   if(tips.test(s))return !!last&&Number(last[1])+1===Number(next[1]);
   if(heading.test(s)||level.test(s))return false;
   last??=numbered.exec(s);
 }
 return false;
}
// A flattened OCR row can contain a whole section. Never show a crop with two prompts.
function separate(rows){
 const out=[];
 let number=0;
 for(const l of rows){
   let s=l.s,split=false;
   for(;;){
     const m=marker(plain(s));
     if(m)number=Number(m[1]);
     const pos=number&&Array.from(s.matchAll(/[.?!…»)]\s+(?=\S)/gu),v=>v.index+v[0].length).find(i=>{
       const tail=s.slice(i);
       return tips.test(tail)||level.test(tail)||Number(marker(tail)?.[1])===number+1;
     });
     if(!pos){out.push(split?{...l,s,split}:l);break}
     split=true;out.push({...l,s:s.slice(0,pos).trim(),split});
     s=s.slice(pos);
   }
 }
 return out;
}
function baselines(page){
 if(!page.lines)return (page.text||'').split('\n').map((s,i)=>({s:clean(s),y:i,x:0,size:1})).filter(l=>l.s);
 const lines=[];
 for(const raw of [...page.lines].sort((a,b)=>a.y-b.y)){
   if(raw.y<page.h*.061||raw.y>page.h*.958)continue;
   const prev=lines.at(-1),v={...raw};
   if(prev&&Math.abs(prev.y-v.y)<.38*Math.max(prev.size,v.size)&&Math.max(prev.x,v.x)-Math.min(prev.right,v.right)<page.w*.11){
     prev.s=clean(v.x<prev.x?v.s+' '+prev.s:prev.s+' '+v.s);
     prev.x=Math.min(prev.x,v.x);prev.right=Math.max(prev.right,v.right);prev.size=Math.max(prev.size,v.size);
   }else lines.push(v);
 }
 return lines;
}
export function identify(page,n,strict=false){
 if(page.lines?.some(l=>(l.y<page.h*.061||l.y>page.h*.958)&&appendix.test(plain(l.s))))return [];
 const rows=separate(baselines(page)),list=[];
 let title='',group=0,current=null,qualified=false,skip=!!page.continuedHints;
 const finish=()=>{
   if(!current)return;
   const {lines,number,subject,explicit,bucket}=current;
   current=null;
   const text=lines.map(r=>r.s).join('\n').replace(/([а-яё])[\u00ad‐-]\n(?=[а-яё])/giu,'$1').replace(/\n/g,' ').trim();
   if(text.length<5||text.length>3600||/\.{4,}\s*\d+$/.test(text))return;
   const item={page:n,number,group:subject||'Задачи',text,order:list.length,explicit,bucket};
   item.extraction=extractionVersion;
   if(page.lines&&!page.turned&&!lines.some(l=>l.split)){
     const first=lines[0],last=lines.at(-1);
     const before=rows[first.index-1],after=rows[last.index+1];
     const gap=(a,b)=>(a.y+a.size*.24+b.y-b.size*.8)/2;
     const y=Math.max(0,first.y-first.size*1.17,before?Math.min(first.y-first.size*.8,gap(before,first)):0);
     const bottom=Math.min(page.h,last.y+last.size*.48,after?Math.max(last.y+last.size*.24,gap(last,after)):page.h);
     const left=Math.max(0,Math.min(...lines.map(l=>l.x))-9);
     const right=Math.min(page.w,Math.max(...lines.map(l=>l.right),page.w*.86)+8);
     item.crop=[left/page.w,y/page.h,(right-left)/page.w,(bottom-y)/page.h];
   }
   list.push(item);
 };
 for(let i=0;i<rows.length;i++){
   const line=rows[i],s=plain(line.s);
   line.index=i;
   if(tips.test(s)||appendix.test(s)){finish();title='';qualified=false;skip=true;continue}
   if(s.length<100&&heading.test(s)){finish();title=s;group++;qualified=true;skip=false;continue}
   if(skip)continue;
   if(level.test(s)){finish();title=s;continue}
   if(end.test(s)){finish();title='';qualified=false;continue}
   const label=named.exec(s),m=label||numbered.exec(s);
   const sequence=current&&Number(m?.[1])===Number(current.number)+1;
   // Larger numbered section titles above a paragraph are common on theory pages.
   if(m&&!label&&!qualified&&!sequence&&page.lines&&line.size>page.size*1.09&&
      rows[i+1]?.size<line.size*.93&&m[2].length<85&&!/[.?!:…]$/.test(m[2])){
     finish();continue;
   }
   if(m&&(!page.lines||label||qualified||sequence||line.size>=page.size*.84)&&!/^\d+\.\d+\.\s+\S+.*\d{2,4}$/.test(s)){
     finish();
     current={number:m[1],subject:title,bucket:group,explicit:!!label||qualified,lines:[{...line,s:m[2]}]};
   }else if(current){
     if(page.lines&&(line.y-current.lines.at(-1).y>4*line.size||line.size>current.lines[0].size*1.5)){finish();continue}
     current.lines.push(line);
   }
 }
 finish();
 const numberedList=list.length>=2&&list.some((item,i)=>i>0&&Number(item.number)===Number(list[i-1].number)+1);
 return list.filter(item=>item.explicit||(!strict&&(numberedList||item.number==='1'))).map(({bucket,explicit,...v})=>({
   ...v,id:'p'+n+'g'+bucket+'i'+v.order
 }));
}

// Reconcile by content, not by list position. The id also identifies the code editor slot.
export function reconcileTasks(d,items){
 const saved=Object.values(d.exercises||{}).filter(automaticTask);
 const used=new Set(),changed=[];
 const rows=items.map(fresh=>{
   const match=saved.filter(t=>!used.has(t.id)&&t.page===fresh.page&&t.number===fresh.number&&
     (t.text.startsWith(fresh.text)||fresh.text.startsWith(t.text)));
   const old=match.find(t=>t.id===fresh.id)|| (match.length===1?match[0]:null);
   if(!old){
     const key=fresh.id;
     for(let v=2;d.exercises?.[fresh.id]||used.has(fresh.id);v++)fresh.id=key+'v'+v;
     used.add(fresh.id);
     return fresh;
   }
   used.add(old.id);
   if((old.extraction||0)<extractionVersion){
     const recrop=JSON.stringify(old.crop)!==JSON.stringify(fresh.crop)||fresh.text!==old.text;
     if(recrop){
       if(old.captured&&fresh.crop)changed.push(old);
       delete old.captured;delete old.crop;
     }
     Object.assign(old,{...fresh,id:old.id});
   }
   return old;
 });
 return {rows,changed};
}
