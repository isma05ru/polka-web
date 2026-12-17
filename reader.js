'use strict'
const Reader=(()=>{
 const dialog=document.querySelector('#reader')
 const get=s=>dialog.querySelector(s)
 const clamp=(n,max,min=1)=>Math.min(max,Math.max(min,n))
 const readFile=id=>new Promise((resolve,reject)=>{
  const req=db.transaction('library').objectStore('library').get('ebook:'+id)
  req.onsuccess=()=>req.result?resolve(new Blob([req.result])):reject(Error())
  req.onerror=()=>reject(req.error)
 })
 let current
 function problem(e){
  if(e.message==='limit')return 'Слишком большой файл. Лимит 80 МБ, после распаковки 140 МБ.'
  if(e.name==='PasswordException')return 'Нужен PDF без пароля.'
  if(e.message==='format')return 'Выберите EPUB, FB2, FB2.ZIP, PDF, TXT, DOCX или CBZ.'
  return 'Не удалось прочитать книгу. Проверьте формат и отсутствие защиты DRM.'
 }
 async function inspect(file){
  const {decode,extension}=await import('./formats.js')
  const kind=extension(file.name)
  if(!kind)throw Error('format')
  const data=await decode(file,kind,true)
  let cover=''
  try{if(data.cover)cover=await compress(data.cover)}catch{}
  finally{await data.destroy?.()}
  return {kind,cover,total:data.total,title:(data.title?.trim()||file.name.slice(0,-kind.length-1)).slice(0,200),author:(data.author||'').slice(0,150)}
 }
 // Keep book bytes out of JSON. A small header gives the length of the UTF-8 manifest.
 async function pack(backup){
  const files=[]
  for(const b of backup.books)if(b.digital)files.push(await readFile(b.id))
  if(!files.length)return {suffix:'.json',blob:new Blob([JSON.stringify(backup)],{type:'application/json'})}
  const manifest=new Blob([JSON.stringify({...backup,sizes:files.map(b=>b.size)})])
  return {suffix:'.polka',blob:new Blob(['POLKA2\n'+String(manifest.size).padStart(10,'0'),manifest,...files],{type:'application/octet-stream'})}
 }
 function validate(d){
  if(d==null)return
  if(typeof d.name!=='string'||!['fb2','fb2.zip','fbz','epub','txt','docx','pdf','cbz'].includes(d.kind))throw Error()
  const p=d.position
  if(p&&![p.n,p.block,p.offset].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error()
  return {kind:d.kind,name:d.name,auto:!!d.auto,position:p?{n:p.n,block:p.block,offset:p.offset}:null}
 }
 async function unpack(file){
  const header=await file.slice(0,17).text(),binary=/^POLKA2\n\d{10}$/.test(header)
  let start=binary?17+Number(header.slice(7)):file.size
  const raw=JSON.parse(await file.slice(binary?17:0,start).text())
  const next=parseBackup(raw),files=new Map()
  for(const b of next.books)if(b.digital){
   const size=raw.sizes?.[files.size]
   if(!binary||!Number.isSafeInteger(size)||size<=0||size>80*1024*1024)throw Error()
   files.set(b.id,await file.slice(start,start+size).arrayBuffer())
   start+=size
  }
  if(file.size!==start)throw Error()
  return {next,files}
 }
 function abort(){
  if(!current)return
  const old=current
  current=null
  old.events.abort()
  old.resize?.disconnect()
  clearInterval(old.interval)
  old.data?.destroy?.()
  old.urls.forEach(url=>URL.revokeObjectURL(url))
  dialog.close()
  dialog.replaceChildren()
 }
 const markup='<div class="r-head"><button id="leave" aria-label="На полку">‹ <span>Полка</span></button><strong class="ell"></strong><button id="theme" aria-label="Сменить тему">◐</button></div>'+
 '<div id="canvasArea"></div>'+
 '<div class="r-tools"><div class="bar"><button id="smaller" aria-label="Уменьшить">А−</button><button id="larger" aria-label="Увеличить">А+</button><button id="readingTime"></button><button id="chapters" aria-label="Оглавление">☰</button></div>'+
 '<input id="seek" aria-label="Перейти на страницу" type="range" min="1" value="1">'+
 '<div class="bar"><button id="previous" aria-label="Назад">‹</button><button id="counter"></button><button id="nextPage" aria-label="Дальше">›</button></div></div>'+
 '<div class="r-options" hidden><div class="bar"><b>Перейти к странице</b><button id="dismiss" aria-label="Закрыть">×</button></div>'+
 '<form class="row"><input type="number" inputmode="numeric" min="1" required><button>Перейти</button></form><div id="toc"></div><button id="complete">Отметить прочитанной</button></div>'
 async function open(b){
  if(current||state.timer)return
  const r=current={events:new AbortController(),urls:[]}
  const on=(obj,name,fn)=>obj.addEventListener(name,fn,{signal:r.events.signal})
  const url=blob=>{const u=URL.createObjectURL(blob);r.urls.push(u);return u}
  modal.close()
  dialog.innerHTML=markup
  get('strong').textContent=b.title
  const area=get('#canvasArea'),panel=get('.r-options'),seek=get('#seek'),jump=get('form input')
  const next=get('#nextPage'),clock=get('#readingTime')
  area.textContent='Открываем книгу…'
  get('.r-tools').style.visibility='hidden'
  dialog.dataset.theme=state.readerTheme||'paper'
  dialog.showModal()
  let loaded=false,closing=false,finish=false,paused=false,changed=false
  let page=1,total=1,font=state.font||20,zoom=1,track,step,position=b.digital.position
  let at,started,ms=0,lastWrite=0,pending=false,paintID=0,paintURL
  const original=b.total?Math.max(0,b.page-1)/Math.max(1,b.total-1):0
  const first=b.page,wasDone=b.status===3
  const before=b.sessions.length
  function tick(){
   const now=Date.now()
   if(started)ms+=Math.max(0,now-started)
   started=document.hidden||paused||closing?0:now
   clock.textContent=(paused?'▶ ':'Ⅱ ')+watch(ms)
   clock.setAttribute('aria-label',(paused?'Продолжить':'Пауза')+' · '+watch(ms))
  }
  function persist(){
   if(!loaded||current!==r)return
   if(saving){pending=true;return}
   pending=false
   tick()
   lastWrite=Date.now()
   if(b.digital.auto||!b.total)b.total=total
   const mapped=total===1?1:1+Math.round((page-1)*(b.total-1)/(total-1))
   b.page=finish||wasDone?b.total:!changed&&first&&!b.digital.auto?first:clamp(mapped,b.total)
   b.status=finish||wasDone?3:1
   b.digital={...b.digital,position}
   state.lastBook=selected=b.id
   state.font=font;state.readerTheme=dialog.dataset.theme
   if(ms>=1000||changed||finish)b.sessions[before]={at,ms,pages:changed||finish?Math.max(0,b.page-first):0}
   const exit=closing
   save(()=>{
    if(current!==r)return
    if(exit){abort();render();if(finish)toast('Книга прочитана')}
    else if(pending||closing)persist()
   },null,true)
  }
  function leave(){
   if(closing)return
   if(!loaded){abort();return}
   closing=true;persist()
  }
  get('#leave').onclick=leave
  on(dialog,'cancel',e=>{e.preventDefault();if(!panel.hidden)panel.hidden=true;else leave()})
  try{
   const {decode}=await import('./formats.js')
   const data=await decode(await readFile(b.id),b.digital.kind)
   if(current!==r){data.destroy?.();return}
   r.data=data
   area.replaceChildren()
   area.className=data.blocks?'flow':'fixed'
   if(data.blocks){
    track=document.createElement('article')
    track.lang='ru'
    const images=[]
    data.blocks.forEach(({text,image,heading},i)=>{
     const el=document.createElement(image?'img':heading?'h4':'p')
     if(image){
      el.src=typeof image==='string'?image:url(image)
      images.push(el.decode().catch(()=>{el.hidden=true}))
     }else el.textContent=text
     track.append(el)
     if(heading){
      const option=document.createElement('button')
      option.textContent=text
      option.onclick=()=>{panel.hidden=true;go(locationOf(i,0))}
      get('#toc').append(option)
     }
    })
    area.append(track)
    await Promise.all(images)
    if(current!==r)return
   }else{
    get('#larger').textContent='＋'
    get('#smaller').textContent='−'
   }
   function locationOf(i,offset){
    const block=track.children[i]
    if(!block)return 1
    let rect
    if(block.firstChild){
     const range=document.createRange(),node=block.firstChild
     const j=Math.min(node.length-1,offset)
     range.setStart(node,j);range.setEnd(node,j+1)
     rect=range.getBoundingClientRect()
    }else rect=block.getBoundingClientRect()
    return Math.floor((rect.left-track.getBoundingClientRect().left+1)/step)+1
   }
   // Find the first text character on this page so font and orientation changes keep the passage.
   function anchor(){
    if(!track||page===1)return {n:page,block:0,offset:0}
    let lo=0,hi=track.children.length
    while(lo<hi){
     const mid=(lo+hi)>>1
     if(locationOf(mid,Math.max(0,(track.children[mid].firstChild?.length||1)-1))<page)lo=mid+1
     else hi=mid
    }
    const block=Math.min(lo,track.children.length-1)
    lo=0;hi=Math.max(0,(track.children[block].firstChild?.length||1)-1)
    while(lo<hi){
     const mid=(lo+hi)>>1
     if(locationOf(block,mid)<page)lo=mid+1
     else hi=mid
    }
    return {n:page,block,offset:lo}
   }
   async function paint(){
    const token=++paintID
    try{
     let el
     if(data.paint)el=await data.paint(page,Math.max(960,area.clientWidth*zoom*Math.min(devicePixelRatio,2)))
     else{
      el=new Image()
      el.src=url(data.image(page))
      await el.decode()
     }
     if(current!==r||paintID!==token)return
     if(paintURL)URL.revokeObjectURL(paintURL)
     paintURL=el.src
     const ratio=el.width/el.height
     el.style.width=Math.floor(Math.min(area.clientWidth,area.clientHeight*ratio)*zoom)+'px'
     area.replaceChildren(el)
     area.scrollTo(0,0)
    }catch{if(current===r&&paintID===token)area.textContent='Не удалось показать страницу.'}
   }
   function go(n,layout=false){
    if(closing||current!==r)return
    const old=page
    page=clamp(Math.round(n),total)
    if(!layout&&old!==page)changed=true
    if(track)track.style.transform='translateX('+(-(page-1)*step)+'px)'
    else paint()
    seek.value=jump.value=page
    get('#previous').disabled=page===1
    next.textContent=page===total?'✓':'›'
    next.setAttribute('aria-label',page===total?'Завершить книгу':'Дальше')
    get('#counter').textContent=page+' из '+total+' · '+Math.round(page*100/total)+'%'
    if(!layout||!position)position=anchor()
    if(loaded&&!layout)persist()
   }
   function layout(){
    if(!area.clientHeight||!area.clientWidth||current!==r)return
    if(track){
     track.style.fontSize=font+'px'
     track.style.width=track.style.columnWidth=area.clientWidth+'px'
     step=area.clientWidth+32
     total=Math.max(1,Math.round((track.scrollWidth+32)/step))
    }else total=data.total
    seek.max=jump.max=total
    go(position?(track?locationOf(position.block,position.offset):position.n):1+original*(total-1),true)
   }
   layout()
   r.resize=new ResizeObserver(layout)
   r.resize.observe(area)
   function scale(dir){
    if(track)font=clamp(font+dir*2,36,14)
    else zoom=clamp(zoom+dir*.5,4)
    layout()
    persist()
   }
   get('#smaller').onclick=()=>scale(-1)
   get('#larger').onclick=()=>scale(1)
   get('#theme').onclick=()=>{
    dialog.dataset.theme=({paper:'sand',sand:'night',night:'paper'})[dialog.dataset.theme]
    persist()
   }
   seek.oninput=()=>{get('#counter').textContent=seek.value+' из '+total}
   seek.onchange=()=>go(+seek.value)
   get('#previous').onclick=()=>go(page-1)
   next.onclick=()=>page===total?options():go(page+1)
   function options(){
    panel.hidden=!panel.hidden
    jump.value=page
   }
   get('#counter').onclick=get('#chapters').onclick=get('#dismiss').onclick=options
   get('form').onsubmit=e=>{e.preventDefault();go(+jump.value);panel.hidden=true}
   get('#complete').onclick=()=>{finish=true;leave()}
   clock.onclick=()=>{paused=!paused;persist()}
   let start
   on(area,'touchstart',e=>{start=e.touches.length===1?e.touches[0]:null})
   on(area,'touchend',e=>{
    if(!start||zoom>1)return
    const end=e.changedTouches[0],dx=end.clientX-start.clientX
    if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(end.clientY-start.clientY)*1.5)go(page+(dx<0?1:-1))
    start=null
   })
   on(dialog,'keydown',e=>{
    if(!panel.hidden||e.target.tagName==='INPUT')return
    if(e.key==='ArrowRight')go(page+1)
    if(e.key==='ArrowLeft')go(page-1)
   })
   loaded=true;at=Date.now()
   get('.r-tools').style.visibility='visible'
   persist()
   on(document,'visibilitychange',persist)
   on(window,'pagehide',persist)
   r.interval=setInterval(()=>{tick();if(started&&Date.now()-lastWrite>=15000)persist()},1000)
  }catch(e){if(current===r){abort();toast(problem(e))}}
 }
 return {open,inspect,problem,pack,unpack,validate,abort,get active(){return !!current}}
})()
