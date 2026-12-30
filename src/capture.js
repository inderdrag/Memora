import {phone,call,$,ic,notify,showError,esc} from './shared';
import {base64,imageBlob} from './worksheet';
import {b} from './lake';

export const clock=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(i=>String(i).padStart(2,'0')).join(':');
export const playing=()=>active?.lesson;
let active=null;
export async function writeBytes(lesson,file,blob,offset=0,progress=()=>{}){
  const step=1024*1024;
  for(let pos=0;pos<blob.size;pos+=step){
    const data=blob.slice(pos,pos+step);
    await call('lessonChunk',{lesson:lesson.id,file,offset:offset+pos,chunk:await base64(data)});
    progress(Math.round((pos+data.size)/blob.size*100));
  }
  return offset+blob.size;
}
export async function attachPhoto(lesson,blob){
  const next=(lesson.photos||0)+1;
  if(next>999)throw Error('Слишком много снимков');
  await writeBytes(lesson,'photo'+String(next).padStart(3,'0')+'.jpg',blob);
  (lesson.photoTimes??=[])[next-1]=lesson===active?.lesson?Math.round((Date.now()-active.started)/1000):null;
  lesson.photos=next;
}
export function preview(){
  const view=$('#monitor');
  if(active?.display&&view)view.srcObject=active.display;
}
export async function finishCapture(){
  if(!active)return;
  if(active.native){await call('captureStop');await active.completion;return}
  if(active.recorder.state!=='inactive')active.recorder.stop();
  await active.completion;
}
function release(s){
  for(const stream of [s.display,s.mic,s.stream])stream?.getTracks().forEach(t=>t.stop());
  s.ctx?.close().catch(()=>{});
}
export async function record(lesson,screen,mic,commit,done){
  if(active)throw Error('Сначала завершите текущую запись');
  const s={lesson},strip=$('#recording');
  try{
    if(phone){
      await call('captureStart',{lesson:lesson.id,screen,mic});
      s.native=true;lesson.file=screen?'source.mp4':'source.m4a';lesson.video=!!screen;
      lesson.sound=screen?(mic?'Экран и микрофон':'Только экран'):'Микрофон';
      s.started=Date.now();active=s;
      strip.innerHTML='<i></i><time>00:00:00</time><span>'+lesson.sound+'</span>'+b('stop',ic('Square')+'Завершить');
      strip.hidden=false;strip.querySelector('button').onclick=()=>finishCapture().catch(showError);
      s.completion=new Promise(resolve=>{
        const tick=async()=>{
          try{
            const info=await call('captureStatus');
            lesson.duration=Math.round((Date.now()-s.started)/1000);
            if(info.active){strip.querySelector('time').textContent=clock(lesson.duration);setTimeout(tick,700);return}
            strip.hidden=true;strip.replaceChildren();active=null;
            await done(info.error);
          }catch(e){showError(e)}
          resolve();
        };
        setTimeout(tick,500);
      });
      commit();return;
    }
    if(screen){
      if(!navigator.mediaDevices?.getDisplayMedia)throw Error('Обновите WebView2 или загрузите готовую запись');
      s.display=await navigator.mediaDevices.getDisplayMedia({
        video:{frameRate:{ideal:8,max:12},width:{ideal:1920,max:2560},height:{ideal:1080,max:1440}},
        audio:true,systemAudio:'include',selfBrowserSurface:'exclude'});
    }
    if(mic)s.mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
    const sound=[s.display,s.mic].filter(m=>m?.getAudioTracks().length);
    const tracks=s.display?.getVideoTracks()||[];
    if(sound.length){
      s.ctx=new AudioContext();
      const mix=s.ctx.createMediaStreamDestination();
      for(const m of sound){
        const gain=s.ctx.createGain();gain.gain.value=sound.length===1?1:.78;
        s.ctx.createMediaStreamSource(m).connect(gain).connect(mix);
      }
      await s.ctx.resume();tracks.push(...mix.stream.getAudioTracks());
    }
    if(!tracks.length)throw Error('Нужен микрофон или экран');
    s.stream=new MediaStream(tracks);
    const mime=(screen?['video/webm;codecs=vp8,opus','video/webm']:['audio/webm;codecs=opus','audio/webm']).find(m=>MediaRecorder.isTypeSupported(m));
    if(!mime)throw Error('WebView2 не поддерживает запись WebM');
    const rec=s.recorder=new MediaRecorder(s.stream,{mimeType:mime,videoBitsPerSecond:3000000,audioBitsPerSecond:128000});
    const status=screen?(s.display.getAudioTracks().length?'Экран со звуком':'Нет звука экрана')+(mic?' + микрофон':''):'Микрофон';
    lesson.noAudio=!!screen&&!s.display.getAudioTracks().length;
    lesson.sound=status;lesson.file='source.webm';lesson.video=!!screen;
    let tail=Promise.resolve(0),failure,timer;
    rec.ondataavailable=e=>{
      if(!e.data.size)return;
      tail=tail.then(n=>failure?n:writeBytes(lesson,lesson.file,e.data,n)).catch(err=>{
        failure=err;if(rec.state!=='inactive')rec.stop();return 0;
      });
    };
    rec.onerror=e=>{failure=e.error||Error('Запись прервана')};
    s.completion=new Promise(resolve=>{
      rec.onstop=async()=>{
        clearInterval(timer);strip.hidden=true;strip.replaceChildren();release(s);
        const size=await tail;
        lesson.duration=Math.round((Date.now()-s.started)/1000);
        active=null;
        try{await done(failure?.message||(!size?'Запись пустая':''))}catch(e){showError(e)}finally{resolve()}
      };
    });
    for(const stream of [s.display,s.mic])for(const track of stream?.getTracks()||[]){
      track.onended=()=>{if(rec.state!=='inactive')rec.stop()};
    }
    s.started=Date.now();rec.start(3000);active=s;
    strip.innerHTML='<i></i><time>00:00:00</time><span>'+esc(status)+'</span>'+b('stop',ic('Square')+'Завершить');
    strip.classList.toggle('warn',!!screen&&!s.display.getAudioTracks().length);
    strip.hidden=false;strip.querySelector('button').onclick=()=>finishCapture().catch(showError);
    timer=setInterval(()=>{strip.querySelector('time').textContent=clock((Date.now()-s.started)/1000)},1000);
    commit();preview();
  }catch(e){
    release(s);active=null;
    if(e.name==='NotAllowedError'||e.name==='AbortError')throw Error('Нет разрешения на запись или выбор отменён');
    throw e;
  }
}
export async function remember(){
  const v=$('#monitor'),s=active;
  if(!s?.display||!v?.videoWidth)return notify('Дождитесь кадра');
  const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
  c.getContext('2d').drawImage(v,0,0);
  await attachPhoto(s.lesson,await imageBlob(c,'image/jpeg'));
  notify('Кадр добавлен к материалам урока');
}
