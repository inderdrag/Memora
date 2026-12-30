import {phone,modal,dialog,ic,clamp} from './shared';
import {reportHtml} from './pageAudit';
import {turnLeaf} from './pageTurn';
import {lineAnchor,locateLine} from './readingPosition';
import {engine} from './bookEngine';
import {normalizePrint} from './pdfFlow';
const el=(tag,cls,text)=>{
 const node=document.createElement(tag);node.className=cls||'';
 if(text!==undefined)node.textContent=text;return node;
};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function mountReader({r,d,save,signal,pages,pdf,style}){
 const host=document.querySelector('#paperpage'),bar=document.querySelector('.pdfbar');
 const page=bar.querySelector('#pagenumber'),btn=key=>bar.querySelector('[data-go=pdf'+key+']');
 let token=0,zoom=1,visibleWidth=0,visibleHeight=0,resize,prefetch,urls=[],touch,shown=0,navUpdate,anim,restoring=false;
 let lineTimer,zoomTimer,focusPoint,pinch;
 // Reading preferences belong to the library. Only navigation and page corrections belong to the book.
 const typeSize=()=>style.typeSize??22;
 if(pages){
   const label=el('label','partNumber meta','Часть');
   label.htmlFor=page.id;page.before(label);
   page.setAttribute('aria-label','Номер части');
   page.title='Номер части книги. Стрелки листают развороты внутри части.';
   btn('pages').title='Части книги и поиск';
   btn('pages').setAttribute('aria-label',btn('pages').title);
 }
 const scheduleAnchor=(delay=140)=>{
   clearTimeout(lineTimer);
   lineTimer=setTimeout(()=>{
     if(signal.aborted||!textMode()||d.at!==shown||!host.clientWidth)return;
     const at=lineAnchor(host);
     if(at!=null&&at!==d.textOffset){d.textOffset=at;save()}
   },delay);
 };
 const cache=new Map(),thumbnails=new Map(),flight=new Map(),scaledPages=new WeakMap();let newFrame,part=0,parts=1,advance=0,wheelPause=0;
 function setPart(current,animate=false){
   const columns=host.querySelector('.openVolume .printBody');
   part=clamp(current,0,parts-1);
   if(columns){
     columns.classList.toggle('sliding',animate&&style.motion!==false);
     columns.style.transform='translate3d('+(-part*advance)+'px,0,0)';
     columns.parentElement.parentElement.dataset.folio=parts>1?'Разворот '+(part+1)+' из '+parts:numeral();
     if(animate||d.readPart===-1){
       clearTimeout(lineTimer);
       d.textOffset=part===0?0:lineAnchor(host,part*advance)??0;
     }
     d.readPart=part;save();
   }
   controls();
 }
 const numeral=()=>d.at+' / '+count;
 function paginate(root){
   const content=root.querySelector('.openVolume .printBody')||root.querySelector('.printBody');
   parts=1;part=0;
   if(content&&root.classList.contains('openVolume')){
     // A font may finish loading while the page is animated. Measure layout, never its projected rectangle.
     const style=getComputedStyle(content),gap=parseFloat(style.columnGap)||0;
     advance=(parseFloat(style.width)||content.clientWidth)+gap;
     if(advance>0)parts=Math.max(1,Math.ceil((content.scrollWidth+gap-2)/advance));
     const anchored=locateLine(root,d.textOffset);
     setPart(d.readPart===-1?parts-1:anchored&&advance?Math.floor((anchored.x+gap/2)/advance):d.readPart||0);
   }else{
     controls();
     if(textMode()&&d.textOffset>0){
       const point=locateLine(root,d.textOffset);
       if(point)host.scrollTop=Math.max(0,point.y+root.querySelector('.printBody').offsetTop-26);
     }
   }
 }
 const rich=pages?null:engine(r,pdf,d,signal,update,style);
 const count=pages?pages.length:rich.count;
 d.at=clamp(d.at||1,1,count);d.total=count;save();
 const photo=r.format==='photos';
 const technical=!!pdf&&/(?:\bpython\b|\bc\+\+|\bjavascript\b|программирован)/iu.test(r.title||r.name||'');
 const fitButton=btn('fit');
 const layoutKey=()=>d.layout+(host.closest('.coding')?'-code':'');
 let widthOverride=null,lastLayout=layoutKey();
 const byWidth=()=>widthOverride??(d.layout==='both'||!!host.closest('.coding')||!!style.fitWidth);
 let automatic=false,preview=null;
 const autoText=()=>!!pdf&&style.pdfMode==null&&preview==null;
 const textMode=()=>!!pages||(photo?!!d.readText:autoText()?automatic:preview??style.pdfMode===true);
 const allowPair=()=>style.sheetSpread??(photo?style.spread!==false:technical||!autoText()&&host.clientWidth>1720);
 const spread=()=>!textMode()&&!host.closest('.coding')&&d.layout!=='both'&&host.clientWidth>(photo?900:1020)&&allowPair()&&!byWidth()&&zoom<=1&&count>2;
 function spreadMembers(n){
   if(!spread()||n===1)return [n];
   const start=n-n%2;return start<count?[start,start+1]:[start];
 }
 function controls(){
   const list=spreadMembers(d.at);
   if(document.activeElement!==page)page.value=d.at;
   page.max=count;
   bar.querySelector('#count').textContent=(list.length===2&&d.at===list[0]?'–'+list[1]+' ':'')+'из '+count;
   btn('prev').disabled=list[0]===1&&part===0;btn('next').disabled=list.at(-1)===count&&part>=parts-1;
   btn('in').title=textMode()?'Увеличить шрифт во всех книгах':'Увеличить страницу';
   btn('out').title=textMode()?'Уменьшить шрифт во всех книгах':'Уменьшить страницу';
   for(const a of ['in','out'])btn(a).setAttribute('aria-label',btn(a).title);
   fitButton.hidden=textMode();
   fitButton.classList.toggle('isOn',!!byWidth()||zoom!==1);
   fitButton.title=byWidth()||zoom!==1?'Показать страницу целиком':'Увеличить по ширине окна';
   fitButton.setAttribute('aria-label',fitButton.title);
   btn('text').hidden=!!pages;btn('text').classList.toggle('isOn',textMode());
   btn('text').setAttribute('aria-pressed',String(textMode()));
   btn('text').title=textMode()?'Показать оригинал':'Читать текст';
   btn('text').setAttribute('aria-label',btn('text').title);
   if(!pages)btn('pages').title='Страницы и поиск';
 }
 function update(n){
   if(signal.aborted)return;
   navUpdate?.();
   const progress=modal.querySelector('#recognitionCount');
   if(progress)progress.textContent=rich.status.done+' из '+count;
   if(n===d.at&&textMode()&&host.querySelector('.waitingText'))draw();
 }
 function release(){for(const url of urls)URL.revokeObjectURL(url);urls=[]}
 function article(n){
   const root=el('article','readingPage');
   root.dataset.folio=n+' / '+count;
   root.style.fontSize=typeSize()+'px';
   root.dataset.appearance=style.appearance||'paper';
   root.classList.toggle('cleanPrint',!!style.sans);
   root.classList.toggle('roomy',!!style.roomy);
   root.dataset.work=r.title||r.name||'';
   if(pages){
     for(const part of pages[n-1]){
       const child=el(part.kind);
       if(part.pic){const src=URL.createObjectURL(part.pic);urls.push(src);child.src=src;child.alt='Иллюстрация'}
       else child.textContent=part.kind==='pre'?part.text:normalizePrint(part.text);
       root.append(child);
     }
   }else{
     const item=rich.texts.get(n);
     if(!item||!item.text){
       root.classList.add('waitingText');
       root.append(el('p','',!item?'Распознаю страницу…':item.error?'Не удалось распознать текст.':'На странице нет распознанного текста.'));
       const back=el('button','outline','Показать оригинал');back.onclick=()=>action('pdftext');root.append(back);
       if(item){const again=el('button','outline','Повторить');again.onclick=()=>{rich.redo(n);draw()};root.append(again)}
     }else{
       if(item.method==='ocr')root.append(el('small','ocrLabel',item.confidence<65?'Распознано с низкой точностью · сверьте с оригиналом':'Распознанный текст'));
       if(item.blocks){
         for(const {kind,text} of item.blocks){
           const type=kind==='h3'?'h3':'p';
           root.append(el(type,kind==='foot'?'footText':kind==='verse'?'verseText':'',text));
         }
       }else for(const para of item.text.split(/\n{2,}/))root.append(el(/^(?:Глава|Часть|Раздел|Chapter|Part)\s+.{1,55}$/i.test(para)?'h3':'p','',para));
     }
   }
   if(!root.classList.contains('waitingText')){
     if(host.clientWidth>945&&host.clientHeight>=490&&style.spread!==false&&root.textContent.length>=880&&typeSize()<=24&&!root.querySelector('img,pre')&&(!d.scroll||d.textOffset!=null))root.classList.add('openVolume');
     const text=el('div','printBody');text.append(...root.childNodes);
     const area=el('div','typeWindow');area.append(text);root.append(area);
   }
   return root;
 }
 function availableSpace(count){
   const css=getComputedStyle(host);
   const inner=(size,a,b)=>Math.max(1,Math.floor(size-parseFloat(css[a])-parseFloat(css[b])-2));
   return {w:Math.floor(inner(host.clientWidth,'paddingLeft','paddingRight')/count),
           h:inner(host.clientHeight,'paddingTop','paddingBottom')};
 }
 function size(n,ratio){
   const {w,h}=availableSpace(spreadMembers(n).length);
   // Allow spare resolution for trimmed margins, without rasterising the unused side gutters.
   const ceiling=ratio?Math.max(440,h/ratio*1.18):Math.max(580,h*1.10);
   const max=byWidth()?w:Math.min(w,ceiling);
   const width=Math.max(1,Math.round(max*zoom));
   const pixels=width*Math.min(3,Math.max(width<640?2.35:2,devicePixelRatio*1.3));
   // Reuse a high-resolution source over nearby panel widths.
   return [width,Math.min(phone?1984:2624,Math.ceil(pixels/128)*128)];
 }
 async function surface(n){
   const version=token;
   const ratio=pdf&&!byWidth()?await rich.ratio(n):0;
   if(signal.aborted||version!==token)throw new DOMException('Страница сменилась','AbortError');
   const [w,pixels]=size(n,ratio),key=[n,pixels,style.original,style.trim,d.turns?.[n]].join('-');
   if(cache.has(key)){
     const hit=cache.get(key);cache.delete(key);cache.set(key,hit);return hit;
   }
   if(!flight.has(key)){
     const job=rich.render(n,pixels,{raw:!!style.original,reading:true}).then(c=>{
       c.style.width=w+'px';c.setAttribute('aria-label','Страница '+n);
       if(!signal.aborted){
         cache.set(key,c);
         let budget=phone?8200000:18000000,slots=phone?3:6;
         // Keep the most recent surfaces, including the page we just left.
         for(const [k,item] of [...cache].reverse()){
           const cost=item.width*item.height;
           if(k!==key&&(cost>budget||!slots)){cache.delete(k);continue}
           budget-=cost;slots--;
         }
       }
       return c;
     }).finally(()=>flight.delete(key));
     flight.set(key,job);
   }
   return flight.get(key);
 }
 function present(node,dir){
   anim?.cancel();anim=null;
   const old=host.querySelector('.bookSheet');
   const offset=d.scroll||0;
   host.dataset.appearance=textMode()?style.appearance||'paper':'scan';
   const animate=!!dir&&style.motion!==false&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&zoom<=1;
   restoring=true;host.replaceChildren(node);
   host.scrollTop=offset;host.scrollLeft=0;shown=d.at;
   paginate(node);
   if(node.classList.contains('bookSheet')&&focusPoint){
     const {x,y,vx,vy}=focusPoint,place=node.getBoundingClientRect(),box=host.getBoundingClientRect();
     host.scrollLeft+=place.left-box.left+place.width*x-vx;
     host.scrollTop+=place.top-box.top+place.height*y-vy;
     focusPoint=null;d.scroll=host.scrollTop;save();
   }
   requestAnimationFrame(()=>restoring=false);
   if(animate&&old&&node.matches('.bookSheet')&&node.offsetHeight<=host.clientHeight){
     anim=turnLeaf(host,old,node,dir);
   }else if(animate&&(node.classList.contains('readingPage')||node.offsetHeight>host.clientHeight)){
     anim=node.animate([{opacity:.55,transform:'translateX('+(dir*10)+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:165,easing:'ease-out'});
   }else if(animate){
     const edge=dir>0?'left center':'right center';
     anim=node.animate([{transform:'perspective(1500px) rotateY('+(dir*-16)+'deg)',transformOrigin:edge,opacity:.65},{transform:'perspective(1500px) rotateY(0)',transformOrigin:edge,opacity:1}],{duration:245,easing:'cubic-bezier(.2,.65,.25,1)'});
   }
 }
 async function draw(dir=0){
   if(signal.aborted||!host.clientWidth)return;
   if(lastLayout!==layoutKey()){lastLayout=layoutKey();widthOverride=null;zoom=1;focusPoint=null;clearTimeout(zoomTimer)}
   const current=++token,n=d.at;visibleWidth=host.clientWidth;visibleHeight=host.clientHeight;
   clearTimeout(prefetch);controls();rich?.wake(n);
   try{
     // Inspect native PDF text before displaying it. Sparse pages and drawings keep their facsimile.
     if(autoText()){
       const useText=!technical&&!d.turns?.[n]&&await rich.preferText(n).catch(()=>false);
       if(signal.aborted||current!==token)return;
       automatic=useText;
       controls();
     }else if(pdf&&textMode()&&!rich.texts.has(n)){
       await rich.prepare(n).catch(()=>null);
       if(signal.aborted||current!==token)return;
     }
     if(textMode()){
       release();const node=article(n);present(node,dir);
       if(!style.sans&&node.querySelector('.printBody')&&!document.fonts.check('420 20px "Literata Variable"','Книга')){
         document.fonts.load('420 20px "Literata Variable"','Книга Book').then(()=>{
           if(signal.aborted||!node.isConnected||current!==token)return;
           paginate(node);
         }).catch(()=>{});
       }
     }else{
       host.dataset.appearance='scan';
       host.classList.toggle('fillWidth',!!byWidth());
       const list=spreadMembers(n);
       rich.retarget(list);
       const sheets=await Promise.all(list.map(i=>surface(i)));
       if(current!==token||signal.aborted)return;
       const wrap=el('div','bookSheet'+(list.length===2?' facing':''));
       const {w:available,h:maxHeight}=availableSpace(list.length);
       // Use the taller sheet to fit the spread. Different crop ratios must never expose the edge texture.
       const tallest=Math.max(...sheets.map(c=>c.height/c.width));
       const base=byWidth()?available:Math.min(available,maxHeight/tallest);
       const width=Math.max(1,Math.floor(base*zoom));
       for(const [index,c] of sheets.entries()){
         c.style.width=width+'px';
         // Downsample to the physical display grid to avoid uneven narrow strokes.
         const unit=Math.max(1,devicePixelRatio);
         const target=Math.round(width*unit);
         if(!photo&&unit<1.6&&c.width>target*1.32){
           const saved=scaledPages.get(c);
           if(saved?.width===target){
             saved.style.width=width+'px';sheets[index]=saved;continue;
           }
           const reduced=document.createElement('canvas');
           reduced.width=target;reduced.height=Math.round(target*c.height/c.width);
           const g=reduced.getContext('2d',{alpha:false});
           // A single GPU texture sample loses thin strokes at non-integer ratios.
           const half=c.width>=target*1.95&&target*reduced.height<=1600000;
           const factor=half?2:1;
           const scaled=await createImageBitmap(c,{resizeWidth:target*factor,resizeHeight:reduced.height*factor,resizeQuality:'high'}).catch(()=>null);
           if(current!==token||signal.aborted){scaled?.close();return}
           // At exactly 2:1 bilinear interpolation averages all four subpixels.
           g.imageSmoothingQuality=scaled?'low':'high';
           g.drawImage(scaled||c,0,0,reduced.width,reduced.height);scaled?.close();
           reduced.style.width=width+'px';reduced.setAttribute('aria-label',c.getAttribute('aria-label'));
           if(target*reduced.height<=1600000)scaledPages.set(c,reduced);
           sheets[index]=reduced;
         }
       }
       const h=Math.ceil(Math.max(...sheets.map(c=>c.height/c.width*width)));
       wrap.style.height=h+'px';
       wrap.style.marginTop=Math.max(0,Math.floor((maxHeight-h)/2))+'px';
       wrap.style.setProperty('--boundLeft',Math.round(2+5*(n-1)/count)+'px');
       wrap.style.setProperty('--boundRight',Math.round(2+5*(count-n)/count)+'px');
       wrap.append(...sheets);present(wrap,dir);
       const next=dir<0?list[0]-1:list.at(-1)+1;
       if(next>0&&next<=count)prefetch=setTimeout(async()=>{
         for(const i of spreadMembers(next)){
           if(signal.aborted||current!==token||document.hidden||!host.clientWidth)return;
           try{await surface(i)}catch{return}
         }
       },250);
     }
   }catch(e){
     if(signal.aborted||current!==token)return;
     if(e?.name==='RenderingCancelledException'){requestAnimationFrame(()=>{if(current===token)draw()});return}
     const retry=el('button','outline','Попробовать ещё раз');retry.onclick=()=>draw();
     host.replaceChildren(el('p','',e.message||'Страница не загрузилась'),retry);
   }
 }
 function change(value,lastPart=false){
   const next=clamp(Math.trunc(value)||1,1,count);
   if(next===d.at){controls();return}
   const direction=spreadMembers(d.at).includes(next)?0:Math.sign(next-d.at);
   clearTimeout(lineTimer);focusPoint=null;d.textOffset=0;
   d.at=next;host.dispatchEvent(new Event('codepage',{bubbles:true}));d.readPart=lastPart?-1:0;d.scroll=0;save();
   if(textMode())draw(direction);
   else{
     token++;controls();clearTimeout(prefetch);cancelAnimationFrame(newFrame);
     newFrame=requestAnimationFrame(()=>draw(direction));
   }
 }
 function options(){
   const row=(id,label,on)=>'<label><span>'+label+'</span><input type="checkbox" id="'+id+'" '+(on?'checked':'')+'></label>';
   const print=textMode();
   const preferences=print?'<div class="paperChoice">'+[['paper','Бумага'],['white','Белая'],['night','Ночь']].map(([value,label])=>'<button type="button" class="toneSample" data-tone="'+value+'" aria-pressed="'+(value===(style.appearance||'paper'))+'"><b>Аа</b>'+label+'</button>').join('')+'</div>'+
     row('faceSans','Шрифт без засечек',style.sans)+row('leading','Больше места между строками',style.roomy):'';
   dialog('Вид книги','<div class="readerOptions"><div class="readerScope">Для всей библиотеки</div>'+preferences+
     (rich&&!print?row('bookEnhance','Улучшать сканы',!style.original)+row('bookTrim','Сокращать пустые поля',style.trim!==false)+row('bookFit','По ширине окна',!!byWidth()):'')+row('bookSpread','Разворот на широком экране',print?style.spread!==false:allowPair())+(pdf?row('bookAuto','Автоматически включать «Аа» в PDF',style.pdfMode==null):'')+
     row('bookMotion','Перелистывание',style.motion!==false)+
     (rich||r.report?.length?'<div class="readerScope localScope">Только эта книга</div>':'')+
     (r.report?.length?'<details class="auditIssues"><summary>Проверка при добавлении · '+r.report.length+'</summary>'+reportHtml(r.report)+'</details>':'')+
     (rich?'<button type="button" class="turnScan">'+ic('RotateCw')+'Повернуть страницу '+d.at+'</button><div class="readProgress"><div>Распознавание <strong id="recognitionCount">'+rich.status.done+' из '+count+'</strong></div><button type="button" id="pauseScan">'+(rich.status.paused?'Продолжить':'Пауза')+'</button></div>':'')+'</div>');
   function bind(id,fn){const control=modal.querySelector('#'+id);if(control)control.onchange=()=>{fn(control.checked);save();draw()}}
   bind('faceSans',on=>style.sans=on);bind('leading',on=>style.roomy=on);
   const tones=modal.querySelectorAll('.toneSample');
   for(const option of tones)option.onclick=()=>{
     style.appearance=option.dataset.tone;
     tones.forEach(o=>o.setAttribute('aria-pressed',String(o===option)));save();draw();
   };
   bind('bookAuto',on=>{
     preview=null;
     if(on){delete style.pdfMode;delete style.sheetSpread}
     else style.pdfMode=print;
     modal.close();zoom=1;focusPoint=null;d.scroll=0;
   });
   bind('bookTrim',on=>style.trim=on);
   bind('bookFit',on=>{zoom=1;widthOverride=null;style.fitWidth=on});
   bind('bookMotion',on=>style.motion=on);
   bind('bookSpread',on=>{
     if(print)style.spread=on;
     else{
       style.sheetSpread=on;
       if(on&&pdf&&style.pdfMode==null){
         style.pdfMode=false;preview=null;modal.querySelector('#bookAuto').checked=false;
       }
     }
   });
   bind('bookEnhance',on=>style.original=!on);
   if(rich){
     modal.querySelector('.turnScan').onclick=()=>{
       (d.turns??={})[d.at]=((d.turns[d.at]||0)+90)%360;
       if(photo)d.readText=false;else preview=false;
       rich.redo(d.at);save();modal.close();draw();
     };
     const pause=modal.querySelector('#pauseScan');
     pause.onclick=()=>{rich.pause(!rich.status.paused);pause.textContent=rich.status.paused?'Продолжить':'Пауза'};
   }
 }
 function navigate(){
   dialog(pages?'Части книги':'Страницы','<div class="pageBrowser"><div class="indexSearch">'+ic('Search')+'<input type="search" placeholder="Номер '+(pages?'части':'страницы')+' или текст" aria-label="Поиск по книге"></div><div class="indexGrid"></div><div class="indexNav"><button type="button" title="Предыдущие страницы">'+ic('ChevronLeft')+'</button><span></span><button type="button" title="Следующие страницы">'+ic('ChevronRight')+'</button></div><small class="indexState"></small></div>');
   const root=modal.querySelector('.pageBrowser'),input=root.querySelector('input'),grid=root.querySelector('.indexGrid'),[prev,next]=root.querySelectorAll('.indexNav button');
   const per=phone?6:8;
   let start=Math.floor((d.at-1)/per)*per,epoch=0,debounce;
   const indices=Array.from({length:count},(_,i)=>i+1);
   const indexed=new Map();
   const get=n=>pages?pages[n-1].map(p=>p.text||'').join(' '):rich.texts.get(n)?.text||'';
   const norm=s=>s.toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ');
   const status=()=>{
     if(!root.isConnected||!modal.open)return;
     const loaded=rich?.status.done??count;
     root.querySelector('.indexState').textContent=loaded<count?'Доступно для поиска · '+loaded+' из '+count+(rich.status.paused?' · пауза':''):'';
   };
   function searchable(n){
     const layer=pages?pages[n-1]:rich.texts.get(n);
     if(!layer)return '';
     const cached=indexed.get(n);
     if(cached?.layer===layer)return cached.words;
     const words=norm(get(n));indexed.set(n,{layer,words});
     return words;
   }
   function paint(){
     const seq=++epoch,q=norm(input.value.trim()),num=/^\d+$/.test(q);
     const list=!q?indices:num?indices.filter(n=>n===+q):indices.filter(n=>searchable(n).includes(q));
     if(start>=list.length)start=0;
     const shown=list.slice(start,start+per);
     prev.disabled=start===0;next.disabled=start+per>=list.length;
     root.querySelector('.indexNav span').textContent=list.length?(start+1)+'–'+(start+shown.length)+' из '+list.length:'Нет совпадений';
     grid.replaceChildren();status();grid.classList.toggle('results',!!q&&!num);
     const queue=[];
     for(const i of shown){
       const entry=el('button','pageThumb');entry.type='button';entry.setAttribute('aria-label',(pages?'Часть ':'Страница ')+i);
       if(i===d.at)entry.setAttribute('aria-current','page');
       const preview=el('div');
       if(q&&!num){
         const text=get(i).replace(/\s+/g,' '),p=norm(text).indexOf(q);
         preview.append(document.createTextNode((p>35?'…':'')+text.slice(Math.max(0,p-35),p)),el('mark','',text.slice(p,p+q.length)),document.createTextNode(text.slice(p+q.length,p+q.length+96)));
       }else if(pages)preview.textContent=get(i).slice(0,480);
       else queue.push([preview,i]);
       entry.append(preview,el('span','',String(i)));entry.onclick=()=>{modal.close();change(i)};grid.append(entry);
     }
     (async()=>{
       for(const [preview,i] of queue){
         if(!modal.open||seq!==epoch||!root.isConnected||signal.aborted)return;
         try{
           const key=i+'-'+(d.turns?.[i]||0);
           const c=thumbnails.get(key)||await rich.render(i,207,{thumb:true});
           if(signal.aborted||seq!==epoch||!modal.open||!root.isConnected)return;
           thumbnails.delete(key);thumbnails.set(key,c);
           if(thumbnails.size>(phone?16:32))thumbnails.delete(thumbnails.keys().next().value);
           preview.replaceChildren(c);
         }
         catch{preview.textContent='Стр. '+i}
         await wait(12);
       }
     })();
   }
   navUpdate=()=>{
     status();if(input.value&&!/^\d+$/.test(input.value)&&!debounce)debounce=setTimeout(()=>{debounce=null;if(root.isConnected&&modal.open)paint()},850);
   };
   input.oninput=()=>{start=0;paint()};
   input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();grid.querySelector('button')?.click()}};
   prev.onclick=()=>{start=Math.max(0,start-per);paint()};next.onclick=()=>{start+=per;paint()};
   modal.addEventListener('close',()=>{epoch++;navUpdate=null;clearTimeout(debounce)},{once:true});
   paint();if(phone)input.blur();else input.focus();
 }
 function action(a){
   if(a==='exercises')return {
     count,go:n=>change(n),
     lines:async(n,whole)=>{
       if(pages)return {text:pages[n-1].map(p=>p.text||'').join('\n')};
       return rich.taskPage(n,whole);
     },
     raw:pages?null:n=>rich.render(n,1380,{raw:true})
   };
   if(a==='pdfpages')return navigate();
   if(a==='pdfoptions')return options();
   if(a==='pdffit'){
     widthOverride=zoom===1&&!byWidth();
     zoom=1;focusPoint=null;d.scroll=0;clearTimeout(zoomTimer);save();return draw();
   }
   if(a==='pdftext'&&rich){
     const print=!textMode();
     if(photo)d.readText=print;
     else if(style.pdfMode==null)preview=print;
     else {style.pdfMode=print;preview=null}
     d.scroll=0;zoom=1;focusPoint=null;save();
     if(print)rich.pause(false);
     return draw();
   }
   if(a==='pdfnext'||a==='pdfprev'){
     const list=spreadMembers(d.at);
     if(a==='pdfnext'&&part+1<parts)return setPart(part+1,true);
     if(a==='pdfprev'&&part>0)return setPart(part-1,true);
     if(a==='pdfnext'?list.at(-1)>=count:list[0]<=1)return;
     return change(a==='pdfnext'?list.at(-1)+1:list[0]-1,a==='pdfprev');
   }
   if(a==='pdfin'||a==='pdfout'){
     if(textMode()){style.typeSize=clamp(typeSize()+(a==='pdfin'?2:-2),14,38);save();draw()}
     else magnify(zoom*(a==='pdfin'?1.25:.8));
   }
 }
 function magnify(target,cx,cy,delay=0){
   const sheet=host.querySelector('.bookSheet');if(!sheet)return;
   const box=host.getBoundingClientRect();
   const vx=(cx??(box.left+box.width*.5))-box.left,vy=(cy??(box.top+box.height*.45))-box.top;
   let surface=sheet;
   if(sheet.children.length>1&&target>1){
     let side=cx==null?(d.at%2):Number(cx>sheet.getBoundingClientRect().left+sheet.offsetWidth/2);
     d.at=spreadMembers(d.at)[side]||d.at;host.dispatchEvent(new Event('codepage',{bubbles:true}));surface=sheet.children[side];save();
   }
   const area=surface.getBoundingClientRect();
   focusPoint={x:cx==null&&sheet!==surface ? .5 : clamp((vx+box.left-area.left)/area.width,0,1),y:clamp((vy+box.top-area.top)/area.height,0,1),vx,vy};
   zoom=clamp(target,.65,3.8);if(Math.abs(zoom-1)<.025)zoom=1;
   clearTimeout(zoomTimer);zoomTimer=setTimeout(()=>draw(),delay);
 }
 page.onchange=()=>{change(+page.value);page.value=d.at};
 page.onkeydown=e=>{if(e.key==='Enter'){change(+page.value);page.value=d.at;page.blur()}};
 host.onscroll=()=>{if(host.clientWidth&&Math.abs(host.clientWidth-visibleWidth)<2&&shown===d.at&&!restoring&&host.scrollTop!==d.scroll&&!host.querySelector('.waitingText')){d.scroll=host.scrollTop;if(textMode())scheduleAnchor();save()}};
 host.addEventListener('wheel',e=>{
   if(e.ctrlKey&&!textMode()&&!modal.open){
     e.preventDefault();magnify(zoom*Math.exp(-e.deltaY*.002),e.clientX,e.clientY,70);return;
   }
   if(e.ctrlKey||modal.open||(!host.querySelector('.openVolume')&&!(host.querySelector('.bookSheet')&&host.scrollHeight<=host.clientHeight+1&&zoom===1)))return;
   const delta=Math.abs(e.deltaY)>Math.abs(e.deltaX)?e.deltaY:e.deltaX;
   if(Math.abs(delta)<4)return;
   e.preventDefault();
   const now=performance.now();
   if(now<wheelPause)return;
   const step=delta>0?1:-1;
   const direction=step>0?'next':'prev';
   if(!btn(direction).disabled){wheelPause=now+450;action('pdf'+direction)}
 },{passive:false,signal});
 host.addEventListener('dblclick',e=>{
   if(e.target.tagName!=='CANVAS')return;
   const bounds=e.target.closest('.bookSheet').getBoundingClientRect();
   const x=(e.clientX-bounds.left)/bounds.width;
   if(x>.18&&x<.82)magnify(zoom>1.01?1:1.75,e.clientX,e.clientY);
 },{signal});
 const separation=ts=>Math.hypot(ts[0].clientX-ts[1].clientX,ts[0].clientY-ts[1].clientY);
 host.addEventListener('touchstart',e=>{
   if(e.touches.length===2&&!textMode()){
     pinch={start:Math.max(1,separation(e.touches)),zoom};touch=null;return;
   }
   const t=e.touches[0];touch=e.touches.length===1&&host.scrollWidth<=host.clientWidth+4?[t.clientX,t.clientY,performance.now()]:null;
 },{passive:true,signal});
 host.addEventListener('touchmove',e=>{
   if(!pinch||e.touches.length!==2)return;
   if(e.cancelable)e.preventDefault();
   const [a,b]=e.touches;
   magnify(pinch.zoom*separation(e.touches)/pinch.start,(a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2,80);
 },{passive:false,signal});
 host.addEventListener('touchcancel',()=>{touch=null;pinch=null},{signal});
 host.addEventListener('touchend',e=>{
   if(pinch){pinch=touch=null;return}
   if(!touch)return;
   const [x,y,t]=touch;touch=null;
   const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y;
   if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.8&&performance.now()-t<850&&!window.getSelection()?.toString())action(dx<0?'pdfnext':'pdfprev');
 },{passive:true,signal});
 host.addEventListener('click',e=>{
   const book=e.target.closest('.openVolume');
   if(book&&!window.getSelection()?.toString()){
     const box=book.getBoundingClientRect(),pos=(e.clientX-box.left)/box.width;
     if(pos<.07||pos>.93)action(pos>.5?'pdfnext':'pdfprev');
     return;
   }
   if(e.target.tagName!=='CANVAS'||host.scrollWidth>host.clientWidth+4)return;
   const bounds=e.target.closest('.bookSheet')?.getBoundingClientRect();if(!bounds)return;
   const ratio=(e.clientX-bounds.left)/bounds.width;
   if(ratio<.18)action('pdfprev');else if(ratio>.82)action('pdfnext');
 },{signal});
 const ro=new ResizeObserver(()=>{
   if(!host.clientWidth){visibleWidth=0;token++;anim?.cancel();clearTimeout(prefetch);return}
   if(Math.abs(host.clientWidth-visibleWidth)<2&&Math.abs(host.clientHeight-visibleHeight)<2)return;
   const sheet=host.querySelector('.bookSheet');
   if(sheet&&zoom<=1){
     const w=Math.max(100,(host.clientWidth-(phone?24:48))/sheet.childElementCount);
     for(const c of sheet.children)c.style.width=Math.min(w,parseFloat(c.style.width))+'px';
   }
   clearTimeout(resize);clearTimeout(lineTimer);resize=setTimeout(()=>draw(),105);
 });
 ro.observe(host);
 signal.addEventListener('abort',()=>{clearTimeout(resize);clearTimeout(prefetch);clearTimeout(lineTimer);clearTimeout(zoomTimer);cancelAnimationFrame(newFrame);release();ro.disconnect();anim?.cancel();cache.clear();thumbnails.clear()});
 draw();return action;
}
