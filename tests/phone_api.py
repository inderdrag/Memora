from pathlib import Path
import tempfile, subprocess, sys, json, ssl, http.client, time, socket, uuid, base64, io, hashlib
from PIL import Image,ImageDraw,ImageFont
with tempfile.TemporaryDirectory() as temp:
    root=Path(temp);books=root/'Books';books.mkdir();(root/'Memora.db').touch()
    with socket.socket() as test:
        test.bind(('127.0.0.1',0))
        port=test.getsockname()[1]
    proc=subprocess.Popen([sys.executable,'-I','-X','utf8','native/phone.py',str(root),str(books),str(port),'--loopback'],
                    stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    try:
        def cmd(s):
            proc.stdin.write(s+'\n');proc.stdin.flush()
            return json.loads(proc.stdout.readline())
        conf=cmd('pair')
        context=ssl.create_default_context(cafile=str(root/'Phone'/'identity.pem'))
        context.check_hostname=False
        token=conf['challenge']
        def req(path,data=None,expected=200):
            c=http.client.HTTPSConnection('127.0.0.1',port,context=context,timeout=300)
            c.connect()
            assert hashlib.sha256(c.sock.getpeercert(binary_form=True)).hexdigest()==conf['pin']
            c.request('GET' if data is None else 'POST',path,data,{'Authorization':'Bearer '+token})
            res=c.getresponse()
            body=res.read();c.close()
            assert res.status==expected,(res.status,body[:100])
            return json.loads(body)
        req('/library',expected=401)
        secret=req('/pair',b'{}')['token']
        req('/pair',b'{}',401)
        token=secret
        assert req('/library')==[]
        fixture='Н. Автор Название'
        (books/(fixture+'.txt')).write_bytes('Глава'.encode('cp1251'))
        (books/(fixture+' — обложка сборника.jpg')).write_bytes(b'test')
        (books/'partial.pdf').write_bytes(b'%PDF-sample')
        (root/'ShelfSamples.txt').write_text(hashlib.sha256(b'%PDF-sample').hexdigest(),encoding='ascii')
        catalogue=req('/library')
        assert len(catalogue)==2
        txt=next(r for r in catalogue if r['format']=='txt')
        assert txt['cover'] and not txt['sample']
        assert next(r for r in catalogue if r['format']=='pdf')['sample']
        print('PASS: TXT, cover and incomplete flag for phone',flush=True)
        cmd('ready');assert req('/ping')['version']
        print('PASS: certificate, authorization, single-use token',flush=True)
        im=Image.new('RGB',(1400,350),'white')
        draw=ImageDraw.Draw(im)
        font=ImageFont.truetype('arial.ttf',39)
        for i,s in enumerate(['ПРАВОПИСАНИЕ ПРИСТАВОК','Приставка ПРИ- обозначает приближение.','Например, приехать, прибежать.','Приставка ПРЕ- обозначает высшую степень качества.','Например, прекрасный, предобрый.']):
            draw.text((40,16+i*62),s,font=font,fill='#172338')
        buf=io.BytesIO();im.save(buf,format='JPEG',quality=96)
        cfg={'subject':'Русский язык','text':'','image':base64.b64encode(buf.getvalue()).decode()}
        result=req('/cards',json.dumps(cfg).encode())
        assert len(result.get('cards',[]))>=1 and 'при' in result['text'].lower(),str(result)[:200]
        print('PASS: photo -> cards',len(result['cards']),flush=True)
        route='/job/'+str(uuid.uuid4())+'/'
        assert not req(route+'create',b'{}')['exists']
        assert req(route+'photo001.jpg',buf.getvalue())
        assert req(route+'start',json.dumps(dict(title='Приставки',subject='Русский язык',photoTimes=[None],text='')).encode())
        for i in range(175):
            time.sleep(2);state=req(route+'status')
            if state['state']!='busy':break
        assert state['state']=='done',state
        assert req(route+'result')['sections'][0]['topic']
        print('PASS: phone upload -> desktop lesson -> summary',flush=True)
    finally:
        proc.stdin.close();proc.wait()

