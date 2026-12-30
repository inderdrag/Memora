// Compare page structure at a fixed scale. Only the original file hash can exclude a photo.
let originals=new Map(),seen=new Map(),pages=[];
const hash=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function inspect({blob,bitmap,num}){
 const digest=blob?await hash(await blob.arrayBuffer()):null;
 if(digest&&originals.has(digest))return {digest,dup:originals.get(digest),skip:true};
 let src=bitmap;
 if(!src)try{src=await createImageBitmap(blob)}catch{return {bad:true,skip:true}}
 try{
  const w=384,h=512,canvas=new OffscreenCanvas(w,h),g=canvas.getContext('2d',{willReadFrequently:true});
  g.fillStyle='white';g.fillRect(0,0,w,h);g.imageSmoothingQuality='high';g.drawImage(src,0,0,w,h);
  const a=g.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h),cells=new Uint16Array(32*32);
  for(let i=0;i<gray.length;i++)gray[i]=(a[4*i]+2*a[4*i+1]+a[4*i+2])>>2;
  let ink=0,dist=0;
  const sides=[new Set(),new Set(),new Set(),new Set()];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,b=gray[i],edge=Math.max(gray[y*w+Math.min(w-1,x+3)],gray[y*w+Math.max(0,x-3)],gray[Math.min(h-1,y+3)*w+x],gray[Math.max(0,y-3)*w+x])-b;
    if(edge<34)continue;
    ink++;dist+=edge;cells[(y>>4)*32+Math.floor(x/12)]++;
    if(x<2)sides[0].add(y>>2);
    if(x>=w-2)sides[1].add(y>>2);
    if(y<2)sides[2].add(x>>2);
    if(y>=h-2)sides[3].add(x>>2);
  }
  const warnings=[],ratio=src.width/src.height;
  const empty=ink<90;
  if(empty)warnings.push('Почти пустая страница или слишком бледная печать');
  else{
   if(digest)originals.set(digest,num);
   if(ink<w*h*.29){
     const edges=['слева','справа','сверху','снизу'].filter((_,j)=>sides[j].size>=4&&sides[j].size<85);
     if(edges.length)warnings.push('Возможен срез текста '+edges.join(', '));
     if(dist/ink<49)warnings.push('Низкий контраст текста');
   }
   if(blob&&Math.min(src.width,src.height)<420)warnings.push('Мелкое изображение · '+src.width+' × '+src.height);
   const id=await hash(gray);
   let match=seen.get(id);
   if(!match){
     // Compare a compact ink density vector. Stop once a candidate cannot qualify.
     let best=.18;
     for(const other of pages){
       if(Math.abs(other.ratio-ratio)>.026||Math.abs(other.ink-ink)>ink*.16)continue;
       let diff=0,limit=best*ink;
       for(let j=0;j<cells.length&&diff<limit;j++)diff+=Math.abs(cells[j]-other.cells[j]);
       if(diff<limit){best=diff/ink;match=other.num}
     }
     seen.set(id,num);pages.push({num,ink,cells,ratio});
   }
   if(match)warnings.unshift('Похожа на страницу '+match+' · проверьте различия');
  }
  let preview;
  if(warnings.length){
    const small=new OffscreenCanvas(102,136);small.getContext('2d').drawImage(canvas,0,0,102,136);
    preview=await small.convertToBlob({type:'image/jpeg',quality:.75});
  }
  return {digest,preview,reason:warnings.join('. ')};
 }finally{src.close()}
}
onmessage=async({data})=>{
 try{postMessage(await inspect(data))}
 catch{postMessage({reason:'Не удалось проверить качество страницы'})}
};
