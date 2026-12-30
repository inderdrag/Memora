// PDF.js returns drawing order. Text in the page furniture is often drawn before the first line.
const number=/^(?:[—–-]\s*)?\d{1,5}(?:\s*[—–-])?$/;
const roman=/^[IVXLCDM]{1,9}\.?$/;
const heading=/^(?:глава|часть|действие|явление|раздел|книга|пролог|эпилог|chapter|part)(?:$|[ .]\S?.{0,52}$)/iu;
const tidy=s=>s.replace(/[\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim();
const percentile=(xs,f)=>xs.length?xs.sort((a,b)=>a-b)[Math.floor((xs.length-1)*f)]:0;
const signature=s=>s.toLowerCase().replace(/^\d+\s+|\s+\d+$/g,'').replace(/[\s.·]+/g,'');
const superDigits=s=>s.replace(/\d/g,d=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
const bottom=(r,h)=>r.y>h*.915;
const top=(r,h)=>r.y<h*.084;

// Convert runs into baselines before finding the margins. Keep superscripts on their line.
export function measurePage(content,view,n){
 const [x0,y0,x1,y1]=view,w=x1-x0,h=y1-y0;
 const lines=[];
 let last,turned=false;
 for(const run of content.items){
   if(!run.str?.trim()||!run.transform)continue;
   const [a,b,,,tx,ty]=run.transform;
   if(Math.abs(b)>Math.abs(a))turned=true;
   const x=tx-x0,y=y1-ty,size=Math.abs(run.height)||Math.abs(a)||10;
   const word={x,y,size,right:x+run.width,str:run.str};
   if(!last||Math.abs(last.y-y)>.56*Math.max(last.size,size)||x<last.x-size){
     last={x,y,size,runs:[],right:word.right};lines.push(last);
   }
   if(size>last.size){last.y=y;last.size=size}
   last.right=Math.max(last.right,word.right);
   last.runs.push(word);
 }
 let split=0,bad=0;
 for(const line of lines){
   let s='',prev;
   for(const run of line.runs){
     const gap=prev?run.x-prev.right:0;
     if(prev&&gap>w*.12&&line.y>h*.12&&line.y<h*.90)split++;
     if(prev&&gap>line.size*.13&&!/\s$/.test(s)&&!/^[\s.,:;!?…)\]»]/.test(run.str))s+=' ';
     const sup=run.size<line.size*.82&&run.y<line.y-line.size*.10&&/^\d{1,4}$/.test(run.str.trim());
     s+=sup?superDigits(run.str):run.str;
     prev=run;
   }
   line.s=tidy(s);delete line.runs;
   bad+=(line.s.match(/[\ufffd\u0000-\u0008\ue000-\uf8ff]/g)||[]).length;
 }
 const body=lines.filter(l=>!top(l,h)&&!bottom(l,h));
 const size=percentile((body.length?body:lines).map(l=>l.size),.55)||12;
 const chars=lines.reduce((z,l)=>z+l.s.length,0);
 const complex=turned||split>=Math.max(3,body.length*.16)||bad>Math.max(2,chars*.005);
 return {lines:bad>Math.max(3,chars*.1)?[]:lines,w,h,size,n,complex};
}

function withoutMargins(p,neighbors){
 const {h,size}=p;
 return p.lines.filter(r=>{
   const high=top(r,h),low=bottom(r,h);
   if(r===p.lines.at(-1)&&number.test(r.s)&&r.y>p.h*.52&&r.size<=size*1.04&&neighbors.some(other=>{
     const x=other?.lines.at(-1);
     return x&&number.test(x.s)&&+x.s-Number(r.s)===other.n-p.n&&Math.abs(x.x-r.x)<size;
   }))return false;
   if(!high&&!low)return true;
   const match=other=>other?.lines.some(o=>(high?top(o,other.h):bottom(o,other.h))&&Math.abs(o.y/other.h-r.y/h)<.013&&
     ((number.test(r.s)&&number.test(o.s))||(r.s.length>=5&&signature(o.s)===signature(r.s))));
   const repeated=neighbors.some(match);
   const isolated=!p.lines.some(o=>o!==r&&(high?o.y-r.y:r.y-o.y)>0&&Math.abs(o.y-r.y)<size*1.7);
   if(number.test(r.s)&&r.size<=size*1.03&&(repeated||r.y/h>.95||r.y/h<.052||+r.s===p.n&&isolated))return false;
   if(high&&r.y<h*.058&&r.size<size*.965&&isolated&&/^(?:\d{1,4} +.+|.+ +\d{1,4})$/.test(r.s)&&r.right-r.x>p.w*.55)return false;
   if(r.s.length>145||r.size>size*1.03)return true;
   if(repeated&&(r.size<size*.95||isolated||r.y/h<.055||r.y/h>.955))return false;
   if(high&&r.y<h*.066&&r.size<size*.92&&/«.+»/.test(r.s)&&isolated)return false;
   return true;
 });
}
function lineJoin(left,right){
 // A discretionary break is different from the hyphen in кто-то, по-русски or из-за.
 const m=left.match(/([\p{L}]+)([-\u00ad\u2010])$/u),start=right.match(/^\p{Ll}+/u);
 if(!m||!start)return;
 const prefix=m[1].toLowerCase(),suffix=start[0];
 if(m[2]!=='\u00ad'&&(prefix===suffix||
    /^(?:нибудь|либо|таки)$/u.test(suffix)||
    /^(?:кто|что|как|где|куда|откуда|когда|почему|зачем|котор\p{Ll}+|как\p{Ll}+|чей|чем|кому|кого|кем|он|я|мы|вы|всё|все|это|так)$/u.test(prefix)&&suffix==='то'||
    suffix==='ка'&&/(?:й|те|ь|ну|ка)$/.test(prefix)||
    /^(?:из|изо)$/.test(prefix)&&/^(?:за|под)$/.test(suffix)||
    prefix==='по'&&/(?:ому|ему|ски|цки|ьи)$/.test(suffix)||
    /^(?:кое|северо|юго|восточно|западно|санкт|военно|русско)$/.test(prefix)))return left;
 return left.slice(0,-1);
}
export function normalizePrint(s){
 return s.replace(/\u00ad/g,'').replace(/([«„(]) +/g,'$1').replace(/ +([,.;:!?)»])/g,'$1')
   .replace(/^([–—])\s+/gm,'—\u00a0').replace(/ +[–—] +/g,'\u00a0— ');
}
export function pageFlow(p,before,after){
 const rows=withoutMargins(p,[before,after]);
 const {size,w,h}=p;
 const regular=rows.filter(l=>Math.abs(l.size-size)<size*.16);
 const left=percentile(regular.map(l=>l.x),.10),right=percentile(regular.map(l=>l.right),.95);
 const tight=regular.filter(l=>l.right-l.x<w*.51).length;
 const linesOfVerse=regular.length>=5&&tight>regular.length*.74&&right-left<w*.68;
 const out=[];let prev,block,foot=false;
 function isTitle(l){
   return l.size>=size*1.18&&l.s.length<96||roman.test(l.s)||heading.test(l.s)&&l.s.length<55&&l.s.split(' ').length<=7&&l.right<right-2*size;
 }
 for(const r of rows){
   const gap=prev?r.y-prev.y:0,indented=r.x-left>size*.74;
   const bigGap=prev&&gap>size*1.67;
   const title=isTitle(r);
   if(!p.complex&&r.y>h*.48&&r.size<size*.85&&(bigGap||/^[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(r.s)))foot=true;
   if(r.size>=size*.93)foot=false;
   const kind=foot?'foot':title?'h3':linesOfVerse?'verse':'p';
   const single=!prev||kind!==block.kind||title||bigGap||gap<0||p.complex;
   const syllable=!single&&!linesOfVerse?lineJoin(block.text,r.s):undefined;
   const sentenceBreak=prev&&prev.right<right-size*1.6&&(/[.!?:…»)]\s*$/u.test(prev.s)||/^[«„\p{Lu}]/u.test(r.s));
   const nextParagraph=prev&&(indented||sentenceBreak||/^(?:[—–•]\s|[⁰¹²³⁴⁵⁶⁷⁸⁹]+ )/u.test(r.s));
   if(single||kind!=='verse'&&nextParagraph&&syllable===undefined){
     block={kind,text:r.s};out.push(block);
   }else if(syllable!==undefined)block.text=syllable+r.s;
   else block.text+=(kind==='verse'?'\n':' ')+r.s;
   prev=r;
 }
 // If a printed word straddles two physical pages, show it once on the first one.
 // Do this symmetrically so direct page jumps and backwards navigation agree.
 const bodyEnds=(page,neighbor)=>withoutMargins(page,[neighbor]).filter(l=>l.size>=page.size*.88);
 const boundary=(a,b)=>{
   if(!a||!b||a.complex||b.complex||b.n!==a.n+1)return;
   const l=bodyEnds(a,b).at(-1),r=bodyEnds(b,a)[0];
   if(!l||!r||l.y<a.h*.62||r.y>b.h*.26||l.right<a.w*.68||r.size>b.size*1.12||a.lines.filter(o=>o.right-o.x>a.w*.52).length<3||b.lines.filter(o=>o.right-o.x>b.w*.52).length<3)return;
   const prefix=lineJoin(l.s,r.s);
   if(prefix==null)return;
   const piece=r.s.match(/^\p{Ll}+(?:[-‑]\p{L}+)*(?:[.,:;!?…»)]*)/u)?.[0];
   if(piece&&piece.length<54)return {piece,cut:l.s.length-prefix.length};
 };
 const first=out[0],last=[...out].reverse().find(o=>o.kind!=='foot');
 if(first&&/^\p{Ll}/u.test(first.text)){
   const tail=boundary(before,p);
   if(tail&&first.text.startsWith(tail.piece))first.text=first.text.slice(tail.piece.length).trimStart();
 }
 if(last&&/[-\u00ad\u2010]$/u.test(last.text)){
   const tail=boundary(p,after);
   if(tail)last.text=last.text.slice(0,last.text.length-tail.cut)+tail.piece;
 }
 const blocks=out.filter(o=>o.text);
 for(const o of blocks)o.text=normalizePrint(o.text);
 const text=blocks.map(o=>o.text).join('\n\n');
 const dense=!p.complex&&text.length>540&&regular.length>=10&&(text.match(/\p{L}/gu)||[]).length>text.length*.56;
 return {text,blocks,dense,method:'pdf'};
}
