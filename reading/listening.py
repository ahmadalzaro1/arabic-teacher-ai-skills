"""Display-only alignment for child reading. Never change transcripts or reviewed scores."""
from difflib import SequenceMatcher
from functools import lru_cache
import re
import numpy as np
from scoring import words, bare, glyphs
from practice import practice

RATE = 16000

def shape(token):
    # For finding positions only. Never use these folds to accept a pronunciation.
    return bare(token).translate(str.maketrans("أإآىة", "ااايت"))

@lru_cache(maxsize=8192)
def similarity(x, y):
    if x == y:
        return 1.
    if not x or not y or len(x) > 80 or len(y) > 80:
        return 0.
    return SequenceMatcher(None, x, y, autojunk=False).ratio()

def passages(target, spoken):
    """Only rewind a passage after multiple anchors, never on a single repeated name."""
    n = len(target)
    start = 0
    if n >= 4:
        for j in range(3, len(spoken)-2):
            if j-start < max(3, n//3) or spoken[j] != target[0]:
                continue
            probe = spoken[j:j+min(n,6)]
            strong = sum(similarity(x,y) >= .75 for x,y in zip(target,probe))
            # A deliberately repeated line in print is a new occurrence.
            if any(target[k:k+len(probe)]==probe for k in range(1,n-len(probe)+1)):
                continue
            if strong >= min(4,len(probe)) and any(spoken[q] in target[2:] for q in range(start,j)):
                yield start,j
                start = j
    yield start,len(spoken)

def pair(target, heard):
    """Monotonic weighted edits inside a pass. Near matches resist cascading substitutions."""
    n,m = len(target),len(heard)
    path = [bytearray(m+1) for _ in range(n+1)]
    above = list(range(m+1))
    for i,x in enumerate(target,1):
        row = [i]
        for j,y in enumerate(heard,1):
            sim = similarity(x,y)
            cost = 0 if sim==1 else 1.35 - 1.12*sim
            diag = above[j-1]+cost
            skip,extra = above[j]+1,row[-1]+1
            if diag<=min(skip,extra)+1e-8:
                row.append(diag)
            elif extra<=skip:
                path[i][j]=1
                row.append(extra)
            else:
                path[i][j]=2
                row.append(skip)
        above=row
    match={}; extras=[]
    i,j=n,m
    while i or j:
        if j and (not i or path[i][j]==1):
            j-=1
            extras.append((j,i))
        elif not j or path[i][j]==2:
            i-=1
        else:
            i-=1;j-=1
            match[i]=j
    return match,extras

def group_pass(target, tokens, events, pass_no):
    # Retain exact repeated phrases, letter names and split spellings from the original parser.
    p = practice(' '.join(target), ' '.join(tokens))
    split=dict((a,b) for a,b in p['split'])
    drop=set(p['earlier'])
    history={items[-1]['index']:[z['index'] for z in items[:-1]] for items in p['attempts'].values()}
    grouped=[]
    joined=words(p["text"])
    j=0
    while j<len(tokens):
        if j in drop:
            j+=1
            continue
        entry=events[j]
        end=split.get(j,j+1)
        if end>j+1:
            entry=dict(entry,text=' '.join(tokens[j:end]),unclear=True,partial=True)
            last=events[end-1]['cut']
            entry['cut']=[entry['cut'][0],last[1]] if entry['cut'] and last else None
        grouped.append(([events[q] for q in history.get(j,[])]+[entry],shape(joined[len(grouped)])))
        j=end
    hyp=[g[1] for g in grouped]
    ref=list(map(shape,target))
    matched,extra=pair(ref,hyp)
    slots=[[] for _ in target]
    # Do not let a noisy end to an incomplete restart jump to unrelated words.
    if pass_no>1:
        anchor=max((i for i,j in matched.items() if similarity(ref[i],hyp[j])>=.73),default=-1)
        for i,j in list(matched.items()):
            if i>anchor and similarity(ref[i],hyp[j])<.43:
                for e in grouped[j][0]:e['unplaced']=True
                del matched[i]
    for i,j in matched.items():
        slots[i].extend(grouped[j][0])
    # Associate nearby partial or variant attempts, never unrelated insertions.
    for j,gap in extra:
        y=hyp[j]
        opts=[]
        for i in [gap,gap-1]:
            if i not in matched:continue
            base=hyp[matched[i]]
            sim=max(similarity(y,ref[i]),similarity(y,base))
            if (grouped[j][0][-1].get('recovered') and grouped[j][0][-1]['partial']
                and grouped[j][0][-1]['index']==grouped[matched[i]][0][-1]['index']):
                opts.append((2.,i))
                continue
            if (sim>=.62 and min(len(y),len(ref[i]))>=2) or base.startswith(y) or ref[i].startswith(y):
                opts.append((sim,i))
        if opts:
            _,i=max(opts)
            slots[i].extend(grouped[j][0])
        else:
            # Keep unrelated or prompted speech out of the child's error count.
            for e in grouped[j][0]:e['unplaced']=True
    for i,group in enumerate(slots):
        group.sort(key=lambda e:(e['index'],0 if e.get('recovered') else 1))
        for e in group:
            y=shape(e['text'])
            if len(y)<len(ref[i]) and (ref[i].startswith(y) or any(shape(z['text']).startswith(y) and len(shape(z['text']))>len(y) for z in group)):
                e['partial']=True
            e['pass']=pass_no
    # Weak trailing matches after an unfinished reading are not evidence of skipped lines.
    if len(ref)>=4:
        anchors=[i for i,slot in enumerate(slots) if any(similarity(ref[i],shape(e['text']))>=.7 for e in slot)]
        last=anchors[-1] if anchors else -1
        for i in range(last+1,len(slots)):
            if not slots[i]:continue
            if (i>last+1 and not slots[i-1]) or (not anchors and len(hyp)<len(ref)*.5):
                for e in slots[i]:e['unplaced']=True
                slots[i]=[]
    return slots

class Sound:
    def __init__(self,x):
        self.x=x
        self.duration=len(x)/RATE
        # Ten millisecond frames. Use a sustained quiet interval and a relative floor.
        f=np.pad(x,(0,(-len(x))%160)).reshape(-1,160)
        self.rms=np.sqrt(np.mean(f*f,axis=1))
        self.zcr=(f[:,1:]*f[:,:-1]<0).sum(axis=1)
        self.level=max(.0006,min(.008,float(np.percentile(self.rms,94))*.035))
        self.active=self.rms>=self.level

    def runs(self,a,b,gap=12,least=5):
        lo=max(0,round(a*100));hi=round(b*100)
        t=np.flatnonzero(self.active[lo:hi])+lo
        if not len(t):return []
        return [(int(s[0])/100,(int(s[-1])+1)/100) for s in np.split(t,np.flatnonzero(np.diff(t)>gap)+1) if len(s)>=least]

    def edge(self,at):
        # A release burst followed by a vowel can straddle the predicted boundary.
        # Look for the next dip or spectral transition, stopping before a new syllable.
        i=round(at*100)
        rms=self.rms; z=self.zcr
        if i<6 or i+30>=len(rms):return at
        burst=np.flatnonzero(z[i-6:i+4]>22)
        if not len(burst):return at
        for j in range(i+12,i+30):
            if z[j]<15 and z[j-6:j].mean()>23:
                return min(i+16,j)/100
        seg=rms[i+11:i+24]
        j=i+11+int(np.argmin(seg))
        if rms[j]<.78*rms[i:i+8].max() and np.mean(rms[j:j+6])>self.level:
            return (j-3)/100
        return at

    def refine(self,events):
        for j,e in enumerate(events):
            if not e['cut']:continue
            a,b=e['cut']
            following=events[j+1] if j+1<len(events) else None
            right=next((v['cut'][0] for v in events[j+1:] if v['cut']),self.duration)
            left=next((v['cut'][1] for v in reversed(events[:j]) if v['cut']),0)
            end=bare(e['text'])[-1:]
            linked=following and following['cut'] and right-b<.045
            if linked and end in ('ة','ت','د','ط','ض') and b-a>.42 and following['cut'][1]-right>.48:
                edge=self.edge(b)
                if edge>b:
                    b=right=edge
                    following['cut'][0]=edge
                    e['shared']=True
            if linked and end in ('ا','ى') and bare(following['text']).startswith('ب') and following['cut'][1]-right>.5:
                # A long vowel may occupy the start of the next nominal clip.
                start=round(b*100)
                region=self.rms[start:start+20]
                if len(region)==20 and region.min()>self.level:
                    dip=int(np.argmin(region[3:17]))+3
                    if region[dip]*1.8<region[dip+1:].max():
                        b=right=following['cut'][0]=(start+dip)/100
            if linked:e['connected']=True
            a=max(left,a-.045,0)
            # A final taa or tanwin can follow a quiet stop closure or a deliberate break.
            # Do not extend through the onset of a separately recognized token.
            delayed=end in ('ة','ت') or any(c in e['text'][-3:] for c in 'ًٌٍ')
            reach=.95 if delayed else .55
            # Avoid undoing a split by re-extending into an isolated next onset.
            until=min(right,b+reach,self.duration,e.pop('limit',self.duration))
            if following and not following['cut']:until=min(until,b+.84 if delayed else b+.1)
            tail=b
            for onset,offset in self.runs(b,until,gap=7,least=3):
                delay=onset-tail
                if delay>(.43 if delayed else .095):break
                if delay>.09 and (tail-b>.40 or offset-onset>.63):break
                if delay>.09:e['delayed']=True
                tail=offset
            stop=min(right,self.duration,tail+.065)
            e['cut']=[round(a,4),round(stop,4)]
            e['pause']=right-stop>.38 and not linked
            if stop>=until and until<right-.15 and tail>=until-.025:
                e['edgeRisk']=True

def event(text,index,cut=None,unclear=False):
    return dict(text=text,index=index,cut=cut,unclear=unclear,partial=False)

def recover(sound,events,decode):
    """Ask the local recognizer about unaccounted speech only. Never supply the printed word."""
    probes=[]
    for j,e in enumerate(events):
        if not e['cut']:continue
        if j and events[j-1]['cut']:
            prev=events[j-1]
            a,b=prev['cut'][1],e['cut'][0]
            if .86<=b-a<=4.2:
                spans=sound.runs(a,b,gap=39)
                if spans and max(t-s for s,t in spans)>.78 and sound.active[round(a*100):round(b*100)].sum()>65:
                    probes.append((j,a,b,False))
    for j,e in enumerate(events):
        if e['cut']:continue
        left=events[j-1]['cut'] if j else [0,0]
        right=events[j+1]['cut'] if j+1<len(events) else [sound.duration]*2
        if not left or not right:
            lo=next((v['cut'][1] for v in reversed(events[:j]) if v['cut']),0)
            hi=next((v['cut'][0] for v in events[j+1:] if v['cut']),sound.duration)
            if hi>lo:e['context']=[max(0,lo-.12),min(hi+.12,sound.duration)]
            continue
        a,b=left[1],right[0]
        if not .25<b-a<12:continue
        spans=sound.runs(a,b, gap=40,least=10)
        if not spans:continue
        # A single missing token can safely be heard with its entire local context.
        e['context']=[max(0,round(a-.12,3)),min(sound.duration,round(b+.12,3))]
        if len(spans)==1:
            e['cut']=[max(a,spans[0][0]-.06),min(b,spans[0][1]+.09)]
            e['estimated']=True
        else:
            probes.append((j,a,b,True))
    enriched={};count=0
    reserve=int(any(e['cut'] and e['cut'][1]-e['cut'][0]>1.6 and shape(e['text'])==shape(events[j+1]['text']) for j,e in enumerate(events[:-1])))
    for j,a,b,missing in sorted(probes,key=lambda v:(not v[3],v[2]-v[1])):
        if not decode or count>=5-reserve:break
        e=events[j]
        if b-a>9 and j+1<len(events) and shape(e['text'])==shape(events[j+1]['text']) and e['unclear']:continue
        limit=None
        windows=[(a,b)]
        if missing:
            spans=sound.runs(a,b,gap=39,least=10)
            anchors=[(s,t) for s,t in sound.runs(a,b,gap=15,least=26) if t-s>.58]
            if len(spans)>3 and len(anchors)==2:
                # A child may stop between individual sounds. Retain the short pieces
                # following each strong onset, separated by the next strong onset.
                split=anchors[1][0]-.13
                end=spans[-1][1]
                # Leave a short, isolated onset just before the next word in context.
                if (end>b-1.15 and end-spans[-1][0]<.62 and
                    spans[-1][0]-spans[-2][1]>.46 and spans[-2][1]>anchors[1][1]+.35):
                    end=spans[-2][1]
                    limit=(end+spans[-1][0])/2
                windows=[(max(a,anchors[0][0]-.18),split),(split,min(b,end+.14))]
            elif len(spans)>3 and len(anchors)==1:
                windows=[(max(a,anchors[0][0]-.12),min(b,anchors[0][1]+.13))]
            elif len(spans)>3:continue
            else:windows=[(max(a,s-.09),min(b,t+.13)) for s,t in spans if t-s>=.42]
        possible_start=None
        for s,t in windows:
            if count>=5-reserve:break
            count+=1
            try:
                heard=words(decode(sound.x[round(s*RATE):round(t*RATE)]))
            except Exception:
                continue
            if len(heard)!=1:continue
            value=heard[0];key=shape(value)
            if len(key)<2:continue
            match=similarity(shape(e['text']),key)
            if missing and (match>=.56 or shape(e['text']).startswith(key) or
                            (len(key)>=4 and shape(e['text'])[:3]==key[:3]) or
                            (s<windows[-1][0] and match>=.45 and shape(e['text'])[:2]==key[:2])):
                if possible_start and match>=.8:
                    enriched.setdefault(j,[]).append(possible_start)
                piece=event(value,j,[s,t],True)
                if limit and s==windows[-1][0]:piece["limit"]=limit
                if match<.73:piece['partial']=True
                enriched.setdefault(j,[]).append(piece)
            elif (missing and len(windows)==2 and s==windows[0][0] and
                  3<=len(key)<len(shape(e['text'])) and match>=.4 and
                  shape(e['text'])[:2]==key[:2] and windows[1][0]-t>.45):
                # A weak shared onset is for playback only, subject to a strong second read.
                possible_start=dict(event(value,j,[s,t],True),partial=True)
            elif not missing and match>=.77 and len(key)>=3:
                enriched.setdefault(j,[]).append(event(value,j,[s,t],True))
    # Re-check the start of a long timed token if its own first half
    # sounds like a separate attempt. Require an independent lexical match.
    def adjacent(j):
        return j+1<len(events) and shape(events[j]['text'])==shape(events[j+1]['text'])
    for j in sorted(range(len(events)),key=lambda j:not adjacent(j)):
        e=events[j]
        if not decode or count>=5 or not e['cut']:continue
        a,b=e['cut']
        if b-a<1.6 or j in enriched:continue
        spans=sound.runs(a,b,gap=42,least=20)
        if len(spans)!=2 or min(t-s for s,t in spans)<.56:continue
        if not (e['unclear'] or adjacent(j)):continue
        s,t=spans[0];count+=1
        try:heard=words(decode(sound.x[round(s*RATE):round((t+.1)*RATE)]))
        except Exception:continue
        if len(heard)==1 and len(shape(heard[0]))>=3 and similarity(shape(e['text']),shape(heard[0]))>=(.76 if adjacent(j) else .94):
            enriched[j]=[event(heard[0],j,[s,t+.09],True)]
            e['cut']=[spans[1][0],b]
    out=[]
    for j,e in enumerate(events):
        added=enriched.get(j,[])
        if added and not e['cut']:
            # Keep the first-pass transcript as independent evidence for the final attempt.
            result=added.pop()
            if result['partial'] and not added:
                # A fragment alone cannot stand in for the whole untimed word.
                added.append(result)
            else:
                e['cut']=result['cut']
                if 'limit' in result:e['limit']=result['limit']
                e['estimated']=True
                if result['partial'] or similarity(shape(result['text']),shape(e['text']))<.75:
                    e['unclear']=True
        for z in added:
            z['recovered']=True
            out.append(z)
        out.append(e)
    return out

def build(reference,raw,x,decode=None):
    target=words(reference)
    transcript=words(raw.get('text',''))
    if not target or not transcript or len(x)<160:return None
    if len(target)>250 or len(transcript)>1800:return None
    times=raw.get('times') or []
    held=set(raw.get('interrupted',[]))
    events=[];last=0.
    sound=Sound(x)
    for i,w in enumerate(transcript):
        t=times[i] if len(times)==len(transcript) else None
        cut=None
        if t and last<=t[0]<t[1]<=sound.duration+.001:
            cut=[float(t[0]),min(sound.duration,float(t[1]))]
            last=cut[1]
        events.append(event(w,i,cut,i in held))
    events=recover(sound,events,decode)
    sound.refine(events)
    blocks=[]
    for number,(a,b) in enumerate(passages(list(map(shape,target)),[shape(e['text']) for e in events]),1):
        block=group_pass(target,[e['text'] for e in events[a:b]],events[a:b],number)
        blocks.append(block)
    # A partial re-read does not replace a more complete pass. All attempts remain playable.
    def coverage(group):
        return sum(any(not e['partial'] for e in slot) for slot in group)
    chosen=max(range(len(blocks)),key=lambda i:(coverage(blocks[i]),i))
    primary=blocks[chosen]
    main=[];history={};contexts={}
    for i,slot in enumerate(primary):
        trials=[e for group in blocks for e in group[i]]
        if len(trials)>1:history[i]=trials
        selected=next((e for e in reversed(slot) if not e['partial']),slot[-1] if slot else None)
        if selected and selected!=slot[-1]:selected['unclear']=True
        if selected and selected.get('context') and not selected['cut']:contexts[i]=selected['context']
        main.append(selected)
    last=max((i for i,e in enumerate(main) if e),default=-1)
    for i,entry in enumerate(main):
        if i>last or (entry and entry['cut']) or i in contexts:continue
        before=next((e['cut'][1] for e in reversed(main[:i]) if e and e['cut']),0)
        after=next((e['cut'][0] for e in main[i+1:] if e and e['cut']),sound.duration)
        if before<after:contexts[i]=[max(0,before-.55),min(after+.55,sound.duration)]
    return dict(main=main,attempts=history,contexts=contexts,passes=len(blocks),selected=chosen+1,
                unplaced=sum(1 for e in events if e.get('unplaced')),last=last)

