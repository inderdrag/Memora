import {phone,modal,call,esc,ic,dialog} from './shared';
import {b} from './lake';
import {imageBlob,base64} from './worksheet';

const key=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
const waitText=phone?'Выберите фотографию':'Выберите фото или перетащите его сюда';
async function readPhoto(file){
  if(file.size>32*1024*1024)throw Error('Выберите изображение до 32 МБ.');
  const img=await createImageBitmap(file).catch(()=>{throw Error('Не удалось открыть фото. Попробуйте JPG, PNG или WebP.')});
  try{
    const c=document.createElement('canvas'),k=Math.min(1,2000/Math.max(img.width,img.height));
    c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));
    const ctx=c.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,c.width,c.height);
    return await base64(await imageBlob(c,'image/jpeg'));
  }finally{img.close()}
}
export function photoCards({select,existing,commit,initialPhoto}){
  dialog('Карточки по фото',`<div class="photoMaker">
    ${select}
    <input id="cardFile" type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/bmp" hidden>
    <div class="photoSplit">
      <div class="photoInput">
        <button id="pickShot" type="button">${ic('ImagePlus')}<strong>${waitText}</strong><span>${phone?'Фото страницы или рукописных заметок':'Можно вставить из буфера · Ctrl + V'}</span></button>
        <button type="button" id="previewShot" hidden aria-label="Увеличить снимок"><img alt="Фото с правилом"></button>
        <div class="shotActions" hidden>${b('changeShot',ic('ImagePlus')+'Другое фото')}</div>
        <label id="ocrLabel" hidden>Текст с фото<textarea id="ocrText" rows="6" maxlength="7000"></textarea></label>
        ${b('again',ic('RotateCcw')+'Составить заново','remake')}
      </div>
      <div class="draftSide"><div id="photoStatus" role="status" aria-live="polite"></div><div id="drafts"></div></div>
    </div></div>`,()=>{
    if(busy||!host.isConnected)return false;
    const subject=+get('select').value,pairs=[];
    const known=new Set(existing().filter(c=>!c.trash&&c.sub===subject).map(c=>key(c.q)+'\n'+key(c.a)));
    for(const row of drafts.children){
      if(!row.querySelector('input').checked)continue;
      const [q,a]=[...row.querySelectorAll('textarea')].map(el=>el.value.trim());
      if(!q||!a){
        const target=row.querySelectorAll('textarea')[q?1:0];
        target.setCustomValidity('Заполните вопрос и ответ или снимите отметку.');target.reportValidity();target.setCustomValidity('');
        return false;
      }
      const k=key(q)+'\n'+key(a);if(known.has(k))continue;
      known.add(k);pairs.push({q,a});
    }
    if(!pairs.length){status('Такие карточки уже есть в этом предмете.',true);return false}
    commit(pairs,subject);
  },'Добавить');
  const host=modal.querySelector('.photoMaker'),get=s=>host.querySelector(s);
  const file=get('#cardFile'),pick=get('#pickShot'),preview=get('#previewShot'),drafts=get('#drafts'),source=get('#ocrText'),again=get('.remake');
  const submit=modal.querySelector('[type=submit]'),live=()=>modal.open&&host.isConnected;
  let busy=false,image='',original='';
  function status(text,error=false){
    get('#photoStatus').textContent=text;get('#photoStatus').classList.toggle('invalid',error);
  }
  function sync(){
    const count=drafts.querySelectorAll('input:checked').length;
    submit.textContent=count?'Добавить · '+count:'Добавить';submit.disabled=busy||!count;
    again.hidden=!image||busy||(!source.value.trim()&&drafts.children.length>0);
    get('select').disabled=busy;pick.disabled=busy;drafts.inert=busy;get('.shotActions').hidden=!image||busy;source.readOnly=busy;
    host.classList.toggle('busy',busy);host.classList.toggle('hasPhoto',!!image);
    host.classList.toggle('hasDraft',!!drafts.children.length);
  }
  function field(q,a,i){
    return `<fieldset class="pairEdit"><label class="checkDraft"><input type="checkbox" checked>Карточка ${i+1}</label>
      <label>Вопрос<textarea rows="2" maxlength="600">${esc(q)}</textarea></label>
      <label>Ответ<textarea rows="3" maxlength="3000">${esc(a)}</textarea></label></fieldset>`;
  }
  async function make(blob){
    if(busy||!live())return;
    busy=true;sync();status(blob?'Читаю текст на фото…':'Составляю карточки…');
    const slow=setTimeout(()=>{if(live()&&busy)status('Идёт локальный разбор. Большой снимок или очередь уроков могут занять несколько минут.')},14000);
    try{
      if(blob){
        image=await readPhoto(blob);if(!live())return;
        source.value=original='';get('#ocrLabel').hidden=true;
        preview.firstElementChild.src='data:image/jpeg;base64,'+image;
        pick.hidden=true;preview.hidden=false;host.classList.remove('zoom');drafts.replaceChildren();sync();
      }
      const text=source.value.trim();
      const config=JSON.stringify({subject:get('select').selectedOptions[0].text,text,image:text?'':image});
      const data=JSON.parse(await call('photoCards',{config}));if(!live())return;
      if(data.error)throw Error(data.error);
      source.value=original=data.text;get('#ocrLabel').hidden=false;
      if(blob&&get('select').value==='-1'&&/(?:глагол|существительн|прилагательн|правописани|пиш[уе]тся|орфограмм|причасти|деепричасти|запятая|приставк)/i.test(original)){
        const ru=[...get('select').options].find(o=>/^русский( язык)?$/i.test(o.text.trim()));
        if(ru)get('select').value=ru.value;
      }
      drafts.innerHTML=data.cards.map(({q,a},i)=>field(q,a,i)).join('');
      if(!drafts.children.length){
        status('Не нашлось ясного правила. Уточните текст или впишите вопрос и ответ.');
        drafts.innerHTML=field('','',0);
      }else status('');
      host.scrollTop=0;
    }catch(e){if(live())status(e.message,true)}
    finally{clearTimeout(slow);busy=false;if(live())sync()}
  }
  pick.onclick=get('[data-go=changeShot]').onclick=()=>{if(!busy)file.click()};
  preview.onclick=()=>host.classList.toggle('zoom');
  again.onclick=()=>make(null);
  file.onchange=()=>{const f=file.files[0];file.value='';if(f)make(f)};
  drafts.oninput=()=>{status('');sync()};
  source.oninput=()=>{status(source.value.trim()===original?'':'Чтобы обновить карточки по тексту, нажмите «Составить заново».');sync()};
  host.ondragover=e=>{e.preventDefault();if(!busy)host.classList.add('drag')};
  host.ondragleave=e=>{if(!host.contains(e.relatedTarget))host.classList.remove('drag')};
  host.ondrop=e=>{
    e.preventDefault();host.classList.remove('drag');
    const f=e.dataTransfer.files[0];if(f)make(f);
  };
  const paste=async e=>{
    if(!live()||busy)return;
    const f=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));
    if(f){e.preventDefault();make(f);return}
    if(e.target.matches('textarea')||e.clipboardData.getData('text/plain'))return;
    try{
      const list=await call('clipboard');
      if(!list?.length){if(live())status('Скопируйте снимок или выберите файл.');return}
      make(new Blob([Uint8Array.from(atob(list[0]),c=>c.charCodeAt(0))]));
    }catch(e){if(live())status(e.message,true)}
  };
  modal.addEventListener('paste',paste);
  function cleanup(){
    if(live())return;
    modal.removeEventListener('paste',paste);
    modal.removeEventListener('close',cleanup);
  }
  modal.addEventListener('close',cleanup);
  status(phone?'Фото распознаёт Memora на подключённом ПК. Перед добавлением можно проверить карточки.':'Распознавание на этом компьютере. Перед добавлением можно проверить и изменить карточки.');
  sync();pick.focus();if(initialPhoto)make(initialPhoto);
}
