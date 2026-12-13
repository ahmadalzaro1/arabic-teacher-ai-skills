'use strict'
const $=id=>document.getElementById(id)
const texts=[
 ['وَضَعَتْ سَلْمَى بَذْرَةً فِي التُّرَابِ.\nثُمَّ سَقَتْهَا بِقَلِيلٍ مِنَ الْمَاءِ.\nبَعْدَ أَيَّامٍ، رَأَتْ سَلْمَى وَرَقَةً خَضْرَاءَ صَغِيرَةً.','control','changed'],
 ['ثُمَّ سَقَتْهَا بِقَلِيلٍ مِنَ الْمَاءِ.','formal-read-2','formal-sukun-alt'],
 ['قَرَأَ عُمَرُ قِصَّةً قَصِيرَةً.','book0','book3'],
 ['زَرَعَ سَامِرٌ وَرْدَةً فِي الْحَدِيقَةِ.','garden0','garden1'],
 ['']
]
const settings=$('settings'),lesson=$('lesson'),ref=()=>texts[story][0]
let filmAudio=null
let story=0,player,stream,rec,ctx,raf,timer,busy=false,waveUrl,dirty=false,rows=[],pos=0,sample=false
let source=null,activeWord=null,playId=0
const examples=new Map()
const pageOrder=[0,1,2,3]
for(const entry of lessons){
 const index=texts.push([entry.text,entry.id])-1
 pageOrder.push(index)
 references[entry.id]={text:entry.text,times:entry.times}
 $('choice').add(new Option(entry.title,String(index)))
}
const arabicNumber=n=>n.toLocaleString('ar-JO-u-nu-arab')
const attemptDialog=$('attempts')
let sequence=0
function stopAttempts(){
 sequence++;stop()
 for(const b of $('tries').children)b.classList.remove('playing')
}
function compareAttempts(expected,items,track,index){
 const {pcm}=track
 const selected=track.selected||1
 stopAttempts()
 $('expected').textContent=expected
 $('tries').replaceChildren()
 const base=glyphs(expected)
 const state=item=>{
  if(item.unclear||item.partial||!item.cut)return 'unknown'
  if(bare(item.text)!==bare(expected))return 'different'
  const heard=glyphs(item.text)
  if(base.some((g,i)=>g.length>1&&heard[i]?.length===1))return 'unknown'
  return base.every((g,i)=>g.length===1||heard[i]===g)?'same':'different'
 }
 const group=items.filter(a=>(a.pass||1)===selected)
 const last=group.length?state(group.at(-1)):'unknown'
 const changed=group.slice(0,-1).some(a=>state(a)==='different')
 $('progress').textContent=last==='same'&&changed?'طابقت المحاولة الأخيرة ما في القصّة.':last==='unknown'?'لنستمع معًا قبل أن نحكم.':items.every(a=>state(a)==='same')?'سَمِعْتُ الْكَلِمَةَ نَفْسَهَا.':'ما الفرق بين المحاولات؟'
 if(track.passes>1)$('progress').textContent='نراجع القراءة '+arabicNumber(selected)+' من '+arabicNumber(track.passes)+'، ويمكنك سماع بقية المحاولات.'
 else if(track.states?.[index]==='corrected')$('progress').textContent='صَحَّحْتَ قِرَاءَتَكَ بِنَفْسِكَ.'
 else if(track.states?.[index]==='review')$('progress').textContent='لِنَسْتَمِعْ مَعًا.'
 const valid=item=>item.cut&&Number.isFinite(item.cut[0])&&item.cut[0]>=0&&item.cut[1]>item.cut[0]&&item.cut[1]<=pcm.length/16000+.01
 function listen(i,all=false){
  stopAttempts()
  if(!attemptDialog.open||!valid(items[i]))return
  const serial=sequence,btn=$('tries').children[i]
  const clip=playRange(track,items[i].cut)
  btn.classList.add('playing')
  if(all)btn.scrollIntoView({block:'nearest'})
  clip.addEventListener('ended',()=>{
   btn.classList.remove('playing')
   if(all&&i+1<items.length)setTimeout(()=>{if(serial===sequence)listen(i+1,true)},300)
  },{once:true})
  clip.addEventListener('error',()=>btn.classList.remove('playing'),{once:true})
 }
 items.forEach((item,i)=>{
  const b=button($('tries'),'',()=>listen(i))
  b.disabled=!valid(item)
  node(b,'span',(track.passes>1?'قراءة '+arabicNumber(item.pass)+' · ':'')+'محاولة '+arabicNumber(i+1))
  const word=node(b,'bdi')
  glyphs(item.text).forEach((g,t)=>{
   if(!item.partial&&base[t]!==g&&g.length>1&&base[t]?.length>1)node(word,'mark',g)
   else word.append(g)
  })
  node(b,'span',b.disabled?'بلا توقيت':item.partial?'جزء':item.unclear||item.estimated||item.recovered?'للمراجعة':state(item)==='same'?'مثل القصّة':'')
  if(!b.disabled){
   const icon=document.createElementNS('http://www.w3.org/2000/svg','svg')
   icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true')
   const path=document.createElementNS(icon.namespaceURI,'path')
   path.setAttribute('d','M7 4L20 12 7 20Z');icon.append(path);b.append(icon)
  }
 })
 $('tryContext').hidden=!track.exact
 $('tryContext').onclick=()=>openRanges(track,index)
 $('together').hidden=!items.every(valid)
 $('together').onclick=()=>listen(0,true)
 attemptDialog.showModal()
}
$('dismiss').onclick=()=>attemptDialog.close()
attemptDialog.onclose=stopAttempts
function referenceSource(){
 const name=texts[story][1]
 if(!name)return null
 return wordSource(ref(),references[name],async()=>{
  if(!examples.has(name)){
   const pending=fetch('/'+name+'.wav').then(r=>{
    if(!r.ok)throw Error('sample')
    return r.blob()
   }).then(decode).catch(e=>{examples.delete(name);throw e})
   examples.set(name,pending)
  }
  return examples.get(name)
 })
}
function clearWord(){
 activeWord?.classList.remove('listening')
 activeWord=null
}
function bindWord(w,index,track,kind){
 if(!track)return
 const cut=track.cuts[index]
 const tries=track.attempts?.[index]
 const repeated=tries?.length>1
 if(repeated){
  w.classList.add('repeated')
  w.setAttribute('aria-haspopup','dialog')
  w.title='سماع المحاولات'
 }
 const context=track.contexts?.[index]
 if(track.states)w.dataset.result=track.states[index]
 if(track.exact&&track.states[index]==='review')w.title=track.reasons[index]
 if(track.exact&&track.states[index]==='corrected')w.title='صحّحت قراءتك بنفسك'
 if(context&&!cut&&!repeated)w.title='استمع إلى المقطع المحيط بالكلمة'
 if(!cut&&!repeated&&!context){
  w.title='لا يوجد مقطع واضح لهذه الكلمة'
  return
 }
 const label=kind==='voice'?'بصوتي':'من المثال'
 w.setAttribute('role','button')
 w.setAttribute('aria-label',context&&!cut&&!repeated?'أسمع المقطع حول '+w.textContent:repeated?'سماع محاولات '+w.textContent:'أسمع '+w.textContent+' '+label)
 w.tabIndex=0
 w.classList.add('listen')
 w.onclick=async()=>{
  if(busy)return
  if(track.exact&&track.showSelection)track.showSelection(index)
  if(repeated){compareAttempts(w.textContent,tries,track,index);return}
  if(!track.cuts[index]&&context){openRanges(track,index);return}
  stop()
  const key=playId
  activeWord=w;w.classList.add('listening')
  try{
   const pcm=typeof track.pcm==='function'?await track.pcm():track.pcm
   if(key!==playId||!w.isConnected)return
   if((track.cuts[index]||cut)[1]>pcm.length/16000+.01)throw Error('time')
   const clip=track.exact?playRange(track,track.cuts[index]):playWord(pcm,cut,track.timeline||track.cuts)
   activeWord=w;w.classList.add('listening')
   const finish=()=>{if(player===clip)clearWord()}
   for(const event of ['pause','ended','error'])clip.addEventListener(event,finish,{once:true})
  }catch{if(key===playId){clearWord();msg('تعذّر سماع الكلمة')}}
 }
 w.onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)w.click()}
 }
}
const bars=Array.from({length:20},()=>node(document.querySelector('.bars'),'i'))
function msg(s){$('state').textContent=s}
function lock(on){
 busy=on
 $('options').disabled=on
 $('mic').disabled=on
 updateBook()
 $('hear').hidden=on||!waveUrl
 $('playback').hidden=on||!waveUrl
 $('source').hidden=on||!sample||!waveUrl
 $('hear').querySelector('span').textContent=sample?'أَسْمَعُ الْمِثَالَ':'أَسْمَعُ صَوْتِي'
}
function stop(){playId++;clearWord();if(player){player.pause();player=null}}
function play(url){
 stop()
 player=new Audio(url)
 filmAudio?.(player,false)
 player.play().catch(e=>{if(e.name!=='AbortError'){clearWord();msg('تعذّر تشغيل الصوت')}})
}
function passage(c,area=$('ref'),value=ref(),track=source,kind=waveUrl&&!sample?'voice':'example'){
 area.replaceChildren()
 let n=0
 const v=area===$('ref')&&story===0?value.replace('سَلْمَى وَرَقَةً','سَلْمَى\nوَرَقَةً'):value
 for(const s of v.normalize('NFC').split(/([ء-غف-ي][ء-غف-يً-ْ]*)/gu)){
  if(!tokens(s).length){area.append(s);continue}
  const index=n++
  const w=node(area,'span',s)
  bindWord(w,index,track,kind)
  if(index!==c?.i||c.kind==='extra')continue
  w.classList.add('focus')
  if(c.kind==='mark'){
   w.replaceChildren()
   glyphs(s).forEach((g,t)=>t===c.t?node(w,'mark',g):w.append(g))
  }
 }
}
function reset(ready=false){
 stop()
 if(waveUrl?.startsWith('blob:'))URL.revokeObjectURL(waveUrl)
 waveUrl=null;sample=false;rows=[];pos=0
 $('answer').hidden=true
 $('nearby').hidden=true
 lesson.classList.remove('hasCue','simple')
 $('micLabel').textContent='أَبْدَأُ الْقِرَاءَةَ'
 source=ready?referenceSource():null
 msg(source?'اضغط على كلمة لسماعها من المثال':'');passage();lock(false)
}
function updateBook(){
 const index=pageOrder.indexOf(story)
 $('booknav').hidden=index<0||lesson.hidden
 $('prevPage').disabled=busy||index<=0
 $('nextPage').disabled=busy||index===pageOrder.length-1
 $('pageNo').textContent=arabicNumber(index+1)+' من '+arabicNumber(pageOrder.length)
}
function turnPage(direction){
 const target=pageOrder[pageOrder.indexOf(story)+direction]
 if(busy||target===undefined)return
 story=target;$('choice').selectedIndex=story;choose()
}
$('prevPage').onclick=()=>turnPage(-1)
$('nextPage').onclick=()=>turnPage(1)
function choose(){
 $('title').textContent=$('choice').options[story].text
 document.title='تَشْكِيل | '+$('title').textContent
 const entry=lessons[story-5]
 $('picture').hidden=story>1&&!entry
 $('picture').src=entry?'/'+entry.id+'.svg':'/salma.svg'
 $('picture').alt=entry?.alt||'سلمى تسقي نبتةً صغيرةً'
 lesson.classList.toggle('plain',$('picture').hidden)
 lesson.classList.toggle('curriculum',!!entry)
 document.body.classList.toggle('ruled',$('look').value==='ruled')
 reset(true)
}
$('options').onclick=()=>{
 $('choice').selectedIndex=story
 $('look').value=document.body.classList.contains('ruled')?'ruled':'book'
 $('custom').value=texts[4][0]
 $('choice').onchange()
 settings.showModal()
}
$('choice').onchange=()=>{
 const i=$('choice').selectedIndex,entry=lessons[i-5]
 const custom=i===4
 $('provenance').textContent=entry?'العربيّة لغتي · الصفّ الثاني · '+entry.book+' · ص '+arabicNumber(entry.page):custom?'':'نصّ تدريبي'
 $('alter').hidden=!!entry
 $('repeat').hidden=i!==0
 $('clean').textContent=entry?'أسمع النصّ':'القراءة الأولى'
 $('edit').hidden=!custom;$('demo').hidden=custom;$('validation').textContent=''
}
$('close').onclick=()=>settings.close()
function apply(){
 const i=$('choice').selectedIndex
 const v=$('custom').value.trim().normalize('NFC').replace(/ـ/g,'')
 if(i===4){
  if(!tokens(v).length||!/[ً-ْ]/.test(v)||tokens(v).length>250){
   $('validation').textContent='اكتب نصًّا عربيًّا قصيرًا مع الحركات';return false
  }
  texts[4][0]=v
 }
 settings.close();story=i;choose();return true
}
$('apply').onclick=apply
$('full').hidden=!document.fullscreenEnabled
$('full').onclick=async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{msg('تعذّر ملء الشاشة')}
}
document.onfullscreenchange=()=>{
 const label=document.fullscreenElement?'الخروج من ملء الشاشة':'ملء الشاشة'
 $('full').title=label;$('full').setAttribute('aria-label',label)
}
$('hear').onclick=()=>play(waveUrl)
function showCue(){
 if(activeWord)stop()
 const c=rows[pos]
 passage(c)
 $('answer').hidden=false
 $('nearby').hidden=true
 lesson.classList.toggle('hasCue',!!c)
 lesson.classList.toggle('simple',!c)
 const pair=$('pair')
 pair.replaceChildren()
 pair.classList.toggle('words',c?.kind!=='mark')
 function part(label,value){
  const block=node(pair,'div')
  node(block,'p',label)
  const sound=node(block,'bdi',value)
  if(c.kind==='mark')sound.dataset.base=bare(value)
 }
 if(c){
  $('prompt').textContent=({mark:'لِنَقْرَأْهَا مَعًا',word:'لِنُجَرِّبْ هٰذِهِ الْكَلِمَةَ',skip:'هَلْ قَرَأْنَا هٰذِهِ الْكَلِمَةَ؟',extra:'هَلْ سَمِعْتَ هٰذِهِ الْكَلِمَةَ؟'})[c.kind]
  if(c.target)part('فِي الْقِصَّةِ',c.target)
  if(source?.exact){$('nearby').hidden=false;$('nearby').onclick=()=>openRanges(source,c.i)}
  if(c.heard)part('مَا سَمِعْتُهُ',c.heard)
 }
 document.querySelector('.pager').hidden=rows.length<2
 $('previous').disabled=pos===0
 $('next').disabled=pos>=rows.length-1
 const number=n=>n.toLocaleString('ar-JO-u-nu-arab')
 $('position').textContent=number(pos+1)+' من '+number(rows.length)
}
$('next').onclick=()=>{if(pos+1<rows.length){pos++;showCue();if(pos===rows.length-1)$('previous').focus({preventScroll:true})}}
$('previous').onclick=()=>{if(pos){pos--;showCue();if(!pos)$('next').focus({preventScroll:true})}}
function render(parent,k,r){node(parent,'div',r.text||'الصوت غير واضح','arabic')}
async function decode(blob){
 const d=await new OfflineAudioContext(1,1,16000).decodeAudioData(await blob.arrayBuffer())
 const x=new Float32Array(d.length)
 for(let j=0;j<d.numberOfChannels;j++){
  const c=d.getChannelData(j);for(let i=0;i<c.length;i++)x[i]+=c[i]/d.numberOfChannels
 }
 return x
}
async function analyze(blob){
 let id
 $('micLabel').textContent='أَسْتَمِعُ…'
 msg(sample?'مثال بصوت اصطناعي':'')
 try{
  const pcm=await decode(blob),audio=encodePcm(pcm)
  let result
  if(sample){
   const playback=player
   const done=new Promise(resolve=>{
    if(!playback||playback.ended||playback.error)return resolve()
    playback.addEventListener('ended',resolve,{once:true})
    playback.addEventListener('error',resolve,{once:true})
    setTimeout(resolve,15000)
   })
   result=await api('/example',{audio,reference:ref()})
   await done
  }else{
   id=(await api('/save',{reference:ref(),mode:'passage',audio})).id
   result=(await api('/run',{id})).full
  }
  const enhanced=readingTrack(ref(),result.listening,pcm)
  const timeline=result.times
  result=result.practice||result
  if(!tokens(result.text).length)throw Error('quiet')
  const analysis=enhanced||cues(ref(),result.text,result.uncertain)
  source=enhanced||wordSource(ref(),result,pcm,timeline)
  if(enhanced){
   installRanges(enhanced,id)
   enhanced.showSelection=i=>{
    const b=$('nearby')
    b.hidden=false
    b.textContent='أسمع المقطع'
    b.onclick=()=>openRanges(enhanced,i)
    msg(feedbackLabel(enhanced,i))
   }
  }
  rows=analysis.rows;pos=0
  if(enhanced){
   if(!rows.length)$('prompt').textContent=outcome(enhanced)
   showCue()
   msg((sample?'مثال اصطناعي · ':'')+(enhanced.passes>1?'نراجع القراءة '+arabicNumber(enhanced.selected)+' · اضغط على كلمة لسماع محاولاتك':Object.keys(enhanced.attempts).length?'اضغط على الكلمة المُكرَّرة لسماع المحاولات':'اضغط على كلمة لسماعها'))
   return
  }
  if(!rows.length)$('prompt').textContent=Object.keys(result.attempts||{}).length?'لِنَسْتَمِعْ إِلَى الْمُحَاوَلَاتِ':analysis.uncertain?'لِنَسْتَمِعْ مَرَّةً أُخْرَى':'لَمْ أَسْمَعْ فَرْقًا'
  showCue();msg(Object.keys(result.attempts||{}).length?(sample?'مثال اصطناعي · اضغط على الكلمة المُكرَّرة':'اضغط على الكلمة المُكرَّرة لسماع المحاولات'):source?(sample?'اضغط على كلمة لسماعها من المثال الاصطناعي':'اضغط على كلمة لسماعها بصوتك'):'يمكنك سماع التسجيل كاملًا')
 }catch(e){msg((sample?'مثال · ':'')+(e.message==='quiet'?'لم أسمع بوضوح. لنجرب مرّة أخرى.':'تعذّر الاستماع. حاول مرّة أخرى.'))}
 finally{$('micLabel').textContent='أُعِيدُ الْقِرَاءَةَ';lock(false)}
}
async function example(pos){
 if(!apply())return
 sample=true;source=null;passage();lock(true)
 const src='/'+(pos===3?'repeat':texts[story][pos])+'.wav'
 waveUrl=src;play(src)
 try{await analyze(await (await fetch(src)).blob())}
 catch{msg('تعذّر فتح المثال');lock(false)}
}
$('repeat').onclick=()=>example(3)
$('clean').onclick=()=>example(1)
$('alter').onclick=()=>example(2)
const limit=300
let finishingMic=null
function finishReading(){
 if(!rec||rec.state!=='recording')return
 if(finishingMic)return
 const active=rec
 $('mic').disabled=true
 $('micLabel').textContent='أَسْمَعُ آخِرَ الْكَلِمَةِ…'
 // Keep the live microphone indicator and meter visible through the final syllable.
 // The original five-minute timer remains armed and always takes priority.
 finishingMic=setTimeout(()=>{
  if(rec===active&&active.state==='recording')active.stop()
 },800)
}
function clock(seconds){
 return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
}
function release(){
 clearTimeout(finishingMic);finishingMic=null
 cancelAnimationFrame(raf);clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null
 if(ctx)ctx.close().catch(()=>{});ctx=null;rec=null
 $('live').hidden=true;$('micLabel').textContent='أَبْدَأُ الْقِرَاءَةَ';$('mic').classList.remove('recording')
 bars.forEach(b=>b.style.height='4px');$('seconds').textContent='0:00 / '+clock(limit)
}
$('mic').onclick=async()=>{
 if(rec){finishReading();return}
 if(busy)return
 reset();lock(true);const notice=setTimeout(()=>{if(!rec&&busy)msg('اسمح باستخدام الميكروفون للقراءة')},600)
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}});clearTimeout(notice)
  const parts=[]
  ctx=new AudioContext()
  const meter=ctx.createAnalyser();meter.fftSize=256
  ctx.createMediaStreamSource(stream).connect(meter)
  const buf=new Uint8Array(256)
  rec=new MediaRecorder(stream)
  rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
  rec.onstop=()=>{
    const blob=new Blob(parts,{type:rec.mimeType});release();$('mic').disabled=true
    if(!blob.size){lock(false);msg('لم يصل صوت.');return}
    waveUrl=URL.createObjectURL(blob);analyze(blob)
  }
  filmAudio?.(stream,true)
  rec.start(1000);const start=performance.now()
  $('mic').disabled=false;$('mic').classList.add('recording');$('micLabel').textContent='اِنْتَهَيْتُ'
  $('live').hidden=false;msg('')
  function tick(){
    meter.getByteTimeDomainData(buf)
    bars.forEach((b,i)=>b.style.height=Math.min(38,4+Math.abs(buf[i*3]-128)*1.6)+'px')
    $('seconds').textContent=clock(Math.min(limit,Math.floor((performance.now()-start)/1000)))+' / '+clock(limit)
    raf=requestAnimationFrame(tick)
  }
  tick();timer=setTimeout(()=>{if(rec?.state==='recording')rec.stop()},limit*1000)
 }catch{clearTimeout(notice);release();lock(false);msg('افتح الميكروفون ثم حاول مرّة أخرى.')}
}
window.addEventListener('pagehide',()=>stream?.getTracks().forEach(t=>t.stop()))
const outcomes={caught:'التقط الخطأ',missed:'فاته الخطأ',false_alarm:'إنذار خاطئ',different:'اختلاف آخر',correct:'قراءة سليمة',unclear:'غير محسوم',excluded:'مستبعد',unavailable:'لا نتيجة'}
function summary(parent,totals){
 const box=node(parent,'div','','summary')
 for(const [k,v] of Object.entries(outcomes))if(totals[k]||['caught','missed','false_alarm'].includes(k))node(box,'span',v+' · '+(totals[k]||0),'pill')
}

function navigate(id){
 if(dirty&&!confirm('هل تريد ترك المراجعة دون حفظ؟'))return false
 dirty=false;stop()
 const reading=id==='home'
 $('home').hidden=reading;$('options').hidden=!reading||videoOnly
 $('film').hidden=!reading
 $('library').hidden=reading;lesson.hidden=!reading;updateBook()
 window.scrollTo(0,0);return true
}
$('home').onclick=()=>navigate('home')
const lib=$('library')
async function list(){
 if(!navigate('lib'))return
 lib.replaceChildren()
 const bar=node(lib,'div','','spread');node(bar,'h1','تسجيلاتي')
 button(bar,'تنزيل النتائج',async()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(await api('/export'));a.download='tashkeel-reviewed.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 })
 const index=await api('/index')
 summary(lib,index.totals.full)
 node(lib,'small','تُحتسب الكلمات بعد مراجعتك للتسجيل. تظلّ المحاولات غير المراجَعة خارج النتائج.')
 if(!index.items.length)node(lib,'section','ستظهر تسجيلات الميكروفون هنا بعد أوّل قراءة.')
 for(const t of index.items){
  const card=node(lib,'section','','card')
  const row=node(card,'div','','spread')
  node(row,'small',new Date(t.date).toLocaleString('ar-JO')+' · '+t.duration.toFixed(1)+' ث')
  button(row,t.reviewed?'فتح المراجعة':'مراجعة التسجيل',()=>openTake(t.id)).className='open'
  node(card,'div',t.reference,'arabic')
 }
}
$('lib').onclick=()=>{settings.close();list()}
async function openTake(id){
 if(!navigate('lib'))return
 lib.replaceChildren()
 const wait=node(lib,'p','نُحضّر مقاطع القراءة…')
 let t
 try{t=await api('/get',{id})}catch{wait.textContent='تعذّر فتح التسجيل.';button(lib,'كلّ التسجيلات',list);return}
 if(!wait.isConnected)return
 wait.remove()
 const row=node(lib,'div','','spread')
 node(row,'h1','مراجعة القراءة');button(row,'كلّ التسجيلات',list)
 const review=node(lib,'section','','card')
 const binary=atob(t.pcm),bytes=new Uint8Array(binary.length)
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
 const pcm=new Float32Array(bytes.buffer)
 button(review,'استمع إلى تسجيلك',()=>playClip(pcm,0,t.duration))
 button(review,'إيقاف',stop)
 const saved=node(review,'div',t.reference,'arabic')
 const raw=t.results.full
 const result=raw?.practice||raw
 if(result?.earlier?.length||result?.split?.length||raw?.interrupted?.length){
  const detail=node(review,'details')
  node(detail,'summary','محاولات القراءة')
  node(detail,'p','نراجع المحاولة الكاملة الأخيرة. استمع إلى الكلمات المظلّلة للتحقّق من التكرار أو التهجئة أو التوقّف.')
  const line=node(detail,'div','','arabic')
  const track={cuts:raw.times||[],pcm}
  tokens(raw.text).forEach((w,i)=>{
   const item=node(line,'span',w)
   if(result.review?.includes(i)||result.earlier.includes(i)||result.split.some(([a,b])=>i>=a&&i<b))item.className='attempt'
   bindWord(item,i,track,'voice');line.append(' ')
  })
 }
 function enableSaved(times,view=result){
  if(!saved.isConnected)return
  const enhanced=readingTrack(t.reference,view.listening||raw.listening,pcm)
  const track=enhanced||wordSource(t.reference,{...view,times},pcm,raw.times?.some(Boolean)?raw.times:view.rawTimes||times)
  if(enhanced){
   installRanges(track,id)
   const tools=node(review,'div','','reviewTools');saved.after(tools)
   if(track.passes>1)node(tools,'small','عاد القارئ إلى بداية النص. نراجع القراءة '+arabicNumber(track.selected)+' من '+arabicNumber(track.passes)+'.')
   const note=node(tools,'p','اضغط على أيّ كلمة لسماعها ومراجعة حدودها.')
   const edit=button(tools,'سماع المقطع وضبطه',()=>{})
   edit.hidden=true
   track.showSelection=i=>{
    note.textContent=feedbackLabel(track,i)
    edit.hidden=false;edit.onclick=()=>openRanges(track,i)
   }
   const check=node(tools,'details')
   const potential=track.rows
   node(check,'summary','مواضع للمراجعة · '+arabicNumber(potential.length)+' فروق محتملة')
   node(check,'small','التقدير الأوّلي للمساعدة على الاستماع. تبقى نتائج التقييم المحفوظة منفصلة.')
   const group=node(check,'div','','buttons')
   track.states.forEach((state,i)=>{
    if(!['review','different','corrected'].includes(state))return
    const action=button(group,track.ref[i]+' · '+stateName(state),()=>{
     track.showSelection(i)
     if(track.cuts[i]||track.contexts[i]||track.attempts[i])openRanges(track,i)
    })
    action.className=state
   })
   if(track.unplaced)node(check,'p','بعض الأصوات لم ترتبط بكلمة واضحة. راجع التسجيل الكامل.')
  }
  if(track)passage(null,saved,t.reference,track,'voice')
  return !!track
 }
 if(result?.text&&!((raw.listening||raw.times?.some(Boolean))&&enableSaved(result.times))){
  const prepare=button(review,'تهيئة الاستماع إلى الكلمات',async()=>{
   prepare.disabled=true
   try{
    const view=await api('/times',{id,attempts:true})
    if(!view.times?.some(Boolean)||!enableSaved(view.times,view))throw Error('times')
    prepare.remove()
   }catch{prepare.disabled=false;prepare.textContent='تعذّر تحديد الكلمات. حاول مجدّدًا'}
  })
 }
 node(review,'p','عدّل النصّ ليطابق ما نطقت به. إذا قرأته كما هو، احفظه دون تعديل.')
 const field=node(review,'textarea')
 field.id='heard';field.rows=3;field.maxLength=14000;field.setAttribute('aria-label','ما نطقت به')
 field.value=t.review?.heard||t.reference;field.oninput=()=>dirty=true
 const marks=node(review,'div','','buttons marks')
 for(const symbol of ['َ','ُ','ِ','ْ','ّ','ً','ٌ','ٍ','']){
  button(marks,symbol?'ب'+symbol:'إزالة التشكيل',()=>{
   const value=field.value
   let start=field.selectionStart
   while(start>0&&/[ً-ْ]/.test(value[start-1]))start--
   if(!start||!/[ء-غف-ي]/.test(value[start-1])){field.focus();return}
   let end=start
   while(end<value.length&&/[ً-ْ]/.test(value[end]))end++
   const old=value.slice(start,end)
   const next=symbol==='ّ'?(old.includes('ّ')?old.replace('ّ',''):old+'ّ'):symbol+(symbol&&old.includes('ّ')?'ّ':'')
   field.setRangeText(next,start,end,'end');field.focus();dirty=true
  })
 }
 const excluded=new Set(t.review?.skip||[])
 const detail=node(review,'details')
 node(detail,'summary','استبعاد كلمات غير واضحة أو مواضع وقف ('+excluded.size+')')
 const group=node(detail,'div','','buttons')
 tokens(t.reference).forEach((w,i)=>{
  const idx=i+1
  const b=button(group,idx+' · '+w,()=>{
   dirty=true
   if(excluded.has(idx))excluded.delete(idx);else excluded.add(idx)
   b.classList.toggle('selected',excluded.has(idx));b.setAttribute('aria-pressed',excluded.has(idx))
   detail.querySelector('summary').textContent='استبعاد كلمات غير واضحة أو مواضع وقف ('+excluded.size+')'
  })
  b.classList.toggle('selected',excluded.has(idx));b.setAttribute('aria-pressed',excluded.has(idx))
 })
 const save=button(review,'اعتماد القراءة وحساب النتيجة',async()=>{
   if(!tokens(field.value).length)return alert('اكتب نصّ القراءة أولًا.')
   try{
    await api('/review',{id,revision:t.reviews.length,skip:[...excluded],heard:field.value})
    dirty=false;await openTake(id);$('score').scrollIntoView({block:'nearest'})
   }catch{alert('تعذّر الحفظ. أعد فتح التسجيل وحاول مرّة أخرى.')}
 })
 save.className='primary';save.id='save'
 const score=node(lib,'section');score.id='score'
 if(t.review){
  const totals={}
  for(const s of t.scores)totals[s.outcome]=(totals[s.outcome]||0)+1
  summary(score,totals)
  for(const s of t.scores)if(!['correct','excluded'].includes(s.outcome))node(score,'p',[outcomes[s.outcome], 'النصّ «'+(s.reference||'—')+'»','قراءتك «'+(s.heard||'—')+'»','التفريغ «'+(s.output||'—')+'»'].join(' · '),'spot')
 }
 const det=node(score,'details');node(det,'summary','ما سمعته')
 if(t.results.full)render(det,t.reference,t.results.full)
 else button(det,'إعادة التحليل',async()=>{try{render(det,t.reference,(await api('/run',{id})).full)}catch{alert('تعذّر تمييز الصوت.')}})
}
choose();api('/warm').then(()=>document.body.dataset.ready='yes').catch(()=>{if(!busy)msg('تعذّر الاستعداد للقراءة. أعد فتح الصفحة.')})

// The video shortcut chooses a presentation page. Both routes use the same recorder.
const videoOnly=location.hash==='#video'
function setupFilm(){
 if(videoOnly){
  story=pageOrder[0];$('choice').selectedIndex=story;choose()
  $('options').hidden=true
 }
 const devices=navigator.mediaDevices,token=window.crypto?.randomUUID?.()
 const start=button(document.querySelector('nav'),'تسجيل العرض',prepare)
 start.id='film';start.setAttribute('aria-haspopup','dialog')
 const panel=node(document.body,'dialog')
 panel.id='filmPanel';panel.setAttribute('aria-label','تسجيل العرض')
 const info=node(panel,'h2','تسجيل العرض')
 const hint=node(panel,'p')
 const actions=node(panel,'div','','buttons')
 const begin=button(actions,'بدء تسجيل الشاشة',capture)
 begin.id='filmBegin';begin.className='primary'
 button(actions,'إغلاق',()=>panel.close())
 const done=node(panel,'div')
 done.hidden=true
 const preview=node(done,'video')
 preview.controls=true;preview.playsInline=true
 const download=node(done,'a','حفظ الفيديو','primary')
 button(done,'تسجيل عرض جديد',()=>{preview.pause();done.hidden=true;panel.close();prepare()})
 panel.onclose=()=>preview.pause()
 const mime=['video/mp4;codecs=avc1.42E028,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus'].find(m=>window.MediaRecorder?.isTypeSupported(m))
 let enabled=!!(token&&mime&&devices?.setCaptureHandleConfig&&devices.getDisplayMedia)
 if(enabled){
  try{devices.setCaptureHandleConfig({handle:token,permittedOrigins:[location.origin]})}
  catch{enabled=false}
 }
 let recording=null,screen=null,audio=null,mix=null,previous='',limitTimer,paintTimer,frames,feed
 function prepare(){
  if(recording){finishAfterAudio();return}
  if(busy)return
  stop()
  if(previous&&!done.hidden){panel.showModal();return}
  info.textContent='تسجيل العرض'
  hint.textContent=enabled?'اختر علامة التبويب هذه في Chrome. يبدأ تسجيل صوت القارئ عند الضغط على «أبدأ القراءة». يشمل الفيديو أيضًا المقاطع التي تشغّلها. اضغط على المربّع الأحمر لإنهاء العرض.':'افتح هذا الرابط في Google Chrome على الكمبيوتر لتسجيل العرض.'
  actions.hidden=false;done.hidden=true;begin.disabled=!enabled
  panel.showModal()
 }
 function releaseCapture(){
  clearTimeout(limitTimer)
  clearInterval(paintTimer)
  frames?.getTracks().forEach(t=>t.stop())
  if(feed)feed.srcObject=null
  frames=feed=null
  screen?.getTracks().forEach(t=>t.stop())
  mix?.stream.getTracks().forEach(t=>t.stop())
  audio?.close().catch(()=>{})
  screen=audio=mix=filmAudio=null
  $('options').hidden=videoOnly||lesson.hidden
  start.classList.remove('filming')
  start.textContent='تسجيل العرض';start.removeAttribute('aria-label');start.removeAttribute('title')
 }
 async function finishAfterAudio(){
  const writer=recording
  if(!writer||writer.state!=='recording'||start.disabled)return
  start.disabled=true
  lesson.inert=true
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  try{
   if(rec?.state==='recording'){
    const stopped=new Promise(resolve=>rec.addEventListener('stop',resolve,{once:true}))
    finishReading()
    await Promise.race([stopped,pause(1400)])
   }else if(activeWord&&player&&!player.paused){
    const clip=player
    await Promise.race([new Promise(resolve=>clip.addEventListener('pause',resolve,{once:true})),pause(4000)])
   }
   // Flush the audio graph and encoder before tearing down the video tracks.
   await pause(300)
   if(writer===recording)finish()
  }finally{lesson.inert=start.disabled=false}
 }
 function finish(){
  if(recording?.state==='recording'){
   if(rec?.state==='recording')rec.stop()
   recording.stop()
  }else if(!recording)releaseCapture()
 }
 async function capture(){
  if(busy||recording)return
  begin.disabled=true
  // Hide setup before Chrome captures its first frame, even on a fast share.
  panel.close()
  // Keep the private recordings library out of the captured tab.
  $('options').hidden=true
  lesson.inert=start.disabled=true
  try{
   audio=new AudioContext()
   const ready=audio.resume()
   screen=await devices.getDisplayMedia({video:{width:{ideal:1920,max:1920},height:{ideal:1080,max:1080},frameRate:{ideal:24,max:30}},audio:false,preferCurrentTab:true,selfBrowserSurface:'include',monitorTypeSurfaces:'exclude',surfaceSwitching:'exclude'})
   const track=screen.getVideoTracks()[0]
   const isBook=()=>track?.getSettings().displaySurface==='browser'&&track.getCaptureHandle?.()?.handle===token
   if(!isBook())throw Error('tab')
   await ready
   mix=audio.createMediaStreamDestination()
   // Keep silent frames between the reading and word replay so MP4 audio stays in sync.
   const silence=audio.createConstantSource()
   silence.offset.value=0
   silence.connect(mix)
   silence.start()
   const type=mime.startsWith('video/mp4')?'mp4':'webm'
   const parts=[]
   // Tab video can switch resolution as Chrome starts sharing or the window resizes.
   // Keep H.264 frames at one size throughout, fitting the book without cropping.
   feed=document.createElement('video')
   feed.muted=true;feed.playsInline=true;feed.srcObject=screen
   await feed.play()
   if(!isBook()||track.readyState!=='live')throw Error('tab')
   const canvas=document.createElement('canvas')
   canvas.width=1920;canvas.height=1080
   const pen=canvas.getContext('2d',{alpha:false})
   function paint(){
    if(!feed?.videoWidth||!feed.videoHeight)return
    const scale=Math.min(canvas.width/feed.videoWidth,canvas.height/feed.videoHeight)
    const w=feed.videoWidth*scale,h=feed.videoHeight*scale
    pen.fillStyle='#eeeade';pen.fillRect(0,0,canvas.width,canvas.height)
    pen.drawImage(feed,(canvas.width-w)/2,(canvas.height-h)/2,w,h)
   }
   frames=canvas.captureStream(24)
   paint();paintTimer=setInterval(paint,1000/24)
   recording=new MediaRecorder(new MediaStream([...frames.getVideoTracks(),...mix.stream.getAudioTracks()]),{mimeType:mime,videoBitsPerSecond:4200000,audioBitsPerSecond:128000})
   const writer=recording
   writer.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
   writer.onstop=()=>{
    releaseCapture();recording=null
    if(!parts.length){
     msg('تعذّر حفظ الفيديو. حاول مرة أخرى.')
     return
    }
    const file=new Blob(parts,{type:writer.mimeType})
    if(previous)URL.revokeObjectURL(previous)
    previous=URL.createObjectURL(file)
    preview.src=download.href=previous
    download.download='Tashkeel-Reading-Demo.'+type
    download.textContent='حفظ الفيديو · '+type.toUpperCase()
    actions.hidden=true;done.hidden=false
    info.textContent='مراجعة العرض'
    hint.textContent='استمع إلى الصوت قبل حفظ الفيديو. يبقى الفيديو في هذه الصفحة حتى تحفظه أو تغلقها.'
    if(attemptDialog.open)attemptDialog.close()
    if(!busy)stop()
    if(!panel.open)panel.showModal()
   }
   track.addEventListener('ended',finish,{once:true})
   track.addEventListener('capturehandlechange',()=>{if(!isBook())finish()})
   filmAudio=(input,voice)=>{
    if(!audio||audio.state==='closed')return
    const src=voice?audio.createMediaStreamSource(input):audio.createMediaElementSource(input)
    if(!voice)src.connect(audio.destination)
    src.connect(mix)
    const detach=()=>src.disconnect()
    if(voice)input.addEventListener('inactive',()=>setTimeout(detach,180),{once:true})
    else input.addEventListener('pause',()=>setTimeout(detach,180),{once:true})
   }
   reset(true)
   start.textContent='';start.classList.add('filming')
   start.title='إنهاء تسجيل العرض';start.setAttribute('aria-label',start.title)
   writer.start(1000)
   limitTimer=setTimeout(finish,10*60000)
  }catch(e){
   recording=null;releaseCapture()
   hint.textContent=e.name==='NotAllowedError'?'لم يبدأ التسجيل. اسمح بمشاركة علامة التبويب هذه فقط.':'تعذّر بدء التسجيل. اختر علامة التبويب التي تعرض القصّة في Chrome.'
   begin.disabled=false
   if(!panel.open)panel.showModal()
  }finally{lesson.inert=start.disabled=false}
 }
 window.addEventListener('pagehide',finish)
}
setupFilm()

function stateName(state){
 return ({same:'قراءة سليمة',different:'لنجرّب مرة أخرى',corrected:'صحّح بنفسه',review:'لنستمع معًا',unread:'لم نصل إليها'})[state]||''
}
function feedbackLabel(track,i){
 const diff=track.rows.filter(r=>r.i===i).map(r=>r.target+' بدلًا من '+r.heard).join('، ')
 return track.ref[i]+' · '+stateName(track.states[i])+(diff?' · '+diff:'')
}
function installRanges(track,id){
 const key=id?'reading-cuts-v1:'+id:null
 let saved={}
 if(key)try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{}
 track.options=track.main.map((main,i)=>{
  const items=track.attempts[i]||[main].filter(Boolean)
  const opts=items.map((e,j)=>{
   const bounds=e.cut||e.context||track.contexts[i]
   if(!bounds)return null
   const signature=[i,e.pass,e.index,...bounds].join('/')
   const pair=saved[signature]
   const valid=Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite)&&pair[0]>=0&&pair[1]<=track.pcm.length/16000&&pair[1]>pair[0]
   const original=bounds.slice()
   const selected=e.pass===main?.pass&&e.index===main.index&&e.cut?.[0]===main.cut?.[0]
   if(valid)e.cut=pair.slice()
   if(selected)track.cuts[i]=e.cut
   return {item:e,signature,original,selected,number:j+1,range:e.cut||bounds,context:!e.cut,wasContext:!e.cut&&!valid}
  }).filter(Boolean)
  if(!opts.length&&track.contexts[i])opts.push({range:track.contexts[i],context:true,number:1})
  return opts
 })
 track.saveRange=(i,o,bounds)=>{
  if(!key||!o.item)return false
  if(bounds)saved[o.signature]=bounds
  else delete saved[o.signature]
  try{localStorage.setItem(key,JSON.stringify(saved))}catch{return false}
  o.item.cut=bounds||o.original.slice()
  o.range=o.item.cut
  o.context=false
  if(o.selected)track.cuts[i]=o.item.cut
  return true
 }
 track.canEdit=!!key
}
function openRanges(track,i){
 const options=track.options?.[i]
 if(!options?.length)return
 stopAttempts()
 const dialog=$('clipEditor'),total=track.pcm.length/16000
 $('clipName').textContent=track.ref[i]
 $('clipNote').textContent=feedbackLabel(track,i)
 const list=$('clipSelect')
 list.replaceChildren()
 options.forEach((o,j)=>list.add(new Option((track.passes>1?'القراءة '+arabicNumber(o.item?.pass||1)+' · ':'')+'محاولة '+arabicNumber(o.number)+(o.context?' · مع ما حولها':''),j)))
 list.hidden=options.length<=1
 list.selectedIndex=Math.max(0,options.findIndex(o=>o.selected))
 const start=$('clipA'),end=$('clipB')
 const range=()=>[+start.value,+end.value]
 function update(){
  const [a,b]=range()
  $('clipDuration').textContent=a.toFixed(2)+' – '+b.toFixed(2)+' s'
 }
 function prepare(){
  stop()
  const o=options[list.selectedIndex], [a,b]=o.range
  $('clipInfo').textContent=o.context?'نستمع إلى الكلام المحيط بالكلمة لأنّ حدودها غير واضحة.':''
  $('clipEdit').hidden=!track.canEdit||!o.item||o.context
  for(const slider of [start,end]){
   slider.min=Math.max(0,a-1.6);slider.max=Math.min(total,b+1.6)
  }
  start.value=a;end.value=b;update()
  $('clipPlay').textContent=o.context?'أسمع المقطع':'أسمع الكلمة'
  $('clipPlay').onclick=()=>playClip(track.pcm,...range(),true)
  $('clipAround').onclick=()=>playClip(track.pcm,Math.max(0,+start.value-1.2),Math.min(total,+end.value+1.2),true)
  function save(bounds){
   const ok=track.saveRange(i,o,bounds)
   if(ok)prepare()
   $('clipInfo').textContent=ok?(bounds?'حُفظ التوقيت في هذا المتصفّح.':'عدنا إلى التوقيت الأصلي.'):'تعذّر الحفظ في المتصفّح.'
  }
  $('clipSave').onclick=()=>save(range())
  $('clipReset').onclick=()=>save(null)
 }
 start.oninput=()=>{start.value=Math.min(+start.value,+end.value-.06);update()}
 end.oninput=()=>{end.value=Math.max(+end.value,+start.value+.06);update()}
 $('clipEdit').open=false
 list.onchange=prepare
 prepare()
 dialog.onclose=stop
 $('clipClose').onclick=()=>dialog.close()
 dialog.showModal()
}

