const {chromium}=require('playwright-core'),fs=require('fs');
module.exports=async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try {
   const page=await browser.newPage({viewport:{width:1024,height:1024}});
   const art=fs.readFileSync('native/Memora.svg','utf8');
   await page.setContent('<style>body{margin:0}svg{width:100%;display:block}</style>'+art);
   await page.screenshot({path:'Design/Memora-Icon.png',omitBackground:true});
   const sizes=[16,20,24,32,40,48,64,96,128,256],parts=[];
   const head=Buffer.alloc(6+16*sizes.length);
   head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4);
   let offset=head.length;
   for(const [i,size] of sizes.entries()){
     const src=art;
     const data=await page.evaluate(async({src,size})=>{
       const im=new Image();im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(src);
       await im.decode();
       const c=document.createElement('canvas');c.width=c.height=size*4;
       const ctx=c.getContext('2d');ctx.drawImage(im,0,0,c.width,c.height);
       const out=document.createElement('canvas');out.width=out.height=size;
       const o=out.getContext('2d');o.imageSmoothingQuality='high';o.drawImage(c,0,0,size,size);
       return out.toDataURL().split(',')[1];
     },{src,size});
     const png=Buffer.from(data,'base64'),pos=6+i*16;
     head[pos]=head[pos+1]=size%256;head[pos+4]=1;head[pos+6]=32;
     head.writeUInt32LE(png.length,pos+8);head.writeUInt32LE(offset,pos+12);
     parts.push(png);offset+=png.length;
     if(size===256)fs.writeFileSync('Design/Memora-256.png',png);
   }
   fs.writeFileSync('native/Memora.ico',Buffer.concat([head,...parts]));
 }finally{await browser.close()}
};
