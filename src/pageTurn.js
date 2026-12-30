// Bend across the spine. A strip changes from recto to verso as its tangent
// crosses the camera. The unturned page remains stationary beneath the leaf.
export function turnLeaf(host,old,next,dir){
 const before=[...old.children],after=[...next.children];
 const pair=before.length===2&&after.length===2;
 if(before.length!==after.length){
   // The cover has one leaf. Don't stretch it to the width of two pages.
   const opening=after.length===2;
   const page=after[0];
   return page.animate([{transform:'perspective(1900px) rotateY('+(opening?79:-54)+'deg)',transformOrigin:opening?'right':'left',opacity:.36},{transform:'perspective(1900px) rotateY(0deg)',transformOrigin:opening?'right':'left',opacity:1}],{duration:332,easing:'cubic-bezier(.2,.65,.25,1)'});
 }
 if(!before.length||!after.length||before[0].tagName!=='CANVAS')return;
 const prev=dir<0;
 const face=pair?(prev?before[0]:before[1]):prev?after.at(-1):before.at(-1);
 const back=pair?(prev?after[1]:after[0]):null;
 const still=pair?(prev?before[1]:before[0]):prev?before[0]:null;
 const rect=next.getBoundingClientRect(),box=host.getBoundingClientRect();
 const width=rect.width,height=rect.height;
 if(width<=1||height<=1)return;
 const canvas=document.createElement('canvas'),margin=14;
 const scale=Math.min(1.7,devicePixelRatio,Math.sqrt(1500000/(width*height)));
 canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil((height+margin*2)*scale);
 canvas.setAttribute('aria-hidden','true');canvas.className='turnSurface';
 canvas.style.cssText='width:'+width+'px;height:'+(height+margin*2)+'px;top:'+(rect.top-box.top+host.scrollTop-margin)+'px;left:'+(rect.left-box.left+host.scrollLeft)+'px';
 host.append(canvas);
 const ctx=canvas.getContext('2d',{alpha:true});
 ctx.scale(scale,scale);ctx.translate(0,margin);
 const half=pair?width/2:width,spine=pair?half:0,sign=pair&&prev?-1:1;
 const strips=width>720?54:36;
 let raf,start;
 const cancel=()=>{cancelAnimationFrame(raf);canvas.remove();canvas.width=canvas.height=1};
 function frame(now){
   if(!canvas.isConnected)return cancel();
   start??=now;
   const t=Math.min(1,(now-start)/(pair?445:338));
   if(t>=1)return cancel();
   const u=t*t*(3-2*t);
   const p=pair?u:(prev?1-u:u)*.645,arc=Math.PI*p,lift=Math.sin(arc);
   ctx.clearRect(0,-margin,width,height+margin*2);
   if(still)ctx.drawImage(still,pair&&prev?half:0,0,half,height);
   const shadow=ctx.createLinearGradient(spine-half*.35,0,spine+half*.35,0);
   shadow.addColorStop(0,'transparent');shadow.addColorStop(.5,'rgba(49,31,9,'+(.09+.2*lift)+')');shadow.addColorStop(1,'transparent');
   ctx.fillStyle=shadow;ctx.fillRect(0,0,width,height);
   let from=spine;
   const bend=.66*lift;
   for(let j=0;j<strips;j++){
     const x=(j+.5)/strips;
     const a=arc+bend*(x*2-1);
     const dx=sign*Math.cos(a)*half/strips,to=from+dx;
     const front=Math.cos(a)>=0;
     const src=front?face:back;
     if(Math.max(from,to)>0&&Math.abs(dx)>.01){
       const x0=Math.round(from*scale),x1=Math.round(to*scale);
       const left=Math.min(x0,x1)/scale,dw=Math.abs(x1-x0)/scale;
       if(!dw){from=to;continue}
       const rise=Math.min(13,height*.027)*lift*x*(1+.35*Math.sin(x*Math.PI));
       const y=-rise*(.75+.25*p),h=height+rise*1.43;
       if(src){
         const sx=dx>0?j:strips-j-1;
         const startX=Math.round(sx*src.width/strips);
         ctx.drawImage(src,startX,0,Math.round((sx+1)*src.width/strips)-startX,src.height,left,y,dw,h);
       }else{
         ctx.fillStyle='#fffcf4';ctx.fillRect(left,y,dw,h);
       }
       const darkness=lift*(.035+.25*Math.pow(1-Math.abs(Math.cos(a)),1.5)+.095*(1-x));
       ctx.fillStyle='rgba(63,47,27,'+darkness.toFixed(3)+')';ctx.fillRect(left,y,dw,h);
     }
     from=to;
   }
   const edge=Math.max(0,Math.min(width,from));
   const drop=ctx.createLinearGradient(edge,0,edge+sign*(18+lift*42),0);
   drop.addColorStop(0,'rgba(50,34,11,'+lift*.19+')');drop.addColorStop(1,'transparent');
   ctx.fillStyle=drop;ctx.fillRect(edge,0,sign*(18+lift*42),height);
   raf=requestAnimationFrame(frame);
 }
 frame(performance.now());
 return {cancel};
}
