import archive as db,base64
import io,wave
import os, time, threading, json, gc
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TOKENIZERS_PARALLELISM='false',TRANSFORMERS_VERBOSITY='error',HF_HUB_DISABLE_PROGRESS_BARS='1')
ROOT=Path(__file__).resolve().parent
os.umask(0o077)
PORT=8783 if db.TEST else 8782
HOST=f'127.0.0.1:{PORT}'
URL='http://'+HOST
from engine import Reader
from segments import MAX_SECONDS,RATE
from practice import practice
MAX_PCM=4*RATE*(MAX_SECONDS+2)
model=None
lock=threading.RLock()
touched=0
stage='idle'
def load():
    global model,stage,touched
    touched=time.monotonic()
    if model is not None:return
    stage='loading'
    try:model=Reader()
    except Exception:
        stage='error'
        raise
    stage='ready'
def release():
    global model,stage
    while True:
        time.sleep(45)
        with lock:
            if model and time.monotonic()-touched>600:
                import torch
                model=None
                gc.collect()
                if torch.backends.mps.is_available():torch.mps.empty_cache()
                stage='idle'
def aswav(raw):
    import numpy as np
    out=io.BytesIO()
    with wave.open(out,'wb') as f:
        f.setparams((1,2,16000,0,'NONE',''))
        f.writeframes((np.clip(np.frombuffer(raw,'<f4'),-1,1)*32767).round().astype('<i2').tobytes())
    return out.getvalue()

# The raw model result and the original recordings stay immutable. This view
# is regenerated for older recordings and is never written to their take.json.
import hashlib
from collections import OrderedDict
from listening import build
import numpy as np
views=OrderedDict()
def decorate(ref,result,pcm):
    if not result or not result.get('text'):return result
    key=hashlib.sha256(memoryview(pcm)).digest(),ref,result['text'],repr(result.get('times')),tuple(result.get('interrupted',[]))
    def probe(samples):
        load()
        return model.transcribe(np.pad(samples,4000))
    with lock:
        if key not in views:
            try:views[key]=build(ref,result,np.frombuffer(pcm,'<f4'),probe)
            except Exception as exc:
                print('Listening view unavailable',type(exc).__name__,flush=True)
                return result
            if len(views)>24:views.popitem(last=False)
        return dict(result,listening=views[key])

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def setup(self):
        super().setup()
        self.connection.settimeout(12)
    def reply(self,status,data,mime='application/json'):
        raw=data if isinstance(data,bytes) else json.dumps(data,allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'none'; img-src 'self' data:; script-src 'self'; style-src 'unsafe-inline' 'self'; connect-src 'self' blob:; media-src 'self' data: blob:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Permissions-Policy','microphone=(self), camera=()')
        self.end_headers()
        self.wfile.write(raw)
    def do_GET(self):
        if self.headers.get('Host')!=HOST:return self.reply(403,{})
        if self.path=='/status':return self.reply(200,dict(app='salma-school',stage=stage,device=model.device if model else None))
        routes={'/reference.js':('reference.js','application/javascript; charset=utf-8'),'/salma.svg':('salma.svg','image/svg+xml'),'/helpers.js':('helpers.js','application/javascript; charset=utf-8'),'/':('index.html','text/html; charset=utf-8'),'/app.js':('app.js','application/javascript; charset=utf-8'),'/style.css':('style.css','text/css; charset=utf-8'),'/zain.woff2':('zain.woff2','font/woff2')}
        for clip in ['control','changed']:
            routes['/'+clip+'.wav']=('tests/audio/'+clip+'.wav','audio/wav')
        for clip in ['formal-read-2','formal-sukun-alt']:
            routes['/'+clip+'.wav']=('tests/audio/'+clip+'.wav','audio/wav')
        for clip in ['book0','book3','garden0','garden1']:
            routes['/'+clip+'.wav']=('tests/audio/'+clip+'.wav','audio/wav')
        routes['/repeat.wav']=('pages/audio/repeat.wav','audio/wav')
        routes['/pages.js']=('pages/pages.js','application/javascript; charset=utf-8')
        if self.path not in routes:return self.reply(404,{})
        f,mime=routes[self.path]
        self.reply(200,(ROOT/f).read_bytes(),mime)
    def do_POST(self):
        if self.headers.get('Host')!=HOST or self.headers.get('Origin')!=URL or self.headers.get('X-Salma')!='local':
            return self.reply(403,{})
        try:
            n=int(self.headers.get('Content-Length',''))
            if not 0<=n<=4*((MAX_PCM+2)//3)+32768:return self.reply(400,{'error':'length'})
            raw=self.rfile.read(n)
            if len(raw)!=n:return self.reply(400,{})
            if self.path=='/warm':
                with lock:load()
                return self.reply(200,{'ok':True})
            d=json.loads(raw)
            if self.path=='/index':return self.reply(200,db.index()[0])
            if self.path=='/export':return self.reply(200,db.report(),'text/csv; charset=utf-8')
            if self.path in ('/save','/example'):
                import numpy as np
                pcm=base64.b64decode(d.pop('audio'),validate=True)
                if len(pcm)%4 or not 0<len(pcm)<=MAX_PCM:return self.reply(400,{'error':'length'})
                x=np.frombuffer(pcm,'<f4')
                if not np.isfinite(x).all() or abs(x).max()>2:return self.reply(400,{'error':'invalid'})
                if self.path=='/example':
                    if len(x)<3200:return self.reply(400,{})
                    with lock:
                        load()
                        result=model.read(x.copy())
                    ref=d.get('reference')
                    if isinstance(ref,str) and 0<len(ref)<=1800:
                        result['practice']=practice(ref,result['text'],result['times'],result.get('interrupted',[]))
                        result=decorate(ref,result,pcm)
                    return self.reply(200,result)
                t=db.create(d,pcm,aswav(pcm))
                return self.reply(200,{'id':t['id']})
            tid=d['id']
            if self.path=='/review':return self.reply(200,db.review(tid,d))
            if self.path=='/get':
                t=db.read(tid)
                # Reconstruct missing occurrence links in memory for earlier takes.
                raw=t['results'].get('full') or {}
                if raw.get('text') and 'attempts' not in raw.get('practice',{}):
                    raw['practice']=practice(t['reference'],raw['text'],raw.get('times',[]),raw.get('interrupted',[]))
                pcm=db.pcm(t)
                if raw.get('text'):t['results']['full']=decorate(t['reference'],raw,pcm)
                t['pcm']=base64.b64encode(pcm).decode()
                return self.reply(200,t)
            if self.path=='/times':
                # Older recordings can be timed without changing the saved take.
                import numpy as np
                t=db.read(tid)
                result=t['results']['full']
                times=result.get('times') or []
                if not any(times):
                    with lock:
                        load()
                        times=model.align(np.frombuffer(db.pcm(t),'<f4').copy(),result['text'])
                if d.get('attempts'):
                    timed=decorate(t['reference'],dict(result,times=times),db.pcm(t))
                    return self.reply(200,dict(practice(t['reference'],result['text'],times,result.get('interrupted',[])),rawTimes=times,listening=timed.get('listening')))
                return self.reply(200,times)
            if self.path=='/run':
                with lock:return self.run_local(tid)
            self.reply(404,{})
        except (BrokenPipeError,ConnectionResetError):pass
        except (KeyError,ValueError,TypeError,AttributeError):self.reply(400,{'error':'invalid'})
        except OSError:self.reply(507,{'error':'storage'})
        except Exception as e:
            print('Request:',type(e).__name__,flush=True)
            self.reply(503,{'error':'load'})
    def run_local(self,tid):
        global stage,touched
        import numpy as np
        t=db.read(tid);raw=db.pcm(t)
        x=np.frombuffer(raw,'<f4').copy()
        if len(x)<3200 or np.std(x)<0.001 or (abs(x)>0.004).sum()<320:
            db.update(tid,status='quiet')
            return self.reply(422,{'error':'quiet'})
        db.update(tid,status='processing')
        try:
            load()
            if not t['results'].get('full',{}).get('text'):
                db.result(tid,'full',model.read(x))
            t=db.update(tid,status='complete')
        except Exception:
            db.update(tid,status='failed')
            raise
        finally:touched=time.monotonic()
        self.reply(200,{**t['results'],'full':decorate(t['reference'],t['results']['full'],raw),'id':tid})

if __name__=='__main__':
    http=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    threading.Thread(target=release,daemon=True).start()
    print(URL,flush=True)
    try:http.serve_forever()
    except KeyboardInterrupt:pass
