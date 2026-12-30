const assert=require('node:assert/strict');
(async()=>{
const {quadraticTask}=await import('../src/algebra.js');
const run=(q,a='ошибка')=>quadraticTask({q,a});
const saved=run('Найдите координаты вершины параболы y = 3x² + 12x + 11.');
assert.equal(saved.answer,'$(-2;\\ -1)$');
assert.equal(run('Найдите координаты вершины параболы y = -x² + 6x - 5.').answer,'$(3;\\ 4)$');
assert.equal(run('Решите уравнение x^2 + 3x + 2 = 0.').answer,'$-2\\quad\\text{и}\\quad -1$');
assert.equal(run('Решите уравнение 2x^2 - 5x + 2 = 0.').answer,'$\\frac{1}{2}\\quad\\text{и}\\quad 2$');
assert.equal(run('Решите уравнение x² - 4x + 4 = 0.').answer,'$x=2$');
assert.equal(run('Решите уравнение x² + 4 = 0.').answer,'Нет действительных корней');
assert.equal(run('Найдите координаты вершины параболы y = x² - 3').answer,'$(0;\\ -3)$');
const manual={q:'Решите уравнение x² + 4 = 0.',a:'Мой разбор',manual:true};
assert.equal(quadraticTask(manual),manual);
for(const q of ['Решите уравнение 0x²+5x+6=0','Найдите корни x²+2x=5','Решите уравнение x²-4=0 при x>0','Найдите вершину параболы y = 2.3x²-7.','Решите уравнение x²+3=0 в комплексных числах'])assert.equal(run(q).a,'ошибка');
for(let a=-3;a<=3;a++)if(a)for(let b=-12;b<=12;b++)for(let c=-5;c<=5;c++){
  const eq=a+'x²'+(b>=0?'+':'')+b+'x'+(c>=0?'+':'')+c;
  for(const q of ['Найдите вершину параболы y = '+eq,'Решите уравнение '+eq+'=0.']){
    const t=run(q);assert.equal(new Set(t.choices).size,3);assert(t.choices.includes(t.answer));assert.equal(quadraticTask(t),t);
  }
}
console.log('PASS algebra, integer coefficients, signs, fractions, manual overrides and unsupported forms');
})().catch(e=>{console.error(e);process.exitCode=1})
