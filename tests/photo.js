(async()=>{
 const $=s=>document.querySelector(s);
 const wait=async(s,ms=4000)=>{
   const until=Date.now()+ms;
   while(Date.now()<until){
     if($(s))return $(s);
     if($('#photoStatus.invalid'))throw Error($('#photoStatus').innerText);
     await new Promise(resolve=>setTimeout(resolve,100));
   }
   throw Error('Missing '+s+' '+document.body.innerText.slice(-260));
 };
 const click=async name=>(await wait('[data-go="'+name+'"]')).click();
 await click('cards');await click('photoCards');
 const c=document.createElement('canvas'); c.width=1090;c.height=400;
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
 ctx.font='bold 42px Arial';ctx.fillStyle='#235ace';ctx.fillText('НЕ с глаголами',52,66);
 ctx.font='35px Arial';ctx.fillStyle='#233954';
 ['Частица НЕ с глаголами пишется раздельно.','Например, не знаю, не читал.','Исключение составляют слова, которые без НЕ','не употребляются. Например, ненавидеть.'].forEach((s,i)=>ctx.fillText(s,52,142+59*i));
 const file=new File([await new Promise(r=>c.toBlob(r))],'rule.png',{type:'image/png'});
 const dt=new DataTransfer();dt.items.add(file);
 $('#modal').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
 await wait('.pairEdit',150000);
 const a=$('.pairEdit textarea:last-child'),answer=$('.pairEdit label:last-child textarea').value,source=$('#ocrText').value;
 if(!a.value.includes('глагол')||!source.includes('ненавидеть')||!answer.includes('раздельно')||!answer.includes('ненавидеть'))throw Error('OCR draft '+a.value+' '+answer+' / '+source);
 if(!$('.photoMaker select').selectedOptions[0].text.includes('Русский'))throw Error('Subject');
 const tag=' · '+Date.now();a.value+=tag;
 $('#modal form').requestSubmit();
 await click('allCards');await wait('#rows .line');
 if(!$('#rows').textContent.includes(tag))throw Error('Save');
 await new Promise(r=>setTimeout(r,400));
 await click('photoCards');
 ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
 ctx.font='bold 42px Arial';ctx.fillStyle='#235ace';ctx.fillText('Правописание приставок',52,66);
 ctx.font='35px Arial';ctx.fillStyle='#233954';
 ['Приставка ПРИ- обозначает приближение.','Например, приехать, прибежать.','Приставка ПРЕ- обозначает высшую степень качества.','Например, прекрасный, предобрый.'].forEach((s,i)=>ctx.fillText(s,52,142+59*i));
 const files=new DataTransfer();
 files.items.add(new File([await new Promise(r=>c.toBlob(r))],'rules.png',{type:'image/png'}));
 $('#cardFile').files=files.files;
 $('#cardFile').dispatchEvent(new Event('change'));
 await wait('.pairEdit',70000);
 const pairs=[...document.querySelectorAll('.pairEdit label:last-child textarea')].map(el=>el.value);
 if(pairs.length!==2||!pairs[0].includes('приближение')||!pairs[1].includes('предобрый'))throw Error('Rule split '+JSON.stringify(pairs)+' '+$('#ocrText').value);
 window.testStatus='OK photo OCR, Russian rule + exception, edit, save, two definitions, '+pairs.join(' / ');
})().catch(e=>window.testStatus=e.message+' '+e.stack);
