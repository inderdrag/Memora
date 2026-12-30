from pathlib import Path
import tempfile, sqlite3, json, io, sys, copy
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'native'))
from replica import encode, digest, write, unpack, exchange, block

from contextlib import ExitStack
with tempfile.TemporaryDirectory() as tmp, ExitStack() as cleanup:
    root=Path(tmp)
    db=sqlite3.connect(root/'Memora.db');cleanup.callback(db.close)
    db.execute('create table records(k text primary key,v text not null)')
    def put(k,x):
        with db:db.execute('insert or replace into records values(?,?)',(k,encode(x).decode()))
    def pc(k='meta:app'):
        return json.loads(db.execute('select v from records where k=?',(k,)).fetchone()[0])
    def phone(k='meta:app'):
        return json.loads(local[k])
    def save(obj,k='meta:app'):
        local[k]=encode(obj)
    local={};base={};previous=None
    def sync():
        global base,previous
        msg=io.BytesIO()
        current={k:digest(v) for k,v in local.items()}
        keys=[k for k in local if k=='meta:app' or current[k]!=base.get(k)]
        write(msg,encode(dict(local=current,base=base,keys=keys,previous=previous)))
        for k in keys:write(msg,local[k])
        msg.seek(0)
        out=exchange(root,root,unpack(msg,root))
        with (root/'out').open('rb') as reply:
            header=json.loads(block(reply))
            for k in header['gone']:del local[k]
            for k in header['keys']:local[k]=block(reply)
        previous=phone();base={k:digest(v) for k,v in local.items()}
        return out
    empty=dict(subjects=[],cards=[],docs=[],lessons=[],settings={})
    save(empty)
    put('meta:app',dict(subjects=['Алгебра','Физика'],settings={'penOnly':True},
        docs=[dict(id='doc1',pages=['a'],active=0,sub=0,title='Алгебра',updated=1)],
        cards=[dict(id='card',q='Сила',a='F',sub=1,due=0)],
        lessons=[dict(id='lesson',title='Тема',stage='done',sub=0)]))
    put('page:a:one',dict(id='one',type='text',text='ABC'))
    put('notes:lesson',dict(sections=[dict(topic='Тема')]))
    sync()
    assert phone()==pc() and phone('page:a:one')['text']=='ABC'
    put('meta:app',{**pc(),'readingStyle':{'typeSize':22,'appearance':'paper'}})
    sync()
    assert phone()['readingStyle']==pc()['readingStyle']
    save({**phone(),'readingStyle':{**phone()['readingStyle'],'typeSize':24}})
    put('meta:app',{**pc(),'readingStyle':{**pc()['readingStyle'],'appearance':'night'}})
    sync()
    assert phone()['readingStyle']==pc()['readingStyle']=={'typeSize':24,'appearance':'night'}
    print('OK: shared typography on desktop and phone, separate concurrent changes')
    put('volume:i:pc',dict(title='Том первый'))
    put('volume:b:pc:0000','abc'*240000)
    save(dict(title='Том второй'),'volume:i:phone')
    local['volume:b:phone:0000']=b'YWFh'*200000
    sync()
    assert pc('volume:i:phone')==phone('volume:i:phone')
    assert db.execute('select v from records where k=?',('volume:b:phone:0000',)).fetchone()[0].encode()==local['volume:b:phone:0000']
    assert phone('volume:b:pc:0000')==pc('volume:b:pc:0000')
    assert not sync()['changed']
    save({'id':'two','text':'hello'},'page:a:two')
    put('page:a:three',dict(id='three',text='редактирование'))
    m=phone();m['docs'][0]['pages'].append('b');m['docs'][0]['active']=1;m['docs'][0]['updated']=3
    save(m)
    m=pc();m['docs'][0]['pages'].append('c');m['docs'][0]['updated']=2;put('meta:app',m)
    sync()
    assert pc('page:a:two')['text']=='hello' and phone('page:a:three')['id']=='three'
    assert pc()['docs'][0]['pages']==['a','c','b'] and pc()['docs'][0]['active']==2
    m=phone();m['subjects'][1]='Механика';m['cards'][0]['a']='F=ma';save(m)
    m=pc();m['cards'][0]['a']='m·a';put('meta:app',m)
    save(dict(id='one',text='Телефон'),'page:a:one')
    put('page:a:one',dict(id='one',text='ПК'))
    save(dict(sections=[dict(topic='Телефон')]),'notes:lesson')
    put('notes:lesson',dict(sections=[dict(topic='ПК')]))
    assert sync()['conflicts']==3
    assert {c['a'] for c in phone()['cards']}=={'F=ma','m·a'}
    assert len(phone()['lessons'])==2 and len([k for k in local if k.startswith('page:a:')])==4
    assert phone()['subjects']==['Алгебра','Механика']
    assert not sync()['changed']
    m=phone();m['docs'][0]['trash']=123;save(m);sync()
    assert pc()['docs'][0]['trash']==123
    m=pc();del m['docs'][0]['trash'];put('meta:app',m);sync()
    assert 'trash' not in phone()['docs'][0]
    m=phone();m['docs']=[];save(m)
    for k in list(local):
        if k.startswith('page:'):del local[k]
    sync()
    assert not pc()['docs'] and db.execute("select count(*) from records where k like 'page:%'").fetchone()==(0,)
    m=pc();m['lessons'].append(dict(id='media',stage='done',title='Лекция',file='source.mp4',sub=0))
    put('meta:app',m);put('notes:media',dict(sections=[dict(topic='Лекция')]))
    sync()
    def lect(o):return next(l for l in o['lessons'] if l['id']=='media')
    m=phone();l=lect(m);l['recordingBin']={'recording':'media','file':l.pop('file'),'trash':123}
    save(m);assert sync()['deletedAudio']==[]
    assert 'file' not in lect(pc()) and lect(pc())['recordingBin']['file']=='source.mp4'
    m=pc();l=lect(m);l['file']=l.pop('recordingBin')['file'];put('meta:app',m);sync()
    assert lect(phone())['file']=='source.mp4'
    m=phone();l=lect(m);del l['file'];l['recordingDeleted']=345;save(m)
    assert sync()['deletedAudio']==['media']
    assert pc('notes:media')==phone('notes:media') and 'file' not in lect(pc())
    assert sync()['deletedAudio']==[]
    m=phone();m['lessons'].remove(lect(m));del local['notes:media'];save(m)
    assert sync()['deletedLessons']==['media']
    assert 'notes:media' not in local
    print('OK: two-way recording bin, restore, separate media purge, notes preserved, whole lesson purge')
    assert db.execute('pragma quick_check').fetchone()==('ok',)
    m=pc();m['activityLog']={'desk':dict(kind='write',start=10,end=333)};put('meta:app',m)
    m=phone();m['activityLog']={'mob':dict(kind='read',start=210,end=599)};save(m)
    put('volume:t:test:0:000001',dict(text='Первая страница',method='ocr'))
    local['volume:pg:own-test:00001:000']=b'YWJj'*120000
    sync()
    assert pc()['activityLog']==phone()['activityLog'] and set(pc()['activityLog'])=={'desk','mob'}
    assert phone('volume:t:test:0:000001')['text']=='Первая страница'
    assert db.execute('select v from records where k=?',('volume:pg:own-test:00001:000',)).fetchone()[0].encode()==local['volume:pg:own-test:00001:000']
    assert not sync()['changed']
    print('OK: activity from both devices, scan bytes and OCR cache')
    m=pc();m['docs'].append(dict(id='desk',sub=0,title='Лист',pages=['f'],active=0,updated=999));put('meta:app',m);sync()
    m=pc();m['docs'][0]['trash']=1050;put('meta:app',m)
    m=phone();m['cards'].append(dict(id='child',q='Дополнение',a='Ответ',sourceDoc='desk',sub=0));save(m);sync()
    child=lambda m: next(o for o in m['cards'] if o['id']=='child')
    assert child(pc())['trashParent']=='desk' and child(phone())['trash']==1050
    m=phone();child(m)['trash']=False;child(m).pop('trashParent');save(m);sync()
    assert not child(pc()).get('trash') and not sync()['changed']
    print('OK: offline child linked on another device, independent restore')
    def doc(m):return next(d for d in m['docs'] if d['id']=='desk')
    m=pc();doc(m)['programs']={'p15_py_1':'print(1)'};put('meta:app',m);sync()
    m=pc();doc(m)['programs']['p15_py_1']='print(2)';put('meta:app',m)
    m=phone();doc(m)['programs'].update(p15_py_1='print(3)',p15_py_2='print(4)')
    doc(m)['codeSlots']={'p15_py':dict(active=2,count=2)}
    doc(m)['codeLibs']={'lib':dict(py=True,names=['geometry'])}
    save(m);local['work:lib:lab']=b'YWJj'
    assert sync()['conflicts']==1
    assert doc(pc())['programs']==doc(phone())['programs']==dict(p15_py_1='print(2)',p15_py_2='print(4)',p15_py_3='print(3)')
    assert doc(pc())['codeSlots']['p15_py']['count']==3
    assert db.execute("select v from records where k='work:lib:lab'").fetchone()==('YWJj',)
    assert not sync()['changed']
    print('OK code and library sync, conflicting edits retained')
    # The devices can create the first clippings from a book independently.
    m=pc();doc(m).update(exerciseStore='desktopEx',exercises={'one':dict(id='one',crop=[0,0,1,1])})
    put('meta:app',m);put('work:desktopEx:clip_one','desktop')
    m=phone();doc(m).update(exerciseStore='mobileEx',exercises={'two':dict(id='two',crop=[0,0,1,1])})
    save(m);local['work:mobileEx:clip_two']=b'phone'
    sync()
    for data in (pc(),phone()):
        row=doc(data)
        for task,store in [('one','desktopEx'),('two','mobileEx')]:
            assert row['exercises'][task].get('clipStore',row['exerciseStore'])==store
    assert not sync()['changed']
    # Phone confirmed a solution while the desktop changed its draft in the same slot.
    m=pc();doc(m)['programs']['ttwo_py_1']='print(10)';put('meta:app',m)
    m=phone();doc(m)['programs']['ttwo_py_1']='print(20)'
    doc(m)['exercises']['two']['confirmed']=dict(slot=1,lang='py',time=100,source='print(20)',output='20')
    save(m);assert sync()['conflicts']==1
    for data in (pc(),phone()):
        row=doc(data);sol=row['exercises']['two']['confirmed']
        assert sol['slot']==2 and row['programs']['ttwo_py_2']==sol['source']
        assert row['programs']['ttwo_py_1']=='print(10)' and sol['output']=='20'
    assert not sync()['changed']
    print('OK: independent photo stores, correct confirmed slot and output after concurrent editing')
    tag='b'*64
    key='h-'+tag
    book='own-'+tag
    entry=dict(id='shelf-'+key,bookId=book,bookIds=[book],shelfKey=key,own=True,trash=2100,title='Example')
    put('volume:i:'+book,dict(id=book))
    put('volume:b:'+book+':0000','example')
    sync()
    m=pc();m['bookBin']={key:entry};put('meta:app',m);sync()
    assert phone()['bookBin'][key]==entry and 'volume:i:'+book in local
    m=phone();m['bookBin']={};save(m);sync()
    assert pc()['bookBin']=={} and 'volume:i:'+book in local
    m=phone();m['bookBin']={key:entry};save(m);sync()
    assert pc()['bookBin'][key]==entry
    m=pc();m['bookBin']={};m['excludedBooks']={key:True};put('meta:app',m)
    with db:db.execute('delete from records where k in (?,?)',('volume:i:'+book,'volume:b:'+book+':0000'))
    sync()
    assert phone()['excludedBooks'][key] and not phone()['bookBin'] and not any(book in k for k in local)
    assert not sync()['changed']
    print('OK: book in bin, restore on phone, permanent removal of imported data on both devices')
    db.close()
    print('OK: two-way delta, simultaneous pages, subject rename, note/card/ink conflicts, bin, restore, purge')

