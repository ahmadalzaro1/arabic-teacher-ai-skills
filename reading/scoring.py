"""Reviewed events. Positions refer to reference words, independent of target intent."""
import re, unicodedata as ud
from collections import Counter
MODELS=('full',)
OUTCOMES=('caught','missed','different','false_alarm','correct','unclear','unsupported','unavailable','excluded')
def words(s):
    return re.findall('[ء-غف-ي][ء-غف-يً-ْ]*',ud.normalize('NFC',s).replace('ـ',''))
def bare(w):return re.sub('[ً-ْ]','',w)
def align(a,b,indices=None):
    # Base-word distance first. Prefer exact vowel matches to disambiguate repeats.
    n,m=len(a),len(b)
    x=list(map(bare,a)); y=list(map(bare,b))
    d=[[0]*(m+1) for _ in range(n+1)]
    for i in range(n+1):d[i][0]=i*1000
    for j in range(m+1):d[0][j]=j*1000
    def cost(i,j):return 1000 if x[i]!=y[j] else int(a[i]!=b[j])
    for i in range(1,n+1):
        for j in range(1,m+1):
            d[i][j]=min(d[i-1][j]+1000,d[i][j-1]+1000,d[i-1][j-1]+cost(i-1,j-1))
    i,j=n,m; mapped=['']*n; extra=[[] for _ in range(n+1)]
    while i or j:
        if j and d[i][j]==d[i][j-1]+1000:
            j-=1;extra[i].insert(0,b[j])
        elif i and d[i][j]==d[i-1][j]+1000:i-=1
        else:
            i-=1;j-=1;mapped[i]=b[j]
            if indices is not None:indices[i]=j
    return mapped,extra
def glyphs(s):return re.findall('[ء-غف-ي][ً-ْ]*',s)
def classify(ref,truth,hyp,letters_only):
    # A missing word is a deletion, an unmarked vowel is lack of evidence.
    a,b,c=map(bare,(ref,truth,hyp))
    if a!=b:
        return 'caught' if b==c else 'missed' if a==c else 'different'
    marks=[(r,t) for r,t in zip(glyphs(ref),glyphs(truth)) if len(r)>1]
    if any(len(t)==1 for r,t in marks):return 'unclear'
    changed=any(r!=t for r,t in marks)
    if changed and letters_only:return 'unsupported'
    if a!=c:return 'different' if changed else 'false_alarm'
    if letters_only:return 'correct'
    triples=[(r,t,h) for r,t,h in zip(glyphs(ref),glyphs(truth),glyphs(hyp)) if len(r)>1]
    if any(len(h)==1 for r,t,h in triples):return 'unclear'
    if changed:
        targets=[(r,t,h) for r,t,h in triples if r!=t]
        if all(h==t for r,t,h in targets):return 'caught'
        if all(h==r for r,t,h in targets):return 'missed'
        return 'different'
    return 'false_alarm' if any(r!=h for r,t,h in triples) else 'correct'
def evaluate(take):
    review=take.get('review')
    if not review:return []
    truth=review['heard']
    if take.get('version',1)>=2:
        from practice import practice
        truth=practice(take['reference'],truth)['text']
    a=words(take['reference']);actual,extra=align(a,words(truth))
    skip=set(review.get('skip',[]))
    rows=[]
    for model in MODELS:
        out=take['results'].get(model) or {}
        b=words(out.get('practice',out).get('text',''))
        missing=bool(out.get('error')) or not b
        indices={}
        uncertain=set(out.get('practice',{}).get('uncertain',[]))
        mapped,add=align(a,b,indices) if not missing else (['']*len(a),[[] for _ in range(len(a)+1)])
        def emit(pos,kind,r,t,h,excluded=False):
            if excluded:outcome='excluded'
            elif missing:outcome='unavailable'
            elif kind!='extra' and indices.get(pos-1) in uncertain:outcome='unclear'
            else:outcome=classify(r,t,h,model.startswith('cohere'))
            rows.append(dict(take=take['id'],date=take['date'],model=model,position=pos,kind=kind,reference=r,heard=t,output=h,outcome=outcome))
        for i,(r,t,h) in enumerate(zip(a,actual,mapped),1):
            kind='omission' if not t else 'word' if bare(t)!=bare(r) else 'vowel' if any(len(g)>1 and g!=v for g,v in zip(glyphs(r),glyphs(t))) else 'clean'
            emit(i,kind,r,t,h,i in skip)
        # One insertion event per gap. Do not inflate true negatives with empty gaps.
        for gap,(x,y) in enumerate(zip(extra,add)):
            if x or y:emit(gap,'extra','',' '.join(x),' '.join(y),gap in skip or gap+1 in skip)
    return rows
def summary(rows):
    return {m:dict(Counter(r['outcome'] for r in rows if r['model']==m)) for m in MODELS}
