import {collect,codePicture,refreshExercises} from './exercises';
import {codeLab} from './codeLab';
import {openPdf,renderPaper,compose,solutions,imageBlob} from './worksheet';
import {attachReader,statusSelect} from './shelf';
import {b} from './lake';
import {phone,app,$,modal,ic,tool,uid,clamp,put,call,read,flush,showError,imageSave,loadImage,notify,dialog,confirmAction} from './shared';
import {hit,bounds,overlaps,strokePath,makeStroke,nearStroke,drawObject,drawPaper,wrap,fontOf,resized,transform} from './drawing';
import {toolbar,grids,tones,modes} from './toolbar';

const palette=['#182940','#235ace','#cf3c45','#18805c','#8f47b4','#ef9f24'];
const highlights=['#ffe150','#8ce6ac','#7dccff','#ff9bb9','#c7acff','#ffbc7d'];
const rectOf=(p,q)=>({x:Math.min(p.x,q.x),y:Math.min(p.y,q.y),w:Math.abs(p.x-q.x),h:Math.abs(p.y-q.y)});
const round=n=>Math.round(n*100)/100;
const toData=file=>new Promise((resolve,reject)=>{
  const fr=new FileReader();fr.onload=()=>resolve(fr.result);fr.onerror=()=>reject(fr.error);fr.readAsDataURL(file);
});
const rawImage=data=>new Promise((resolve,reject)=>{
  const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Не удалось прочитать фото'));img.src=data;
});
export function openBoard({d,subject,settings,readingStyle,save,card,analyze,back,toPractice,initialTask,rename,remove,deleteBook,bookState,changeStatus}){
  app.className='mm lake workspace';app.innerHTML=toolbar(d,subject);
  // Composite into one visible surface. The settled layer never enters the DOM.
  const stage=$('#stage'),base=$('#base'),paperCache=document.createElement('canvas');
  const ctx=paperCache.getContext('2d',{willReadFrequently:true});
  const live=base.getContext('2d',{willReadFrequently:true,desynchronized:false});
  const committed=[];
  let pdf,background;
  const selection=$('#selection'),context=$('#context'),textedit=$('#textedit'),fly=$('#flyout'),desk=$('#desk');
  const abort=new AbortController(),on=(el,ev,f,opts={})=>el.addEventListener(ev,f,{...opts,signal:abort.signal});
  const prefs=settings.tools??={
    pen:{size:3,color:'#235ace',opacity:1,smoothing:.62},
    marker:{size:22,color:'#ffe150',opacity:.42,smoothing:.54},
    text:{size:22,color:'#182940',font:'normal'},eraser:{size:26}
  };
  const button=name=>app.querySelector('[data-go="'+name+'"]');
  let cam,paper,key,objects=new Map(),photos=new Map(),selected=new Set(),undo=[],redo=[],counter=0;
  let W=1,H=1,D=1,mode='pen',gesture=null,edit=null,space=false,frame=0,dirty=true,overlay=true,
      busy=true,disposed=false,job=null,lastRect,dragBox=null,readyPage=false,failedPage=false;
  const touches=new Map();
  const cfg=()=>prefs[mode]||prefs.pen;
  const world=p=>({x:(p.x-cam.x)/cam.z,y:(p.y-cam.y)/cam.z});
  const screen=p=>({x:p.x*cam.z+cam.x,y:p.y*cam.z+cam.y});
  const local=e=>{const r=base.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
  const visible=()=>({...world({x:0,y:0}),w:W/cam.z,h:H/cam.z});
  const saveView=()=>{if(readyPage&&stage.clientWidth)put(key+'view',{cam,paper,screenWidth:stage.clientWidth,screenHeight:stage.clientHeight})};
  let sorted=null,pictureLayers=null;
  // A gesture can deliver many samples between frames. Index the eraser's
  // candidates once, and keep very large strokes out of the grid.
  function eraserCandidates(){
    if(objects.size<400)return null;
    const cells=new Map(),wide=[],step=96;
    for(const o of objects.values()){
      if(o.type!=='stroke')continue;
      const x=Math.floor(o.x/step),y=Math.floor(o.y/step);
      const u=Math.floor((o.x+o.w)/step),v=Math.floor((o.y+o.h)/step);
      if(![x,y,u,v].every(Number.isSafeInteger)||(u-x+1)*(v-y+1)>64){wide.push(o);continue}
      for(let j=y;j<=v;j++)for(let i=x;i<=u;i++){
        const key=i+':'+j;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(o);
      }
    }
    return (p,r)=>{
      const x=Math.floor((p.x-r)/step),y=Math.floor((p.y-r)/step);
      const u=Math.floor((p.x+r)/step),v=Math.floor((p.y+r)/step);
      if(![x,y,u,v].every(Number.isSafeInteger)||(u-x+1)*(v-y+1)>64)return objects.values();
      const found=new Set(wide);
      for(let j=y;j<=v;j++)for(let i=x;i<=u;i++){
        const bucket=cells.get(i+':'+j);
        if(bucket)for(const obj of bucket)found.add(obj);
      }
      return found;
    };
  }
  const order=()=>sorted??=Array.from(objects.values()).sort((a,b)=>a.order-b.order);
  const choices=()=>[...selected].map(id=>objects.get(id)).filter(Boolean);
  function select(ids=[]){
    selected=new Set(ids);
    for(const o of objects.values())if(selected.has(o.parent))selected.add(o.id);
    updateHandles();
  }
  function updateHandles(){
    const group=choices(),all=group.length;
    selection.hidden=!all&&!dragBox;context.hidden=!all||!!gesture||!!edit||!!dragBox;
    if(selection.hidden||!cam)return;
    const one=group.find(o=>o.type==='image'), box=dragBox||(one&&group.every(o=>o===one||o.parent===one.id)?one:bounds(group));
    const p=screen(box),w=box.w*cam.z,h=box.h*cam.z;
    selection.classList.toggle('marquee',!!dragBox);
    Object.assign(selection.style,{left:p.x+'px',top:p.y+'px',width:w+'px',height:h+'px'});
    if(!context.hidden){
      context.querySelector('[data-go=editText]').hidden=!(all===1&&group[0].type==='text');
      const left=clamp(p.x+w/2-context.offsetWidth/2,6,W-context.offsetWidth-6);
      Object.assign(context.style,{left:left+'px',top:clamp(p.y>=57?p.y-54:p.y+h+11,6,H-52)+'px'});
      if(p.x>W||p.y>H||p.x+w<0||p.y+h<0)context.hidden=true;
    }
  }
  function request(full=true){
    if(disposed)return;
    dirty=dirty||full;overlay=true;
    if(!frame)frame=requestAnimationFrame(render);
  }
  function setTransform(c){
    c.setTransform(D*cam.z,0,0,D*cam.z,D*cam.x,D*cam.y);
  }
  function restorePixels([x,y,w,h]){
    const right=Math.min(base.width,Math.ceil(x+w)),bottom=Math.min(base.height,Math.ceil(y+h));
    x=Math.max(0,Math.floor(x));y=Math.max(0,Math.floor(y));
    if(right>x&&bottom>y)live.drawImage(paperCache,x,y,right-x,bottom-y,x,y,right-x,bottom-y);
  }
  function render(){
    frame=0;if(!cam||disposed)return;
    const repaint=dirty;
    if(dirty){
      ctx.resetTransform();
      ctx.fillStyle=paper.tone;ctx.fillRect(0,0,paperCache.width,paperCache.height);
      const area=visible(),moving=gesture?.originals;
      setTransform(ctx);drawPaper(ctx,area,paper,cam.z,D);
      if(background)ctx.drawImage(background.canvas,0,0,background.rect.w,background.rect.h);
      for(const obj of order())if(obj.id!==edit?.id&&!(moving&&selected.has(obj.id))&&overlaps(obj,area))drawObject(ctx,obj,photos);
      dirty=false;
      button('reset').textContent=Math.round(cam.z*100)+'%';
      updateHandles();
    }
    if(overlay){
      live.resetTransform();
      live.globalAlpha=1;
      if(repaint)live.drawImage(paperCache,0,0);
      else {
        if(lastRect)restorePixels(lastRect);
        for(const r of committed)restorePixels(r);
      }
      committed.length=0;
      lastRect=null;
      if(gesture?.originals){
        // Repaint the floating selection only. Restore its z-order on release.
        const area=visible(),group=choices().sort((a,b)=>a.order-b.order);
        setTransform(live);
        for(const obj of group)if(overlaps(obj,area))drawObject(live,obj,photos);

        const b=bounds(group),p=screen(b),pad=8*D;
        lastRect=[p.x*D-pad,p.y*D-pad,b.w*cam.z*D+2*pad,b.h*cam.z*D+2*pad];
        updateHandles();
      }else if(gesture?.kind==='draw'){
        const g=gesture;
        setTransform(live);live.fillStyle=g.opts.color;live.globalAlpha=g.opts.opacity;
        // Freeze chunks of a long stroke. The changing tail has bounded geometry.
        while(g.points.length-g.frozen>190){
          g.path.addPath(strokePath(g.points.slice(g.frozen,g.frozen+162),g.opts,true));g.frozen+=160;
        }
        const path=new Path2D(g.path);
        path.addPath(strokePath(g.points.slice(g.frozen),g.opts,true));
        live.fill(path);live.globalAlpha=1;
        const a=screen(g.extent),pad=g.opts.size*cam.z*2+5;
        lastRect=[Math.floor((a.x-pad)*D),Math.floor((a.y-pad)*D),Math.ceil((g.extent.w*cam.z+pad*2+2)*D),Math.ceil((g.extent.h*cam.z+pad*2+2)*D)];
      }
      overlay=false;
    }
  }
  let lastBoardWidth=0,lastBoardHeight=0,baseView;
  function resize(){
    W=stage.clientWidth;H=stage.clientHeight;D=window.devicePixelRatio||1;
    if(!W||!H)return;
    if((d.bookId||lab||baseView)&&readyPage&&cam&&lastBoardWidth&&objects.size&&!gesture&&!edit&&(W!==lastBoardWidth||H!==lastBoardHeight)){
      if(!baseView||baseView.last.x!==cam.x||baseView.last.y!==cam.y||baseView.last.z!==cam.z)
        baseView={cx:(lastBoardWidth/2-cam.x)/cam.z,cy:(lastBoardHeight/2-cam.y)/cam.z,z:cam.z,w:lastBoardWidth,h:lastBoardHeight};
      const z=clamp(baseView.z*Math.min(W/baseView.w,H/baseView.h),.05,10);
      cam={x:W/2-baseView.cx*z,y:H/2-baseView.cy*z,z};
      baseView.last={...cam};
    }
    lastBoardWidth=W;lastBoardHeight=H;
    const r=stage.getBoundingClientRect();
    const dw=Math.round((r.right-stage.clientLeft)*D)-Math.round((r.left+stage.clientLeft)*D);
    const dh=Math.round((r.bottom-stage.clientTop)*D)-Math.round((r.top+stage.clientTop)*D);
    for(const c of [paperCache,base]){
      if(c.width!==dw)c.width=dw;
      if(c.height!==dh)c.height=dh;
    }
    if(cam){cancelAnimationFrame(frame);dirty=true;overlay=true;render()}
    if(edit)positionText();
  }
  for(const c of [paperCache,base]){
    on(c,'contextlost',e=>{e.preventDefault();dirty=true});
    on(c,'contextrestored',()=>request());
  }
  on(document,'visibilitychange',()=>{if(!document.hidden)request()});
  const ro=new ResizeObserver(resize);ro.observe(stage);on(window,'resize',resize);
  function refresh(full=true){
    button('undo').disabled=!undo.length;button('redo').disabled=!redo.length;
    button('prev').disabled=!d.active;button('next').disabled=d.active===d.pages.length-1;
    button('pages').textContent='Лист '+(d.active+1)+' / '+d.pages.length;
    $('#hint').hidden=!!d.worksheet||!!objects.size||!!edit||!!gesture||busy;
    request(full);
  }
  function putChanges(changes,forward){
    const [old,added]=changes[0];
    const top=forward&&!old&&changes.length===1&&added?.type==='stroke'&&added.order===counter&&!objects.has(added.id);
    if(top)sorted?.push(added);
    else sorted=pictureLayers=null;
    for(const [before,after] of changes){
      const next=forward?after:before,id=(after||before).id;
      if(next)objects.set(id,next);else objects.delete(id);
      put(key+id,next||null);
    }
    if(d.worksheet)(d.written??={})[d.active]=!!objects.size;
    d.updated=Date.now();save();
    selected=new Set([...selected].filter(id=>objects.has(id)));
    // A topmost stroke only changes pixels under its outline.
    const append=!dirty&&top;
    if(append){
      setTransform(ctx);drawObject(ctx,added,photos);
      const p=screen(added);
      committed.push([p.x*D-3,p.y*D-3,added.w*cam.z*D+6,added.h*cam.z*D+6]);
    }
    refresh(!append);
  }
  function commit(changes){
    if(!changes.length)return;
    undo.push(changes);if(undo.length>150)undo.shift();redo=[];
    putChanges(changes,true);
  }
  function swapHistory(from,to,direction){
    if(!from.length)return;
    const changes=from.pop();to.push(changes);putChanges(changes,direction);
    if(mode==='select')select(changes.map(pair=>pair[direction?1:0]?.id).filter(Boolean));
    else select();
  }
  const reader=d.bookId?attachReader(d,save,abort.signal,readingStyle):null;
  if(reader){
    const bar=$('.pdfbar');
    bar.insertAdjacentHTML('beforeend',statusSelect(bookState(),'Статус книги'));
    on(bar.querySelector('select'),'change',e=>{changeStatus(e.target.value);e.target.dataset.status=e.target.value;notify('Статус сохранён')});
  }
  let lab=null,pendingCode=null;
  function cancelPin(){
    pendingCode=null;stage.classList.remove('pinning');desk.querySelector('.pinTip')?.remove();
  }
  function pinCode(args){
    if(gesture||busy||failedPage){notify('Дождитесь загрузки листа');return}
    let card;
    try{card=codePicture(args)}catch(e){notify(e.message);return}
    cancelPin();
    if(reader)d.layout='both';
    showCode(false);select();setMode('select');save();
    pendingCode=card;stage.classList.add('pinning');
    const tip=document.createElement('button');tip.type='button';tip.className='pinTip';
    tip.innerHTML='Коснитесь листа под номером задачи · Отмена '+ic('X');tip.onclick=cancelPin;
    stage.append(tip);
  }
  async function attachPin(card,p){
    const id=uid(),image=await rawImage(card.data);
    await imageSave(id,card.data);photos.set(id,image);
    const scale=Math.min(1,Math.max(180,W*.86)/card.width,Math.max(230,H*.78)/card.height);
    const w=card.width*scale,h=card.height*scale;
    const pos=world({x:Math.min(p.x,Math.max(6,W-w-10)),y:p.y});
    const o={id,key:id,type:'image',order:++counter,x:pos.x,y:pos.y,w:w/cam.z,h:h/cam.z};
    commit([[null,o]]);select([id]);saveView();await flush();
  }
  function solve(t){
    if(!reader||disposed)return;
    d.layout='read';save();
    const api=reader('exercises');
    if(!api)return notify('Книга ещё загружается');
    api.go(t.page);showCode(true);lab?.choose(t);
  }
  if(reader)on(desk,'readerready',()=>{
    refreshExercises(d,reader('exercises'),save,abort.signal,initialTask?.page);
    if(initialTask)solve(initialTask);
  },{once:true});
  function showCode(show){
    if(gesture||disposed)return;
    cancelPin();endEdit();saveView();fly.hidden=true;
    if(!show){lab?.dispose();lab=null}
    app.classList.toggle('coding',show);
    button('code').setAttribute('aria-pressed',String(show));
    button('code').title=show?'Закрыть редактор':'Открыть редактор кода';
    resetSplit();
    if(show&&!lab)lab=codeLab({d,desk,save,pinCode,reader:()=>reader?.('exercises'),close:()=>showCode(false)});
  }
  function resetSplit(){
    const coding=app.classList.contains('coding');
    if(reader){
      const stack=app.clientWidth<760,layout=coding&&d.layout!=='write'?'read':d.layout||'read';
      app.dataset.layout=layout;
      desk.classList.toggle('split',layout==='both');
      desk.classList.toggle('stacked',stack&&layout==='both');
      const space=stack?desk.clientHeight:desk.clientWidth;
      const min=Math.min(44,(stack?157:334)*100/Math.max(1,space));
      const size=clamp((stack?d.bookHeight:d.bookWidth)||47,min,98-min);
      desk.style.setProperty('--bookWidth',size+'%');
      const div=$('#divider');div.tabIndex=0;
      div.setAttribute('aria-orientation',stack?'horizontal':'vertical');
      div.setAttribute('aria-valuenow',Math.round(size));div.setAttribute('aria-valuemin',Math.floor(min));div.setAttribute('aria-valuemax',Math.ceil(98-min));
      div.title='Потяните границу. Двойной щелчок — поровну';
      for(const m of ['read','both','write'])button(m+'mode').classList.toggle('active',layout===m);
      return;
    }
    delete app.dataset.layout;
    desk.classList.toggle('split',!coding&&d.example===0&&d.split!==false&&app.clientWidth>=850);
    desk.style.setProperty('--bookWidth',(d.bookWidth||43)+'%');
    button('split')?.classList.toggle('active',desk.classList.contains('split'));
  }
  resetSplit();on(window,'resize',resetSplit);
  if($('#divider')){
    const div=$('#divider');
    const axis=()=>desk.classList.contains('stacked')?'bookHeight':'bookWidth';
    const adjust=p=>{
      const lo=+(div.getAttribute('aria-valuemin')||24),hi=+(div.getAttribute('aria-valuemax')||60);
      d[axis()]=clamp(p,lo,hi);resetSplit();
    };
    let frameId,position;
    on(div,'pointerdown',e=>{div.setPointerCapture(e.pointerId);endEdit()});
    on(div,'pointermove',e=>{
      if(!div.hasPointerCapture(e.pointerId))return;
      const box=desk.getBoundingClientRect();
      position=axis()==='bookHeight'?(e.clientY-box.top-7)*100/box.height:(e.clientX-box.left-7)*100/box.width;
      if(!frameId)frameId=requestAnimationFrame(()=>{frameId=0;adjust(position)});
    });
    on(div,'lostpointercapture',()=>{if(frameId){cancelAnimationFrame(frameId);frameId=0;adjust(position)}save()});
    on(div,'dblclick',()=>{adjust(49);save()});
    on(div,'keydown',e=>{
      const step={ArrowLeft:-3,ArrowUp:-3,ArrowRight:3,ArrowDown:3}[e.key];
      if(!step&&e.key!=='Home')return;
      e.stopPropagation();e.preventDefault();adjust(step?+(div.getAttribute('aria-valuenow')||47)+step:49);save();
    });
  }
  async function loadPage(index){
    busy=true;readyPage=false;failedPage=false;stage.classList.add('loading');
    await flush();d.active=index;lab?.refresh();save();
    key='page:'+d.pages[index]+':';
    undo=[];redo=[];counter=0;sorted=pictureLayers=null;objects.clear();photos.clear();selected.clear();
    baseView=null;cam={x:0,y:0,z:1};paper={grid:d.defaultGrid||'squares',tone:d.defaultTone||'#ffffff'};
    const content=await read(key);
    if(d.worksheet){
      pdf??=await openPdf(d);
      background=await renderPaper(pdf,index);
      const z=Math.max(.1,Math.min(1.3,(stage.clientWidth-44)/900));
      cam={x:(stage.clientWidth-900*z)/2,y:20,z};
    }
    let adjust=false;
    for(const [k,obj] of content){
      if(k===key+'view'){
        adjust=(phone||d.bookId)&&(obj.screenWidth||960)>Math.max(1,stage.clientWidth)*1.15;
        if(!adjust||!stage.clientWidth)cam=obj.cam;
        if(!stage.clientWidth&&d.bookId){lastBoardWidth=obj.screenWidth||960;lastBoardHeight=obj.screenHeight||620}
        paper=obj.paper;
      }
      else {objects.set(obj.id,obj);counter=Math.max(obj.order,counter)}
    }
    if(adjust&&!background&&objects.size&&stage.clientWidth){
      const r=bounds(objects.values());
      cam.z=clamp(Math.min((stage.clientWidth-32)/Math.max(r.w,1),(stage.clientHeight-40)/Math.max(r.h,1)),.05,1);
      cam.x=16-r.x*cam.z;cam.y=20-r.y*cam.z;
    }
    if(d.example!=null&&objects.size&&cam.z===1&&cam.x===0&&cam.y===0){
      const r=bounds(objects.values());
      cam.z=Math.max(.5,Math.min(1,(stage.clientWidth-22)/(r.x+r.w),(stage.clientHeight-20)/(r.y+r.h)));
    }
    sorted=null;
    pictureLayers=order().filter(o=>o.type==='image');
    const imageIds=[...new Set(pictureLayers.map(o=>o.key))];
    resize();
    // Bound parallel decoding. Repaint once when all layers are ready.
    let cursor=0;
    async function decode(){
      while(cursor<imageIds.length){
        const id=imageIds[cursor++];
        try{photos.set(id,await loadImage(id))}
        catch(e){showError(e)}
      }
    }
    await Promise.all(Array.from({length:Math.min(phone?2:3,imageIds.length)},decode));
    stage.classList.remove('loading');busy=false;readyPage=true;refresh();
  }
  function changePage(index){
    cancelPin();stage.querySelector('.sheetRetry')?.remove();
    job=loadPage(index).catch(e=>{
      failedPage=true;busy=false;stage.classList.remove('loading');
      const retry=document.createElement('button');
      retry.className='sheetRetry';retry.type='button';retry.textContent='Загрузить лист ещё раз';
      retry.onclick=()=>changePage(index);
      stage.append(retry);showError(e);
    });return job;
  }
  function zoom(z,p={x:W/2,y:H/2},anchor=world(p)){
    cam.z=clamp(z,.05,10);cam.x=p.x-anchor.x*cam.z;cam.y=p.y-anchor.y*cam.z;
    saveView();request();
  }
  function fit(){
    if(!background&&!objects.size){cam={x:0,y:0,z:1};saveView();request();return}
    const box=bounds(background?[background.rect,...order()]:order());
    zoom(Math.min((W-96)/box.w,(H-100)/box.h,2),{x:W/2,y:H/2},{x:box.x+box.w/2,y:box.y+box.h/2});
  }
  function setMode(next){
    cancelPin();
    endEdit();mode=next;fly.hidden=true;
    if(next!=='select')select();
    for(const [name] of modes){
      button(name).classList.toggle('active',name===mode);button(name).setAttribute('aria-pressed',name===mode);
    }
    stage.dataset.tool=mode;paletteUI();
  }
  function paletteUI(){
    $('#palette').innerHTML=mode==='eraser'?'<span class="meta">По штриху</span>':!prefs[mode]?'':
      (mode==='marker'?highlights:palette).map((c,i)=>b('color:'+c,'<span style="background:'+c+'"></span>','swatch'+(cfg().color===c?' current':''),'Цвет '+(i+1))).join('');
  }
  function range(name,label,min,max,step=1){
    return '<label>'+label+' <output>'+cfg()[name]+'</output><input type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+cfg()[name]+'" data-opt="'+name+'"></label>';
  }
  function options(which){
    if(!fly.hidden&&fly.dataset.which===which){fly.hidden=true;return}
    fly.hidden=false;fly.dataset.which=which;
    if(which==='paper'){
      fly.innerHTML='<strong>Бумага</strong><div class="bar">'+tones.map((c,i)=>b('tone:'+c,'<span style="background:'+c+'"></span>','swatch'+(paper.tone===c?' current':''),['Белая','Кремовая','Голубая'][i])).join('')+'</div>'+
        Object.entries(grids).map(([k,v])=>b('grid:'+k,v+(paper.grid===k?ic('Check'):''),'menuitem')).join('');
    }else{
      if(!prefs[mode]){setMode('pen');fly.hidden=false}
      let c=cfg();
      fly.innerHTML='<strong>'+({pen:'Ручка',marker:'Маркер',text:'Текст',eraser:'Ластик'})[mode]+'</strong>'+
        (c.color?'<label class="bar">Цвет<input type="color" data-opt="color" value="'+c.color+'"></label>':'')+
        range('size',mode==='text'?'Размер':mode==='eraser'?'Диаметр':'Толщина',mode==='text'?10:1,mode==='pen'?20:80,mode==='pen'?.5:1)+
        (c.smoothing!=null?range('smoothing','Сглаживание',0,1,.05)+range('opacity','Непрозрачность',.1,1,.05):'')+
        (mode==='text'?b('font',c.font==='hand'?'Шрифт · Рукописный':'Шрифт · Обычный','menuitem'):'');
    }
  }
  on(fly,'input',e=>{
    const input=e.target,k=input.dataset.opt;
    if(!k)return;cfg()[k]=k==='color'?input.value:+input.value;
    const label=input.parentNode.querySelector('output');if(label)label.textContent=input.value;
    paletteUI();save();
  });
  on(document,'pointerdown',e=>{
    if(!fly.contains(e.target)&&!button('options').contains(e.target)&&!button('paper').contains(e.target))fly.hidden=true;
  },{capture:true});
  function positionText(){
    const p=screen(edit);
    Object.assign(textedit.style,{left:p.x+'px',top:p.y+'px',width:edit.w+14+'px',font:fontOf(edit),lineHeight:'1.5',color:edit.color,transform:'scale('+cam.z+')'});
    textedit.style.height='auto';textedit.style.height=Math.max(edit.size*2+10,textedit.scrollHeight+3)+'px';
  }
  function photoAt(p){
    pictureLayers??=order().filter(o=>o.type==='image');
    return pictureLayers.findLast(o=>hit(o,p));
  }
  function startText(p,o){
    select();
    edit=o?{...o}:{...prefs.text,type:'text',id:uid(),order:++counter,x:p.x,y:p.y,w:clamp((W-18)/cam.z-p.x+world({x:0,y:0}).x,140,370),parent:photoAt(p)?.id};
    textedit.hidden=false;textedit.value=o?.text||'';
    positionText();textedit.focus({preventScroll:true});refresh();
  }
  function endEdit(cancel=false){
    if(!edit)return;
    const o=edit;edit=null;o.text=textedit.value.trimEnd();textedit.hidden=true;
    clearTimeout(draftTimer);
    const old=objects.get(o.id);
    if(cancel||o.text===old?.text||(!o.text&&!old))put(key+o.id,old??null);
    if(!cancel&&o.text!==old?.text){
      o.h=wrap(o).length*o.size*1.5;
      if(o.text||old)commit([[old,o.text?o:null]]);
    }
    refresh();
  }
  let draftTimer;
  on(textedit,'input',()=>{
    positionText();clearTimeout(draftTimer);
    draftTimer=setTimeout(()=>{
      if(!edit||!textedit.value.trimEnd())return;
      const draft={...edit,text:textedit.value.trimEnd()};draft.h=wrap(draft).length*draft.size*1.5;
      put(key+draft.id,draft);
    },550);
  });on(textedit,'blur',()=>endEdit());
  async function insert(files,point){
    if(!files.length)return;
    endEdit();setMode('select');
    const batch=[];
    for(const file of files){
      try{
        if(file.size>32000000)throw Error('Выберите фото размером до 32 МБ');
        const data=typeof file==='string'?'data:image/png;base64,'+file:await toData(file);
        const image=await rawImage(data);
        if(image.naturalWidth*image.naturalHeight>65000000)throw Error('Разрешение фото превышает 65 Мп');
        const id=uid();
        await imageSave(id,data);photos.set(id,image);
        const scale=Math.min(.64*W/image.width,.64*H/image.height,1)/cam.z;
        const w=image.width*scale,h=image.height*scale,delta=batch.length*22/cam.z;
        const p=world(point||{x:W/2,y:H/2});
        batch.push([null,{type:'image',id,key:id,order:++counter,w,h,x:p.x-w/2+delta,y:p.y-h/2+delta}]);
      }catch(e){showError(e)}
    }
    if(batch.length){commit(batch);select(batch.map(([,o])=>o.id));notify('Фото вставлено. Углы сохраняют пропорции, края меняют ширину и высоту.')}
  }
  function importing(files,point){
    if(busy||gesture||modal.open||failedPage)return;
    busy=true;
    job=Promise.resolve(files).then(f=>insert(f,point)).catch(showError).finally(()=>{busy=false;refresh()});
    return job;
  }
  const accepted=files=>[...files].filter(f=>/^image\/(png|jpeg|bmp|gif|webp|avif)$/i.test(f.type));
  on($('#files'),'change',e=>{importing(accepted(e.target.files));e.target.value=''});
  let pasteTimer;
  on(document,'paste',e=>{
    clearTimeout(pasteTimer);
    if(app.dataset.layout==='read'||modal.open||e.target.closest?.('input'))return;
    const files=accepted(e.clipboardData.files);
    if(files.length){e.preventDefault();importing(files)}
    else if(!edit&&!e.clipboardData.getData('text/plain')){e.preventDefault();importing(call('clipboard'))}
  });
  on(app,'dragover',e=>{e.preventDefault();stage.classList.add('dropping')});
  on(app,'dragleave',e=>{if(!app.contains(e.relatedTarget))stage.classList.remove('dropping')});
  on(app,'drop',e=>{
    e.preventDefault();stage.classList.remove('dropping');
    if(app.dataset.layout==='read'){notify('Сначала откройте тетрадь');return}
    const f=accepted(e.dataTransfer.files);
    if(f.length)importing(f,stage.contains(e.target)?local(e):null);
    else notify('Перетащите фотографию в формате PNG, JPEG, BMP, GIF, AVIF или WebP');
  });
  function erase(g,p){
    const r=prefs.eraser.size/2/cam.z;
    const candidates=g.lookup?g.lookup(p,r):objects.values();
    for(const o of candidates)if(o.type==='stroke'&&objects.has(o.id)&&nearStroke(o,p,r)){
      objects.delete(o.id);sorted=null;g.deleted.push([o,null]);request();
    }
  }
  function pick(p){
    const o=order().findLast(o=>o.type==='stroke'?nearStroke(o,p,5/cam.z):hit(o,p));
    return o?.parent&&objects.has(o.parent)?objects.get(o.parent):o;
  }
  function point(g,e){
    const p=world({x:e.clientX-g.rect.left,y:e.clientY-g.rect.top});
    const last=g.points.at(-1);
    if(last&&Math.hypot(p.x-last[0],p.y-last[1])*cam.z<.35)return;
    g.points.push([round(p.x),round(p.y),g.opts.pen?Math.round((e.pressure||last?.[2]||.5)*255)/255:.5]);
    g.extent=bounds([g.extent,{...p,w:0,h:0}]);
  }
  const pinchData=()=>{
    const [a,b]=touches.values();
    return {mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  };
  on(stage,'pointerdown',e=>{
    if(busy||failedPage||e.target.closest('button,textarea,#context')||(e.button>2&&e.button!==5))return;
    if(pendingCode&&e.button===0){
      e.preventDefault();const card=pendingCode;cancelPin();busy=true;
      job=attachPin(card,local(e)).catch(showError).finally(()=>{busy=false;refresh()});return;
    }
    if(edit){endEdit();return}
    if(e.pointerType==='touch'){
      if(gesture?.pen)return;
      touches.set(e.pointerId,local(e));
      if(touches.size>=2){
        if(gesture?.kind!=='pinch')finish(true);
        stage.setPointerCapture(e.pointerId);const {mid,dist}=pinchData();
        gesture={kind:'pinch',anchor:world(mid),dist,z:cam.z};return;
      }
    }
    if(gesture)return;
    e.preventDefault();stage.setPointerCapture(e.pointerId);
    const mouse=local(e),p=world(mouse),dir=e.target.dataset.resize,pen=e.pointerType==='pen';
    let which=space||e.button===1||(settings.penOnly&&e.pointerType==='touch')?'pan':e.button===2||e.button===5||(e.buttons&32)?'eraser':mode;
    const g={id:e.pointerId,pen,start:p,mouse,rect:base.getBoundingClientRect(),kind:which};
    if(which==='text'){
      const obj=order().findLast(o=>o.type==='text'&&hit(o,p));startText(p,obj);return;
    }
    if(which==='pan'){g.cam={...cam};stage.classList.add('moving')}
    if(which==='select'){
      const obj=pick(p);
      if(!dir){
        if(obj){
          if(!selected.has(obj.id))select([...(e.shiftKey?selected:[]),obj.id]);
        }else if(!selected.size||!hit(bounds(choices()),p)){
          select();dragBox=rectOf(p,p);g.kind='marquee';
        }
      }
      if(selected.size){
        g.kind=dir?'resize':'move';g.dir=dir;g.originals=choices();
        const pic=g.originals.find(o=>o.type==='image');
        g.box=pic&&g.originals.every(o=>o===pic||o.parent===pic.id)?pic:bounds(g.originals);
      }
    }
    if(which==='pen'||which==='marker'){
      g.kind='draw';g.opts={...cfg(),pen:pen&&which==='pen',parent:photoAt(p)?.id};
      g.points=[];g.path=new Path2D();g.frozen=0;g.extent={...p,w:0,h:0};point(g,e);
    }
    if(which==='eraser'){g.deleted=[];g.lookup=eraserCandidates();erase(g,p)}
    gesture=g;$('#hint').hidden=true;updateHandles();request(!!g.originals);
  });
  on(stage,'pointermove',e=>{
    if(touches.has(e.pointerId))touches.set(e.pointerId,local(e));
    const g=gesture;if(!g)return;
    if(g.kind==='pinch'){
      if(touches.size>=2){const {mid,dist}=pinchData();zoom(g.z*dist/g.dist,mid,g.anchor)}
      return;
    }
    if(g.id!==e.pointerId)return;
    if(g.kind==='draw'){
      const coalesced=e.getCoalescedEvents?.()||[];
      for(const sample of coalesced)point(g,sample);
      point(g,e);request(false);return;
    }
    const mouse=local(e),p=world(mouse);
    if(g.kind==='pan'){
      cam.x=g.cam.x+mouse.x-g.mouse.x;cam.y=g.cam.y+mouse.y-g.mouse.y;request();
    }else if(g.kind==='eraser'){
      const prev=g.prevp||g.start,steps=Math.min(100,Math.ceil(Math.hypot(p.x-prev.x,p.y-prev.y)*cam.z/Math.max(3,prefs.eraser.size*.45)));
      for(let i=1;i<=steps;i++)erase(g,{x:prev.x+(p.x-prev.x)*i/steps,y:prev.y+(p.y-prev.y)*i/steps});g.prevp=p;
    }else if(g.kind==='marquee'){dragBox=rectOf(g.start,p);updateHandles()}
    else if(g.originals){
      const to=g.kind==='move'?{...g.box,x:g.box.x+p.x-g.start.x,y:g.box.y+p.y-g.start.y}:resized(g.box,g.dir,p,e.shiftKey);
      for(const o of g.originals)objects.set(o.id,transform(o,g.box,to));sorted=null;request(false);
    }
  });
  function finish(cancel=false,e){
    const g=gesture;if(!g)return;
    gesture=null;stage.classList.remove('moving');if(cancel)sorted=null;
    if(g.kind==='draw'&&!cancel){
      if(e)point(g,e);
      commit([[null,{...makeStroke(g.points,g.opts),id:uid(),order:++counter}]]);
    }else if(g.kind==='pan'||g.kind==='pinch')saveView();
    else if(g.kind==='eraser'){
      if(cancel)g.deleted.forEach(([o])=>objects.set(o.id,o));else commit(g.deleted);
    }else if(g.originals){
      if(cancel)g.originals.forEach(o=>objects.set(o.id,o));
      else commit(g.originals.map(o=>[o,objects.get(o.id)]).filter(([a,b])=>a!==b));
    }else if(g.kind==='marquee'){
      const rect=dragBox;dragBox=null;
      select(cancel?[]:order().filter(o=>overlaps(o,rect)).map(o=>o.id));
    }
    refresh(g.kind!=='draw');
  }
  function release(e){
    touches.delete(e.pointerId);
    if(gesture?.kind==='pinch'){if(touches.size<2)finish();return}
    if(gesture?.id===e.pointerId)finish(false,e.type==='pointerup'?e:null);
  }
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])on(stage,ev,release);
  on(stage,'dblclick',e=>{
    if(mode!=='select'||busy||e.target.closest('button,textarea'))return;
    const p=world(local(e)),o=order().findLast(o=>o.type==='text'&&hit(o,p));
    if(o)startText(p,o);
  });
  on(stage,'contextmenu',e=>e.preventDefault());
  on(stage,'wheel',e=>{
    if(e.target===textedit)return;
    e.preventDefault();if(busy||failedPage||gesture)return;
    endEdit();
    if(e.ctrlKey||e.metaKey)zoom(cam.z*Math.exp(-e.deltaY*.002),local(e));
    else{
      cam.x-=e.deltaX+(e.shiftKey?e.deltaY:0);cam.y-=e.shiftKey?0:e.deltaY;saveView();request();
    }
  },{passive:false});
  function duplicate(){
    const ids=new Map(choices().map(o=>[o.id,uid()]));
    const copies=choices().sort((a,b)=>a.order-b.order).map(o=>[null,{...o,id:ids.get(o.id),parent:ids.get(o.parent),x:o.x+30/cam.z,y:o.y+30/cam.z,order:++counter}]);
    commit(copies);select(ids.values());
  }
  async function exportPage(){
    if(!objects.size)return notify('На листе пока нет записей');
    if(order().some(o=>o.type==='image'&&!photos.has(o.key)))throw Error('Дождитесь загрузки всех фото');
    const r=bounds(objects.values());r.x-=32;r.y-=32;r.w+=64;r.h+=64;
    const scale=Math.min(3,8192/r.w,8192/r.h,Math.sqrt(24000000/(r.w*r.h)));
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(r.w*scale);canvas.height=Math.ceil(r.h*scale);
    const c=canvas.getContext('2d');c.scale(scale,scale);c.translate(-r.x,-r.y);
    drawPaper(c,r,paper,scale,1);
    for(const o of order())drawObject(c,o,photos);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve));
    const png=(await toData(blob)).split(',')[1];
    if(await call('export',{png}))notify('Лист сохранён');
  }
  async function action(name){
    if(name==='exercises'){
      cancelPin();endEdit();if(reader)collect(d,reader('exercises'),save,solve,()=>toPractice().catch(showError));return;
    }
    if(name==='code'){showCode(!lab);return}
    if(name==='back'&&!gesture)return back();
    if(name==='docMenu'&&busy&&job){
      await job;
      if(disposed||modal.open)return;
    }
    if(name==='docMenu'&&!gesture&&!busy){
      endEdit();
      const options=[['rename','SquarePen','Название и предмет']];
      if(reader)options.push(['card','cards','Создать карточку']);
      if(phone&&reader)options.push(['focus','Maximize','Скрыть панели'],['pomo','Clock','Помодоро']);
      if(!failedPage&&app.dataset.layout!=='read'){
        if(phone&&reader)options.push(['analyze','Scan','Добавить лист в конспект']);
        if(phone)options.push(['pastePicture','ImagePlus','Вставить фото из буфера']);
        options.push(['export','Download',d.worksheet?'Скачать решения':'Сохранить лист в PNG'],['clearPage','Eraser','Очистить записи на листе']);
      }
      options.push(['removeDoc','Trash2',d.bookId?'Убрать тетрадь книги в корзину':'Переместить в корзину']);
      if(d.bookId)options.push(['deleteBook','Trash2','Удалить книгу']);
      dialog(d.bookId?'Книга и тетрадь':'Действия с тетрадью',options.map(([id,k,title])=>b(id,ic(k)+title,'menuitem'+(id==='removeDoc'||id==='deleteBook'?' remove':''))).join(''));
      modal.querySelectorAll('.menuitem').forEach(el=>el.onclick=()=>{
        modal.close();
        const key=el.dataset.go;
        if(key==='rename')return rename();
        if(key==='pomo')return button('pomo')?.click();
        if(key==='deleteBook')return deleteBook();
        if(key==='removeDoc')return confirmAction('Переместить в корзину?',d.bookId?'Книга останется на полке. Связанные конспекты и карточки переместятся вместе с тетрадью.':'Связанные конспекты и карточки можно будет вернуть вместе с тетрадью.',()=>remove().catch(showError),'В корзину');
        if(key==='clearPage'){
          if(!objects.size)return notify('Лист уже пуст');
          return confirmAction('Очистить этот лист?','Все записи и фото с листа можно будет вернуть кнопкой «Отменить» до выхода из него.',()=>{select();commit(order().map(o=>[o,null]))},'Очистить лист');
        }
        action(key).catch(showError);
      });
      return;
    }
    if(reader&&name.startsWith('pdf'))return reader(name);
    if(reader&&['readmode','bothmode','writemode'].includes(name)){
      if(gesture)return;
      cancelPin();endEdit();saveView();d.layout=name.slice(0,-4);save();
      if(lab&&d.layout==='both')showCode(false);else{resetSplit();lab?.refresh()}
      fly.hidden=true;return;
    }
    if(busy||failedPage||gesture)return;
    const [a,value]=name.split(':');
    if(modes.some(([t])=>a===t)){setMode(a);return}
    switch(a){
      case 'undo':swapHistory(undo,redo,false);break;
      case 'redo':swapHistory(redo,undo,true);break;
      case 'front':case 'rear':{
        const group=choices().sort((a,b)=>a.order-b.order);
        const low=order()[0].order-group.length;
        commit(group.map((o,i)=>[o,{...o,order:a==='front'?++counter:low+i}]));break;
      }
      case 'duplicate':return duplicate();
      case 'delete':commit(choices().map(o=>[o,null]));select();break;
      case 'editText':startText(null,choices()[0]);break;
      case 'tone':case 'grid':
        paper[a]=value;d.defaultGrid=paper.grid;d.defaultTone=paper.tone;save();saveView();request();fly.hidden=true;options('paper');break;
      case 'font':cfg().font=cfg().font==='hand'?'normal':'hand';save();fly.hidden=true;options('options');break;
      case 'color':cfg().color=value;save();paletteUI();break;
      case 'options':case 'paper':options(a);break;
      case 'pastePicture':return importing(call('clipboard').then(list=>{if(!list?.length)notify('В буфере нет фотографии');return list}));
      case 'image':$('#files').click();break;
      case 'card':card();break;
      case 'export':{
        if(!d.worksheet)return exportPage();
        endEdit();busy=true;try{await solutions(d,pdf)}finally{busy=false}return;
      }
      case 'analyze':{
        endEdit();const snap=compose(background,order(),photos);
        return analyze(await imageBlob(snap.canvas,'image/jpeg'),d);
      }
      case 'fit':fit();break;
      case 'in':zoom(cam.z*1.2);break;
      case 'out':zoom(cam.z/1.2);break;
      case 'reset':zoom(1);break;
      case 'split':d.split=!desk.classList.contains('split');save();resetSplit();break;
      case 'focus':app.classList.toggle('focus');fly.hidden=true;break;
      case 'pages':
        dialog('Листы тетради','<div id="sheetlist">'+d.pages.map((_,i)=>b('page:'+i,'Лист '+(i+1)+(d.active===i?ic('Check'):''),'menuitem')).join('')+(d.worksheet?'':b('append',ic('plus')+'Новый лист','menuitem'))+'</div>');
        $('#sheetlist').onclick=e=>{
          const el=e.target.closest('button');if(!el)return;
          modal.close();action(el.dataset.go);
        };break;
      case 'append':if(d.worksheet)return;d.pages.push(uid());save();return changePage(d.pages.length-1);
      case 'page':return changePage(+value);
      case 'prev':case 'next':return changePage(clamp(d.active+(a==='next'?1:-1),0,d.pages.length-1));
    }
  }
  on(window,'blur',()=>{space=false;touches.clear();finish()});
  on(document,'keyup',e=>{if(e.code==='Space'){space=false;stage.classList.remove('space')}});
  on(document,'keydown',e=>{
    if(modal.open||busy||failedPage||e.target.closest?.('#codeLab'))return;
    if(edit){
      if(e.key==='Escape'){e.preventDefault();endEdit(true)}
      else if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){
        e.preventDefault();endEdit();flush().then(()=>notify('Сохранено')).catch(showError);
      }else if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();endEdit()}
      return;
    }
    if(e.key==='Escape'){
      if(pendingCode){cancelPin();return}
      if(app.classList.contains('fullCode')){$('.zoomCode').click();return}
      if(gesture)finish(true);else if(!fly.hidden)fly.hidden=true;else if(selected.size)select();else app.classList.remove('focus');return;
    }
    if(e.target.closest('input,textarea,select')||gesture||e.altKey)return;
    if(reader&&app.dataset.layout!=='write'&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();reader(e.key==='ArrowLeft'?'pdfprev':'pdfnext');return;
    }
    if(reader&&app.dataset.layout==='read'&&e.key!=='F11')return;
    if(e.ctrlKey&&e.code==='KeyV'){
      clearTimeout(pasteTimer);
      pasteTimer=setTimeout(()=>{if(!disposed&&!busy&&!modal.open)importing(call('clipboard'))},220);
      return;
    }
    if(e.code==='Space'&&e.target.closest('button')&&e.target.matches(':focus-visible'))return;
    if(e.code==='Space'){e.preventDefault();space=true;stage.classList.add('space');return}
    const a=(e.ctrlKey?{KeyZ:e.shiftKey?'redo':'undo',KeyY:'redo',KeyD:'duplicate',KeyS:'save',Equal:'in',Minus:'out',Digit0:'reset',KeyA:'all'}:
      {KeyP:'pen',KeyV:'select',KeyL:'select',KeyH:'pan',KeyT:'text',KeyE:'eraser',KeyM:'marker',Delete:'delete',Backspace:'delete',F11:'focus',PageUp:'prev',PageDown:'next'})[e.code];
    if(!a)return;e.preventDefault();
    if(a==='save'){flush().then(()=>notify('Сохранено')).catch(showError);return}
    if(a==='all'){setMode('select');select(objects.keys());return}
    action(a).catch(showError);
  });
  setMode('pen');changePage(d.active);
  async function prepareClose(){
    endEdit();finish();if(job)await job;saveView();await flush();
  }
  let leaving=false;
  return {action,prepareClose,async close(){
    if(leaving)throw Error('Сохранение ещё не завершено');
    leaving=true;app.inert=true;
    try{await prepareClose();lab?.dispose();disposed=true;clearTimeout(pasteTimer);abort.abort();ro.disconnect();cancelAnimationFrame(frame);photos.clear();await pdf?.destroy()}
    finally{app.inert=false;leaving=false}
  }};
}
