"""Three-way reconciliation for one paired Android client. No DB writes outside a PC UI checkpoint."""
import json, hashlib, sqlite3, struct, datetime, re, time, uuid, tempfile
from pathlib import Path
from contextlib import closing

def encode(o):
    return json.dumps(o,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
def digest(data):
    return hashlib.sha256(data).hexdigest()
def block(stream, size=48*1024*1024):
    n=struct.unpack('>I',stream.read(4))[0]
    if n>size:raise ValueError('record too large')
    data=stream.read(n)
    if len(data)!=n:raise EOFError()
    return data
def write(out, data):
    out.write(struct.pack('>I',len(data)))
    out.write(data)
def check(k):
    if not isinstance(k,str) or not re.fullmatch(r'(?:meta:app|(?:image|page|work|notes|volume):[a-zA-Z0-9_:\-]{1,200})',k):
        raise ValueError('unknown key')

def unpack(stream,folder):
    info=json.loads(block(stream))
    for k in set(info['local'])|set(info['base']):
        check(k)
    inputs={}
    for i,k in enumerate(info['keys']):
        check(k)
        data=block(stream)
        if digest(data)!=info['local'][k] or k in inputs:raise ValueError('bad payload')
        inputs[k]=folder/('in'+str(i))
        inputs[k].write_bytes(data)
    if 'meta:app' not in inputs:raise ValueError('incomplete')
    return info,inputs

def merge_catalog(old,pc,ph):
    # Subject numbers are positions, not identifiers. Resolve by name before reconciling records.
    base=old or {}
    conflicts=[]
    def combine(b,l,r):
        if l==r or r==b:return l
        if l==b:return r
        if isinstance(l,dict) and isinstance(r,dict):
            return merge_fields(b if isinstance(b,dict) else {},l,r)
        return l
    def merge_fields(b,l,r):
        out={}
        for k in sorted(set(l)|set(r)):
            if k not in l:
                if k not in b or r[k]!=b[k]:out[k]=r[k]
            elif k not in r:
                if k not in b or l[k]!=b[k]:out[k]=l[k]
            else:out[k]=combine(b.get(k),l[k],r[k])
        return out
    def union(a,b):
        return list(dict.fromkeys([*a,*b]))
    bs,ls,rs=[x.get('subjects',[]) for x in (base,pc,ph)]
    if not old and not any(ph.get(k) for k in ('docs','cards','lessons')) and not ph.get('settings',{}).get('customSubjects'):
        rs=[]
    subjects=[n for n in union(ls,rs) if n not in bs or n in ls and n in rs]
    out=merge_fields(base,pc,ph)
    out['settings']={**pc.get('settings',{})}
    out['subjects']=subjects
    for table in ('docs','cards','lessons'):
        def index(catalog):
            result={}
            for item in catalog.get(table,[]):
                if not re.fullmatch(r'[a-zA-Z0-9_-]{1,96}',item['id']):raise ValueError('bad id')
                i=item.get('sub',-1)
                name=catalog['subjects'][i] if 0<=i<len(catalog['subjects']) else None
                result[item['id']]={**item,'sub':name}
            return result
        B,L,R=map(index,(base,pc,ph))
        rows=[]
        for key in union(list(L),list(R)):
            b,l,r=B.get(key),L.get(key),R.get(key)
            if l is None or r is None:
                obj=l or r
                if b and (obj==b or obj.get('trash')):continue
            else:
                obj=merge_fields(b or {},l,r)
                if b and l!=b and r!=b and l!=r:
                    if table=='docs':
                        obj['pages']=union(l['pages'],r['pages'])
                        latest=max([l,r],key=lambda d:d.get('updated',0))
                        obj['updated']=latest.get('updated',0)
                        obj['active']=obj['pages'].index(latest['pages'][latest['active']])
                        remapped={}
                        # Concurrent edits to a solution become two selectable solutions on the same page.
                        if obj.get('programs'):
                            programs=dict(obj['programs'])
                            slots={k:dict(v) for k,v in obj.get('codeSlots',{}).items()}
                            for key2,text in r.get('programs',{}).items():
                                prior=b.get('programs',{}).get(key2)
                                local=l.get('programs',{}).get(key2)
                                if local is None or local==text or prior in (text,local):continue
                                prefix=key2.rsplit('_',1)[0]
                                info=slots.setdefault(prefix,dict(active=1,count=1))
                                index=info['count']+1
                                while prefix+'_'+str(index) in programs:index+=1
                                info['count']=index
                                programs[prefix+'_'+str(index)]=text
                                remapped[key2]=index
                                conflicts.append('program')
                            for key2 in programs:
                                prefix,_,index=key2.rpartition('_')
                                if index.isdigit() and int(index)>1:
                                    info=slots.setdefault(prefix,dict(active=1,count=1))
                                    info['count']=max(info['count'],int(index))
                            obj['programs']=programs
                            if slots:obj['codeSlots']=slots
                        # First imports on each device allocate different clip folders.
                        # Keep the originating folder with each task. Never mix a program,
                        # its console output and its slot from different approvals.
                        for tid,task in obj.get('exercises',{}).items():
                            left,right,prior=(d.get('exercises',{}).get(tid,{}) for d in (l,r,b))
                            task=obj['exercises'][tid]=dict(task)
                            if task.get('crop') and not task.get('clipStore'):
                                origin=r if not left.get('crop') else l
                                store=origin.get('exerciseStore')
                                if store and store!=obj.get('exerciseStore'):task['clipStore']=store
                            if not task.get('confirmed'):continue
                            old,pc_answer,ph_answer=(t.get('confirmed') for t in (prior,left,right))
                            use_phone=ph_answer and (not pc_answer or pc_answer==old or
                                (ph_answer!=old and ph_answer.get('time',0)>pc_answer.get('time',0)))
                            answer=dict(ph_answer if use_phone else pc_answer)
                            if use_phone:
                                original='t'+tid+'_'+answer['lang']+'_'+str(answer.get('slot',1))
                                if original in remapped and r.get('programs',{}).get(original)==answer.get('source'):
                                    answer['slot']=remapped[original]
                            task['confirmed']=answer
                    if table=='cards' and any(l[k]!=r[k] and r[k]!=b[k] and l[k]!=b[k] for k in ['q','a']):
                        dup={**r,'id':str(uuid.uuid5(uuid.NAMESPACE_URL,'memora:'+key+digest(encode(r))))}
                        dup['sub']=subjects.index(dup['sub']) if dup['sub'] in subjects else -1
                        if dup['id'] not in L:rows.append(dup)
                        conflicts.append('card')
            obj=dict(obj)
            if table=='lessons' and obj.get('recordingDeleted'):
                for fld in ('file','recordingBin','video','sound','noAudio'):obj.pop(fld,None)
            name=obj['sub']
            # Keep deleted subjects deleted; materials can always be found under "Без предмета".
            obj['sub']=subjects.index(name) if name in subjects else -1
            rows.append(obj)
        if table=='lessons':rows.sort(key=lambda x:x.get('created',0),reverse=True)
        out[table]=rows
    # A phone can create a card offline while the parent moves into the bin on PC.
    owners={item['id']:item for group in ('docs','lessons') for item in out[group]}
    previous={o['id']:o for table in ('docs','lessons','cards') for o in base.get(table,[])}
    for child in [*out['lessons'],*out['cards']]:
        link='lesson' if child.get('lesson') else 'sourceDoc'
        if not child.get(link):continue
        parent=owners.get(child[link])
        if not parent:
            child.pop(link,None)
            child.pop('trashParent',None)
        elif parent.get('trash') and not child.get('trash') and child.get('stage','done') in ('done','error'):
            # Explicitly restored cards stay separate from a parent left in the bin.
            prior=previous.get(child['id'],{})
            if parent['id'] in previous and not prior.get('trash') and not previous[parent['id']].get('trash'):
                child['trash']=parent['trash']
                child['trashParent']=parent['id']
    return out,conflicts

def backup(db,root):
    directory=root/'Backups'
    directory.mkdir(exist_ok=True)
    file=directory/(datetime.datetime.now().strftime('%Y-%m-%d %H-%M-%S-%f')+' sync.db')
    with closing(sqlite3.connect(file)) as target:db.backup(target)
    for f in sorted(directory.glob('* sync.db'))[:-5]:f.unlink(missing_ok=True)

def exchange(root, folder, request):
    info,inputs=request
    base,local=info['base'],info['local']
    db=sqlite3.connect(root/'Memora.db',timeout=6)
    try:
        db.execute('pragma trusted_schema=off')
        def value(k):
            row=db.execute('SELECT v FROM records WHERE k=?',(k,)).fetchone()
            return row[0].encode() if row else None
        pc={k:digest(v.encode()) for k,v in db.execute('select k,v from records')}
        prev=info.get('previous')
        original=json.loads(value('meta:app'))
        remote=json.loads(inputs['meta:app'].read_bytes())
        meta,conflicts=merge_catalog(prev,original,remote)
        updates={};deleted=[];pull=[];patch={}
        for k in set(pc)|set(local)|set(base):
            if k=='meta:app':continue
            check(k)
            b,l,r=base.get(k),pc.get(k),local.get(k)
            if l==r:continue
            if b==l:
                if r:updates[k]=inputs[k]
                else:deleted.append(k)
            elif b==r:
                pass
            elif l and r:
                # Preserve both sides when editing the same note or ink object offline.
                if k.startswith('notes:'):
                    owner=next((x for x in meta['lessons'] if 'notes:'+x['id']==k),None)
                    if owner:
                        uid=str(uuid.uuid5(uuid.NAMESPACE_URL,'memora:'+k+r))
                        other=json.loads(inputs[k].read_bytes())
                        if not any(x['id']==uid for x in meta['lessons']):
                            title=owner.get('topic',owner['title'])+' · Телефон'
                            if other.get('sections'):other['sections'][0]['topic']=title
                            meta['lessons'].insert(0,dict(id=uid,title=title,topic=title,manual=True,stage='done',
                                   sub=owner['sub'],created=int(time.time()*1000),taskCount=sum(len(s.get('practice',[])) for s in other['sections'])))
                            patch['notes:'+uid]=encode(other)
                            conflicts.append('note')
                elif k.startswith('page:') and not k.endswith(':view'):
                    uid=str(uuid.uuid5(uuid.NAMESPACE_URL,'memora:'+k+r))
                    obj=json.loads(inputs[k].read_bytes());obj['id']=uid
                    patch[k.rsplit(':',1)[0]+':'+uid]=encode(obj)
                    conflicts.append('page')
            elif r and not l:
                # Offline edits win over stale deletes only for still-existing parent records.
                if k.startswith('page:') and any(k.split(':')[1] in d.get('pages',[]) for d in meta['docs']):
                    updates[k]=inputs[k]
        if meta!=original:patch['meta:app']=encode(meta)
        changed=bool(updates or deleted or patch)
        if changed:
            if not prev or deleted or conflicts or not list((root/'Backups').glob(datetime.date.today().isoformat()+'* sync.db')):
                backup(db,root)
            with db:
                for k in deleted:
                    db.execute('delete from records where k=?',(k,));pc.pop(k,None)
                for k in [*updates,*patch]:
                    raw=patch[k] if k in patch else updates[k].read_bytes()
                    db.execute('insert or replace into records(k,v) values(?,?)',(k,raw.decode()))
                    pc[k]=digest(raw)
        for k,h in pc.items():
            if local.get(k)!=h:pull.append(k)
        result=folder/'out'
        with result.open('wb') as out:
            write(out,encode(dict(keys=pull,gone=list(set(local)-set(pc)),conflicts=len(conflicts),
                                 version=str((root/'Memora.db').stat().st_mtime_ns))))
            for k in pull:write(out,value(k))
        before={l['id']:l for l in original.get('lessons',[])}
        after={l['id']:l for l in meta.get('lessons',[])}
        removed=list(before.keys()-after.keys())
        audio=[k for k in before.keys()&after.keys() if after[k].get('recordingDeleted') and not before[k].get('recordingDeleted')]
        return dict(changed=changed,conflicts=len(conflicts),sent=len(pull),received=len(updates)+len(patch),
                    deletedLessons=removed,deletedAudio=audio)
    finally:db.close()

