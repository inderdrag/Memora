import {phone,call,read,esc,uid,loadImage,dialog,modal,$,notify,showError,clamp,flush,ic} from './shared';
import {bounds,drawObject} from './drawing';
import {b} from './lake';

const pad=n=>String(n).padStart(2,'0');
export const base64=blob=>new Promise((resolve,reject)=>{
  const f=new FileReader();f.onerror=()=>reject(f.error);
  f.onload=()=>resolve(f.result.split(',')[1]);f.readAsDataURL(blob);
});
export const imageBlob=(c,type='image/png')=>new Promise((ok,fail)=>c.toBlob(r=>r?ok(r):fail(Error('Не удалось подготовить лист')),type,.96));
async function documentFrom(data){
  const pdfjs=await import('./pdf.js');
  pdfjs.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.js',location.href).href;
  const asset=p=>new URL('./'+p+'/',location.href).href;
  const task=pdfjs.getDocument({data,isEvalSupported:false,enableXfa:false,useWasm:false,standardFontDataUrl:asset('standard_fonts'),cMapUrl:asset('cmaps'),cMapPacked:true});
  try{return await task.promise}catch(e){await task.destroy();throw Error('Проверьте, что PDF открывается без пароля. '+e.message)}
}
export async function importPdf(file,doc){
  if(file.size>150*1024*1024)throw Error('Выберите PDF до 150 МБ');
  const pdf=await documentFrom(new Uint8Array(await file.arrayBuffer()));
  doc.pages=Array.from({length:pdf.numPages},uid);doc.worksheet=true;doc.written={};doc.defaultGrid='plain';doc.defaultTone='#edf2f9';
  await pdf.destroy();
  const step=2*1024*1024;
  for(let i=0;i<file.size;i+=step){
    await call('save',{changes:{['work:'+doc.id+':'+String(i/step).padStart(4,'0')]:await base64(file.slice(i,i+step))}});
  }
}
export async function openPdf(d){
  if(phone){
    const data=await fetch('/works/'+d.id+'.pdf');
    if(!data.ok)throw Error('Не удалось загрузить задание');
    return documentFrom(new Uint8Array(await data.arrayBuffer()));
  }
  const chunks=await call('read',{key:'work:'+d.id+':'});
  const data=new Blob(Object.keys(chunks).sort().map(k=>Uint8Array.from(atob(chunks[k]),c=>c.charCodeAt(0))));
  return documentFrom(new Uint8Array(await data.arrayBuffer()));
}
export async function renderPaper(pdf,index){
  const page=await pdf.getPage(index+1),view=page.getViewport({scale:1});
  const scale=Math.min((phone?1700:2160)/view.width,(phone?4800:6400)/view.height);
  const viewport=page.getViewport({scale}),canvas=document.createElement('canvas');
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
  const rect={x:0,y:0,w:900,h:900*view.height/view.width};
  page.cleanup();
  return {canvas,rect,page};
}
export function compose(background,items,photos){
  const extent=bounds(background?[background.rect,...items]:items);
  if(!isFinite(extent.x))throw Error('Добавьте записи на лист');
  const x=extent.x-22,y=extent.y-22,w=extent.w+44,h=extent.h+44;
  const scale=Math.min(3,2200/w,12000/h,Math.sqrt(21000000/(w*h)));
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
  const c=canvas.getContext('2d',{willReadFrequently:true});c.fillStyle='white';c.fillRect(0,0,canvas.width,canvas.height);
  c.scale(scale,scale);c.translate(-x,-y);
  if(background)c.drawImage(background.canvas,0,0,background.rect.w,background.rect.h);
  for(const o of items){
    if(o.type==='image'&&!photos.has(o.key))throw Error('На листе не хватает фотографии');
    drawObject(c,o,photos);
  }
  return {canvas,scale,y,x};
}
async function detect(sheet,out){
  const {canvas,scale,y}=out,rows=[],viewport=sheet.page.getViewport({scale:1});
  const k=900/viewport.width;
  const content=await sheet.page.getTextContent().catch(()=>({items:[]}));
  for(const line of content.items){
    if(!line.str?.trim())continue;
    const [px,py]=viewport.convertToViewportPoint(line.transform[4],line.transform[5]);
    if(px>viewport.width*.36)continue;
    const match=line.str.trim().match(/^(?:(?:задани[ея]|задача|№)\s*№?\s*(\d{1,3})(?!\d)|(\d{1,3})(?:[.)](?!\d)|$))/i);
    if(!match)continue;
    rows.push({n:+(match[1]||match[2]),top:Math.round(((py-Math.max(9,line.height))*k-y)*scale)});
  }
  const marks=[];
  for(const row of rows.sort((a,b)=>a.top-b.top)){
    const prev=marks.at(-1);
    if(row.top<0||row.top>canvas.height-70||!row.n||(prev&&(row.top-prev.top<90||row.n<=prev.n)))continue;
    if(!prev&&row.top>canvas.height*.85)continue;
    marks.push(row);
  }
  const lines=rowInk(canvas);
  const cuts=marks.slice(1).map(r=>({y:whitespace(lines,r.top-15,84,6),n:r.n}));
  return {start:marks[0]?.n||0,cuts,lines};
}
function rowInk(canvas){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const rows=new Uint32Array(h);
  for(let i=0;i<h;i+=128){
    const data=c.getImageData(0,i,w,Math.min(128,h-i)).data;
    for(let j=0;j<data.length;j+=8)if(Math.min(data[j],data[j+1],data[j+2])<223)rows[i+Math.floor(j/(4*w))]++;
  }
  return rows;
}
function whitespace(lines,target,before,after){
  let best=Infinity,at=Math.round(target);
  for(let y=Math.max(10,Math.round(target-before));y<=Math.min(lines.length-10,target+after);y++){
    let weight=Math.abs(y-target)*.07;
    for(let k=-6;k<=6;k++)weight+=lines[y+k]*(7-Math.abs(k));
    if(weight<best){best=weight;at=y}
  }
  return at;
}
export function pieces(config,height,lines,limit){
  const groups=[],tasks=[{y:0,n:config.start},...config.cuts];
  for(let i=0;i<tasks.length;i++){
    let top=tasks[i].y;
    const bottom=tasks[i+1]?.y||height,number=tasks[i].n,prev=groups.at(-1);
    if(prev&&bottom-prev.top<=limit){prev.end=number;prev.bottom=bottom;continue}
    while(bottom-top>limit+80){
      const cut=whitespace(lines,top+limit,Math.min(460,limit*.3),0);
      const overlap=lines[cut]?60:0;
      groups.push({top,bottom:cut+overlap,start:number,end:number});
      top=cut-overlap;
    }
    groups.push({top,bottom,start:number,end:number});
  }
  return groups;
}
export async function solutions(d,pdf){
  await flush();
  const marked=[];
  for(let i=0;i<d.pages.length;i++){
    if(d.written?.[i])marked.push(i);
  }
  const selected=marked.length?marked:[d.active];
  const configs=new Map();
  async function prepare(i){
    const sheet=await renderPaper(pdf,i);
    const items=(await read('page:'+d.pages[i]+':')).map(([,o])=>o).filter(o=>o.type).sort((a,b)=>a.order-b.order);
    const photos=new Map();
    for(const o of items)if(o.type==='image'&&!photos.has(o.key))photos.set(o.key,await loadImage(o.key));
    const out=compose(sheet,items,photos);
    let conf=configs.get(i),lines;
    if(!conf){
      const found=await detect(sheet,out);
      lines=found.lines;conf={start:found.start,cuts:found.cuts};configs.set(i,conf);
    }else lines=rowInk(out.canvas);
    sheet.canvas.width=1;
    return {...out,conf,lines};
  }
  dialog('Скачать решения','<div id="slicer"><div class="sliceTools"><label>Страница<select id="which">'+d.pages.map((_,i)=>'<option value="'+i+'">'+(i+1)+(marked.includes(i)?' · есть записи':'')+'</option>').join('')+'</select></label><label>Первый №<input id="firstN" type="number" min="0" max="999" value="0"></label><label>Разбивка<select id="limit"><option value="1960">По высоте</option><option value="0">По заданиям</option><option value="99999">Весь лист</option></select></label></div><p class="tip">Нажмите между заданиями, чтобы добавить границу. Нажмите на линию, чтобы убрать её. Для сканов укажите первый номер вручную.</p><div id="paperPreview"></div><div class="sliceTools"><label>Сохранить<select id="range"><option value="marked">С записями · '+selected.length+'</option><option value="one">Только эту</option><option value="all">Все страницы</option></select></label><span id="pieceInfo"></span>'+b('download',ic('Download')+'Скачать PNG','primary')+'</div></div>');
  const host=$('#slicer'),preview=$('#paperPreview'),which=$('#which'),first=$('#firstN'),limit=$('#limit'),range=$('#range'),info=$('#pieceInfo'),save=host.querySelector('button');
  which.value=selected.includes(d.active)?d.active:selected[0];
  let current=null,locked=false;
  modal.oncancel=e=>{if(locked)e.preventDefault()};
  modal.addEventListener('close',()=>{modal.oncancel=null},{once:true});
  function groups(data){
    if(+limit.value)return pieces(data.conf,data.canvas.height,data.lines,+limit.value);
    const starts=[{n:data.conf.start,y:0},...data.conf.cuts];
    return starts.map(({n,y},j)=>({start:n,end:n,top:y,bottom:starts[j+1]?.y||data.canvas.height}));
  }
  function paint(){
    const {canvas,conf}=current;
    const list=groups(current);
    const surface=document.createElement('div');surface.style.position='relative';
    surface.append(canvas);preview.replaceChildren(surface);
    for(const cut of conf.cuts){
      const line=document.createElement('span');line.className='cut'+(list.some(g=>g.top===cut.y)?' split':'');
      line.textContent='№ '+cut.n+'  ×';line.style.top=100*cut.y/canvas.height+'%';
      line.onclick=()=>{if(locked)return;conf.cuts.splice(conf.cuts.indexOf(cut),1);renumber()};
      surface.append(line);
    }
    for(const g of list.slice(1))if(!conf.cuts.some(o=>o.y===g.top)){
      const span=document.createElement('span');span.className='cut split auto';span.textContent='Разрез';span.style.top=100*g.top/canvas.height+'%';surface.append(span);
    }
    info.textContent=list.length+' PNG на листе';
  }
  function renumber(){
    const conf=current.conf;conf.start=clamp(Math.trunc(+first.value),0,999);
    conf.cuts.sort((a,b)=>a.y-b.y).forEach((c,i)=>c.n=(conf.start||1)+i+1);paint();
  }
  function lock(value){
    locked=value;modal.querySelector('header button').disabled=value;host.querySelectorAll('button,input,select').forEach(el=>el.disabled=value);
  }
  async function change(){
    lock(true);preview.textContent='Готовлю лист…';
    try{
      current=await prepare(+which.value);
      first.value=current.conf.start;
      current.canvas.onclick=e=>{
        if(locked)return;
        const r=current.canvas.getBoundingClientRect(),y=Math.round((e.clientY-r.top)*current.canvas.height/r.height);
        if(y<45||y>current.canvas.height-45||current.conf.cuts.some(o=>Math.abs(o.y-y)<45))return;
        if(!+first.value)first.value=1;
        current.conf.cuts.push({y});renumber();
      };
      paint();
    }catch(e){preview.textContent=e.message;current=null}
    finally{lock(false);save.disabled=!current}
  }
  which.onchange=change;first.onchange=()=>current&&renumber();limit.onchange=()=>current&&paint();
  save.onclick=async()=>{
    const list=range.value==='one'?[+which.value]:range.value==='all'?d.pages.map((_,i)=>i):selected;
    lock(true);
    try{
      if(!await call('pickFolder'))return;
      let file=0;
      for(const i of list){
        info.textContent='Лист '+(i+1)+'…';
        const data=i===+which.value?current:await prepare(i);
        for(const part of groups(data)){
          const c=document.createElement('canvas');c.width=data.canvas.width;c.height=part.bottom-part.top+44;
          const pen=c.getContext('2d');pen.fillStyle='#fff';pen.fillRect(0,0,c.width,c.height);
          pen.drawImage(data.canvas,0,part.top,c.width,c.height-44,0,22,c.width,c.height-44);
          const title=part.start?(part.end!==part.start?'Задания ':'Задание ')+pad(part.start)+(part.end!==part.start?'–'+pad(part.end):''):'Решение';
          const name=pad(++file)+' · '+d.title.slice(0,54)+' · '+title+' · стр. '+pad(i+1);
          await call('piece',{name,png:await base64(await imageBlob(c))});c.width=1;
        }
        if(data!==current)data.canvas.width=1;
      }
      if(host.isConnected)modal.close();notify('Сохранено изображений · '+file);await call('showFolder');
    }catch(e){info.textContent=e.message;showError(e)}
    finally{lock(false)}
  };
  await change();
}
