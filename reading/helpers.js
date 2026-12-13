function node(parent,tag,txt,cls){
 const e=document.createElement(tag);e.textContent=txt||'';if(cls)e.className=cls;parent.append(e);return e
}
function button(parent,txt,fn){const b=node(parent,'button',txt);b.onclick=fn;return b}
const tokens=s=>s.normalize('NFC').match(/[ء-غف-ي][ء-غف-يً-ْ]*/gu)||[]
const bare=w=>w.replace(/[ً-ْ]/g,'')
const glyphs=w=>w.match(/[ء-غف-ي][ً-ْ]*/gu)||[]
// Match the teacher's base-word alignment. Preserve the reference index even when
// the same word appears twice. A missing mark supplies no evidence of a wrong vowel.
function cues(ref,text,review=[]){
 const held=new Set(review)
 const a=tokens(ref),b=tokens(text),pauses=new Set(),mapping=Array(a.length).fill(null)
 let pos=0
 for(const part of ref.normalize('NFC').matchAll(/[ء-غف-ي][ء-غف-يً-ْ]*|[.،!؟؛\n]/gu)){
  if(/[.،!؟؛\n]/.test(part[0]))pauses.add(pos-1)
  else pos++
 }
 pauses.add(a.length-1)
 const cost=(x,y)=>x===y?0:bare(x)===bare(y)?1:1000
 const d=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>(i+j)*1000))
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)
  d[i][j]=Math.min(d[i-1][j]+1000,d[i][j-1]+1000,d[i-1][j-1]+cost(a[i-1],b[j-1]))
 let i=a.length,j=b.length,found=[],uncertain=0
 while(i||j){
  const x=a[i-1],y=b[j-1]
  if(j&&d[i][j]===d[i][j-1]+1000){
   j--;if(held.has(j)){uncertain++;continue}
   found.push({i:Math.min(i,a.length-1),gap:i,kind:'extra',heard:y});continue
  }
  if(i&&d[i][j]===d[i-1][j]+1000){i--;found.push({i,kind:'skip',target:x});continue}
  i--;j--;mapping[i]=j
  if(held.has(j)){uncertain++;continue}
  if(bare(x)!==bare(y)){found.push({i,kind:'word',target:x,heard:y});continue}
  const target=glyphs(x),heard=glyphs(y)
  for(let t=target.length-1;t>=0;t--){
   let g=target[t],h=heard[t]
   if(g===h||g.length===1)continue
   const ending=pauses.has(i)&&(t===target.length-1||(t===target.length-2&&target.at(-1)==='ا'&&g.includes('ً')))
   if(h.length===1||ending){uncertain++;continue}
   found.push({i,t,kind:'mark',target:g,heard:h,word:x})
  }
 }
 return {rows:found.reverse(),uncertain,mapping}
}
function encodePcm(pcm){
 const bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength)
 let s=''
 for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(s)
}
async function api(path,body={},headers={}){
 const r=await fetch(path,{method:'POST',headers:{'X-Salma':'local','Content-Type':'application/json',...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(path==='/run'||path==='/example'?1200000:240000)})
 if(path==='/export'&&r.ok)return r.blob()
 const d=await r.json()
 if(!r.ok)throw Error(d.error||'server')
 return d
}
// Keep the recognizer's timings intact. Only extend playback into an available gap.
// Use the original timeline, including earlier trials, skipped and unaligned words.
function wordEnd(x,[a,b],timeline){
 const rate=16000,frame=160
 let end=Math.min(x.length,Math.round(b*rate))
 let until=Math.min(x.length,end+Math.round(.55*rate))
 const slot=timeline.findIndex(t=>t&&t[1]===b)
 if(slot<0)return end/rate
 if(slot+1<timeline.length){
  const next=timeline[slot+1]
  if(!next||!Number.isFinite(next[0]))return end/rate
  until=Math.min(until,Math.round(next[0]*rate))
 }
 if(until<=end)return end/rate
 function rms(i,j){
  let sum=0
  for(let k=i;k<j;k++)sum+=x[k]*x[k]
  return Math.sqrt(sum/Math.max(1,j-i))
 }
 const quiet=Math.max(.0005,Math.min(.005,rms(Math.max(0,Math.round(a*rate)),end)*.05))
 let low=0
 while(end<until){
  const edge=Math.min(until,end+frame)
  low=rms(end,edge)<quiet?low+1:0
  end=edge
  if(low>=6)break
 }
 return end/rate
}
const replayPad=.10
function playWord(pcm,cut,timeline){
 return playClip(pcm,cut[0],wordEnd(pcm,cut,timeline),true)
}
function playClip(x,a,b,word=false){
 const from=Math.max(0,Math.round(a*16000)),to=Math.min(x.length,Math.round(b*16000))
 const count=Math.max(0,to-from)
 // Give the output device time to render the last sounds without borrowing from the next word.
 const s=new Float32Array(count+(word?Math.round(replayPad*16000):0))
 s.set(x.subarray(from,to))
 if(word){
  const n=Math.min(48,Math.floor(count/2))
  for(let i=0;i<n;i++){s[i]*=i/n;s[count-1-i]*=i/n}
 }
 const buf=new ArrayBuffer(44+s.length*2),v=new DataView(buf)
 function str(i,t){for(let j=0;j<t.length;j++)v.setUint8(i+j,t.charCodeAt(j))}
 str(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);str(8,'WAVEfmt ');v.setUint32(16,16,true)
 v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true)
 v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,s.length*2,true)
 s.forEach((f,i)=>v.setInt16(44+i*2,Math.max(-1,Math.min(1,f))*32767,true))
 const url=URL.createObjectURL(new Blob([buf],{type:'audio/wav'}))
 play(url)
 const clean=()=>URL.revokeObjectURL(url)
 player.addEventListener('pause',clean,{once:true});player.addEventListener('error',clean,{once:true})
 return player
}

function wordSource(reference,result,pcm,timeline=result.times){
 const {mapping}=cues(reference,result.text)
 const times=result.times||[]
 if(times.length!==tokens(result.text).length)return null
 const cuts=mapping.map(i=>{
  const t=i===null?null:times[i]
  return Array.isArray(t)&&Number.isFinite(t[0])&&Number.isFinite(t[1])&&t[0]>=0&&t[1]>t[0]?t:null
 })
 const attempts=result.attempts||{}
 return cuts.some(Boolean)||Object.keys(attempts).length?{cuts,pcm,attempts,timeline}:null
}

// Align once on the server. Scoring a second edit path here can silently move a
// clip to an adjacent word when the child restarts or speaks an extra syllable.
function readingTrack(reference,view,pcm){
 const printed=tokens(reference)
 if(!view||view.main?.length!==printed.length)return null
 const {main,attempts,contexts,selected,passes,last}=view
 const cuts=main.map(e=>e?.cut||null)
 const rows=[],states=[],reasons=[]
 const endOfLine=new Set()
 let ix=-1
 for(const part of reference.normalize('NFC').matchAll(/[ء-غف-ي][ء-غف-يً-ْ]*|[.،!؟؛\n]/gu)){
  if(/[.،!؟؛\n]/.test(part[0]))endOfLine.add(ix)
  else ix++
 }
 endOfLine.add(printed.length-1)
 const count=main.filter((e,i)=>e&&bare(e.text)===bare(printed[i])).length
 const lost=printed.length>4&&count===0
 for(const [i,target] of printed.entries()){
  const entry=main[i],history=attempts[i]||[]
  function hold(reason){states[i]='review';reasons[i]=reason}
  if(i>last){states[i]='unread';continue}
  if(lost||!entry||!entry.cut){hold('نستمع إلى المقطع معًا');continue}
  const {text:heard}=entry
  const x=bare(target),y=bare(heard)
  const multi=history.filter(e=>e.pass===selected&&(!e.partial||e.edgeRisk)).length>1
  if(entry.partial||entry.unclear||entry.edgeRisk||entry.recovered){
   hold('نستمع إلى المحاولة كاملةً');continue
  }
  if(x!==y){
   if(multi||x+'ة'===y||x===y+'ة'||(entry.pause&&x.slice(0,-1)===y.slice(0,-1))||x.replace(/^[اإأ]/,'ا')===y.replace(/^[اإأ]/,'ا')){
    hold('نتأكّد من آخر الكلمة');continue
   }
   rows.push({i,kind:'word',target,heard});states[i]='different';continue
  }
  const a=glyphs(target),b=glyphs(heard)
  let diff=false
  for(let t=0;t<a.length;t++){
   const g=a[t],h=b[t]
   if(g===h||g.length===1)continue
   const final=t===a.length-1||(t===a.length-2&&target.endsWith('ا')&&g.includes('ً'))
   // Explicitly voiced changes between endings are evidence. A missing ending
   // before a pause or across a shared boundary needs a listener.
   const ambiguous=final&&(endOfLine.has(i)||entry.shared||
    (entry.connected&&/[َُِ]$/.test(g)&&/[َُِ]$/.test(h))||
    ((entry.pause||entry.delayed||(!entry.connected&&/[ًٌٍ]/.test(g)))&&!/[ًٌٍ]/.test(h)))
   if(h.length===1||ambiguous){hold('نتأكّد من الحركة معًا');continue}
   rows.push({i,t,kind:'mark',target:g,heard:h,word:target})
   diff=true
  }
  if(diff)states[i]='different'
  if(!states[i]){
   const corrected=history.some(e=>e.pass===selected&&e.cut&&!e.partial&&!e.unclear&&
    e.text!==heard&&e.text!==target&&e.index<entry.index&&glyphs(e.text).every(g=>g.length>1||/[اويى]/.test(g)))
   states[i]=corrected?'corrected':'same'
  }
 }
 return {cuts,pcm,attempts,contexts,states,reasons,main,rows,passes,selected,last,unplaced:view.unplaced,ref:printed,
         exact:true,uncertain:states.filter(s=>s==='review').length,lost}
}
function outcome(track){
 if(track.lost)return 'لِنَسْتَمِعْ مَعًا'
 if(track.last<track.cuts.length-1)return 'نُكْمِلُ الْقِرَاءَةَ مَعًا'
 if(track.uncertain)return 'لِنَسْتَمِعْ مَعًا'
 if(track.states.includes('corrected'))return 'أَحْسَنْتَ، صَحَّحْتَ قِرَاءَتَكَ'
 return 'قِرَاءَةٌ سَلِيمَةٌ'
}
function playRange(track,cut){
 return track.exact?playClip(track.pcm,...cut,true):playWord(track.pcm,cut,track.timeline||track.cuts)
}

