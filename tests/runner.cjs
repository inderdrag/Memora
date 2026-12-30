const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
 try{
 const pg=await browser.newPage();
 pg.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
 await pg.goto(require('url').pathToFileURL(require('path').resolve('build/app/ui/index.html')).href);
 const failures=[];
 for(const [lang,source,lines,expect] of [
   ['py','import math,sys,random\nx=int(input("Число: "))\ny=int(input())\nprint(math.sqrt(x+y))',['12','13'],'5.0'],
   ['js','let a=Number(prompt("a = "));console.log(a+2)',['40'],'42'],
   ['ts','const x: number = 4; console.log(x ** 2)',[],'16'],
   ['sql',"CREATE TABLE t(x); INSERT INTO t VALUES (9),(10); SELECT SUM(x) AS s FROM t;",[],'19'],
   ['py','x = 0\nprint(2 / x)',[],'ZeroDivisionError'],
   ['py','from itertools import product\nprint(len(list(product("ABC",repeat=3))))',[],'27'],
   ['py','print("Привет! Проверяем очень длинные русские фразы в коде и эмодзи 🌊")',[],'Привет'],
   ['js','console.log(unknown)',[],'ReferenceError'],
   ['py','if True\n  print(1)',[],'SyntaxError'],
   ['sql','select * from abc',[],'no such table'],
   ['py','from geo import area\nfrom lib.test import value\nprint(area(value))',[],'81'],
   ['py','from math import sqrt\nfrom decimal import Decimal\nimport itertools,functools,statistics,collections,re,json,random,datetime,fractions\nprint(Decimal("1.45"))',[],'1.45'],
   ['js','import {value} from "./test.js"; console.log(value+1)',[],'42'],
   ['ts','import {square} from "./math.ts"; console.log(square(4))',[],'16'],
 ]){
 const result=await pg.evaluate(([lang,source,lines])=>new Promise(resolve=>{
   const w=new Worker('codeRunner.js');let s='';
   const finish=x=>{clearTimeout(timer);w.terminate();resolve(s+x)};
   const timer=setTimeout(()=>finish('TIMEOUT'),10000);
   w.onerror=e=>finish(e.message+' line '+e.lineno);
   w.onmessage=({data})=>{
     if(data.kind==='ask')w.postMessage({line:lines.shift()??null});
     else if(data.kind==='out')s+=data.text;
     else if(data.kind==='replace')s='';
     else finish(data.text)
   };
   const files=Object.fromEntries(Object.entries({'test.js':'export const value = 41','math.ts':'export const square=(n:number)=>n*n','geo.py':'def area(x): return x*x','lib/__init__.py':'','lib/test.py':'value=9'}).map(([k,v])=>[k,new TextEncoder().encode(v)]));
   w.postMessage({lang,source,files});
 }),[lang,source,lines]);
 console.log(lang,result.slice(0,200));if(!result.includes(expect))failures.push(expect)
 }
 assert.deepEqual(failures,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
