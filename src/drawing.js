import {getStroke} from 'perfect-freehand';
import {clamp} from './shared';

export const hit=(r,p,m=0)=>p.x>=r.x-m&&p.x<=r.x+r.w+m&&p.y>=r.y-m&&p.y<=r.y+r.h+m;
export const overlaps=(a,b)=>a.x<=b.x+b.w&&a.x+a.w>=b.x&&a.y<=b.y+b.h&&a.y+a.h>=b.y;
export function bounds(objects){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const o of objects){x=Math.min(x,o.x);y=Math.min(y,o.y);r=Math.max(r,o.x+o.w);b=Math.max(b,o.y+o.h)}
  return {x,y,w:r-x,h:b-y};
}
export function makeStroke(points,opts){
  const pad=opts.size+1;
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const p of points){x=Math.min(x,p[0]);y=Math.min(y,p[1]);r=Math.max(r,p[0]);b=Math.max(b,p[1])}
  x-=pad;y-=pad;const w=r-x+pad,h=b-y+pad;
  return {...opts,type:'stroke',x,y,w,h,bw:w,bh:h,points:points.map(p=>[p[0]-x,p[1]-y,p[2]])};
}
const paths=new WeakMap();
export function strokePath(points,o,last){
  const path=new Path2D();
  const outline=getStroke(points,{
    size:o.size, thinning:o.pen?0.55:0, simulatePressure:false,
    smoothing:o.smoothing,streamline:o.smoothing*.72,last,
    start:{cap:true},end:{cap:true}
  });
  if(!outline.length)return path;
  const n=outline.length;
  path.moveTo((outline[0][0]+outline[n-1][0])/2,(outline[0][1]+outline[n-1][1])/2);
  for(let i=0;i<n;i++){
    const a=outline[i],b=outline[(i+1)%n];
    path.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2);
  }
  path.closePath();return path;
}
export function nearStroke(o,p,margin){
  if(!hit(o,p,margin))return false;
  const sx=o.w/o.bw,sy=o.h/o.bh,rad=margin+o.size*Math.max(sx,sy)*.57;
  let lastX,lastY;
  for(const v of o.points){
    const x=v[0]*sx+o.x,y=v[1]*sy+o.y;
    if(lastX===undefined){lastX=x;lastY=y}
    const dx=x-lastX,dy=y-lastY, t=clamp(((p.x-lastX)*dx+(p.y-lastY)*dy)/(dx*dx+dy*dy||1),0,1);
    if((lastX+dx*t-p.x)**2+(lastY+dy*t-p.y)**2<=rad**2)return true;
    lastX=x;lastY=y;
  }
  return false;
}
export const fontOf=o=>o.size+'px '+(o.font==='hand'?'"Segoe Print",cursive':'"Segoe UI",sans-serif');
const measure=document.createElement('canvas').getContext('2d');
export function wrap(o){
  measure.font=fontOf(o);
  const lines=[];
  for(const para of o.text.split('\n')){
    let line='';
    for(const token of para.split(/(\s+)/)){
      if(line&&measure.measureText(line+token).width>o.w){
        lines.push(line);line='';
      }
      if(measure.measureText(token).width>o.w){
        for(const char of token){
          if(line&&measure.measureText(line+char).width>o.w){lines.push(line);line=''}
          line+=char;
        }
      }else line+=token;
    }
    lines.push(line);
  }
  return lines;
}
const wrappedLines=new WeakMap();
export function drawObject(ctx,o,photos){
  ctx.save();ctx.translate(o.x,o.y);ctx.globalAlpha=o.opacity??1;
  if(o.type==='stroke'){
    ctx.scale(o.w/o.bw,o.h/o.bh);
    if(!paths.has(o.points))paths.set(o.points,strokePath(o.points,o,true));
    ctx.fillStyle=o.color;ctx.fill(paths.get(o.points));
  }else if(o.type==='text'){
    ctx.fillStyle=o.color;ctx.font=fontOf(o);ctx.textBaseline='top';
    if(!wrappedLines.has(o))wrappedLines.set(o,wrap(o));
    wrappedLines.get(o).forEach((line,i)=>ctx.fillText(line,0,i*o.size*1.5));
  }else{
    const img=photos.get(o.key);
    if(img){
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='medium';
      ctx.drawImage(img,0,0,o.w,o.h);
    }else{
      ctx.fillStyle='#ecf2fb';ctx.fillRect(0,0,o.w,o.h);
      ctx.fillStyle='#657a98';ctx.font='14px Segoe UI';ctx.fillText('Фото…',10,22);
    }
  }
  ctx.restore();
}
export function drawPaper(ctx,rect,paper,zoom,dpr){
  ctx.fillStyle=paper.tone;ctx.fillRect(rect.x,rect.y,rect.w,rect.h);
  if(paper.grid==='plain')return;
  let spacing=paper.grid==='lines'?32:24;
  while(spacing*zoom<12)spacing*=2;
  const px=1/(dpr*zoom),startX=Math.floor(rect.x/spacing)*spacing,startY=Math.floor(rect.y/spacing)*spacing;
  ctx.fillStyle=paper.tone==='#fff9eb'?'#e8deca':'#dbe5f3';ctx.beginPath();
  for(let y=startY;y<rect.y+rect.h;y+=spacing){
    if(paper.grid==='dots'){
      for(let x=startX;x<rect.x+rect.w;x+=spacing){ctx.moveTo(x+1.1,y);ctx.arc(x,y,1.1,0,Math.PI*2)}
    }else ctx.rect(rect.x,Math.round((y-rect.y)/px)*px+rect.y,rect.w,px);
  }
  if(paper.grid==='squares')for(let x=startX;x<rect.x+rect.w;x+=spacing)
    ctx.rect(Math.round((x-rect.x)/px)*px+rect.x,rect.y,px,rect.h);
  if(paper.grid==='dots')ctx.fillStyle='#a3b5ce';
  ctx.fill();
}
export function resized(box,dir,p,free){
  let l=box.x,r=l+box.w,t=box.y,b=t+box.h;
  if(dir.includes('w'))l=Math.min(r-8,p.x);
  if(dir.includes('e'))r=Math.max(l+8,p.x);
  if(dir.includes('n'))t=Math.min(b-8,p.y);
  if(dir.includes('s'))b=Math.max(t+8,p.y);
  if(dir.length===2&&!free){
    const factor=Math.max(8/box.w,8/box.h,((r-l)*box.w+(b-t)*box.h)/(box.w**2+box.h**2));
    if(dir.includes('w'))l=r-box.w*factor;else r=l+box.w*factor;
    if(dir.includes('n'))t=b-box.h*factor;else b=t+box.h*factor;
  }
  return {x:l,y:t,w:r-l,h:b-t};
}
export function transform(o,src,dst){
  const sx=dst.w/src.w,sy=dst.h/src.h;
  const v={...o,x:dst.x+(o.x-src.x)*sx,y:dst.y+(o.y-src.y)*sy,w:o.w*sx,h:o.h*sy};
  if(o.type==='text'&&(sy!==1||sx!==1)){
    v.size=clamp(o.size*Math.min(sx,sy),5,512);v.h=wrap(v).length*v.size*1.5;
  }
  return v;
}
