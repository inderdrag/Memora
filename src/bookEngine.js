import {continuesHints} from './taskPages';
import {phone,call} from './shared';
import {pageBlob} from './photoBook';
import {measurePage,pageFlow,normalizePrint} from './pdfFlow';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function thread(signal){
 let worker,seq=0;
 const jobs=new Map();
 function stop(){
   worker?.terminate();worker=null;
   for(const task of jobs.values())task.reject(new DOMException('Отменено','AbortError'));
   jobs.clear();
 }
 signal.addEventListener('abort',stop,{once:true});
 return {stop,run(payload){
   signal.throwIfAborted();
   if(!worker){
     worker=new Worker(new URL('./scanWorker.js',location.href));
     worker.onmessage=({data})=>{
       const job=jobs.get(data.id);
       if(job){jobs.delete(data.id);if(data.error)job.reject(Error(data.error));else job.resolve(data.output)}
       else data.output?.close?.();
     };
     worker.onerror=()=>{for(const t of jobs.values())t.reject(Error('Модуль обработки страниц недоступен.'));jobs.clear();stop()};
   }
   return new Promise((resolve,reject)=>{
     const id=++seq;jobs.set(id,{resolve,reject});
     worker.postMessage({id,...payload},payload.bitmap?[payload.bitmap]:[]);
   });
 }};
}
export function paragraphs(s){
 const rows=s.replace(/\r/g,'').split('\n'),out=[];
 let para='';
 for(const row of rows){
   const line=row.trim();
   if(!line){if(para)out.push(para);para='';continue}
   if(/^(?:Глава|Часть|Раздел|Chapter|Part)\s+.{1,55}$/i.test(line)){if(para)out.push(para);out.push(line);para='';continue}
   if(para&&/[\p{L}][\u00ad-]$/u.test(para)&&/^\p{Ll}/u.test(line)){para=para.slice(0,-1)+line;continue}
   if(para&&(/^(?:[—–•]|Глава\s|ЧАСТЬ\s|[IVXL]+[. ]|[0-9]+[.)] )/i.test(line)||/[:.!?…»]$/.test(para)&&/^[«„\p{Lu}]/u.test(line)||para.length>860)){
     out.push(para);para='';
   }
   para+=(para?' ':'')+line;
 }
 if(para)out.push(para);
 return normalizePrint(out.join('\n\n'));
}
export function engine(r,doc,d,signal,onText,style){
 const scans=r.format==='photos';
 const count=scans?r.sizes.length:r.pageMap?.length||doc.numPages;
 const sourcePage=n=>r.pageMap?.[n-1]??n;
 const identity=r.hash||r.id;
 const process=thread(signal),ocr=thread(signal),texts=new Map(),layers=new Map(),retry=new Set();
 const rawPage=n=>d.turns?.[n]||0;
 const key=n=>'volume:t:'+identity+':'+rawPage(n)+':'+String(sourcePage(n)).padStart(6,'0');
 let target=d.at||1,cursor=1,paused=false,active=0,failed=false,started=false;
 const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=Math.ceil(w);c.height=Math.ceil(h);return c};
 const jobs=new Set(),readingJobs=new Map();
 signal.addEventListener('abort',()=>{for(const task of jobs)task.cancel();jobs.clear()},{once:true});
 // Bind layout to the source-page index, including when a page has been excluded on import.
 function layout(n){
   if(scans||n<1||n>count)return;
   if(layers.has(n))return layers.get(n);
   const job=(async()=>{
     const p=await doc.getPage(sourcePage(n));signal.throwIfAborted();
     const data=await p.getTextContent().catch(()=>({items:[]}));
     const measured=measurePage(data,p.view,sourcePage(n));
     if(p.rotate%360)measured.turned=true;
     return measured;
   })();
   layers.set(n,job);
   job.catch(()=>{if(layers.get(n)===job)layers.delete(n)});
   if(layers.size>12)layers.delete(layers.keys().next().value);
   return job;
 }
 async function prepare(n){
   if(scans)return;
   const known=texts.get(n);
   if(known&&known.method==='pdf')return known;
   const [current,left,right]=await Promise.all([layout(n),layout(n-1)?.catch(()=>null),layout(n+1)?.catch(()=>null)]);
   signal.throwIfAborted();
   const data=pageFlow(current,left,right);
   if(data.text.replace(/\s+/g,'').length>=24){
     texts.set(n,data);
     return data;
   }
 }
 async function preferText(n){
   const info=await prepare(n);
   if(!info?.dense)return false;
   if(info.prose!=null)return info.prose;
   const page=await doc.getPage(sourcePage(n));
   const {OPS}=await import('./pdf.js');
   // The automatic view must not hide an illustration behind its text layer.
   try{
     const ops=await page.getOperatorList();signal.throwIfAborted();
     info.prose=!ops.fnArray.some(code=>code===OPS.paintImageXObject||code===OPS.paintInlineImageXObject||code===OPS.paintImageXObjectRepeat||code===OPS.paintImageMaskXObject||code===OPS.paintInlineImageXObjectGroup||code===OPS.paintImageMaskXObjectGroup);
     return info.prose;
   }finally{page.cleanup()}
 }
 // PDF.js caches page handles. Bound full-page rendering by the visible paper height.
 async function ratio(n){
   if(scans)return 0;
   const page=await doc.getPage(sourcePage(n));
   const view=page.getViewport({scale:1,rotation:(page.rotate+rawPage(n))%360});
   return view.height/view.width;
 }
 async function render(n,width,{raw=false,recognize=false,thumb=false,reading=false}={}){
   signal.throwIfAborted();
   const rotation=rawPage(n),maxPixels=recognize?3400000:thumb?170000:phone?4600000:7800000;
   let blob,bitmap;
   if(scans)blob=await pageBlob(r,n,signal);
   else{
     const pg=await doc.getPage(sourcePage(n));
     const args={scale:1,rotation:(pg.rotate+rotation)%360};
     const normal=pg.getViewport(args);
     const scale=Math.min(width/normal.width,Math.sqrt(maxPixels/normal.width/normal.height),8190/Math.max(normal.width,normal.height));
     const view=pg.getViewport({...args,scale});
     const surface=canvas(view.width,view.height);
     signal.throwIfAborted();
     const task=pg.render({canvasContext:surface.getContext('2d',{alpha:false}),viewport:view});
     jobs.add(task);if(reading)readingJobs.set(task,n);
     try{await task.promise}finally{jobs.delete(task);readingJobs.delete(task);pg.cleanup()}
     signal.throwIfAborted();
     if(!recognize&&(thumb||raw))return surface;
     if(!recognize&&(await layout(n)).lines.reduce((sum,l)=>sum+l.s.length,0)>=24){
       // Digital glyphs are already sharp. Trim only blank paper, without rescanning the type.
       if(style.trim===false)return surface;
       const pixels=await createImageBitmap(surface);
       const trimmed=await process.run({bitmap:pixels,trimOnly:true}).catch(()=>null);
       if(trimmed){surface.width=trimmed.width;surface.height=trimmed.height;surface.getContext('2d').drawImage(trimmed,0,0);trimmed.close()}
       return surface;
     }
     bitmap=await createImageBitmap(surface);surface.width=surface.height=1;
   }
   const params={width,maxPixels,enhance:!raw&&!thumb,trim:style.trim!==false&&!raw&&!thumb&&!recognize,rotate:scans?rotation:0,bitmap,blob,ocr:recognize};
   if(recognize)return ocr.run(params);
   const result=await process.run(params);
   const surface=canvas(result.width,result.height);
   surface.getContext('bitmaprenderer').transferFromImageBitmap(result);
   return surface;
 }
 async function extract(n){
   const id=key(n);
   const stored=retry.delete(id)?null:(await call('read',{key:id}))[id];signal.throwIfAborted();
   if(stored)return JSON.parse(stored);
   const digital=await prepare(n);
   signal.throwIfAborted();
   if(digital)return digital;
   const result=await render(n,1580,{recognize:true});
   const fallback=scans?'':pageFlow(await layout(n)).text;
   const data={text:paragraphs(result.text.trim()||fallback),method:'ocr',confidence:result.confidence};
   if(signal.aborted||id!==key(n))return null;
   // Native text already travels with the PDF. Cache only the expensive OCR.
   if(data.method==='ocr')await call('save',{changes:{[id]:JSON.stringify(data)}});
   return data;
 }
 async function loop(){
   await wait(240);
   while(!signal.aborted){
     if(document.hidden||paused){await wait(700);continue}
     while(cursor<=count&&texts.has(cursor))cursor++;
     const n=[target,target+1,target-1,cursor].find(k=>k>=1&&k<=count&&!texts.has(k));
     if(!n){active=0;ocr.stop();onText();started=false;return}
     active=n;onText();
     try{
       const angle=rawPage(n),data=await extract(n);
       if(signal.aborted)return;
       if(data&&angle===rawPage(n))texts.set(n,data);
     }catch(e){
       if(signal.aborted)return;
       texts.set(n,{text:'',error:true});failed=true;
       console.warn('Не удалось распознать страницу',n,e.message);
     }
     active=0;onText(n);
     await wait(n===target?100:phone?300:140);
   }
 }
 function wake(n){
   target=n;
   if(!started){started=true;loop().catch(err=>{started=false;if(!signal.aborted)console.warn(err)})}
 }
 function redo(n){
   retry.add(key(n));texts.delete(n);cursor=Math.min(cursor,n);paused=false;wake(n);
 }
 function retarget(list){
   for(const [task,page] of readingJobs)if(!list.includes(page))task.cancel();
 }
 async function taskPage(n,whole){
   if(!scans&&!rawPage(n)){
     const page=await layout(n);
     if(page.lines.length>(whole?0:1)){
       if(!whole&&n>1&&page.lines.some(l=>/^\d+[.)]/.test(l.s))&&continuesHints(await layout(n-1),page))return {...page,continuedHints:true};
       return page;
     }
   }
   let data=texts.get(n);
   if(!data){
     data=await extract(n);
     if(data)texts.set(n,data);
   }
   return {text:data?.text||''};
 }
 return {count,ratio,render,texts,prepare,preferText,retarget,taskPage,wake,redo,get status(){return {done:texts.size,active,paused,failed}},pause(value){paused=value;if(!paused)wake(target)}};
}
