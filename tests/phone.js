(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const until=async(test,count=150)=>{for(let i=0;i<count;i++){if(test())return;await wait(100)}throw Error("Timeout · "+document.body.innerText.slice(0,200))};
  const get=go=>document.querySelector('[data-go="'+go+'"]');
  try{
    await until(()=>get('prefs'));get('prefs').click();get('sync').click();
    await until(()=>get('pair'));get('pair').click();
    await until(()=>document.querySelector('.syncQR svg'));
    const code=document.querySelector('#rawCode').value;
    if(!/^127\.0\.0\.1:46276:[0-9a-f]{64}:[a-zA-Z0-9_-]{43}$/.test(code))throw Error('Incorrect pairing code');
    const save=value=>window.chrome.webview.postMessage(JSON.stringify({id:900000,op:'save',changes:{'image:temporary-test-code':value}}));
    save(code);
    await until(()=>document.body.innerText.includes('Телефон подключён'),1800);save(null);
    await until(()=>document.body.innerText.includes('Последний обмен'),450);
    get('unpair').click();await until(()=>document.querySelector('dialog[open] [type=submit]'));
    document.querySelector('dialog[open] [type=submit]').click();
    await until(()=>document.body.innerText.includes('Подключить телефон'));
    window.testStatus='OK phone, QR, PC checkpoint, pairing and revocation';
  }catch(e){window.testStatus='FAIL '+e.message}
})();
