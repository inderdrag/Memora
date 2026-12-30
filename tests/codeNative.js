(async()=>{
 const $=s=>document.querySelector(s),wait=async test=>{
   for(let i=0;i<350;i++){const node=typeof test==='string'?$(test):test();if(node)return node;await new Promise(r=>setTimeout(r,60))}
   throw Error('Missing '+test+' '+document.body.innerText.slice(-370));
 };
 const click=async selector=>(await wait(selector)).click(),go=a=>click('[data-go="'+a+'"]');
 await wait('.feature button');await go('add');await click('dialog [data-go=new]');
 (await wait('dialog input')).value='Проверка кода';$('dialog form').requestSubmit();
 await wait('#stage:not(.loading)');await go('code');await click('.sampleCode');
 const run=()=>click('.startCode'),answer=async s=>{const el=await wait('.stdin:not([hidden]) input');el.value=s;el.form.requestSubmit()};
 const done=async n=>{
   await wait(()=>$('.runState').textContent==='Готово'||$('.runState').textContent==='Ошибка');
   if(!$('.runState').classList.contains('ok')||!$('.log').textContent.includes(n))throw Error($('.log').textContent.slice(-220));
 };
 await run();await answer('3');await answer('4');await done('5');
 for(const [lang,n] of [['js','49'],['ts','144'],['sql','Марк']]){
   const sel=$('.langSelect select');sel.value=lang;sel.dispatchEvent(new Event('change'));
   await click('.sampleCode');await run();if(lang==='js')await answer('7');await done(n);
 }
 const sel=$('.langSelect select');sel.value='py';sel.dispatchEvent(new Event('change'));
 await click('.closeCode');await go('code');await wait('.cm-content');
 if(!$('.cm-content').textContent.includes('Гипотенуза'))throw Error('Missing source');
 await run();await answer('6');await answer('8');await done('10');
 window.testStatus='OK Code Python 3.12, input, JS, TS, SQL, Cyrillic, reopen';
})().catch(e=>window.testStatus='Failed '+e.message+' '+e.stack)
