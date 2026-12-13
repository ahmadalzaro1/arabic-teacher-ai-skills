from pathlib import Path
import numpy as np,sys,json
sys.path.insert(0,str(Path(__file__).parent.parent))
from listening import build,words,Sound
def fixture(text,heard):
    raw=words(heard)
    x=np.zeros(len(raw)*16000,dtype=np.float32)
    for i in range(len(raw)):x[i*16000:i*16000+8000]=.1
    t=dict(text=heard,times=[[i,i+.5] for i in range(len(raw))])
    return build(text,t,x)
def test():
    v=fixture('قَرَأَ عُمَرُ كِتَابًا','قَرَأَ قَرَأَ عُمَرُ كِتَابًا')
    assert [a['index'] for a in v['attempts'][0]]==[0,1]
    v=fixture('سَلْمَى رَأَتْ سَلْمَى','سَلْمَى رَأَتْ سَلْمَى')
    assert not v['attempts']
    v=fixture('سَلْمَى','سَ سَلْ سُلْمَى سَلْمَى')
    assert len(v['attempts'][0])==4 and v['main'][0]['index']==3
    v=fixture('أكل عمر تفاحة ثم شرب ماء','أكل عمر تفاحة ثم شرب ماء أكل عمر تفاحة')
    assert v['passes']==2 and v['selected']==1 and v['main'][4]['index']==4
    v=fixture('أكل عمر تفاحة ثم شرب ماء','أكل عمر تفاحة ثم شرب ماء أكل عمر تفاحة ثم شرب ماء')
    assert v['passes']==2 and v['selected']==2 and v['main'][4]['index']==10
    v=fixture('سَلْمَى تَقْرَأُ كِتَابًا فِي الْحَدِيقَةِ','سَلْمَى تَقْرَأُ')
    assert v['last']==1
    v=fixture('سَلْمَى','سَلْمَى سَ')
    assert v['main'][0]['index']==0 and v['main'][0]['unclear']
    v=fixture('سَلْمَى','سَ لْ مَى')
    assert v['main'][0]['unclear']
    # Speech following a stop closure, then a different word.
    x=np.zeros(16000*3,dtype=np.float32)
    x[800:7200]=.1;x[11360:15520]=.08;x[24000:29000]=.16
    v=build('بَذْرَةً فِي',dict(text='بَذْرَةً فِي',times=[[.05,.45],[1.5,1.82]]),x)
    assert .97<v['main'][0]['cut'][1]<1.5
    v=build('تُحِبُّ سَلْمَى الْقِرَاءَةَ',dict(text='تُحِبُّ سَلْمَى الْقِرَاءَةَ',times=[[0,.4],None,[1.5,1.9]]),x)
    assert v['main'][1]['estimated']
    # A weak shared onset is playable only when the independent next window agrees.
    x=np.zeros(16000*5,dtype=np.float32)
    x[8000:24000]=.15;x[40000:61000]=.15
    raw=dict(text='وينطلق',times=[None])
    seq=iter(['ويمض','وينزلق'])
    v=build('وينطلق',raw,x,lambda _:next(seq))
    assert v['attempts'][0][0]['partial'] and v['main'][0]['cut'][0]>2
    seq=iter(['ويمض','سالم'])
    v=build('وينطلق',raw,x,lambda _:next(seq))
    assert not v['attempts']
    print('PASS reading attempts, distinct names, full and partial restarts, cutoffs, delayed audio')
test()

