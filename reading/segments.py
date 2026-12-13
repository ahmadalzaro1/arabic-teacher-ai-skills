"""Non-overlapping speech windows. Return original sample offsets for replay."""
import numpy as np
RATE=16000
MAX_SECONDS=300
def windows(x):
    if len(x)<=RATE*30:
        yield 0,len(x)
        return
    frame=RATE//50
    energy=np.sqrt(np.mean(np.pad(x,(0,(-len(x))%frame)).reshape(-1,frame)**2,axis=1))
    # Keep very quiet speech. Prefer long low-energy gaps, with a quietest-frame
    # fallback for a reader who never pauses. Never drop samples between windows.
    threshold=max(.0004,min(.004,np.percentile(energy,90)*.055))
    active=np.flatnonzero(energy>=threshold)
    if not len(active):return
    start=max(0,int(active[0])-20)
    end=min(len(energy),int(active[-1])+21)
    while end-start>1500:
        lo,hi=start+750,start+1400
        region=energy[lo:hi]
        edges=np.flatnonzero(np.diff(np.r_[False,region<threshold,False])).reshape(-1,2)
        gaps=[(min(b-a,30),b,a) for a,b in edges if b-a>=5]
        if gaps:
            _,b,a=max(gaps)
            split=lo+int((a+b)//2)
        else:
            split=lo+int(np.argmin(np.convolve(region,np.ones(4),'valid')))+2
        yield start*frame,split*frame
        start=split
    yield start*frame,min(len(x),end*frame)

def speech_parts(x):
    for start,end in windows(x):
        if len(x)>RATE*30:
            # Remove silence only at a window's edges with 400 ms of context.
            idx=np.flatnonzero(abs(x[start:end])>.001)
            if not len(idx):continue
            base=start
            start=max(start,base+int(idx[0])-6400)
            end=min(end,base+int(idx[-1])+6401)
        if end-start>=3200:yield start,end

def last_onset(x,span):
    """Locate a substantial internal break inside one timed token."""
    if not span or span[1]-span[0]<.8:return
    start,stop=[round(t*RATE) for t in span]
    size=RATE//100
    y=x[start:stop]
    level=np.sqrt(np.mean(y[:len(y)//size*size].reshape(-1,size)**2,axis=1))
    silence=level<max(.0005,min(.006,float(level.max())*.04))
    gaps=np.flatnonzero(np.diff(np.r_[False,silence,False])).reshape(-1,2)
    for left,right in reversed(gaps):
        if right-left>=28 and (~silence[:left]).sum()>=8 and (~silence[right:]).sum()>=15:
            return (start+int(right)*size)/RATE
