"""Keep original code and explicit task numbers even if the summarizer omits them."""
import ast
import re

def original_code(text):
    blocks=re.findall(r'~~~([^\n]*)\n(.*?)~~~',text.replace(chr(96)*3,'~~~'),re.S)
    candidates=[]
    for lang,code in blocks:
        if lang.strip().lower() in ('py','python','python3','cpp','c++','c#','java','pascal','sql','js','javascript'):
            candidates.append((code.strip('\n'),lang.strip()))
    # Recover a contiguous Python listing without its heading or an explanation.
    lines=text.splitlines()
    start=re.compile(r'^\s*(?:from |import |def |class |for |while |if |print\s*\(|[a-zA-Z_]\w*\s*=(?!=))')
    for i,line in enumerate(lines):
        if not start.match(line) or len(line)>450:continue
        if i and start.match(lines[i-1]):continue
        for j in range(min(len(lines),i+100),i,-1):
            code='\n'.join(lines[i:j]).rstrip()
            if not re.search(r'\b(for |while |if |def |print\s*\(|input\s*\(|import |range\s*\()',code):break
            try:
                ast.parse(code)
            except (SyntaxError,ValueError,RecursionError):
                continue
            candidates.append((code,'Python'))
            break
    return max(candidates,key=lambda pair:len(pair[0]),default=('',''))

def ground(note,material):
    number=re.search(r'(?:№|[Зз]адание)\s*(\d{1,3})\b',material)
    if number and not re.search(r'\b'+number.group(1)+r'\b',note['topic']):
        note['topic']='№ '+number.group(1)+' · '+note['topic']
    code,lang=original_code(material)
    if code:
        note['code'],note['language']=code,lang
    if not note['formulas'] and not note['code']:
        for row in material.splitlines():
            line=row.replace('[На экране или на листе] ','').strip(' .$\t')
            if re.fullmatch(r'[a-zA-ZА-Яа-я]\w*(?:\(x\))?\s*=\s*[\d a-zA-ZА-Яа-я.,(){}/*+\-^²³−√π·\\]{1,62}',line):
                latex=line.replace('²','^2').replace('³','^3').replace('**','^').replace('·',r'\cdot ')
                if latex not in note['formulas']:note['formulas'].append(latex)
                if not note['graph'] and re.match(r'^(y|f\(x\))\s*=',latex) and 'x' in latex.split('=')[-1]:
                    note['graph']=latex.split('=')[-1].strip()


    # Only draw functions that can be traced to the board or the speech.
    if not re.search(r'(?:[yу]\s*=|f\s*\(\s*x\s*\)|функци[яию]\s+[xyу]|игрек\s+рав|икс\s+в\s+квадрате)',material,re.I):
        note['graph']=''
    else:
        explicit=re.search(r'(?im)^\s*(?:[yу]|f\(x\))\s*=\s*([x\dπ.+*()²³−^/\- ]+)\s*$',material.replace('[На экране или на листе] ',''))
        if explicit:note['graph']=explicit.group(1).strip().replace('³','**3')

def direct_rules(note,material,subject):
    if 'русск' not in subject.lower():return
    source=material.replace('[На экране или на листе] ','').strip()
    definitions=[]
    for row in source.splitlines():
        m=re.match(r'^\s*(.{1,72}?)\s+(означает|обозначает|называется|пишется|— это)\s+(.{2,220})$',row,re.I)
        if m:definitions.append(m.groups())
    if not definitions:return
    # Quoting short definitions avoids merging rules for two neighboring terms.
    if len(source)<700:
        note['summary']=' '.join(' '.join(parts).rstrip('.')+'.' for parts in definitions)
        note['steps']=[line for line in source.splitlines() if re.match(r'^(?:пример|исключени)',line,re.I)]
        note['practice']=[]
        note['cards']=[]
        for term,verb,meaning in definitions[:5]:
            note['cards'].append(dict(q=term+' '+verb+' …',a=meaning))
            note['practice'].append(dict(q='Восстановите пропуск в правиле.\n___ '+verb+' '+meaning,a=term))
        for row in note['steps'][:2]:
            note['practice'].append(dict(q='Приведите примеры из урока по теме «'+note['topic']+'».',a=row))

