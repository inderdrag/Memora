"""Local read-only audit of a folder. Save only known fragment hashes in the PC cache."""
from pathlib import Path
import re,hashlib,sys,os
import pymupdf
folder=Path(sys.argv[1])
bad=set()
books=0
for f in sorted(folder.iterdir()):
    if f.is_symlink() or not f.is_file() or f.suffix.lower() not in ('.pdf','.txt'):continue
    books+=1
    if f.suffix.lower()=='.txt':
        try:text=f.read_text(encoding='utf-8-sig')
        except UnicodeDecodeError:text=f.read_text(encoding='cp1251')
    else:
        with pymupdf.open(f) as doc:
            text='\n'.join(pg.get_text() for pg in doc)
    t=' '.join(text.lower().replace('ё','е').split())
    if re.search(r'конец ознакомительного (фрагмента|отрывка)|конец бесплатного фрагмента',t) or re.search(r'ознакомительный (фрагмент|отрывок)|сокращенное издание|в сокращении\b', t[:750]):
        print('Фрагмент:',f.name)
        bad.add(hashlib.sha256(f.read_bytes()).hexdigest())
print('Проверено',books,'с пометками',len(bad))
if '--cache' in sys.argv and bad:
    cache=Path(os.environ['LOCALAPPDATA'])/'Memora'/'ShelfSamples.txt'
    cache.parent.mkdir(exist_ok=True,parents=True)
    if cache.exists():bad.update(cache.read_text('ascii').splitlines())
    cache.write_text('\n'.join(sorted(bad))+'\n',encoding='ascii')
