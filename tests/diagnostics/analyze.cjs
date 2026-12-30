const {execFileSync}=require('node:child_process'),{resolve}=require('node:path');
const assert=require('node:assert/strict');
const py=String.raw`
import os,sqlite3,pathlib,base64,json,sys
p=pathlib.Path(os.environ['LOCALAPPDATA'])/'Memora'/'Memora.db'
db=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
s=json.loads(db.execute("select v from records where k='meta:app'").fetchone()[0])
d=next(d for d in s["docs"] if d.get("exercises") and "p39g1i9" in d["exercises"])
if sys.argv[1]=='pdf':
 sys.stdout.buffer.write(b''.join(base64.b64decode(v) for v, in db.execute('select v from records where k like ? order by k',('volume:b:'+d['bookId']+':%',))))
else:
 sys.stdout.buffer.write(json.dumps(d['exercises']).encode())
`;
const read=k=>execFileSync('python',['-c',py,k],{maxBuffer:6e7});
(async()=>{
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const {identify}=await import(resolve('src/taskPages.js').replace(/^/,'file:///').replaceAll('\\','/'));
 const {measurePage}=await import(resolve('src/pdfFlow.js').replace(/^/,'file:///').replaceAll('\\','/'));
 const doc=await getDocument({data:new Uint8Array(read('pdf')),verbosity:0}).promise;
 const ts=JSON.parse(read('tasks'));
 const pages={},groups={};let count=0;
 for(let n=1;n<=doc.numPages;n++){
  const p=await doc.getPage(n);const m=pages[n]=measurePage(await p.getTextContent(),p.view,n);const rows=groups[n]=identify(m,n,true);
  count+=rows.length;
  if(rows.length)console.log(n,rows.length,rows.map(r=>r.number).join(','),rows.at(-1).text.slice(-50));
  if([39,40,153].includes(n))console.log('size',m.size,m.lines.filter((l,i)=>n===39||i<5||i>m.lines.length-4).map(l=>[l.x,l.y,l.size].map(Math.round).join('/')+' '+l.s.slice(0,20)).join('\n'));
 }
 console.log('total',count);
 await doc.destroy()
})().catch(err=>{console.error(err);process.exitCode=1})