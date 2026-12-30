(async()=>{
 const $=sel=>document.querySelector(sel);
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const wait=async q=>{for(let i=0;i<240;i++){const e=typeof q==='function'?q():$(q);if(e)return e;await sleep(60)}throw Error('Missing '+q)};
 const click=async go=>(await wait('[data-go="'+go+'"]')).click();
 await wait('.feature button');await click('book');await wait('.volume');
 const pick=()=>[...document.querySelectorAll('.volume')].find(v=>v.innerText.includes('Алые паруса'));
 (await wait(pick)).click();
 const n=await wait('#pagenumber[max]');
 n.value=8;n.dispatchEvent(new Event('change'));
 await wait(()=>$('.readingPage')?.textContent.includes('донеслось'));
 await document.fonts.ready;await sleep(550);
 const body=$('.printBody'),p=body.querySelector('p');
 if(!p.textContent.startsWith('донеслось')||getComputedStyle(p).hyphens!=='none'||body.textContent.includes('Алые паруса'))throw Error('Reader typography');
 const columns=$('.openVolume');
 if(columns&&columns.dataset.folio.startsWith('Разворот 1 из')){
   await click('pdfnext');await sleep(510);
   const v=body.parentElement.getBoundingClientRect();
   const visible=[...body.children].flatMap(e=>[...e.getClientRects()]).filter(r=>r.right>v.left+1&&r.left<v.right-1);
   if(!visible.length||visible.some(r=>r.left<v.left-1||r.right>v.right+1||r.left<v.left+v.width*.5&&r.right>v.left+v.width*.5))throw Error('Text outside columns');
 }
 await click('pdftext');await wait('.bookSheet canvas');await sleep(340);
 const container=$('#paperpage');
 if(container.classList.contains('fillWidth')){
   if(container.scrollWidth>container.clientWidth+1)throw Error('Horizontal spill by width');
   await click('pdffit');await wait(()=>!container.classList.contains('fillWidth')&&container.scrollHeight<=container.clientHeight+1);
 }
 if(container.scrollHeight>container.clientHeight+1||container.scrollWidth>container.clientWidth+1)throw Error('Original clipped '+[container.clientWidth,container.scrollWidth,container.clientHeight,container.scrollHeight,getComputedStyle(container).padding,container.firstElementChild?.outerHTML.slice(0,320)].join(' '));
 const sheet=$('.bookSheet canvas');
 if(sheet.offsetHeight<container.clientHeight*.8&&sheet.offsetWidth<container.clientWidth*.8)throw Error('Original too small');
 await click('pdftext');await wait('.readingPage');
 n.value=7;n.dispatchEvent(new Event('change'));
 await wait(()=>$('.footText')?.textContent.includes('словообразование'));
 await click('bothmode');await sleep(650);
 if($('#paperpage').scrollWidth>$('#paperpage').clientWidth+2)throw Error('Horizontal spill');
 window.testStatus='OK original PDF in WebView2, native reflow, hyphens, width, footnote, split, columns: '+!!columns;
})().catch(e=>window.testStatus='Failed '+e.message+' '+e.stack)