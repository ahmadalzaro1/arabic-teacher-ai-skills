from pathlib import Path
import hashlib, os, datetime, json, re, secrets, threading, base64, csv, io
from scoring import words, evaluate, summary, MODELS
TEST=os.environ.get('SALMA_TEST')=='1'
BASE=Path(__file__).resolve().parent/('test-recordings' if TEST else 'recordings')
BASE.mkdir(mode=0o700,exist_ok=True)
lock=threading.RLock()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')
def validate(ok):
    if not ok:raise ValueError('invalid')
def folder(tid):
    validate(isinstance(tid,str) and re.fullmatch('[0-9a-f]{32}',tid))
    return BASE/tid
def store(p,b):
    temp=p.with_name('.'+p.name+'.'+secrets.token_hex(6))
    with temp.open('xb') as f:
        f.write(b);f.flush();os.fsync(f.fileno())
    os.replace(temp,p)
def save(t):
    t['scores']=evaluate(t)
    store(folder(t['id'])/'take.json',json.dumps(t,ensure_ascii=False,indent=2,allow_nan=False).encode())
    return t
def read(tid):return json.loads((folder(tid)/'take.json').read_bytes())
def audio(t):
    b=(folder(t['id'])/'reading.wav').read_bytes()
    validate(hashlib.sha256(b).hexdigest()==t['sha256'])
    return b
def create(info,raw,wav):
    ref=info['reference'];plan=info.get('plan');mode=info['mode']
    validate(isinstance(ref,str) and len(ref)<=1800 and 1<=len(words(ref))<=250 and mode in ['word','sentence','passage'])
    if plan is not None:
        validate(isinstance(plan,dict) and isinstance(plan['i'],int) and 0<=plan['i']<len(words(ref)) and len(plan['said'])<=60)
        plan=dict(i=plan['i'],said=plan['said'],expected=words(ref)[plan['i']])
    tid=secrets.token_hex(16);p=folder(tid);p.mkdir(mode=0o700)
    t=dict(version=2,id=tid,date=now(),reference=ref,plan=plan,mode=mode,duration=len(raw)/64000,
           sha256=hashlib.sha256(wav).hexdigest(),pcm_sha256=hashlib.sha256(raw).hexdigest(),
           audio='reading.wav',status='saved',results={},review=None,reviews=[],cloud='offline',
           models={'full':'NAMAA Tashkeel-3 Full, direct'})
    store(p/'reading.wav',wav);store(p/'input.f32',raw)
    return save(t)
def pcm(t):
    raw=(folder(t['id'])/'input.f32').read_bytes()
    validate(hashlib.sha256(raw).hexdigest()==t['pcm_sha256'])
    return raw
def update(tid,**kw):
    with lock:
        t=read(tid);t.update(kw);return save(t)
def result(tid,key,result):
    with lock:
        t=read(tid)
        if key=='full' and t.get('version',1)>=2:
            from practice import practice
            result['practice']=practice(t['reference'],result['text'],result.get('times',[]),result.get('interrupted',[]))
        if key in t['results']:t.setdefault('prior_outputs',[]).append([key,t['results'][key]])
        t['results'][key]=dict(result,processed=now())
        return save(t)
def review(tid,d):
    with lock:
        t=read(tid);heard=d['heard'].strip();skip=d['skip']
        validate(len(heard)<=14000 and 0<len(words(heard))<=1600)
        validate(isinstance(skip,list) and all(type(i)==int and 1<=i<=len(words(t['reference'])) for i in skip))
        validate(d['revision']==len(t['reviews']))
        r=dict(heard=heard,skip=skip,at=now())
        t['review']=r;t['reviews'].append(r)
        return save(t)
def index():
    rows=[];items=[];bad=0;paired=[]
    for p in BASE.glob('*/take.json'):
        try:
            t=read(p.parent.name)
            items.append({**{k:t[k] for k in ('date','id','duration','mode','reference','status','cloud')},'reviewed':bool(t['review']),'count':sum(bool(v.get('text')) for v in t['results'].values())})
            rows.extend(t['scores'])
            if all(t['results'].get(k,{}).get('text') for k in MODELS):paired.extend(t['scores'])
        except (KeyError,ValueError,OSError):bad+=1
    items.sort(key=lambda t:t['date'],reverse=True)
    return dict(items=items,totals=summary(rows),paired=summary(paired),bad=bad),rows
def report():
    _,rows=index()
    out=io.StringIO();w=csv.writer(out)
    fields=['take','date','model','position','kind','reference','heard','output','outcome']
    w.writerow(fields)
    for r in rows:w.writerow([r[k] for k in fields])
    return out.getvalue().encode('utf-8-sig')
