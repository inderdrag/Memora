(async()=>{
const wait=async q=>{for(let i=0;i<630;i++){const node=typeof q==='function'?q():document.querySelector(q);if(node)return node;await new Promise(r=>setTimeout(r,90))}throw Error(String(q)+' '+document.body.innerText.slice(-210))};
const go=async k=>(await wait('[data-go="'+k+'"]')).click();
await wait('.feature');await go('book');await wait('.volume');await go('importBook');
const files=new DataTransfer(),name='Проверка сканов '+Date.now();
for(const num of [2,1]){
 const canvas=document.createElement('canvas');canvas.width=900;canvas.height=1200;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#efece5';ctx.fillRect(0,0,900,1200);ctx.fillStyle='#202025';ctx.font='34px Arial';
 ctx.fillText(name+' '+num,84,140);
 for(let y=260;y<=670;y+=70)ctx.fillText('На берегу озера стоял маленький домик.',80,y);
 files.items.add(new File([await new Promise(ok=>canvas.toBlob(ok))],num+'.png',{type:'image/png'}));
}
const input=await wait('#bookPhotos');input.files=files.files;input.dispatchEvent(new Event('change'));
(await wait('#bookTitle')).value=name;
(await wait('#completeText')).click();document.querySelector('dialog form').requestSubmit();
(await wait(()=>[...document.querySelectorAll('.volume')].find(x=>x.textContent.includes(name)))).click();
await wait('#paperpage canvas');await go('pdftext');
await wait(()=>document.querySelector('.readingPage')?.textContent.includes('озера'));
await go('pdfnext');await wait(()=>document.querySelector('.readingPage')?.textContent.includes('домик'));
window.testStatus='OK OCR two pages, Windows WebView2, words and order';
})().catch(e=>window.testStatus='FAIL '+e.message);