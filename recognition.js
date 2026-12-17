'use strict'
// Recognition runs inside an on-device worker. Only short catalogue queries leave the browser.
const CoverScan=(()=>{
 const russian=s=>/[а-яё]/i.test(s)
 const clean=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim()
 const words=s=>clean(s).split(' ').filter(x=>x.length>1)
 const capital=s=>s[0]?.toUpperCase()+s.slice(1).toLowerCase()
 function isbn(text){
  for(const match of text.matchAll(/(?:^|[^\d])((?:97[89][\s-]?)?(?:\d[\s-]?){9}[\dX])(?=$|[^\d])/gi)){
   const n=match[1].replace(/[\s-]/g,'').toUpperCase()
   if(n.length===13&&[...n].reduce((a,c,i)=>a+Number(c)*(i%2?3:1),0)%10===0)return n
   if(n.length===10&&[...n].reduce((a,c,i)=>a+(c==='X'?10:Number(c))*(10-i),0)%11===0)return n
  }
  return ''
 }
 function extract(data,height){
  const code=isbn(data.text)
  const lines=(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines)).map(l=>{
   let text=l.text.trim().replace(/^[^a-zа-яё0-9]+|[^a-zа-яё0-9]+$/gi,'').replace(/\s+/g,' ')
   if(text.split(' ').length>2)text=text.replace(/^[а-яa-z]{1,2} (?=[А-ЯЁA-Z][а-яёa-z]+ [А-ЯЁA-Z])/,'')
   return {text,h:l.bbox.y1-l.bbox.y0,y:l.bbox.y0,conf:l.confidence}
  }).filter(l=>l.h>=height*.017&&l.h<height*.42&&l.text.length<=72&&
    (l.conf>=52||l.conf>29&&l.text.length>=8||l.conf===0&&/^[а-яё]{8,}$/i.test(l.text)&&l.h>height*.06)&&
    (/[A-Za-zА-Яа-яЁё]{3}/.test(l.text)||/^\d{3,4}$/.test(l.text)||/^(и|в|of|to|a|the|от|на)$/i.test(l.text))&&
    !/https?|www|@|isbn|издательств|бестселлер|new york times|bestseller|^(роман|эксмо|аст|классика|a novel|penguin|рассказы)$/i.test(l.text))
   .sort((a,b)=>a.y-b.y)
  const ru=lines.some(l=>russian(l.text)&&l.text.length>=3)
  const good=lines.filter(l=>!ru||russian(l.text)||/^\d{3,4}$/.test(l.text)).slice(0,7)
  const best=good.filter(l=>l.text.length>=3).sort((a,b)=>b.h-a.h)[0]
  if(!best)return {title:'',author:'',code}
  const nameScore=l=>{
   const parts=l.text.split(' ')
   if(parts.length<2||parts.length>4||/\d/.test(l.text)||parts.some(p=>/^(и|не|в|на|для|из|с|a|the|of|in|to|and)$/i.test(p)))return -10
   let score=parts.every(p=>/^[A-ZА-ЯЁ]/.test(p))?2:0
   if(l===good[0]||l===good.at(-1))score+=2
   if(l.h<best.h*.8)score+=1
   if(l.h===best.h)score-=2
   if(/(ский|ская|вич|швили|ова|ов|ев|ина|ин|енко|ова|ева)$/i.test(l.text))score+=1
   return score
  }
  let by=good.length>1?good.slice().sort((a,b)=>nameScore(b)-nameScore(a))[0]:null
  if(by&&nameScore(by)<3)by=null
  const body=good.filter(l=>l!==by)
  const first=body.slice().sort((a,b)=>b.h-a.h)[0]
  const titleLines=body.filter(l=>l===first||(l.h>=first.h*.36&&Math.abs(l.y-first.y)<height*.36))
  let title=titleLines.map(l=>l.text).join(' ').trim().replace(/(^| )(и|the|of|в|на) \2(?= |$)/gi,'$1$2')
  if(title===title.toUpperCase()&&title.length>2)title=capital(title)
  let author=by?.text||''
  if(author===author.toUpperCase())author=author.split(' ').filter(Boolean).map(capital).join(' ')
  return {title,author,code}
 }
 let loading
 function loadEngine(){
  if(window.Tesseract)return Promise.resolve()
  if(!loading)loading=new Promise((resolve,reject)=>{
   const el=document.createElement('script')
   el.src='./ocr/tesseract.min.js'
   el.onload=resolve
   el.onerror=()=>{loading=null;reject(Error('engine'))}
   document.head.append(el)
  })
  return loading
 }
 async function read(image,signal,notify){
  let worker,timeout,objectUrl,stopped=false
  const cancelled=()=>{if(stopped||signal.aborted)throw Error('cancelled')}
  async function run(){
   notify('Подготавливаем распознавание…')
   await loadEngine()
   cancelled()
   worker=await Tesseract.createWorker('rus+eng',1,{
    workerPath:'./ocr/worker.min.js',corePath:'./ocr/core.js',langPath:'./ocr',
    workerBlobURL:false,cacheMethod:'none',errorHandler:()=>{},
    logger:m=>{if(!stopped&&!signal.aborted&&m.status==='recognizing text')notify('Читаем обложку… '+Math.round(m.progress*100)+'%')}
   })
   if(stopped||signal.aborted){worker.terminate();throw Error('cancelled')}
   const img=new Image()
   img.src=image instanceof Blob?(objectUrl=URL.createObjectURL(image)):image
   await img.decode()
   cancelled()
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
   const scale=1080/Math.max(img.height,img.width)
   canvas.width=Math.round(img.width*scale)
   canvas.height=Math.round(img.height*scale)
   ctx.drawImage(img,0,0,canvas.width,canvas.height)
   async function pass(mode){
    cancelled()
    await worker.setParameters({tessedit_pageseg_mode:mode})
    const {data}=await worker.recognize(canvas,{}, {blocks:true,text:true})
    return extract(data,1080)
   }
   let guess=await pass('11')
   // Short titles may lose the first letter when two characters touch.
   if(!guess.code&&guess.author&&/^[а-яёa-z]{2,4}$/i.test(guess.title)){
    const w=canvas.width,h=canvas.height
    canvas.width=Math.round(w*5/6)
    canvas.height=Math.round(h*5/6)
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    const retry=await pass('11')
    if(retry.title.length>guess.title.length&&retry.title.length<=guess.title.length+2&&
       clean(retry.title).includes(clean(guess.title)))guess.title=retry.title
    canvas.width=w;canvas.height=h
   }
   if(!guess.code&&(!guess.title||!guess.author||/(?:^| )(и|для|the|of|and)$/i.test(guess.title))){
    // Retry low contrast type against artwork, cropping decorative edges.
    const w=canvas.width,h=canvas.height
    ctx.drawImage(img,0,0,w,h)
    const pixels=ctx.getImageData(0,0,w,h),a=pixels.data
    let mean=0
    for(let i=0;i<a.length;i+=4)mean+=a[i]
    const invert=mean*4/a.length<105
    for(let i=0;i<a.length;i+=4){
     const shade=a[i]
     a[i]=a[i+1]=a[i+2]=((invert?255-shade:shade)-115)*8+110
    }
    ctx.putImageData(pixels,0,0)
    const alt=await pass('11')
    if(alt.code||alt.author&&alt.title||!guess.title)guess=alt
    if(!guess.code&&!guess.author){
     const top=ctx.getImageData(0,0,w,Math.round(h*.425))
     canvas.height=top.height
     ctx.putImageData(top,0,0)
     const crop=await pass('11')
     if(crop.title&&crop.author)guess=crop
    }
   }
   return guess
  }
  try{
   return await Promise.race([run(),new Promise((_,reject)=>{
    timeout=setTimeout(()=>reject(Error('timeout')),35000)
    signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true})
   })])
  }finally{stopped=true;clearTimeout(timeout);if(objectUrl)URL.revokeObjectURL(objectUrl);worker?.terminate()}
 }
 async function get(url,signal,limit=6000){
  if(signal.aborted)throw Error('cancelled')
  const ctrl=new AbortController()
  const abort=()=>ctrl.abort()
  const timer=setTimeout(abort,limit)
  signal.addEventListener('abort',abort,{once:true})
  try{
   const r=await fetch(url,{signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer'})
   if(!r.ok)throw Error('catalogue')
   return await r.json()
  }finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
 }
 const pages=n=>Number.isSafeInteger(n)&&n>0&&n<=999999?n:0
 const year=s=>String(s||'').match(/(?:18|19|20)\d\d/)?.[0]||''
 const cover=id=>Number(id)>0?'https://covers.openlibrary.org/b/id/'+Number(id)+'-M.jpg':''
 const localTitle=(text,fallback)=>russian(fallback)&&!russian(text)?fallback:text||fallback
 function overlap(a,b){
  const aa=words(a),bb=words(b)
  return aa.length?aa.filter(w=>bb.includes(w)).length/aa.length:0
 }
 const rank=(item,g)=>{
  if(g.code)return item.code===g.code?10:0
  const by=overlap(g.author,item.author)
  if(g.author&&russian(g.author)===russian(item.author)&&item.author&&!by)return 0
  return 4*overlap(g.title,item.title)+2*by+(item.pages ? .45 : 0)
 }
 async function google(g,signal){
  const q=g.code?'isbn:'+g.code:[g.title,g.author].filter(Boolean).join(' ')
  const res=await get('https://www.googleapis.com/books/v1/volumes?maxResults=8&q='+encodeURIComponent(q),signal,4500)
  return (res.items||[]).map(({volumeInfo:v})=>{
   const ids=(v.industryIdentifiers||[]).map(x=>x.identifier)
   return {title:v.title||'',author:v.authors?.join(', ')||'',pages:pages(v.pageCount),publisher:v.publisher,year:year(v.publishedDate),code:ids.find(n=>n===g.code)||ids[0],image:v.imageLinks?.thumbnail?.replace(/^http:/,'https:'),source:'Google Books'}
  }).filter(b=>b.title)
 }
 const ol='https://openlibrary.org'
 async function library(g,signal,manual){
  const ru=russian(g.title+g.author),lang=ru?'ru':'en'
  const fields='key,title,author_name,cover_i,editions,editions.key,editions.title,editions.language,editions.publish_date,editions.publisher,editions.isbn,editions.cover_i'
  const search=async term=>(await get(ol+'/search.json?limit=6&lang='+lang+'&fields='+fields+'&q='+encodeURIComponent(term),signal)).docs||[]
  let docs=await search(g.code?'isbn:'+g.code:[g.title,g.author].filter(Boolean).join(' '))
  if(!docs.length&&g.author&&g.title&&!g.code)docs=await search(g.title)
  const works=docs.map(d=>{
   const e=d.editions?.docs?.[0]||{}
   const title=e.title||d.title
   return {title,author:d.author_name?.join(', ')||'',pages:0,year:year(e.publish_date),publisher:e.publisher?.[0],code:e.isbn?.find(n=>n===g.code)||e.isbn?.[0],image:cover(e.cover_i||d.cover_i),work:d.key,key:e.key,source:'Open Library'}
  }).filter(x=>x.title)
  if(!works.length)return []
  works.sort((a,b)=>rank(b,g)-rank(a,g))
  const top=works[0]
  if(!/^\/works\/OL\d+W$/.test(top.work))return works
  try{
   const items=g.code&&top.key?[await get(ol+top.key+'.json',signal)]:
     (await get(ol+top.work+'/editions.json?limit=100',signal)).entries
   const candidates=items.filter(e=>g.code||e.key===top.key||e.languages?.some(l=>l.key==='/languages/'+(ru?'rus':'eng')))
   const editions=candidates.map(e=>{
    const ids=[...(e.isbn_13||[]),...(e.isbn_10||[])]
    const title=(ru&&e.other_titles?.find(russian)?.split(' : ')[0])||e.title||top.title
    return {...top,key:e.key,title,pages:pages(e.number_of_pages),code:ids.find(n=>n===g.code)||ids[0],year:year(e.publish_date),publisher:e.publishers?.[0],image:cover(e.covers?.[0])||top.image}
   }).filter(e=>e.pages&&(!g.code||e.code===g.code))
   if(editions.length){
    editions.sort((a,b)=>Number(b.key===top.key)-Number(a.key===top.key))
    return [...editions.slice(0,manual?5:10),...works.slice(1)]
   }
  }catch{if(signal.aborted)throw Error('cancelled')}
  return works
 }
 async function lookup(g,signal,manual=false){
  let success=false,items=[]
  try{items=await google(g,signal);success=true}catch{}
  if(!items.some(x=>x.pages&&(manual||rank(x,g)>=4))){
   try{items=items.concat(await library(g,signal,manual));success=true}catch{}
  }
  if(!success)throw Error('catalogue')
  if(!manual)items.sort((a,b)=>rank(b,g)-rank(a,g))
  return items.filter((x,i)=>items.findIndex(y=>y.title===x.title&&y.author===x.author&&y.pages===x.pages&&y.year===x.year&&y.code===x.code)===i).slice(0,12)
 }
 async function complete(x,signal){
  if(x.pages||!/^\/books\/OL\d+M$/.test(x.key))return x
  try{
   const e=await get(ol+x.key+'.json',signal)
   return {...x,pages:pages(e.number_of_pages)}
  }catch{return x}
 }
 return {read,lookup,complete,localTitle,isbn,rank,get}
})()
