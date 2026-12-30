const icons={
home:'M3 10 12 3l9 7v10H15v-7H9v7H3Z',
book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
note:'M6 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6ZM3 7h5M3 12h5M3 17h5M11 7h5',
cards:'M3 12l1 8 6-1M5 9V6h8M10 9l11 2-2 11-11-2Z M9 3h8',
plus:'M4 12h16M12 4v16',chev:'m9 6 6 6-6 6',arrow:'M4 12h16m-6-6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',
search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
gear:'M9 4l1-2h4l1 2 2 1 2 .1 2 3-1 2v4l1 2-2 3-2-.1-2 1-1 2h-4l-1-2-2-1-2 .1-2-3 1-2v-4L3 8l2-3 2 .1ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
cal:'M3 5h18v16H3ZM3 10h18M8 3v4M16 3v4',
pen:'m4 16 13-13 4 4L8 20l-5 1Zm10-10 4 4',
folder:'M3 6V4h7l2 3h9v13H3ZM3 10h18',
};
const originalIcon=k=>'<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
const logo='<img width="30" height="30" src="Memora.png" alt="">';
const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
let cachedArt='';
const observer=new ResizeObserver(events=>{
  for(const e of events){
    const {width,height}=e.contentRect,el=e.target.querySelector('ellipse.daylight');
    if(el&&width&&height)el.setAttribute('rx',Math.min(72,38*height/width*800/240).toFixed(1));
  }
});
export function frameLake(){
  observer.disconnect();
  const svg=document.querySelector('.feature>.art,.studyHero>.art,.quietLake>.art');
  if(svg)observer.observe(svg);
}
let seed=744;
const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
function lakeArt(){
if(cachedArt)return cachedArt;
seed=894;
const ridge=(c,heights,base,wobble,trees=false)=>{
let d='',f='';
for(let x=0;x<=800;x+=2){
let j=x/50|0,y=heights[j]+((heights[j+1]||heights[j])-heights[j])*(x%50)/50+wobble*(Math.sin(x*.12)+Math.sin(x*.23)*.5+rnd()*1.4);
d+='L'+x+' '+Math.round(y);
if(trees&&x>615){
  let h=4+Math.round((.12+rnd()*.88)*Math.pow((x-615)/185,1.5)*50);
  if(h<13)f+='M'+x+' '+Math.round(y+4)+'l1.5 -'+h+' 1.5 '+h+'Z';
  else{
    const tip=Math.round(y+5-h),w=h*.114;
    f+='M'+x+' '+tip;
    for(const r of [.47,.74,1])f+='L'+(x-w*r).toFixed(1)+' '+Math.round(tip+h*r)+'l'+(w*r*.56).toFixed(1)+' -2';
    for(const r of [1,.74,.47])f+='L'+(x+w*r).toFixed(1)+' '+Math.round(tip+h*r)+'l-'+(w*r*.55).toFixed(1)+' -2';
    f+='Z';
  }
}
}
return '<path fill="'+c+'" d="M0 '+base+d+'L800 '+base+'Z"/>'+(f?'<path fill="'+c+'" d="'+f+'"/>':'')};
return cachedArt=`<svg class="art" viewBox="0 0 800 240" preserveAspectRatio="none" aria-hidden="true">
<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#83c5fe"/><stop offset=".62" stop-color="#ffedc9"/><stop offset=".63" stop-color="#e4f6ff"/><stop offset="1" stop-color="#4a9cde"/></linearGradient><linearGradient id="mist"><stop stop-color="#e8f3ff"/><stop offset=".34" stop-color="#e8f3ff"/><stop offset=".71" stop-color="#e8f3ff" stop-opacity="0"/></linearGradient></defs>
<path fill="url(#sky)" d="M0 0H800V240H0Z"/><defs><radialGradient id="sunlight"><stop stop-color="#ffe4a5"/><stop offset="1" stop-color="#ffe5c0" stop-opacity="0"/></radialGradient>
<linearGradient id="pines" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#2e6699"/><stop offset="1" stop-color="#133f7b"/></linearGradient></defs>
<ellipse cx="588" cy="82" rx="137" ry="108" fill="url(#sunlight)"/>
<path fill="#fff" opacity=".28" d="M354 49Q391 47 412 41Q444 26 474 39Q481 38 495 43L536 49ZM633 33Q662 29 689 25Q714 9 756 27L800 32Z"/>
<ellipse class="daylight" cx="588" cy="68" rx="32" ry="38" fill="#fff9dd"/>
${ridge('#a4c7e6',[90,90,80,80,70,95,85,68,95,78,48,98,85,61,76,39,55],151,2.6)}
<path fill="#e6f2ff" opacity=".72" d="M446 81 500 48 534 83 514 73 507 76 496 60 481 76 479 70ZM709 71 750 39 800 55 771 54 762 58 748 47 736 62 735 55Z"/>
${ridge('#6d9ed6',[110,110,110,110,110,110,106,91,108,87,102,118,108,95,65,90,53],152,1.8)}
${ridge('#4b84bd',[110,110,110,100,120,110,110,95,125,100,120,129,138,116,104,88,75],154,1.2)}
${ridge('url(#pines)',[163,163,163,163,163,163,163,163,163,163,163,163,163,148,138,115,104],164,1.2,true)}
<path fill="#3474ac" opacity=".38" d="M545 165H800V211L737 187 662 179Z"/>
${seq(126,()=>'<path stroke="white" opacity="'+(.16+rnd()*.45)+'" d="M'+(300+rnd()*500)+' '+(166+rnd()*75)+'h'+(rnd()*50)+'"/>')}
<g transform="translate(550 144)"><path fill="#183756" d="M-21 46H20l-8 6h-24ZM0 0h1v47H0Z"/><path fill="#fffef4" d="M-2 3-21 43H-2ZM3 15V43H17Z"/><path opacity=".45" fill="#effaff" d="M-15 54H16L0 89Z"/></g>
<path stroke="#254972" fill="none" stroke-width="1.4" d="M422 51q5 0 8 4 3-6 10-7M445 35q4 0 7 3 2-4 7-5M461 51q3 0 5 3 3-4 6-4"/>
<path fill="url(#mist)" d="M0 0H800V240H0Z"/></svg>`}
const books=['Механика','Математика','Биология','Английский'];
const items=['Законы движения','Производная функции','Строение клетки','Английский язык'];
const cats=['Физика','Математика','Биология','Английский'];
const colors=['#2a579c','#cb5a34','#396a55','#80629c'];
const covers=[
seq(20,i=>'<ellipse cx="65" cy="99" rx="54" ry="20" transform="rotate('+i*8+' 65 99)" fill="none" stroke="#c5edfa" stroke-width=".55"/>'),
seq(13,i=>'<path d="M-5 '+(58+i*6)+' 64 '+(49+i*4)+' 113 '+(83+i*5)+'" fill="none" stroke="#ffdcae" stroke-width="2"/>'),
seq(13,i=>'<g transform="translate('+(22+i*4)+' '+(135-i*6)+') rotate(34)"><ellipse rx="5" ry="17" cx="-6" cy="-6" fill="#d7e3b5" transform="rotate(-42 -6 -6)"/><ellipse rx="5" ry="17" cx="10" cy="-4" fill="#aacc92" transform="rotate(42 10 -4)"/></g>'),
'<circle cx="53" cy="94" r="33" fill="#edc6ac"/><path d="M17 137V95Q53 36 89 95V137Z" fill="#4b315f"/>'+seq(10,i=>'<path stroke="#f7bfa7" stroke-width=".9" fill="none" d="M'+(19+i*3)+' 137V95Q53 '+(40+i*6)+' '+(87-i*3)+' 95V137"/>')
];
const cover=(i,mini)=>'<div class="'+(mini?'book':'cover')+'" style="color:white;background:'+colors[i]+'"><svg class="art" viewBox="0 0 100 136" preserveAspectRatio="none" aria-hidden="true">'+covers[i]+'</svg>'+(mini?'':'<div class="title" style="font-size:'+(i===1?12:15)+'cqw">'+books[i]+'</div><div class="subtitle">'+['ФИЗИКА  •  I','АНАЛИЗ','КЛЕТКА','ЯЗЫК  •  B1'][i]+'</div>')+'</div>';
const b=(act,html,cls='',label='')=>'<button type="button" data-go="'+act+'" class="'+cls+'" '+(label?'aria-label="'+label+'" title="'+label+'"':'')+'>'+html+'</button>';
export {icons,originalIcon,logo,seq,lakeArt,items,cats,colors,covers,cover,b};
