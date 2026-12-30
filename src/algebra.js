// Only handle an explicit, unambiguous quadratic with small integer coefficients.
// Preserve free-form problems and manually edited answers.
function fraction(n,d){
  if(d<0){n=-n;d=-d}
  let a=Math.abs(n),b=d;
  while(b){[a,b]=[b,a%b]}
  return d===a?String(n/a):'\\frac{'+n/a+'}{'+d/a+'}';
}
const eq=s=>'$'+s+'$';
const pair=(x,y)=>eq('('+x+';\\ '+y+')');
const coef=s=>s==='-'?-1:s===''||s==='+'?1:Number(s);
export function quadraticTask(task){
  if(!task||task.manual||task.verified)return task;
  const q=task.q.trim().replaceAll('−','-').replaceAll('²','^2').replaceAll('^{2}','^2').replaceAll('$','').replaceAll('\\(','').replaceAll('\\)','').replaceAll('\\cdot','*');
  const vertex=q.match(/^(?:найдите|найти|определите) (?:координаты вершины|вершину) (?:параболы|графика функции|функции)\s*[:.]?\s*(?:y|f\s*\(x\))\s*=\s*(.+)$/i);
  const roots=q.match(/^(?:решите|решить) (?:квадратное )?уравнение\s*[:.]?\s*(.+?)\s*=\s*0[.?]?$/i);
  if(!vertex&&!roots)return task;
  const raw=(vertex||roots)[1].replace(/[.?]$/,'').replace(/\s/g,'');
  const exp=raw.match(/^([+-]?\d{0,4})\*?x\^2(?:([+-]\d{0,4})\*?x)?([+-]\d{1,4})?$/i);
  if(!exp)return task;
  const a=coef(exp[1]),b=exp[2]?coef(exp[2]):0,c=Number(exp[3]||0);
  if(!a)return task;
  const D=b*b-4*a*c;
  const base=raw.replaceAll('*','\\cdot ');
  let question,correct,how,wrong;
  if(vertex){
    const x=fraction(-b,2*a),y=fraction(-D,4*a);
    question='Найдите координаты вершины параболы '+eq('y='+base)+'.';
    correct=pair(x,y);
    how=eq('x_0=-\\frac{b}{2a}='+x)+', '+eq('y_0=f(x_0)='+y)+'.';
    wrong=[pair(x,fraction(-D+4*a,4*a)),pair(fraction(-b-2*a,2*a),y)];
  }else{
    question='Решите уравнение '+eq(base+'=0')+'.';
    how=eq('D=b^2-4ac='+D)+'. ';
    if(D<0){
      correct='Нет действительных корней';
      how+='Дискриминант отрицательный, поэтому действительных корней нет.';
      wrong=[eq('x='+fraction(-b,2*a)),eq('x='+fraction(-b+1,2*a))];
    }else if(D===0){
      correct=eq('x='+fraction(-b,2*a));
      how+=eq('x=-\\frac{b}{2a}='+fraction(-b,2*a))+'.';
      wrong=['Нет действительных корней',eq('x='+fraction(-b+2*a,2*a))];
    }else{
      const r=Math.sqrt(D);
      if(Number.isInteger(r)){
        const u=fraction(-b-r,2*a),v=fraction(-b+r,2*a);
        correct=eq(u+'\\quad\\text{и}\\quad '+v);
        how+=eq('x_{1,2}=\\frac{-b\\pm\\sqrt D}{2a}')+'. Корни '+eq(u)+' и '+eq(v)+'.';
        wrong=['Нет действительных корней',eq('x='+fraction(-b,2*a))];
      }else{
        correct=eq('x_{1,2}=\\frac{'+(-b)+'\\pm\\sqrt{'+D+'}}{'+(2*a)+'}');
        how+=correct+'.';wrong=['Нет действительных корней',eq('x='+fraction(-b,2*a))];
      }
    }
  }
  const choices=wrong.slice();choices.splice(Math.abs(a+2*b+3*c)%3,0,correct);
  return {...task,q:question,a:how,answer:correct,choices,verified:'quadratic'};
}
export function verifyExercises(note){
  for(const n of note?.sections||[])if(n.practice)n.practice=n.practice.map(quadraticTask);
}
