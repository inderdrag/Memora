const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('src/activity.js','utf8').replace(/^import .*/gm,'').replaceAll('export ','').split('const duration=')[0];
let now=Date.now(),idle=0,seq=0;const jobs=new Map(),events={};
const mock={window:{addEventListener:(k,cb)=>events[k]=cb},document:{hidden:false,addEventListener:()=>{}},
 app:{classList:{contains:()=>true},dataset:{layout:'both'}},modal:{addEventListener:()=>{},open:false},phone:false,call:async op=>{assert.equal(op,'editorPulse');return idle},
 Date:{now:()=>now},setTimeout:(fn,delay)=>{jobs.set(++seq,{fn,delay});return seq},clearTimeout:key=>jobs.delete(key)};
const api=new Function(...Object.keys(mock),src+';return {initActivity,activityView,stopActivity} ')(...Object.values(mock));
const state={settings:{}};api.initActivity(state,()=>{});
const sum=kind=>Object.values(state.activityLog).filter(a=>a.kind===kind).reduce((a,b)=>a+b.end-b.start,0);
const pulse=async(ms,age)=>{
 now+=ms;idle=age;const job=[...jobs.entries()].find(([id,j])=>j.delay===360||j.delay===2200);
 assert(job);jobs.delete(job[0]);await job[1].fn();
};
(async()=>{
 api.activityView('read');now+=27000;events.blur();assert.equal(sum('read'),27000);
 await pulse(360,360);await pulse(24000,0);await pulse(20000,20000);
 assert.equal(sum('code'),24360);
 await pulse(70000,-1);await pulse(2000,0);await pulse(16000,0);await pulse(1500,-1);
 assert.equal(sum('code'),40360);
 events.focus();now+=7000;events.blur();assert.equal(sum('read'),34000);
 events.focus();state.settings.editorTime=false;events.blur();
 assert(![...jobs.values()].some(j=>j.delay===360||j.delay===2200));
 console.log('PASS blur, return to book, editor work, idle time, unrelated apps and opt out');
})().catch(err=>{console.error(err);process.exitCode=1});
