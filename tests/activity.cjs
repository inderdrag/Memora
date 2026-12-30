const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('src/activity.js','utf8');
const {dailyUsage}=new Function(src.replace(/^import .*/gm,'').replaceAll('export ','').split('const duration=')[0]+'\nreturn {dailyUsage}')();
const start=new Date().setHours(0,0,0,0),now=start+120000;
const app={settings:{pomo:{start,end:now+1000}},activityLog:{
 a:{start:start-10500,end:start+18500,kind:'read'},
 b:{start:start+5500,end:start+85600,kind:'write'},
 c:{start:start+98600,end:start+206600,kind:'cards'}
}};
const d=dailyUsage(app,now);
assert.equal(d[5].sum,10500);assert.equal(d[6].sum,107000);
assert.deepEqual(d[6].by,{read:18500,write:67100,cards:21400});
assert.equal(d[6].pomo,120000);
console.log('OK: overlap, local midnight, ongoing timer');
