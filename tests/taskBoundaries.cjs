const assert=require('node:assert/strict');
const {identify,reconcileTasks,continuesHints}=require('../src/taskPages.js');
const page=(rows)=>({w:400,h:670,size:11,lines:rows.map((entry,i)=>{
 const [s,size=11]=typeof entry==='string'?[entry]:entry;
 return {s,size,y:80+12*i,x:36,right:350};
})});
const sample=page(['Задачи для закрепления','Уровень 1. Разминка',
 '1. Попросите число. Выведите его','в обратном порядке.',
 ['2. 100 рублей разделите пополам.',8],
 'Уровень 2. Подумайте','3. Сожмите строку: aaabcc превращается в a3b1c2.',
 'Подсказки','1. Введите число.','2. Поможет деление.']);
const items=identify(sample,39,true);
assert.deepEqual(items.map(i=>i.text),['Попросите число. Выведите его в обратном порядке.','100 рублей разделите пополам.','Сожмите строку: aaabcc превращается в a3b1c2.']);
assert(items[2].group.includes('Уровень 2'));
for(const [i,t] of items.entries()){
 const [x,y,w,h]=t.crop;
 assert(x>=0&&w>0&&x+w<=1&&y>=0&&h>0);
 const next=sample.lines[[4,5,7][i]];
 assert((y+h)*sample.h<next.y-next.size*.74);
}
const continuation=page(['3. Используйте счётчик.','4. Напечатайте результат.']);
assert(continuesHints(sample,continuation));assert(!continuesHints(sample,sample));
assert.deepEqual(identify({...continuation,continuedHints:true},40),[]);
assert.deepEqual(identify({text:'Подсказки\n1. Подсказка номер один.\n2. Подсказка номер два.'},40),[]);
const joint=identify(page(['Упражнения','1. Сложите 2.5 и 3. 2. Введите текст. Подсказки: 1. Ввод.']),1,true);
assert.deepEqual(joint.map(t=>t.text),['Сложите 2.5 и 3.','Введите текст.']);
assert(joint.every(t=>!t.crop));
const theory=page([['4. Ввод данных',13],'Сначала разберём ввод с клавиатуры.', ['5. Округление',13],'Функция round округляет число.']);
assert.deepEqual(identify(theory,15),[]);
const answer=page(['Задача 12','print(123)']);
answer.lines.push({s:'Ответы и решения',x:10,right:100,y:28,size:10});
assert(!identify(answer,11,true).length);
const legacy={...items[2],id:'p39g1i5',extraction:undefined,captured:true,text:items[2].text+' Подсказки 1. Ввод.',
 confirmed:{source:'print(123)',output:'123',slot:2},clipStore:'oldPhone'};
const manual={id:'manual1',number:'1',page:39,crop:[0,0,.7,.5],text:'Моё условие'};
const other={...items[0],text:'Другая задача на той же позиции',confirmed:{source:'print(1)'}};
const d={exercises:{manual1:manual,[legacy.id]:legacy,[other.id]:other}};
const before=structuredClone(d);
const fresh=identify(sample,39,true);
const {rows,changed}=reconcileTasks(d,fresh);
assert.deepEqual(changed,[legacy]);assert.equal(rows[2],legacy);
assert.notEqual(rows[0].id,other.id);
assert.deepEqual(other,before.exercises[other.id]);assert.deepEqual(manual,before.exercises.manual1);
assert.deepEqual(legacy.confirmed,before.exercises[legacy.id].confirmed);assert.equal(legacy.clipStore,'oldPhone');
assert(!legacy.captured);assert.equal(legacy.text,items[2].text);
assert(!reconcileTasks(d,identify(sample,39,true)).changed.length);
console.log('PASS task boundaries, wraps, small type, joined OCR, hint spill, appendix, migration, collisions, manual crops');