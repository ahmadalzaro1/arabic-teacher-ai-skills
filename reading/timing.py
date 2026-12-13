"""Use only the local Cohere Nano acoustic encoder/heads to time Tashkeel's words."""
from pathlib import Path
from scoring import words, bare

class Timer:
    def __init__(self,device):
        import torch
        from transformers import AutoProcessor,AutoModelForSpeechSeq2Seq
        root=Path(__file__).resolve().parent/'models/asr'
        self.device=device
        self.processor=AutoProcessor.from_pretrained(root,local_files_only=True)
        self.model=AutoModelForSpeechSeq2Seq.from_pretrained(root,local_files_only=True,
            dtype=torch.bfloat16 if device=='mps' else torch.float32,
            attn_implementation='eager').eval().to(device)

    def locate(self,x,text):
        import torch
        from numpy import max as peak
        seq=[bare(w) for w in words(text)]
        if not seq:return []
        p,m=self.processor,self.model
        with torch.inference_mode():
            inp=p.apply_transcription_request([x],language='ar',transcript_mode='verbatim').to(self.device,dtype=m.dtype)
            cfg=m.config.alignment_head_config
            enc=m.model.encoder(inp.input_features,attention_mask=inp.attention_mask,
                output_hidden_states=[cfg.word_timestamp_layer+1,cfg.word_boundary_layer+1])
            logits=m.get_alignment_logits(enc,inp.input_features,inp.attention_mask)
            out=p.align_word_timestamps([' '.join(seq)],logits,inp.attention_mask,
                language='ar',audio_chunk_index=inp.audio_chunk_index)[0]
        # Never shift subsequent words to fill holes in the acoustic alignment.
        missing={w['index'] for w in out['unaligned_words']}
        if len(seq)!=len(out['chunks'])+len(missing):return []
        chunks=iter(out['chunks'])
        intervals=[None]*len(seq)
        last=0
        for i,word in enumerate(seq):
            if i in missing:continue
            chunk=next(chunks)
            if chunk['text']!=word:return []
            a,b=map(float,chunk['timestamp'])
            b=min(b,len(x)/16000)
            if not (last<=a<b and .045<=b-a<=3):continue
            if peak(abs(x[int(a*16000):int(b*16000)]))<.001:continue
            intervals[i]=[a,b]
            last=b
        return intervals
