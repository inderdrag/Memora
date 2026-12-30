// Separate instances for fast page rendering and slower OCR. No network resources.
let engine;
async function setup(){
 importScripts('./letterCore.js');
 const mod=await TesseractCore({printErr:()=>{}});
 for(const lang of ['rus','eng']){
   const response=await fetch('./'+lang+'.bin');
   if(!response.ok)throw Error('Нет языковой модели');
   mod.FS.writeFile('/'+lang+'.traineddata',new Uint8Array(await response.arrayBuffer()));
 }
 const api=new mod.TessBaseAPI();
 if(api.Init(null,'rus+eng',1,null)!==0)throw Error('Словари не загрузились');
 api.SetVariable('user_defined_dpi','250');
 api.SetVariable('preserve_interword_spaces','0');
 return {api,mod};
}
function angle(src){
 // A horizontal text line maximizes the variance of projected ink density.
 const w=420,h=Math.round(w*src.height/src.width);
 if(h<140||h>1100)return 0;
 const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
 ctx.drawImage(src,0,0,w,h);
 const a=ctx.getImageData(0,0,w,h).data,xx=[],yy=[];
 for(let y=12;y<h-12;y++)for(let x=14;x<w-14;x++){
   const k=(y*w+x)*4;
   if(a[k+1]<162&&a[k+1]+32<a[k+1-4*w*3]){xx.push(x);yy.push(y)}
 }
 if(xx.length<120||xx.length>w*h*.17)return 0;
 const bins=new Int32Array(h+100);
 let best=0,score=0,zero=0;
 for(let j=-24;j<=24;j++){
   bins.fill(0);
   const slope=Math.tan(j*Math.PI/720);
   let val=0;
   for(let p=0;p<xx.length;p++)val+=++bins[(yy[p]+50+slope*xx[p])|0];
   if(val>score){best=j;score=val}
   if(j===0)zero=val;
 }
 return score>zero*1.10?best*Math.PI/720:0;
}
function clarify(ctx,w,h){
 const frame=ctx.getImageData(0,0,w,h),a=frame.data;
 // Estimate local paper brightness in tiles. Interpolate the field to avoid seams.
 const block=72,cols=Math.ceil(w/block),rows=Math.ceil(h/block),white=new Float32Array(cols*rows);
 let color=0,dark=0,count=0;
 const hist=new Int32Array(256);
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
   hist.fill(0);let n=0;
   for(let j=y*block;j<Math.min(h,(y+1)*block);j+=4)
     for(let i=x*block;i<Math.min(w,(x+1)*block);i+=4){
       const k=(j*w+i)*4,r=a[k],g=a[k+1],b=a[k+2];
       if(a[k+3]<255)continue;
       hist[g]++;n++;
       if(Math.max(r,g,b)-Math.min(r,g,b)>36)color++;
       if(g<108)dark++;
     }
   count+=n;
   let high=255,c=0;while(high>0&&(c+=hist[high])<n*.14)high--;
   white[y*cols+x]=Math.max(164,high);
 }
 if(color>count*.25||dark>count*.42){
   ctx.save();ctx.resetTransform();ctx.globalCompositeOperation='destination-over';ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.restore();return;
 }
 const levels=new Float32Array(cols),luma=new Uint8Array(w*h);
 for(let i=0;i<luma.length;i++)luma[i]=a[4*i+1];
 for(let y=0;y<h;y++){
   const v=Math.max(0,y/block-.5),y0=Math.floor(v),y1=Math.min(rows-1,y0+1),f=v-y0;
   for(let x=0;x<cols;x++)levels[x]=white[y0*cols+x]*(1-f)+white[y1*cols+x]*f;
   for(let x=0;x<w;x++){
     const u=Math.max(0,x/block-.5),x0=u|0,l=levels[x0],bg=l+(levels[Math.min(cols-1,x0+1)]-l)*(u-x0);
     const p=y*w+x,k=4*p,g=luma[p],edge=x&&y&&x<w-1&&y<h-1?g-(luma[p-1]+luma[p+1]+luma[p-w]+luma[p+w])*.25:0;
     if(a[k+3]<255){a[k]=a[k+1]=a[k+2]=a[k+3]=255;continue}
     const delta=Math.max(0,bg-g);
     const tone=g*255/bg-delta*(.26-.16*Math.min(1,delta/170))+edge*.49;
     const saturation=Math.abs(a[k]-a[k+2])<30?.3:1;
     a[k]=tone+(a[k]-g)*saturation;a[k+1]=tone;a[k+2]=tone+(a[k+2]-g)*saturation;
   }
 }
 ctx.putImageData(frame,0,0);
}
// Discard only continuous empty gutters in the display bitmap. OCR and source data stay uncropped.
async function cropMargins(canvas,digital=false){
 const {width:w,height:h}=canvas;
 if(w<260||h<260||w>h*1.42)return canvas.transferToImageBitmap();
 const white=digital?246:217;
 const g=canvas.getContext('2d'),a=g.getImageData(0,0,w,h).data;
 let x0=w,x1=0,y0=h,y1=0,pixels=0;
 for(let y=0;y<h;y++)for(let x=0,k=y*w*4;x<w;x++,k+=4){
   if(a[k]>white&&a[k+1]>white&&a[k+2]>white)continue;
   if(x<x0)x0=x;if(x>x1)x1=x;
   if(y<y0)y0=y;if(y>y1)y1=y;pixels++;
 }
 if(pixels<.001*w*h||pixels>(digital?.82:.31)*w*h)return canvas.transferToImageBitmap();
 if(digital){
   if(x1-x0<w*.35||y1-y0<h*.35)return canvas.transferToImageBitmap();
   const cut=(margin,pad,max)=>Math.floor(Math.max(0,Math.min(margin-w*pad,max*.16)));
   const l=cut(x0,.030,w),r=cut(w-1-x1,.030,w),t=cut(y0,.036,h),b=cut(h-1-y1,.036,h);
   return l+r+t+b<8?canvas.transferToImageBitmap():createImageBitmap(canvas,l,t,w-l-r,h-t-b);
 }
 const trimX=Math.floor(Math.min(x0,w-1-x1,w*.17)-w*.037);
 const trimY=Math.floor(Math.min(y0,h-1-y1,h*.14)-h*.025);
 const l=Math.max(0,trimX),t=Math.max(0,trimY);
 return !l&&!t?canvas.transferToImageBitmap():createImageBitmap(canvas,l,t,w-l*2,h-t*2);
}
async function render({blob,bitmap,width,maxPixels,enhance,rotate,ocr}){
 const src=bitmap||await createImageBitmap(blob);
 try{
   const turn=(rotate||0)*Math.PI/180+(enhance?angle(src):0),c=Math.abs(Math.cos(turn)),s=Math.abs(Math.sin(turn));
   const w=c*src.width+s*src.height,h=c*src.height+s*src.width;
   const scale=Math.min(width/w,Math.sqrt(maxPixels/(w*h)),8190/Math.max(w,h),ocr?2:1.55);
   const dest=new OffscreenCanvas(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
   const ctx=dest.getContext('2d',{alpha:!!enhance,willReadFrequently:!!enhance});
   if(!enhance){ctx.fillStyle='white';ctx.fillRect(0,0,dest.width,dest.height)}
   ctx.translate(dest.width/2,dest.height/2);ctx.rotate(turn);ctx.scale(scale,scale);
   ctx.imageSmoothingQuality='high';ctx.drawImage(src,-src.width/2,-src.height/2);
   if(enhance)clarify(ctx,dest.width,dest.height);
   return dest;
 }finally{src.close()}
}
onmessage=async({data})=>{
 const {id}=data;
 try{
   if(data.trimOnly){
     const src=data.bitmap;
     try{
       const canvas=new OffscreenCanvas(src.width,src.height);
       canvas.getContext('2d',{alpha:false,willReadFrequently:true}).drawImage(src,0,0);
       const output=await cropMargins(canvas,true);postMessage({id,output},[output]);return;
     }finally{src.close()}
   }
   const canvas=await render(data);
   if(data.ocr){
     const {api,mod}=await(engine??=setup());
     const png=await canvas.convertToBlob({type:'image/png'});
     mod.FS.writeFile('/input',new Uint8Array(await png.arrayBuffer()));
     try{
       if(api.SetImageFile(1,0)===1)throw Error('Ошибка изображения');
       api.SetPageSegMode(3);api.Recognize(null);
       postMessage({id,output:{text:api.GetUTF8Text(),confidence:api.MeanTextConf()}});
     }finally{api.Clear();mod.FS.unlink('/input')}
   }else{
     const output=data.trim?await cropMargins(canvas):canvas.transferToImageBitmap();postMessage({id,output},[output]);
   }
 }catch(e){if(data.ocr)engine=null;postMessage({id,error:String(e?.message||e)})}
};
