from pathlib import Path
import os,time
os.environ.update(HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TOKENIZERS_PARALLELISM='false',TRANSFORMERS_VERBOSITY='error',HF_HUB_DISABLE_PROGRESS_BARS='1')
weights=Path(__file__).resolve().parent/'models/tashkeel3-full'
class Reader:
 def __init__(self,device=None):
    start=time.monotonic()
    import torch
    from transformers import AutoProcessor,AutoModelForSpeechSeq2Seq
    torch.set_num_threads(4)
    self.device=device or ('mps' if torch.backends.mps.is_available() else 'cpu')
    self.p=AutoProcessor.from_pretrained(weights,local_files_only=True)
    self.m=AutoModelForSpeechSeq2Seq.from_pretrained(weights,local_files_only=True,dtype=torch.bfloat16 if self.device=='mps' else torch.float32,attn_implementation='eager').eval().to(self.device)
    if self.device=='mps':torch.mps.synchronize()
    self.timer=None
    self.load=round(time.monotonic()-start,3)
 def read(self,x):
    from segments import RATE,speech_parts,last_onset
    from scoring import words
    start=time.monotonic()
    pieces=[];times=[];spans=[]
    for a,b in speech_parts(x):
        chunk=x[a:b]
        text=self.transcribe(chunk)
        n=len(words(text))
        if not n:continue
        aligned=self.align(chunk,text)
        if len(aligned)!=n:aligned=[None]*n
        spans.append([a/RATE,b/RATE,len(times),n])
        times.extend([round(t[0]+a/RATE,5),round(t[1]+a/RATE,5)] if t else None for t in aligned)
        pieces.append(text)
    # A long internal silence can indicate that the recognizer merged
    # several attempts. Keep its audio but mark this token for review.
    interrupted=[i for i,t in enumerate(times) if last_onset(x,t) is not None]
    return dict(text=' '.join(pieces),times=times,interrupted=interrupted,segments=spans,seconds=round(time.monotonic()-start,3),device=self.device)

 def transcribe(self,x):
    import torch
    with torch.inference_mode():
        inp=self.p.apply_transcription_request([x],language='ar').to(self.device,dtype=self.m.dtype)
        ids=inp['decoder_input_ids']
        special=self.p.tokenizer.convert_tokens_to_ids('<|spltoken2|>')
        inp['decoder_input_ids']=torch.cat([ids,torch.full_like(ids[:,:1],special)],dim=1)
        seq=self.m.generate(**inp,max_new_tokens=int(30*len(x)/16000)+16)
        text=self.p.decode(seq,skip_special_tokens=True,audio_chunk_index=inp['audio_chunk_index'])[0]
    return text

 def align(self,x,text):
    try:
        if self.timer is None:
            from timing import Timer
            self.timer=Timer(self.device)
        return self.timer.locate(x,text)
    except Exception as error:
        # A failed timing pass must not erase a valid transcription or its feedback.
        print("Timing unavailable",type(error).__name__,flush=True)
        return []
