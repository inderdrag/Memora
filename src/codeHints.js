import {snippetCompletion,autocompletion,acceptCompletion,completionStatus,startCompletion} from '@codemirror/autocomplete';
import {syntaxTree,HighlightStyle,syntaxHighlighting} from '@codemirror/language';
import {EditorView,showTooltip,keymap} from '@codemirror/view';
import {Prec,EditorState} from '@codemirror/state';
import {indentMore,indentLess} from '@codemirror/commands';
import {tags as t} from '@lezer/highlight';
import {linter} from '@codemirror/lint';

const signatures={
 print:['*values, sep=" ", end="\\n"','Выводит значения в консоль'],
 input:['prompt=""','Считывает строку из консоли'],
 range:['start, stop, step=1','Создаёт последовательность целых чисел до stop, не включая его'],
 len:['obj','Возвращает длину строки или коллекции'],
 int:['x, base=10','Преобразует значение в целое число'],
 float:['x','Преобразует значение в дробное число'],
 str:['object','Преобразует в строку'],
 round:['number, ndigits=0','Округляет число'],
 sum:['iterable, start=0','Сумма элементов'],
 map:['function, iterable','Применяет функцию к каждому элементу'],
 sorted:['iterable, key=None, reverse=False','Возвращает новый отсортированный список'],
 enumerate:['iterable, start=0','Перебирает индексы и значения'],
 zip:['*iterables','Объединяет последовательности в пары'],
 max:['*args','Наибольшее значение'],min:['*args','Наименьшее значение'],
 abs:['x','Модуль числа'],pow:['base, exp, mod=None','Возведение в степень'],
 append:['value','Добавляет элемент в конец списка'],split:['sep=None, maxsplit=-1','Делит строку на части'],
 join:['iterable','Объединяет строки через разделитель'],replace:['old, new','Заменяет часть строки'],
 sqrt:['x','Квадратный корень'],randint:['a, b','Случайное целое от a до b включительно'],
 log:['...values','Выводит значения в консоль'],prompt:['message','Считывает строку из консоли']
};
const members={
 math:'sqrt pi e sin cos tan floor ceil factorial gcd lcm log log2 log10 degrees radians pow fabs isqrt prod comb hypot',
 random:'randint random choice choices sample randrange shuffle uniform seed',
 itertools:'product permutations combinations combinations_with_replacement repeat chain groupby accumulate',
 collections:'Counter defaultdict deque namedtuple OrderedDict',
 functools:'cache lru_cache reduce partial',sys:'stdin stdout version setrecursionlimit',
 json:'loads dumps',statistics:'mean median mode stdev',re:'match search findall sub split compile',
 console:'log info warn error',Math:'PI E floor ceil abs round sqrt pow random max min sin cos trunc',
 Object:'keys values entries assign fromEntries',JSON:'parse stringify',Array:'isArray from of'
};
const templates={
 py:[['for','for ${i} in range(${10}):\n\t${pass}','Цикл по диапазону'],['def','def ${name}(${x}):\n\treturn ${x}','Функция'],['if','if ${condition}:\n\t${pass}','Условие'],['while','while ${condition}:\n\t${pass}','Цикл'],['read','${a}, ${b} = map(int, input().split())','Два целых числа'],['list','${numbers} = list(map(int, input().split()))','Список чисел']],
 js:[['for','for (let ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}','Цикл'],['log','console.log(${value});','Вывод'],['function','function ${name}(${x}) {\n\treturn ${x};\n}','Функция']],
 sql:[['SELECT','SELECT ${column} FROM ${table} WHERE ${condition};','Выборка']]
};
const unused=new Set(['pi','e','PI','E','stdin','stdout','version']);
const func=name=>{
 const spec=Object.hasOwn(signatures,name)?signatures[name]:null;
 if(unused.has(name))return {label:name,type:'constant'};
 return snippetCompletion(name+'(${})',{label:name,type:'function',detail:spec?'('+spec[0]+')':'()',info:spec?.[1],boost:25});
};
function suggestions(ctx,lang,modules){
 const word=ctx.matchBefore(/[\w$а-яА-ЯёЁ]*/);
 if(!word||!word.text&&!ctx.explicit&&ctx.state.sliceDoc(ctx.pos-1,ctx.pos)!=='.')return null;
 const leaf=syntaxTree(ctx.state).resolveInner(ctx.pos,-1);
 if(/String|Comment/.test(leaf.name))return null;
 const before=ctx.state.sliceDoc(Math.max(0,word.from-100),word.from);
 const from=/\bfrom\s+([\wа-яА-Я]+)\s+import\s+(?:\w+,\s*)*$/iu.exec(before)?.[1];
 const obj=from||/([\w$а-яА-Я]+)\.$/i.exec(before)?.[1];
 const py=lang==='py';
 const options=[];
 if(obj){
   const custom=modules(obj);
   if(custom.length)return {from:word.from,options:custom.map(([name,args])=>{
     const opt={label:name,type:'function',detail:'('+args+')',boost:65};
     return from?opt:snippetCompletion(name+'(${})',opt);
   })};
   let fields=Object.hasOwn(members,obj)?members[obj]:null;
   if(!fields&&py)fields='append extend insert remove pop index sort reverse count clear copy lower upper split strip join find replace startswith endswith isdigit items keys values get add discard';
   if(!fields)fields='length map filter reduce push pop forEach slice includes join split trim toString replace';
   options.push(...fields.split(' ').map(n=>from?{label:n,type:'function',boost:25}:n==='length'?{label:n,type:'property'}:func(n)));
 }else{
   if(py){
     const libs='math random itertools collections functools statistics decimal fractions datetime json sys re string bisect heapq'.split(' ').concat(modules());
     options.push(...libs.map(label=>({label,type:'namespace',detail:'модуль'})));
   }
   if(!/\b(import|from)\s+$/.test(before)){
     if(py)options.push(...'print input len int float str range round sum sorted map enumerate min max zip abs pow bool list dict tuple set filter open isinstance ord chr reversed type any all bin hex oct'.split(' ').map(func));
     else if(lang!=='sql')options.push(...['prompt','Number','String','parseInt','parseFloat','print'].map(func),...['console','Math','JSON'].map(label=>({label,type:'namespace'})));
     for(const [label,s,detail] of templates[lang]||templates.js)options.push(snippetCompletion(s,{label,detail,type:'snippet',boost:12}));
     const source=ctx.state.sliceDoc(0,Math.min(word.from,50000)),seen=new Set();
     for(const match of source.matchAll(/(?:\b(?:def|function)\s+([\w$а-яА-Я]+)\s*\(([^)]*)\)|(?:^|\s)([\w$а-яА-Я]+)\s*(?:=(?!=)|\bin\b))/gmu)){
       const label=match[1]||match[3];if(seen.has(label))continue;
       seen.add(label);options.push(match[1]?snippetCompletion(label+'(${})',{label,type:'function',detail:'('+match[2]+')',boost:35}):{label,type:'variable',boost:32});
     }
   }
 }
 return options.length?{from:word.from,options,validFor:/^[\w$а-яА-ЯёЁ]*$/}:null;
}
const highlight=HighlightStyle.define([
 {tag:[t.keyword,t.controlKeyword,t.modifier],color:'#c6a9ff'},
 {tag:[t.string,t.special(t.string)],color:'#95e0bd'},
 {tag:[t.number,t.bool,t.null],color:'#ffbd88'},
 {tag:[t.function(t.variableName),t.function(t.propertyName),t.standard(t.variableName)],color:'#83ceff'},
 {tag:t.className,color:'#ffdb93'},
 {tag:t.comment,color:'#8b9db9',fontStyle:'italic'},
 {tag:t.operator,color:'#91bbfc'},
 {tag:[t.punctuation,t.bracket],color:'#c8d6ed'}
]);
export function helpers(lang,modules,run){
 const source=ctx=>suggestions(ctx,lang,modules);
 return [
   syntaxHighlighting(highlight),
   EditorView.theme({'&':{color:'#e4ebfa',backgroundColor:'#152238'},'.cm-content':{caretColor:'#7ce1fa'},'&.cm-focused .cm-selectionBackground,.cm-selectionBackground':{backgroundColor:'#344f7a'},'.cm-cursor':{borderLeftColor:'#9edaff'}},{dark:true}),
   EditorState.languageData.of(()=>[{autocomplete:source}]),
   autocompletion({activateOnTyping:true,activateOnTypingDelay:90,interactionDelay:0,maxRenderedOptions:36,icons:true,defaultKeymap:true}),
   Prec.highest(keymap.of([{key:'Mod-Enter',run:()=>{run();return true}},{key:'Ctrl-Space',run:startCompletion},{key:'Tab',run:v=>acceptCompletion(v)||indentMore(v)},{key:'Shift-Tab',run:indentLess}])),
   EditorView.contentAttributes.of({spellcheck:'false',autocapitalize:'off',autocorrect:'off','aria-label':'Редактор кода'}),
   showTooltip.compute(['selection','doc'],state=>{
     const at=state.selection.main.head;
     const text=state.sliceDoc(Math.max(0,at-160),at);
     const m=/([a-zA-Z_]\w*)\([^()\n]*$/.exec(text);
     if(!m||!Object.hasOwn(signatures,m[1]))return null;
     const [args]=signatures[m[1]];
     return {pos:at-m[0].length,above:true,create(){const dom=document.createElement('span');dom.className='codeSignature';dom.textContent=m[1]+'('+args+')';return {dom}}};
   }),
   linter(view=>{
     const list=[];
     syntaxTree(view.state).iterate({enter(n){
       if(n.type.isError&&list.length<6)list.push({from:Math.max(0,n.from-(n.from===n.to?1:0)),to:n.to,severity:'error',message:'Проверьте синтаксис, скобки и отступы'});
     }});
     return list;
   },{delay:650}),
   EditorView.lineWrapping,
   EditorView.domEventHandlers({keydown(e,v){if(e.key==='Escape'&&completionStatus(v.state))e.stopPropagation()}})
 ];
}
