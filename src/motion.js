// Transitions never block routing or touch the ink surface.
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const tab='.panel nav button[aria-current],.phoneDock button.on';
const ease='cubic-bezier(.16,1,.3,1)';
let observer;
const motionAllowed=()=>!reduce.matches&&!document.hidden;
// Preserve the rail, its focus, and its scroll position between journal pages.
export function replaceView(app,phone,key,makeNav,content){
 const nav=app.firstElementChild,body=nav?.nextElementSibling;
 if(!nav?.matches(phone?'.phoneDock':'.panel')||!body?.matches('section.body')){
   app.innerHTML=makeNav()+'<section class="body">'+content+'</section>';
   return;
 }
 for(const button of nav.querySelectorAll('button[data-go]')){
   const current=button.dataset.go===key;
   button.classList.toggle(phone?'on':'selected',current);
   if(current)button.setAttribute('aria-current','page');
   else{
     button.removeAttribute('aria-current');
     button.classList.remove('tabArriving');
   }
 }
 body.outerHTML='<section class="body">'+content+'</section>';
}
export function beforeNavigation(app,target){
 observer?.disconnect();observer=null;
 if(!motionAllowed())return null;
 const old=app.classList.contains('journal')?app.dataset.route:'';
 const next=target.split(':')[0];
 if(old===next)return null;
 const active=app.querySelector(tab);
 return {old,rect:active?.getBoundingClientRect()};
}
export function arrive(app,from){
 const art=app.querySelector('.panorama');
 if(art&&'IntersectionObserver' in window){
   observer=new IntersectionObserver(([entry])=>{
     if(art.isConnected)art.classList.toggle('still',!entry.isIntersecting);
   });observer.observe(art);
 }
 if(!from||!motionAllowed())return;
 const active=app.querySelector(tab);
 if(from.rect?.width&&active){
   const rect=active.getBoundingClientRect(),dx=from.rect.left-rect.left,dy=from.rect.top-rect.top;
   if(rect.width&&(Math.abs(dy)+Math.abs(dx)>3)&&Math.abs(dy)<innerHeight){
     active.style.setProperty('--from-x',dx+'px');
     active.style.setProperty('--from-y',dy+'px');
     active.classList.add('tabArriving');
     active.onanimationend=e=>{
       if(e.animationName==='tabJourney'){
         active.classList.remove('tabArriving');
         active.onanimationend=null;
       }
     };
   }
 }
 const view=app.querySelector('.pageContent');
 if(view&&app.dataset.route!=='home'&&view.animate){
   const tide=view.querySelector('.timeStats path[stroke="#2464cf"]');
   if(tide&&tide.getTotalLength){
     const length=tide.getTotalLength();
     if(length)tide.animate([{strokeDasharray:length,strokeDashoffset:length},{strokeDasharray:length,strokeDashoffset:0}],{duration:680,easing:ease});
   }
   view.animate([{opacity:.55,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:185,easing:ease});
 }
}
