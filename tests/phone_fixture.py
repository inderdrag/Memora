"""Temporary offline Android test data. No user DB access."""
from pathlib import Path
import tempfile, subprocess, json, sqlite3, time, sys, os, uuid, shutil, socket
import pymupdf
root=Path(os.environ['LOCALAPPDATA'])/'Memora-Test-Android'/'sample'
root.mkdir(parents=True,exist_ok=True)
books=root/'Books'
books.mkdir(exist_ok=True)
paper=books/'Математика.pdf'
if not paper.exists():
    with pymupdf.open() as pdf:
        for i in [1,2]:
            page=pdf.new_page()
            page.insert_text((60,90),f'Memora / Test {i}',fontsize=32)
            page.insert_text((60,160),'(x + 3)(x - 5) = 0',fontsize=27)
        pdf.save(paper)
shutil.copyfile('Design/Memora-256.png',books/'Математика обложка.png')
def uid():return str(uuid.uuid4())
with sqlite3.connect(root/'Memora.db') as db:
    db.execute('create table if not exists records(k text primary key,v text not null)')
    if not db.execute("select 1 from records where k='meta:app'").fetchone():
        d=dict(id=uid(),sub=0,title='Алгебра',pages=[uid()],active=0,updated=100)
        lesson=dict(id=uid(),sub=0,title='Квадратное уравнение',topic='Квадратное уравнение',manual=True,stage='done',created=int(time.time()*1000),taskCount=1)
        cards=[dict(id=uid(),sub=0,q='Как найти дискриминант?',a='D = b² − 4ac',due=0,step=0,lesson=lesson['id'])]
        data=dict(subjects=['Математика','Русский язык'],docs=[d],lessons=[lesson],cards=cards,settings={'subjectsReady':True})
        note=dict(sections=[dict(topic=lesson['title'],summary='Дискриминант определяет число действительных корней.',formulas=['D = b^2 - 4ac'],steps=[],practice=[dict(q='Решите x² = 4',a='−2 и 2')],cards=[],relations=[],problems=[])])
        db.executemany('insert into records values(?,?)',[(k,json.dumps(v,ensure_ascii=False)) for k,v in [('meta:app',data),('notes:'+lesson['id'],note)]])
with socket.socket() as test:
    test.bind(('127.0.0.1',0))
    port=test.getsockname()[1]
child=subprocess.Popen([sys.executable,'-I','-X','utf8','native/phone.py',str(root),str(books),str(port),'--loopback'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def cmd(name):
    child.stdin.write(name+'\n');child.stdin.flush()
    return json.loads(child.stdout.readline())
def pair():
    config=cmd('pair')
    code=f"10.0.2.2:{port}:"+config['pin']+':'+config['challenge']
    (root/'code').write_text(code)
    print("Pair ready",flush=True)
try:
    pair()
    for _ in range(12000):
        if (root/'stop').exists():
            (root/'stop').unlink()
            break
        if (root/'renew').exists():
            (root/'renew').unlink();pair()
        if cmd('ready')['pending']:print(cmd('sync'),flush=True)
        time.sleep(.1)
finally:
    child.stdin.close();child.wait()
    (root/'code').unlink(missing_ok=True)

