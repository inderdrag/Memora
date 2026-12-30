"""Local-only Memora phone endpoint, parented to the running desktop window."""
import sys, os, json, ssl, threading, time, socket, secrets, tempfile, subprocess, base64, re, shutil, ipaddress
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse,unquote
from datetime import datetime, timezone, timedelta
sys.path.insert(0,str(Path(__file__).resolve().parent))
from replica import unpack, exchange, digest, encode

root=Path(sys.argv[1]).resolve()
home=root/'Phone'
home.mkdir(exist_ok=True)
books=Path(sys.argv[2]).resolve()
lessons=root/'Lessons'
lessons.mkdir(exist_ok=True)
port=int(sys.argv[3]) if len(sys.argv)>3 else 46275
credential=home/'device'
marker=home/'pending'
marker.unlink(missing_ok=True)
pending=None
lock=threading.Lock()
authlock=threading.Lock()
challenge=''
expiration=0
last=0
ready=time.monotonic()
secret=credential.read_text() if credential.exists() else ''
jobs={}
def certificate():
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes,serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    pem=home/'identity.pem'
    if not pem.exists():
        key=ec.generate_private_key(ec.SECP256R1())
        name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'Memora Desktop')])
        now=datetime.now(timezone.utc)
        cert=(x509.CertificateBuilder().subject_name(name).issuer_name(name)
              .public_key(key.public_key()).serial_number(x509.random_serial_number())
              .not_valid_before(now-timedelta(days=1)).not_valid_after(now+timedelta(days=3650))
              .sign(key,hashes.SHA256()))
        pem.write_bytes(cert.public_bytes(serialization.Encoding.PEM)+key.private_bytes(serialization.Encoding.PEM,
                          serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    cert=x509.load_pem_x509_certificate(pem.read_bytes())
    tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.minimum_version=ssl.TLSVersion.TLSv1_2
    tls.load_cert_chain(str(pem))
    return tls,cert.fingerprint(hashes.SHA256()).hex()

from functools import lru_cache
@lru_cache(maxsize=2048)
def book_hash(path,version,size):
    from hashlib import sha256
    h=sha256()
    with path.open('rb') as f:
        for buf in iter(lambda:f.read(1024*1024),b''):h.update(buf)
    return h.hexdigest()
def catalog():
    cache=root/'ShelfSamples.txt'
    samples=set(cache.read_text('ascii').splitlines()) if cache.is_file() else set()
    def clean(s):return ''.join(c for c in s.lower().replace('ё','е') if c.isalnum())
    entries=[];files={}
    if not books.is_dir():return entries,files
    covers={}
    for f in books.iterdir():
        if f.is_symlink() or not f.is_file():continue
        name=clean(f.stem)
        if f.suffix.lower() in ('.jpg','.jpeg','.png','.avif','.webp') and name.endswith(('обложка','обложкасборника')):
            k=name.removesuffix('сборника')[:-7]
            if k not in covers or f.stat().st_size>covers[k].stat().st_size:covers[k]=f
    for f in sorted(p for p in books.iterdir() if p.suffix.lower() in ('.pdf','.txt','.fb2')):
        if f.is_symlink() or not f.is_file():continue
        fmt=f.suffix.lower()[1:]
        try:sha=book_hash(f,f.stat().st_mtime_ns,f.stat().st_size)
        except OSError:sha=None
        key=base64.urlsafe_b64encode((f.stem.lower()+('' if fmt=='pdf' else '.'+fmt)).encode()).decode().rstrip('=')
        title=f.stem.replace('И.чаров Обрыв','И. Гончаров Обрыв')
        name=clean(title)
        art=covers.get(name) or (covers.get('ашкиневгенийонегин') if name=='апушкиневгенийонегин' else None)
        files['pdf/'+key]=f
        cover=None
        if art:
            route='art/'+key+'/'+str(art.stat().st_mtime_ns//100)
            files[route]=art
            cover='https://shelf.memora.local/'+route
        entries.append(dict(id=key,name=title,cover=cover,format=fmt,hash=sha,sample=sha in samples,version=str(f.stat().st_mtime_ns)))
    return entries,files

def private(addr):
    ip=ipaddress.ip_address(addr)
    return ip.is_private and not ip.is_loopback and not ip.is_link_local
def addresses():
    ips=list(dict.fromkeys(i for i in socket.gethostbyname_ex(socket.gethostname())[2] if private(i)))
    return sorted(ips,key=lambda v:0 if v.startswith('192.168.') else 1)

def job_folder(key):
    if not re.fullmatch('[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',key):raise ValueError()
    path=lessons/key
    if path.resolve().parent!=lessons.resolve():raise ValueError()
    return path

def interrupted(key,status):
    if not status.is_file():return False
    info=json.loads(status.read_text(encoding="utf8"))
    if info.get('state')!='busy':return False
    if key in jobs:return jobs[key].poll() is not None
    import ctypes
    from ctypes import wintypes
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    kernel.OpenProcess.argtypes=[wintypes.DWORD,wintypes.BOOL,wintypes.DWORD]
    kernel.OpenProcess.restype=wintypes.HANDLE
    kernel.CloseHandle.argtypes=[wintypes.HANDLE]
    handle=kernel.OpenProcess(0x1000,False,int(info.get('pid',0)))
    if not handle:return True
    kernel.CloseHandle(handle)
    return False

class Api(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def reply(self,status,data):
        payload=encode(data)
        self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers();self.wfile.write(payload)
    def sendfile(self,path):
        if not path.is_file() or path.is_symlink():return self.reply(404,{'error':'Нет файла'})
        self.send_response(200);self.send_header('Content-Length',str(path.stat().st_size));self.end_headers()
        with path.open('rb') as src:shutil.copyfileobj(src,self.wfile,128*1024)
    def body(self,limit=24000000):
        n=int(self.headers.get('Content-Length','0'))
        if not 0<n<=limit:raise ValueError('Неверный размер')
        return self.rfile.read(n)
    def sync(self):
        global pending
        if not lock.acquire(False):return self.reply(409,dict(error='Идёт обмен'))
        try:
            if int(self.headers.get('Content-Length','0'))>600000000:raise ValueError('Слишком много данных для одной передачи')
            with tempfile.TemporaryDirectory(dir=home) as tmp:
                folder=Path(tmp)
                incoming=unpack(self.rfile,folder)
                done=threading.Event()
                ticket=dict(folder=folder,request=incoming,done=done)
                with authlock:
                    pending=ticket;marker.touch()
                if not done.wait(8):
                    with authlock:
                        if pending is ticket:pending=None;marker.unlink(missing_ok=True)
                    if not done.is_set():return self.reply(409,dict(error='Завершите запись или закройте редактор на ПК'))
                if 'error' in ticket:return self.reply(503,dict(error=ticket['error']))
                return self.sendfile(folder/'out')
        finally:lock.release()
    def dispatch(self):
        global secret,challenge,last
        path=unquote(urlparse(self.path).path)
        auth=self.headers.get('Authorization','')
        if path=='/pair' and self.command=='POST':
            with authlock:
                if not challenge or time.time()>expiration or not secrets.compare_digest(auth,'Bearer '+challenge):
                    return self.reply(401,dict(error='QR-код недействителен. Запросите новый на ПК.'))
                token=secrets.token_urlsafe(32)
                credential.write_text(digest(token.encode()))
                secret=credential.read_text();challenge=''
            return self.reply(200,dict(token=token))
        if not secret or not auth.startswith('Bearer ') or not secrets.compare_digest(digest(auth[7:].encode()),secret):
            return self.reply(401,dict(error='Подключите телефон заново'))
        if self.command=='POST' and path=='/sync':return self.sync()
        if path=='/ping':
            if time.monotonic()-ready>2.5:
                return self.reply(409,dict(error='Закройте редактор или завершите разбор урока на ПК'))
            return self.reply(200,dict(version=str((root/'Memora.db').stat().st_mtime_ns)))
        if path=='/library':return self.reply(200,catalog()[0])
        if path.startswith('/books/'):
            f=catalog()[1].get(path[7:])
            if f:return self.sendfile(f)
        if path.startswith('/media/'):
            _,_,key,name=path.split('/')
            if re.fullmatch(r'((?:frame|page|photo)\d+\.jpg|source\.(webm|mp3|wav|mp4|m4a|ogg|mkv|mov|opus|flac))',name):
                return self.sendfile(job_folder(key)/name)
        script=Path(__file__).with_name('lesson.py')
        if path=='/cards' and self.command=='POST':
            cfg=json.loads(self.body())
            if not isinstance(cfg,dict):raise ValueError()
            cmd=[sys.executable,'-I','-X','utf8',str(script),'--cards',str(lessons)]
            r=subprocess.run(cmd,input=encode(cfg),stdout=subprocess.PIPE,timeout=1400,creationflags=subprocess.CREATE_NO_WINDOW)
            return self.reply(200,json.loads(r.stdout))
        if path.startswith('/job/'):
            _,_,key,op=path.split('/')
            folder=job_folder(key)
            status=folder/'status.json'
            managed=(folder/'phone.txt')
            if op=='create' and self.command=='POST':
                if not folder.exists():
                    folder.mkdir();managed.touch()
                if not managed.exists():raise ValueError('Урок уже существует')
                if interrupted(key,status):status.unlink(missing_ok=True)
                return self.reply(200,dict(exists=status.is_file() and json.loads(status.read_text(encoding='utf8'))['state']!='error'))
            if not managed.exists():raise ValueError('Материал не найден')
            if self.command=='POST' and re.fullmatch(r'(photo\d{3}\.jpg|source\.(webm|mp3|wav|mp4|m4a|ogg|mkv|mov|opus|flac))',op):
                if status.exists() and json.loads(status.read_text(encoding='utf8'))['state']=='busy':raise ValueError('Урок обрабатывается')
                size=int(self.headers['Content-Length'])
                if not 0<size<=4294967296:raise ValueError()
                tmp=folder/(op+'.tmp')
                with tmp.open('wb') as out:
                    while size:
                        block=self.rfile.read(min(262144,size))
                        if not block:raise EOFError()
                        out.write(block);size-=len(block)
                tmp.replace(folder/op)
                return self.reply(200,True)
            if op=='start' and self.command=='POST':
                cfg=json.loads(self.body(2000000))
                if not isinstance(cfg,dict):raise ValueError()
                if not status.exists() or json.loads(status.read_text(encoding='utf8'))['state']=='error':
                    (folder/'input.json').write_bytes(encode(cfg))
                    p=subprocess.Popen([sys.executable,'-I','-X','utf8',str(script),str(folder)],
                        creationflags=subprocess.CREATE_NO_WINDOW,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                    jobs[key]=p
                    status.write_bytes(encode(dict(state='busy',message='Подготовка',pid=p.pid)))
                return self.reply(200,True)
            if op in ('status','result','transcript'):
                target=folder/(op+'.json')
                if op=='status' and interrupted(key,status):
                    return self.reply(200,dict(state='error',message='Обработка прервана. Запустите разбор снова.'))
                if target.is_file():return self.sendfile(target)
                if op=='transcript':return self.reply(200,[])
        return self.reply(404,dict(error='Материал не найден'))
    def do_GET(self):
        try:self.dispatch()
        except (BrokenPipeError,ConnectionError,ssl.SSLError):pass
        except Exception as e:
            try:self.reply(400,{'error':str(e)[:160] or 'Ошибка запроса'})
            except Exception:pass
    do_POST=do_GET

class Https(ThreadingHTTPServer):
    daemon_threads=True
    def verify_request(self,request,address):
        return private(address[0]) or address[0]=='127.0.0.1'
    def process_request_thread(self,request,address):
        try:
            request.settimeout(45)
            s=tls.wrap_socket(request,server_side=True)
            super().process_request_thread(s,address)
        except Exception:request.close()

def control(op):
    global challenge,expiration,last,pending,ready
    if op=='ready':
        ready=time.monotonic()
        return dict(pending=marker.exists())
    if op=='sync':
        with authlock:
            ticket=pending
            if ticket is None:return {}
            pending=None;marker.unlink(missing_ok=True)
            try:
                result=exchange(root,ticket['folder'],ticket['request'])
                last=int(time.time()*1000)
                return result
            except Exception as e:
                ticket['error']='Не удалось объединить данные. Повторите синхронизацию.'
                raise
            finally:ticket['done'].set()
    if op=='pair':
        ready=time.monotonic()
        with authlock:
            challenge=secrets.token_urlsafe(32);expiration=time.time()+300
    hosts=['127.0.0.1'] if '--loopback' in sys.argv else addresses()
    return dict(paired=bool(secret),active=True,last=last,hosts=hosts,port=port,
                challenge=challenge if expiration>time.time() else '',pin=pin)

if __name__=='__main__':
    tls,pin=certificate()
    server=Https(('127.0.0.1' if '--loopback' in sys.argv else '0.0.0.0',port),Api)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        for command in sys.stdin:
            op=command.strip()
            if op=='stop':break
            try:print(json.dumps(control(op)),flush=True)
            except Exception as exc:print(json.dumps(dict(error=str(exc)[:220])),flush=True)
    finally:
        server.shutdown();server.server_close()

