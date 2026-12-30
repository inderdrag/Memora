// Read-only corpus checks. Pass the library folder as the first argument when it isn't beside the project.
import {measurePage,pageFlow} from '../src/pdfFlow.js';
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const folder=process.argv[2]||'../Библиотека';
const line=(s,x,y,w=495,size=12)=>({str:s,width:w,height:size,transform:[size,0,0,size,x,840-y]});
const body=Array.from({length:36},(_,i)=>line('Вечером на берегу озера собрались рыбаки, разожгли огонь и сели вокруг костра.',50,104+i*16));
const sample=(n,first,end)=>measurePage({items:[line('Проза. «Озеро»',50,35,100,10),line(String(n),530,800,8,9),line(first,50,88),...body,line(end,50,680)]},[0,0,595,840],n);
const a=sample(1,'Начало.','Вдали темнела дере-'),b=sample(2,'вушка. Кто-','то пришёл. Из-'),c=sample(3,'за реки.','Конец главы.');
const x=pageFlow(a,null,b),y=pageFlow(b,a,c),z=pageFlow(c,b);
assert.ok(x.text.endsWith('деревушка.')&&!y.text.includes('вушка.'));
assert.ok(y.text.endsWith('Из-за')&&z.text.startsWith('реки.'));
const compound=(s1,s2)=>pageFlow(measurePage({items:[line(s1,50,100),line(s2,50,116)]},[0,0,595,840],1)).text;
assert.equal(compound('Кто-','то заглянул.'),'Кто-то заглянул.');
assert.equal(compound('По-','том пришли остальные.'),'Потом пришли остальные.');
assert.equal(compound('Сказ-','ка.'),'Сказка.');
assert.equal(compound('Из-','за реки.'),'Из-за реки.');
assert.ok(!x.text.includes('Озеро')&&!x.text.startsWith('1'));
const loose=pageFlow(measurePage({items:[line('Так тихо, что',50,104,220),line('я слышал шаги.',50,120,400),line('Новый абзац.',80,136),line('Дальше.',50,152)]},[0,0,595,840],1));
assert.equal(loose.blocks[0].text,'Так тихо, что я слышал шаги.');
assert.equal(loose.blocks[1].text,'Новый абзац. Дальше.');
const count={books:0,checked:0,automatic:0,blank:0,cuts:0,headers:0};
for(const name of fs.readdirSync(folder).filter(n=>n.endsWith('.pdf'))){
 const doc=await pdf.getDocument({data:new Uint8Array(fs.readFileSync(path.join(folder,name))),verbosity:0,isEvalSupported:false}).promise;
 const cache=new Map();
 async function page(n){
   if(n<1||n>doc.numPages)return;
   if(!cache.has(n)){
     const p=await doc.getPage(n);const data=await p.getTextContent();
     cache.set(n,measurePage(data,p.view,n));p.cleanup();
   }
   return cache.get(n);
 }
 count.books++;
 for(const n of new Set([1,Math.min(doc.numPages,7),Math.min(doc.numPages,8),Math.ceil(doc.numPages/2),Math.floor(doc.numPages*.8),doc.numPages])){
   const here=await page(n),result=pageFlow(here,await page(n-1),await page(n+1));
   count.checked++;if(result.dense)count.automatic++;
   if(!result.text)count.blank++;
   const raw=here.lines.map(l=>l.s).join(' ');
   if(raw.length>900&&result.text.length<raw.length*.79){count.cuts++;console.log('Check length',name,n,raw.length,result.text.length)}
   if(n>1&&/^[А-Я]\.\s*[А-Я]\.\s*[^»]{1,60}»\n\n\d{1,4}\n/u.test(result.text)){count.headers++;console.log('Header',name,n)}
   if(name.includes('Алые паруса')&&n===8){
     assert.ok(result.dense);assert.match(result.text,/^донеслось/);
     assert(!result.text.includes('Алые паруса'));assert.ok(result.text.includes('Меннерса'));
   }
   if(name.includes('Алые паруса')&&n===7)assert.ok(result.blocks.some(o=>o.kind==='foot'&&o.text.includes('словообразование')));
   if(name.includes('Двенадцать')&&n===8)assert(result.text.includes('снег.\nИдут'));
 }
 await doc.destroy();
}
console.log(count);
assert(count.books&&count.cuts===0&&count.headers===0);