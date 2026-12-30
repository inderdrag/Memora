// Each execution gets a fresh worker. Only data and streams cross the runtime boundary.
import {WASI,OpenFile,File,PreopenDirectory,Directory,ConsoleStdout,WASIProcExit} from '@bjorn3/browser_wasi_shim';
import variant from '@jitl/quickjs-wasmfile-release-asyncify';
import {newVariant,newQuickJSAsyncWASMModuleFromVariant} from 'quickjs-emscripten-core';
import {transform} from 'sucrase';
import initSqlJs from 'sql.js';
const send=(kind,text='')=>postMessage({kind,text});
const binary=async name=>{
 const response=await fetch('./'+name+'.wasm');
 if(!response.ok)throw Error('Не загружен модуль '+name);
 return response.arrayBuffer();
};
let resolveLine,limit=0,stopped=false,pending='',timer;
function flush(){clearTimeout(timer);timer=null;if(pending){send('out',pending);pending=''}}
function write(s){
 if(stopped)return;
 limit+=s.length;
 if(limit>64000){stopped=true;flush();send('error','Слишком много вывода. Проверьте цикл.');throw Error('Output limit')}
 pending+=s;
 if(pending.length>=2048)flush();else if(!timer)timer=setTimeout(flush,30);
}
function input(){
 flush();send('ask');return new Promise(resolve=>resolveLine=resolve);
}
function pythonFiles(files){
 const dirs=new Map([['',new Map()]]);
 for(const [path,data] of Object.entries(files)){
   const parts=path.split('/'),name=parts.pop();
   let dir=dirs.get(''),key='';
   for(const part of parts){
     key+='/'+part;
     if(!dirs.has(key)){
       const child=new Map();dirs.set(key,child);dir.set(part,new Directory(child));
     }
     dir=dirs.get(key);
   }
   dir.set(name,new File(data));
 }
 return new PreopenDirectory('/libs',dirs.get(''));
}
async function python(source,files){
 const module=await WebAssembly.compile(await binary('python'));
 const encoder=new TextEncoder();
 const asyncRead=!!(WebAssembly.Suspending&&WebAssembly.promising);
 const replay=[],retry={};
 for(;;){
   let i=0,buffer=new Uint8Array(),err='',eof=false;
   const dec=new TextDecoder(),errors=new TextDecoder();
   const stdin=new OpenFile(new File([]));
   stdin.fd_read=size=>{
     const data=buffer.subarray(0,size);
     buffer=buffer.subarray(data.length);
     return {ret:0,data};
   };
   const wasi=new WASI(['python','-B','-u','-c',source],['PYTHONPATH=/libs','PYTHONUTF8=1','PYTHONIOENCODING=utf-8'],[
     stdin,new ConsoleStdout(x=>write(dec.decode(x,{stream:true}))),
     new ConsoleStdout(x=>{err+=errors.decode(x,{stream:true});if(err.length>32000)throw Error('Слишком много ошибок')}),pythonFiles(files)
   ],{debug:false});
   // WASI sizes are UTF-8 bytes. JS string lengths undercount Cyrillic in -c.
   wasi.wasiImport.args_sizes_get=(argc,bytes)=>{
     const view=new DataView(wasi.inst.exports.memory.buffer);
     view.setUint32(argc,wasi.args.length,true);
     view.setUint32(bytes,wasi.args.reduce((sum,arg)=>sum+encoder.encode(arg).length+1,0),true);
     return 0;
   };
   const original=wasi.wasiImport.fd_read;
   function accept(line){
     if(line===null){eof=true;return}
     buffer=encoder.encode(line+'\n');
   }
   function fdRead(...args){
     if(args[0]===0&&!eof&&!buffer.length){
       if(asyncRead)return input().then(line=>{accept(line);return original(...args)});
       if(i>=replay.length)throw retry;
       const line=replay[i++];accept(line);if(line!==null)write(line+'\n');
     }
     return original(...args);
   }
   wasi.wasiImport.fd_read=asyncRead?new WebAssembly.Suspending(fdRead):fdRead;
   // No preopened host folders, sockets or browser bridge.
   const inst=await WebAssembly.instantiate(module,{wasi_snapshot_preview1:wasi.wasiImport});
   wasi.inst=inst;
   let status=0;
   try{
     if(asyncRead)await WebAssembly.promising(inst.exports._start)();
     else status=wasi.start(inst);
   }catch(e){
     if(e===retry){
       if(replay.length>=100)throw Error('Достигнут предел строк для старой версии браузера');
       replay.push(await input());send('replace');limit=0;continue;
     }
     if(e instanceof WASIProcExit)status=e.code;
     else throw Error(err||e.message);
   }
   if(status)throw Error(err||'Программа завершилась с кодом '+status);
   if(err)write(err);
   return;
 }
}
async function javascript(source,ts,files){
 if(ts)source=transform(source,{transforms:['typescript'],disableESTransforms:true}).code;
 const engine=await newQuickJSAsyncWASMModuleFromVariant(newVariant(variant,{wasmBinary:await binary('quickjs')}));
 const vm=engine.newContext();
 vm.runtime.setMemoryLimit(64*1024*1024);
 vm.runtime.setMaxStackSize(512*1024);
 vm.runtime.setModuleLoader(name=>{
   const file=name.replace(/^\.\//,'');
   const path=[file,file+'.js',file+'.ts',file+'/index.js',file+'/index.ts'].find(p=>Object.hasOwn(files,p));
   if(!path)throw Error('Модуль не добавлен: '+file);
   const text=new TextDecoder().decode(files[path]);
   return path.endsWith('.ts')?transform(text,{transforms:['typescript'],disableESTransforms:true}).code:text;
 });
 const bind=(name,fn)=>{vm.setProp(vm.global,name,fn);fn.dispose()};
 bind('__log',vm.newFunction('log',v=>write(vm.getString(v)+'\n')));
 bind('__ask',vm.newAsyncifiedFunction('prompt',async q=>{
   const prompt=vm.getString(q);if(prompt)write(prompt);
   const answer=await input();return answer===null?vm.null:vm.newString(answer);
 }));
 vm.unwrapResult(vm.evalCode("globalThis.print=(...args)=>__log(args.map(v=>typeof v==='object'? JSON.stringify(v):String(v)).join(' '));globalThis.console={log:print,warn:print,error:print,info:print};globalThis.prompt=globalThis.input=(q='')=>__ask(String(q));")).dispose();
 const result=await vm.evalCodeAsync(source,ts?'main.ts':'main.js',{type:/^\s*(import\s*[^.(]|export\s)/m.test(source)?'module':'global'});
 if(result.error){
   const ex=vm.dump(result.error);result.error.dispose();
   throw Error((ex?.name?ex.name+': '+ex.message:String(ex))+(ex?.stack?'\n'+ex.stack:''));
 }
 result.value.dispose();
 const jobs=vm.runtime.executePendingJobs();
 if(jobs.error)throw Error(String(vm.dump(jobs.error)));
}
async function sql(source){
 const SQL=await initSqlJs({wasmBinary:await binary('sqlite')});
 const db=new SQL.Database();
 for(const stmt of db.iterateStatements(source)){
   const names=stmt.getColumnNames();
   if(names.length)write(names.join('  │  ')+'\n');
   while(stmt.step())write(stmt.get().map(x=>x===null?'NULL':String(x)).join('  │  ')+'\n');
 }
 db.close();
}
let started=false;
onmessage=async({data})=>{
 if(started){
   if(resolveLine){const fn=resolveLine;resolveLine=null;fn(data.line)}
   return;
 }
 started=true;
 try{
   if(data.lang==='py')await python(data.source,data.files||{});
   else if(data.lang==='sql')await sql(data.source);
   else await javascript(data.source,data.lang==='ts',data.files||{});
   flush();send('done');
 }catch(e){if(!stopped){flush();send('error',String(e.message||e).slice(0,8000))}}
};
