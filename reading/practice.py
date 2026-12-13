"""Conservative reading practice view. Never replace the raw transcript or audio."""
from scoring import words,bare

NAMES=dict(zip('ألف باء تاء ثاء جيم حاء خاء دال ذال راء زاي سين شين صاد ضاد طاء ظاء عين غين فاء قاف كاف لام ميم نون هاء واو ياء'.split(),'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'))
def fragment(w,target):
    # A spoken letter name may denote the final alif maqṣūra.
    if w in ('ياء','ألف') and target.endswith('ى'):return 'ى'
    return NAMES.get(w,w)

def practice(reference,text,times=(),interrupted=()):
    target=list(map(bare,words(reference)))
    tokens=words(text)
    bases=list(map(bare,tokens))
    n,m=len(target),len(tokens)
    # Minimum word edits. On a tie take a match from the right, independent
    # of vowels: an earlier correct attempt cannot mask a later wrong one.
    d=[list(range(m+1))]
    joins={}
    for i,x in enumerate(target,1):
        above=d[-1];row=[i]
        for j,y in enumerate(bases,1):
            best=min(above[j]+1,row[-1]+1,above[j-1]+(x!=y))
            if len(x)>=3 and x!=y and x.endswith(fragment(y,x)):
                suffix=fragment(y,x)
                for k in range(j-2,max(-1,j-17),-1):
                    suffix=fragment(bases[k],x)+suffix
                    if not x.endswith(suffix):break
                    if x==suffix:
                        if above[k]+j-k-1<best:
                            best=above[k]+j-k-1;joins[i,j]=k
                        break
            row.append(best)
        d.append(row)
    i,j=n,m
    matched=set();parts={};position={};attempts={}
    while i or j:
        if i and j and target[i-1]==bases[j-1] and d[i][j]==d[i-1][j-1]:
            i-=1;j-=1;matched.add(j);position[j]=i
        elif (i,j) in joins:
            k=joins[i,j];i-=1;parts[k]=(j,target[i]);j=k
        elif j and d[i][j]==d[i][j-1]+1:j-=1
        elif i and d[i][j]==d[i-1][j]+1:i-=1
        else:i-=1;j-=1
    # Remove only preceding attempts supported by a completed word or phrase.
    # A legitimate second occurrence in the printed text is itself matched.
    # Near an interrupted token the decoder can attach sounds to a neighbour.
    # Hold a neighbouring base-word mismatch, but keep intact words available
    # for vowel comparison even immediately before or after a hesitation.
    review=set(interrupted)
    for index in interrupted:
        for neighbour in (index-1,index+1):
            if 0<=neighbour<m and neighbour not in matched:review.add(neighbour)
    # Each link is between a printed position and one raw token occurrence.
    # Do not group by spelling: a name can recur later on the same page.
    def link(final,prior):
        slots=attempts.setdefault(position[final],[final])
        slots.append(prior)
    drop=set()
    for end in sorted(matched):
        begin=end
        while begin and begin-1 not in matched and begin-1 not in drop:
            first=begin
            for length in range(min(12,begin,m-end),0,-1):
                if not all(end+r in matched for r in range(length)):continue
                if any(k in matched or k in parts for k in range(begin-length,begin)):continue
                if bases[begin-length:begin]==bases[end:end+length]:
                    for offset in range(length):link(end+offset,begin-length+offset)
                    begin-=length;break
            if begin==first:
                # A partial onset ("سَ ... سَلْ") or a sequence of sounds
                # ("سَ لْ مَى") directly before a complete attempt.
                prefix=''
                for k in range(begin-1,max(-1,begin-17),-1):
                    if k in matched or k in parts:break
                    prefix=fragment(bases[k],bases[end])+prefix
                    if len(prefix)>len(bases[end]):break
                    if bases[end].startswith(prefix) and (len(prefix)<len(bases[end]) or k<begin-1):
                        for part in range(k,begin):link(end,part)
                        begin=k;break
            if begin==first:break
            drop.update(range(begin,first))
    out=[];cuts=[];groups=[];uncertain=[]
    k=0
    while k<m:
        if k in drop:k+=1;continue
        end,word=parts.get(k,(k+1,tokens[k]))
        # A split-only word has evidence for the letters, not for connected
        # pronunciation. Leave it unmarked to request listening rather than praise.
        if end>k+1:groups.append([k,end])
        if end>k+1 or k in review:uncertain.append(len(out))
        t=None
        if len(times)==m and times[k] and times[end-1]:
            t=[times[k][0],times[end-1][1]]
        out.append(word);cuts.append(t)
        k=end
    history={}
    for index,slots in attempts.items():
        history[index]=[dict(text=tokens[j],index=j,cut=times[j] if len(times)==m else None,
                            partial=bases[j]!=target[index],unclear=j in review)
                        for j in sorted(set(slots))]
    return dict(attempts=history,text=' '.join(out),times=cuts,earlier=sorted(drop),split=groups,uncertain=uncertain,review=sorted(review))
