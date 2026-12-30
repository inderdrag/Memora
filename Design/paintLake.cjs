// Original landscape artwork. Render once offline, keeping the interactive layers separate.
const {chromium}=require('playwright-core'),fs=require('fs');
function paint(phase){
 const night=phase==='night',dusk=phase==='dusk',p=(a,b,c)=>night?c:dusk?b:a;
 let seed=3523;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),noise=()=>rand()*2-1;
 const canvas=document.createElement('canvas'),s=2,W=1200,H=400;
 canvas.width=W*s;canvas.height=H*s;
 const g=canvas.getContext('2d',{alpha:false,willReadFrequently:true});g.scale(s,s);
 function grad(x,y,X,Y,...colors){
  const m=g.createLinearGradient(x,y,X,Y);colors.forEach((v,i)=>m.addColorStop(i/(colors.length-1),v));return m
 }
 function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
 function poly(arr,col){g.fillStyle=col;g.beginPath();for(let i=0;i<arr.length;i+=2)g.lineTo(arr[i],arr[i+1]);g.closePath();g.fill()}
 function oval(x,y,w,h,c){g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill()}
 function glow(x,y,w,h,c){g.save();g.translate(x,y);g.scale(w,h);const m=g.createRadialGradient(0,0,0,0,0,1);m.addColorStop(0,c);m.addColorStop(1,c.slice(0,7)+'00');rect(-1,-1,2,2,m);g.restore()}
 function ridge(x,y,X,Y,f,depth=7){
   if(!depth)return [x,y];
   const xx=x+(X-x)*(.5+noise()*.135),yy=y+(Y-y)*(xx-x)/(X-x)+noise()*f;
   return [...ridge(x,y,xx,yy,f*.59,depth-1),...ridge(xx,yy,X,Y,f*.59,depth-1)]
 }
 function chain(pts,f=10){
   const a=[];for(let i=0;i<pts.length-2;i+=2)a.push(...ridge(...pts.slice(i,i+4),f));
   return a.concat(pts.slice(-2))
 }
 const sx=852,sy=110;
 rect(0,0,W,H,grad(0,0,0,240,...p(['#63b5ed','#a9dcfb','#fff4d9','#ffefd7'],['#7985d5','#f3acac','#ffcf98','#fff1ce'],['#122457','#213e82','#4675b2','#8ec7df'])));
 glow(sx,sy,235,195,p('#fff4ccee','#ffe49aeb','#c1efff73'));
 if(night){
   for(let i=0;i<259;i++){
    const x=rand()*1200,y=rand()*164,r=rand()**4*1.12+.27;
    if(Math.hypot(x-sx,y-sy)<51)continue;
    g.globalAlpha=.35+rand()*.65;
    oval(x,y,r,r,'#e5f7ff');if(r>1)glow(x,y,5,5,'#99edffe7')
   }g.globalAlpha=1
 }
 glow(sx,sy,105,98,p('#fffada','#ffebbb','#daefff97'));
 oval(sx,sy,42,42,p('#fffef3','#fff9de','#f0f8ff'));
 if(night)for(let i=0;i<24;i++){
   const a=rand()*6.284,r=Math.sqrt(rand())*32;
   oval(sx+r*Math.cos(a),sy+r*Math.sin(a),1+rand()*6,1+rand()*4,'#a5cbef32')
 }
 function cloud(x,y,w,h){
   for(let i=0;i<90;i++){
     const v=noise(),height=(1-v*v)*h;
     const dy=Math.sin(6*v+1)*height*.2+height*.55;
     oval(x+w*v,y-dy*.7+noise()*height*.3,rand()*w*.26+3,rand()*height*.32+.3,p('#fffcf72d','#ffdee73a','#6494e726'))
   }
 }
 cloud(588,48,107,22);cloud(1115,28,133,30);cloud(769,100,68,6);cloud(958,72,49,9);cloud(489,112,150,20);
 function mountain(x,y,left,right,base,shade,snow,blue){
   const edge=chain([x-left,base,x-left*.44,y+(base-y)*.57,x-left*.32,y+(base-y)*.49,x,y,x+right*.18,y+(base-y)*.26,x+right*.28,y+(base-y)*.31,x+right,base],7);
   const cut=edge.indexOf(x);
   poly(edge.concat([x+right,258,x-left,258]),shade);
   g.save();g.clip();
   const sunny=sx>x?1:-1,wy=base-y;
   const flank=[x,y,x+sunny*6,y+wy*.16,x-sunny*19,y+wy*.37,x-sunny*10,y+wy*.32,x-sunny*49,y+wy*.79,x-sunny*28,y+wy*.68,x-sunny*59,base,x+sunny*right*1.8,base,x+sunny*right*1.8,y-5];
   poly(flank,blue);
   for(let i=0;i<edge.length;i+=2){
    let xx=edge[i],yy=edge[i+1];const lit=(xx-x)*sunny>0;
    const dl=wy*rand()*(lit?.49:.31);
    if(yy>base||rand()>.42)continue;
    const a=rand()*18+2,tilt=(xx-x)*.24+noise()*25;
    poly([xx-a,yy-3,xx+tilt*.6,yy+dl*.65,xx+tilt*.7+a*.15,yy+dl*.5,xx+tilt,yy+dl,xx+a,yy-a],lit?'#fff5ed27':'#2a459c25');
   }
   for(let i=0;i<edge.length;i+=4){
     const xx=edge[i],yy=edge[i+1];
     if(yy>y+wy*.45)continue;
     const lit=(xx-x)*sunny>0;
     const snowLine=Math.max(0,1-(yy-y)/wy*2),depth=snowLine*wy*(rand()*.3+.06);
     const dx=(xx-x)*.11+noise()*14;
     poly([xx-9,yy-8,xx+dx-4,yy+depth*.7,xx+dx*1.33,yy+depth,xx+dx*.7+5,yy+depth*.48,xx+12,yy-8],lit?snow:p('#c8e1fe','#d7c3ec','#7294d5'))
   }
   g.restore();
 }
 function range(pts,f,col){
   const e=chain(pts,f);poly([...e,1230,258,-10,258],col);return e
 }
 range([-5,80,487,147,598,90,760,187,788,129,882,185,966,96,1180,147,1210,156],13,p('#a7c7ec','#c19bca','#3e65a7'));
 const granite=[p('#79afe4','#8d82be','#304f90'),p('#fffefa','#ffe7c0','#a4ccf3'),p('#aacdef','#e8a7ae','#456ebb')];
 mountain(555,72,210,197,213,...granite);
 mountain(675,46,213,167,210,...granite);
 mountain(749,115,111,136,208,...granite);
 mountain(1046,53,207,146,209,...granite);
 mountain(1155,99,187,248,213,...granite);
 rect(0,98,1200,149,grad(0,98,0,247,'#eeeaff00',p('#e1f4ffce','#ffd7bace','#729ce2b6')));
 range([-3,129,440,108,653,178,776,222,911,174,995,157,1209,127],8,p('#77a6d9','#8c81b7','#3a5d9f'));
 range([-4,119,370,111,609,163,804,226,969,224,1215,179],6,p('#5594cc','#6967a1','#27477e'));
 glow(829,225,370,68,p('#fce9d9a8','#ffd9b4ce','#84bceaa1'));
 function fir(x,y,h,col){
   const w=h*(.098+rand()*.12),v=h*noise()*.056;
   const at=a=>x+v*(1-a);
   const a=[x+v,y-h];
   for(let i=1;i<=13;i++){
     const z=i/15;
     a.push(at(z)+w*z*(.85+noise()*.35),y-h+z*h,at(z)+w*z*.29,y-h+(z-.025)*h)
   }
   for(let i=13;i>=1;i--){
     const z=i/15;
     a.push(at(z)-w*z*(.85+noise()*.35),y-h+z*h,at(z)-w*z*.25,y-h+(z-.03)*h)
   }
   poly(a,col);rect(x-w*.052,y-h*.33,w*.104,h*.34,col);
 }
 function woods(edge,c,sz){
   for(let i=0;i<edge.length-4;i+=2){
     const x=edge[i],y=edge[i+1];
     if(x<350||y>243)continue;
     for(let j=0;j<2;j++)fir(x+j*1.3,y+1,sz*(.12+rand()*.94),c);
   }
 }
 let c=p('#3075a9','#4f568f','#18366b');
 woods(range([-10,140,455,161,564,189,736,229,811,236,990,199,1120,139,1210,116],4,c),c,9);
 c=p('#135a81','#303e75','#102958');
 woods(range([-30,196,494,212,607,218,752,243,880,243,984,222,1158,169,1211,165],3,c),c,16);
 rect(0,240,1200,160,grad(0,240,0,400,...p(['#97dce5','#38b5d3','#147eab'],['#ffbb9c','#948bc4','#38649d'],['#678ed0','#29508f','#123059'])));
 const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;
 tmp.getContext('2d').drawImage(canvas,0,0);
 g.globalAlpha=night?.48:.31;
 for(let j=0;j<160*s;j++){
   const d=j/s;
   g.drawImage(tmp,0,Math.floor((239-d*.68)*s),W*s,1,noise()*(1+d*.08),240+d,W,1/s)
 }
 g.globalAlpha=1;
 glow(sx,247,143,205,p('#f8f6cdab','#ffe2abdf','#8ddbff97'));
 for(let i=0;i<3200;i++){
   const d=rand(),x=rand()*1200,y=241+d*160;
   g.globalAlpha=rand()*.32;
   oval(x,y,2+rand()*22*(d+.1),.18+d*rand()*.86,i%3?'#ddfaff':'#032e68');
 }
 for(let i=0;i<280;i++){
   const d=rand(),x=sx+noise()*(14+d*90)*rand(),y=241+d*160;
   g.globalAlpha=(1-d*.56)*rand();
   oval(x,y,1+rand()*(12+d*13),.18+d*rand()*1.75,p('#fffeee','#fff5c3','#d8faff'));
 }
 g.globalAlpha=1;
 const coast=p('#0a3857','#152957','#091b3e');
 poly([933,272,1011,253,1034,246,1210,157,1210,294,1005,276],coast);
 poly([936,272,1203,282,1202,359,1160,328,1120,303,1014,282],coast+'65');
 for(let i=0;i<140;i++){
   const x=951+rand()*260;const f=(x-950)/260;
   fir(x,267-f*21,(.12+rand()**1.5)*Math.pow(f,.7)*122,coast)
 }
 // Lit lakeside cabin, the dock and their broken water reflections.
 rect(998,259,92,3,coast);for(let i=0;i<7;i++)rect(998+i*14,261,1.8,11,coast);
 rect(1031,229,56,30,'#203653');poly([1028,229,1045,214,1062,229,1062,260,1028,260],'#65495a');
 poly([1023,231,1045,210,1080,210,1100,231,1062,231,1045,217,1030,231],night?'#b8d2fd':'#e1976e');
 rect(1073,202,5,12,coast);
 for(let i=0;i<5;i++){
   const x=1033+i*11;if(i===2)continue;
   rect(x,238,7,10,'#ffc471');rect(x+3,238,1,10,'#935f4b');
   if(night||dusk)glow(x+3,243,20,20,'#ffb05d74');
   for(let j=0;j<17;j++)oval(x+noise()*j*.82,273+j*2,rand()*5,.5,'#ffd57b85')
 }
 rect(1044,238,7,21,'#2c3041');
 for(let i=0;i<45;i++){
   const x=1086+rand()*129;fir(x,281-(x-1100)*.05,16+rand()*(x-1068)*.96,coast)
 }
 poly([1210,265,1210,424,922,420,1020,393,1076,370,1125,364,1164,308],coast);
 for(let i=0;i<24;i++){
   const x=1105+rand()*150;fir(x,397-(x-1120)*.32,(x-1090)*(.45+rand()*1.25),'#081c33')
 }
 for(let i=0;i<8;i++)oval(1115+noise()*55,373+i*4,rand()*46,.75,'#77c3e556');
 // Fine matte texture, baked once, no runtime filters.
 const im=g.getImageData(0,0,W*s,H*s);for(let j=0;j<im.data.length;j+=4){
   const n=noise()*4;for(let k=0;k<3;k++)im.data[j+k]+=n
 }g.putImageData(im,0,0);
 return canvas.toDataURL('image/webp',.94).split(',')[1]
}
(async()=>{const browser=await chromium.launch({channel:'chrome'});
 try{const pg=await browser.newPage();for(const id of ['day','dusk','night']){
 const uri=await pg.evaluate(paint,id);fs.writeFileSync('src/shore-'+id+'.webp',Buffer.from(uri,'base64'));
 console.log(id,uri.length)
 }}finally{await browser.close()}})()
