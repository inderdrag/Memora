// A presentation model only. Previous lessons keep their original data until edited.
function clean(text){
  const s=String(text||'').trim().replace(/^(?:на (?:этом )?уроке |сегодня )?(?:обсужда(?:ется|ются|ли)|рассматрива(?:ется|ются|ли|лось)|изуча(?:ется|ли)|разобрали|разбирали)\s+/i,'');
  return s.replace(/^[а-яё]/,c=>c.toUpperCase());
}
function distinct(values){
  const seen=new Set();
  return values.filter(s=>{
    const key=s.replace(/[\s$.,]+/g,'').toLowerCase();
    if(!key||seen.has(key))return false;
    seen.add(key);return true;
  });
}
const formatInt=x=>x<0?'('+x+')':String(x);
function quadraticExample(text){
  const input=text.replace(/[−–]/g,'-').replaceAll('$','');
  const match=input.match(/(?:^|[\s:,])a\s*=\s*(-?\d{1,5})\s*[,;]\s*b\s*=\s*(-?\d{1,5})\s*[,;]\s*c\s*=\s*(-?\d{1,5})(?!\d|[.,]\d)/i);
  if(!match)return null;
  const [a,b,c]=match.slice(1).map(Number);
  if(!a)return null;
  const D=b*b-4*a*c;
  const term=(v,key)=>!v?'':(v<0?' - ':' + ')+(Math.abs(v)===1&&key?'':Math.abs(v))+key;
  const eq=(a===1?'':a===-1?'-':a)+'x^2'+term(b,'x')+term(c,'')+' = 0';
  const val=x=>Number.isInteger(x)?x:String(x).replace('.',',');
  let answer='Действительных корней нет';
  if(D===0){
    const root=-b/(2*a);
    answer=Number.isInteger(root*1000)?'$x = '+val(root)+'$':'$x = \\frac{'+(-b)+'}{'+(2*a)+'}$';
  }
  if(D>0){
    const roots=[(-b-Math.sqrt(D))/(2*a),(-b+Math.sqrt(D))/(2*a)].sort((x,y)=>x-y);
    answer=roots.every(x=>Number.isInteger(x*1000))?'$x_1 = '+val(roots[0])+',\\quad x_2 = '+val(roots[1])+'$':'$x_{1,2} = \\frac{'+(-b)+' \\pm \\sqrt{'+D+'}}{'+(2*a)+'}$';
  }
  return {q:'Решить уравнение $'+eq+'$',steps:[
    '$a = '+a+',\\quad b = '+b+',\\quad c = '+c+'$',
    '$D = '+formatInt(b)+'^2 - 4 \\cdot '+formatInt(a)+' \\cdot '+formatInt(c)+' = '+D+(D<0?' < 0':D>0?' > 0':'')+'$'
  ],a:answer};
}
function oldExample(s){
  const line=s.replace(/^(?:пример|задача)\s*[:.]\s*/i,'');
  const parts=line.split(/(?:\s+Ответ\s*[:.]\s*|(?<=\.)\s+(?=(?:действительных )?корней нет))/i);
  const steps=parts[0].split(/(?<=\.)\s+(?=[A-ZА-ЯЁ])/);
  return {q:steps.shift(),steps,a:parts.slice(1).join(' ')};
}
export function outline(n){
  const text=[n.topic,n.summary,...(n.formulas||[]),...(n.steps||[]),...(n.relations||[]).map(r=>r.condition)].join('\n');
  const math=text.replace(/[\s$\{\}]/g,'').replaceAll('²','^2').replaceAll('−','-');
  const quad=!n.edited&&/(?:квадратн[а-яё]* уравнен|дискриминант)/i.test(n.topic)&&
    /D=b\^2-4ac/i.test(math)&&['D>0','D=0','D<0'].every(c=>math.includes(c))&&
    !/комплексн|неравенств|теорем[аы] Виета/i.test(text);
  const relations=(n.relations||[]).filter(r=>r.condition&&r.effect).map(r=>({...r}));
  const tasks=(n.problems||[]).filter(p=>p.q).map(p=>({...p,steps:p.steps||[]}));
  let steps=distinct(n.steps||[]),formulas=distinct(n.formulas||[]),lead=n.edited?n.summary:clean(n.summary);
  if(!n.edited){
    const examples=steps.filter(s=>/^(пример|задача)\s*[:.]/i.test(s));
    if(!tasks.length){
      for(const s of examples)tasks.push((quad&&quadraticExample(s))||oldExample(s));
      steps=steps.filter(s=>!examples.includes(s));
    }
    if(quad){
      if(!tasks.length){
        const example=quadraticExample(formulas.join(', '));
        if(example)tasks.push(example);
      }
      lead='Число действительных корней зависит от знака дискриминанта.';
      const extra=formulas.filter(f=>{
        const eq=f.replace(/[\s$\{\}]/g,'').replaceAll('²','^2').replaceAll('−','-');
        return !/^(?:ax\^2\+bx\+c=0|D=b\^2-4ac|x(?:_?1,?2?)?=.+(?:2a|D))/i.test(eq)&&
          !(tasks.length&&/^[abc]=-?\d+$/i.test(eq));
      });
      formulas=['ax^2+bx+c=0,\\quad a\\ne 0','D=b^2-4ac',...extra];
      steps=steps.filter(s=>!/(?:коэффициент|дискриминант|D\s*[=<>]|число корней|^.*корн.*формул)/i.test(s));
      const other=relations.filter(r=>!/(?:дискриминант|D\s*[<>=])/i.test(r.condition));
      relations.splice(0,relations.length,
        {condition:'$D>0$',effect:'Два корня',math:'x_{1,2}=\\dfrac{-b\\pm\\sqrt{D}}{2a}',roots:2},
        {condition:'$D=0$',effect:'Один корень',math:'x=-\\dfrac{b}{2a}',roots:1},
        {condition:'$D<0$',effect:'Действительных корней нет',roots:0},...other);
    }else{
      // Lift explicit if/then statements out of old prose, never infer a condition from a bare number.
      if(!relations.length){
        const parse=s=>{
          const m=s.match(/^если\s+(.{1,150}?),\s*(?:то\s+)?(.{1,190}?)\.?$/i);
          const p=m||s.match(/^(при [^,]{2,110}),\s*(.{3,190}?)\.?$/i)||
            s.match(/^(чем [^,]{2,110}),\s*(тем .{2,190}?)\.?$/i);
          if(!p)return false;
          relations.push({condition:clean(p[1]),effect:clean(p[2])});return true;
        };
        steps=steps.filter(s=>!parse(s));
        if(!relations.length&&lead)lead=lead.split(/(?<=[.!?])\s+/).filter(s=>!parse(s)).join(' ');
      }
      if(!relations.length&&formulas.length){
        // Only spell out dependencies when a short equation names its variables unambiguously.
        for(const f of formulas){
          const eq=f.replace(/[\s$]/g,'').replaceAll('\\cdot','*');
          const m=eq.match(/^([A-Za-z])=([A-Za-z\d+\-*/()^²³.]+)$/);
          if(!m||/[A-Za-z]{3}/.test(m[2]))continue;
          const vars=[...new Set(m[2].match(/[A-Za-z]/g)||[])];
          if(!vars.length||vars.includes(m[1])||vars.length>4)continue;
          if(/^(?:F=ma|F=m\*a|a=F\/m)$/.test(eq)&&/ньютон|ускорен/i.test(text)){
            relations.push({condition:'Постоянная масса',effect:'Ускорение прямо пропорционально равнодействующей сил.'},
              {condition:'Постоянная сила',effect:'Ускорение обратно пропорционально массе.'});
          }else if(vars.length>=2&&!/[A-Za-z]{2}/.test(m[2])){
            relations.push({condition:vars.map(v=>'$'+v+'$').join(' и '),effect:'Определяют $'+m[1]+'$'});
          }
        }
      }
      const fingerprint=s=>s.toLowerCase().replace(/[\s.,$№]/g,'');
      const covered=new Set([...relations.map(r=>r.condition+r.effect),...tasks.flatMap(t=>[t.q,t.a,...t.steps]),lead].filter(Boolean).map(fingerprint));
      steps=steps.filter(s=>!covered.has(fingerprint(s)));
      if(tasks.length)formulas=formulas.filter(f=>!tasks.some(t=>[t.q,...t.steps,t.a].filter(Boolean).some(s=>fingerprint(s)===fingerprint(f))));
    }
  }
  return {lead,relations,tasks,steps,formulas,quad:quad||n.mathLayout};
}
