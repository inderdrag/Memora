import {b} from './lake';
import {ic,esc} from './shared';
import {shortDate} from './catalog';

// Static light and terrain are painted offline. Vector layers remain crisp on all displays.
export const lightAt=hour=>hour>=20||hour<6?'night':hour>=17||hour<8?'dusk':'day';
const artwork=`<defs>
 <linearGradient id="l-sail"><stop stop-color="#fff"/><stop offset=".68" stop-color="#fffae7"/><stop offset="1" stop-color="#b8d5ee"/></linearGradient>
 <linearGradient id="l-hull" x2="0" y2="1"><stop stop-color="#224a73"/><stop offset="1" stop-color="#102741"/></linearGradient>
 <path id="l-bird" d="M-14 -4Q-4 -5 0 0Q5 -7 14 -6Q3 -3 0 4Q-5 -2 -14 -4"/>
 <path id="l-flick" d="M-4 0 Q0 -.2 0 -5 Q.4 0 4 0 Q0 .4 0 5 Q-.4 .2 -4 0"/>
</defs>
<g class="skimmers" fill="#204975"><use href="#l-bird" x="733" y="52"/><use href="#l-bird" transform="translate(699 36) scale(.67)"/><use href="#l-bird" transform="translate(774 43) scale(.54)"/></g>
<g class="nightSparks" fill="white"><use href="#l-flick" x="707" y="38"/><use href="#l-flick" x="924" y="65"/><use href="#l-flick" x="1092" y="85"/></g>
<g fill="white">
 <g class="glints"><use href="#l-flick" x="846" y="273"/><use href="#l-flick" x="884" y="312"/><use href="#l-flick" x="847" y="367"/></g>
 <g class="glints alt"><use href="#l-flick" x="832" y="311"/><use href="#l-flick" x="878" y="353"/><use href="#l-flick" x="849" y="251"/></g>
</g>
<g stroke="#edfcff" stroke-width="1.45" stroke-linecap="round" fill="none">
 <path class="shimmer" d="M832 259h34m-67 27h52m-30 20h40m-42 45h28m20-29h41m-82 60h31m-88-9h19"/>
 <path class="shimmer alt" d="M861 273h30m-59 8h9m11 10h26m-68 25h37m-30 20h42m21 12h48m-77 29h42"/>
</g>
<g transform="translate(745 317)"><g class="traveller">
 <path fill="#10284d" opacity=".39" d="M-63 2H56L33 8H44L-2 10 32 13 -25 16 -3 21 -34 17 -16 13 -45 11 -27 8 -55 6Z"/>
 <path class="shimmer" opacity=".46" fill="#dbf9ff" d="M-48 17H20L-6 21H30L-30 25 -15 28 16 26 -20 36 -7 41 6 41 -4 43 -28 40 -9 36 -18 33 -39 31 -15 25 -44 22Z"/>
 <path stroke="#ecfaff" d="M-154 0Q-96 -5 -51 -3M-112 6H-33M-80 11H-45M15 5H63M-185 3H-142" fill="none"/>
 <g class="keel">
  <path d="M-8 -13V-114M-56 -17 -8 -104 49 -15" fill="none" stroke="#123b61" stroke-width="1.4"/>
  <path fill="url(#l-sail)" d="M-12 -103Q-19 -69 -63 -24L-12 -21Z"/>
  <path fill="#dae6f5" d="M-12 -103Q-19 -69 -63 -24Q-36 -60 -12 -103"/>
  <path fill="url(#l-sail)" d="M-4 -88Q2 -44 -3 -20L44 -19Q28 -57 -4 -88Z"/>
  <path d="M-6 -86Q17 -53 44 -19L33 -20Z" fill="#ffc585" opacity=".56"/>
  <path fill="#ff6548" d="M-9 -114Q-26 -115 -34 -110Q-23 -112 -9 -104"/>
  <path d="M-42 -9L-32 -19H-15L-6 -13H17L25 -9" fill="#e1edee"/>
  <path d="M-30 -17H-17L-12 -14H-34Z" fill="#234365"/>
  <path stroke="#e6f4f4" stroke-width="1.35" fill="none" d="M-55 -10V-15H-40M19 -12 47 -19V-13"/>
  <path d="M-63 -14Q1 -10 59 -16L39 -1Q10 1 -48 0Z" fill="url(#l-hull)"/>
  <path d="M-63 -14Q-3 -10 59 -16L54 -12Q-10 -6 -59 -10Z" fill="#f3f8fc"/>
  <path d="M-52 -4H43L39 -1H-48Z" fill="#d7754f"/>
 </g>
 <path d="M-81 0H-49 M-8 1H41L53 -3 64 0H75" stroke="#fff" stroke-width="1.5" fill="none"/>
</g></g>`;
export function vista(light){
 return '<div class="panorama" aria-hidden="true"><div class="shore"><img decoding="async" alt="" src="shore-'+light+'.webp"><svg viewBox="0 0 1200 400">'+artwork+'</svg></div></div>';
}
export function activityArt(slot){
 const deck='<g class="backLeaf"><rect x="13" y="11" width="38" height="48" rx="6" fill="#90beff" transform="rotate(-16 32 35)"/><rect x="17" y="12" width="38" height="48" rx="6" fill="#537fe8" transform="rotate(-4 36 36)"/></g><g class="frontLeaf" transform="rotate(10 42 39)"><rect x="22" y="15" rx="6" width="39" height="48" fill="#d2e7ff"/><rect x="23" y="14" width="38" height="46" rx="6" fill="#fdfefe"/><path d="M30 46H54M30 51H46" stroke="#598bdc" stroke-width="2.8" stroke-linecap="round"/><circle cx="42" cy="31" r="9" fill="#2561d5"/><path d="m38 31 3 3 6-7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>';
 const write='<g transform="rotate(-9 30 39)"><rect x="12" y="13" width="41" height="50" fill="#2a978e" rx="6"/><rect x="12" y="10" width="41" height="50" fill="#72cfbd" rx="6"/><path fill="#f8ffff" d="M19 11H47Q52 11 52 16V52Q52 57 47 57H19Z"/><path d="M25 22H44M25 29H41M25 36H36M25 43H33" stroke="#5aa8b2" stroke-width="2.5" stroke-linecap="round"/></g><g class="penNib"><path d="M37 54 39 44 61 19 68 25 46 50Z" fill="#ffae41"/><path d="m37 54 2-10 7 6Z" fill="#f9deaf"/><path d="m37 54 1-5 3 3Z" fill="#233d5b"/><path d="M61 19 64 16Q68 13 71 21L68 25Z" fill="#30536a"/><path d="M43 47 63 23" stroke="#ffedbd" stroke-width="2"/></g>';
 return '<svg class="studyArt" viewBox="0 0 76 72" aria-hidden="true">'+(slot==='cards'?deck:write)+'</svg>';
}

export function continueList(state,current,subName){
  const list=[...state.docs.filter(o=>o.example==null),...state.lessons.filter(o=>o.stage==='done')]
    .filter(o=>!o.trash&&o!==current).sort((a,b)=>(b.viewed||b.updated||b.created)-(a.viewed||a.updated||a.created)).slice(0,3);
  if(!list.length)return '';
  return '<section class="continueList"><h2>Недавние</h2>'+list.map(o=>{
    const route=o.pages?'doc:':'lesson:',symbol=o.bookId?'BookOpen':o.worksheet?'FilePenLine':o.pages?'NotebookPen':'NotebookText';
    const where=o.bookId?'Стр. '+o.at:o.pages?'Лист '+(o.active+1):'Конспект';
    return b(route+o.id,ic(symbol)+'<span>'+esc(o.topic||o.title)+'<small>'+esc(subName(o.sub))+' · '+where+'</small></span><time>'+shortDate(o.viewed||o.updated||o.created)+'</time>','quickReturn '+(o.bookId?'quickBook':o.pages?'quickPad':'quickNote'));
  }).join('')+'</section>';
}
