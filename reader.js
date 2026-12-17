'use strict'
const Reader=(()=>{
 const dialog=document.querySelector('#reader')
 const get=s=>dialog.querySelector(s)
 const clamp=(n,max,min=1)=>Math.min(max,Math.max(min,n))
 const readBytes=id=>new Promise((resolve,reject)=>{
  const req=db.transaction('library').objectStore('library').get('ebook:'+id)
  req.onsuccess=()=>req.result?resolve(req.result):reject(Error())
  req.onerror=()=>reject(req.error)
 })
 const readFile=async id=>new Blob([await readBytes(id)])
 async function fingerprint(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
 }
 let current
 function problem(e){
  if(e.message==='empty')return 'Файл пуст. Выберите другой файл.'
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
  const files=[],hashes=[]
  for(const b of backup.books)if(b.digital){
   const bytes=await readBytes(b.id)
   hashes.push(await fingerprint(bytes))
   files.push(new Blob([bytes]))
  }
  if(!files.length)return {suffix:'.json',blob:new Blob([JSON.stringify(backup)],{type:'application/json'})}
  const manifest=new Blob([JSON.stringify({...backup,hashes,sizes:files.map(b=>b.size)})])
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
  if(start>file.size)throw Error()
  const raw=JSON.parse(await file.slice(binary?17:0,start).text())
  const next=parseBackup(raw),files=new Map()
  for(const b of next.books)if(b.digital){
   const size=raw.sizes?.[files.size]
   if(!binary||!Number.isSafeInteger(size)||size<=0||size>80*1024*1024)throw Error()
   if(start+size>file.size)throw Error()
   const bytes=await file.slice(start,start+size).arrayBuffer()
   if(raw.hashes!==undefined&&raw.hashes[files.size]!==await fingerprint(bytes))throw Error()
   files.set(b.id,bytes)
   start+=size
  }
  if(file.size!==start||binary&&(!Array.isArray(raw.sizes)||files.size!==raw.sizes.length))throw Error()
  if(raw.hashes!==undefined&&(!Array.isArray(raw.hashes)||raw.hashes.length!==files.size))throw Error()
  return {next,files}
 }
 function abort(){
  if(!current)return
  const old=current
  current=null
  old.events.abort()
  old.resize?.disconnect()
  clearInterval(old.interval)
  old.data?.destroy?.()?.catch(()=>{})
  old.urls.forEach(url=>URL.revokeObjectURL(url))
  for(const canvas of dialog.querySelectorAll("canvas"))canvas.width=canvas.height=0
  dialog.close()
  dialog.replaceChildren()
 }
 const markup='<div class="r-head"><button id="leave" aria-label="На полку">‹ <span>Полка</span></button><strong class="ell"></strong><button id="theme" aria-label="Сменить тему">◐</button></div>'+
 '<div id="canvasArea"></div>'+
 '<div class="r-tools"><div class="bar"><button id="smaller" aria-label="Уменьшить">А−</button><button id="larger" aria-label="Увеличить">А+</button><button id="readingTime"></button><button id="chapters" aria-label="Оглавление">☰</button></div>'+
 '<input id="seek" aria-label="Перейти на страницу" type="range" min="1" value="1">'+
 '<div class="bar"><button id="previous" aria-label="Назад">‹</button><button id="counter"></button><button id="nextPage" aria-label="Дальше">›</button></div></div>'+
 '<div id="shade" hidden></div><div class="r-options" role="dialog" aria-label="Страницы и главы" hidden><div class="bar"><b>Перейти к странице</b><button id="dismiss" aria-label="Закрыть">×</button></div>'+
 '<form class="row"><input aria-label="Номер страницы" type="number" inputmode="numeric" min="1" required><button>Перейти</button></form><button id="complete">Отметить прочитанной</button><div id="toc"></div></div>'
 async function open(b){
  if(current||state.timer)return
  const r=current={events:new AbortController(),urls:new Set()}
  const on=(obj,name,fn)=>obj.addEventListener(name,fn,{signal:r.events.signal})
  const url=blob=>{const u=URL.createObjectURL(blob);r.urls.add(u);return u}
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
  let at,started,ms=0,lastWrite=0,pending=false,away=false,paintID=0,painting=false
  // Count actual forward turns once, independently of page numbers after reflow.
  let readPages=0,furthest=-1
  const original=b.total?Math.max(0,b.page-1)/Math.max(1,b.total-1):0
  const first=b.page,wasDone=b.status===3
  const before=b.sessions.length
  function tick(){
   const now=Date.now()
   if(started)ms+=Math.max(0,now-started)
   started=away||document.hidden||paused||closing?0:now
   clock.textContent=(paused?'▶ ':'Ⅱ ')+watch(ms)
   clock.setAttribute('aria-label',(paused?'Продолжить':'Пауза')+' · '+watch(ms))
  }
  function persist(){
   if(!loaded||current!==r)return
   // Stop the clock immediately, even while the previous IndexedDB write is pending.
   tick()
   if(saving){pending=true;return}
   pending=false
   lastWrite=Date.now()
   if(b.digital.auto||!b.total)b.total=total
   const mapped=total===1?1:1+Math.round((page-1)*(b.total-1)/(total-1))
   b.page=finish||wasDone?b.total:!changed&&first&&!b.digital.auto?first:clamp(mapped,b.total)
   b.status=finish||wasDone?3:1
   b.digital={...b.digital,position}
   state.lastBook=selected=b.id
   state.font=font;state.readerTheme=dialog.dataset.theme
   if(ms>=1000||readPages||finish)b.sessions[before]={at,ms,pages:readPages+(finish&&page===total&&!wasDone?1:0)}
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
  function fitKeyboard(){
   const v=window.visualViewport
   if(!v||panel.hidden||v.scale>1.01)return
   const gap=Math.max(0,dialog.getBoundingClientRect().bottom-v.offsetTop-v.height)
   panel.style.bottom=gap?'calc('+gap+'px + 8px)':''
   panel.style.maxHeight=Math.max(100,v.height-36)+'px'
  }
  if(window.visualViewport){
   on(window.visualViewport,'resize',fitKeyboard)
   on(window.visualViewport,'scroll',fitKeyboard)
  }
  function options(show=panel.hidden){
   panel.hidden=get('#shade').hidden=!show
   for(const node of [area,get('.r-head'),get('.r-tools')])node.inert=show
   if(show){
    jump.value=page
    panel.scrollTop=0
    fitKeyboard()
    get('#dismiss').focus({preventScroll:true})
   }else{
    jump.blur()
    get('#counter').focus({preventScroll:true})
   }
  }
  get('#leave').onclick=leave
  on(dialog,'cancel',e=>{e.preventDefault();if(!panel.hidden)options(false);else leave()})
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
      images.push([el,image])
     }else el.textContent=text
     track.append(el)
     if(heading){
      const option=document.createElement('button')
      option.textContent=text
      option.onclick=()=>{options(false);go(locationOf(i,0))}
      get('#toc').append(option)
     }
    })
    area.append(track)
    // Bound the number of images being decoded together on mobile.
    for(let i=0;i<images.length;i+=4){
     if(current!==r)return
     await Promise.all(images.slice(i,i+4).map(async([el,image])=>{
      el.src=typeof image==='string'?image:url(image)
      try{await el.decode()}catch{el.removeAttribute('src');el.hidden=true}
     }))
    }
    if(current!==r)return
   }else{
    get('#larger').textContent='＋'
    get('#smaller').textContent='−'
   }
   function locationOf(i,offset){
    const block=track.children[i]
    if(!block)return 1
    if(block.hidden){
     while(track.children[++i]?.hidden)continue
     return i<track.children.length?locationOf(i,0):total
    }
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
   function release(el){
    if(el?.tagName==='CANVAS')el.width=el.height=0
    if(el?.tagName==='IMG'){URL.revokeObjectURL(el.src);r.urls.delete(el.src)}
   }
   // Only one full-resolution page at a time. Rapid turns replace the pending request.
   async function paint(){
    paintID++
    if(painting)return
    painting=true
    area.setAttribute('aria-busy','true')
    let token
    do{
     token=paintID
     let el
     try{
      if(data.paint)el=await data.paint(page,Math.max(960,area.clientWidth*zoom*Math.min(devicePixelRatio,2)))
      else{
       el=new Image()
       el.src=url(data.image(page))
       await el.decode()
      }
      if(current!==r||paintID!==token){release(el);continue}
      const ratio=el.width/el.height
      el.style.width=Math.floor(Math.min(area.clientWidth,area.clientHeight*ratio)*zoom)+'px'
      release(area.firstElementChild)
      area.replaceChildren(el)
      area.scrollTo(0,0)
     }catch{
      release(el)
      if(current===r&&paintID===token){
       release(area.firstElementChild)
       area.textContent='Не удалось показать страницу.'
      }
     }
    }while(current===r&&token!==paintID)
    painting=false
    area.removeAttribute('aria-busy')
   }
   function go(n,layout=false,turn=false){
    if(closing||current!==r||!Number.isFinite(n))return
    const old=page
    page=clamp(Math.round(n),total)
    if(!layout&&old!==page)changed=true
    if(track)track.style.transform='translateX('+(-(page-1)*step)+'px)'
    else paint()
    seek.value=page
    if(panel.hidden)jump.value=page
    get('#previous').disabled=page===1
    next.textContent=page===total?'✓':'›'
    next.setAttribute('aria-label',page===total?'Завершить книгу':'Дальше')
    get('#counter').textContent=page+' из '+total+' · '+Math.round(page*100/total)+'%'
    if(!layout||!position)position=anchor()
    const place=track?position.block+position.offset/((track.children[position.block]?.firstChild?.length||0)+1):page
    if(turn&&page>old&&!paused&&place>furthest)readPages++
    if(!layout||furthest<0)furthest=Math.max(furthest,place)
    if(loaded&&!layout)persist()
   }
   let previousSize=''
   function layout(){
    if(!area.clientHeight||!area.clientWidth||current!==r)return
    const dimensions=[area.clientWidth,area.clientHeight,font,zoom].join('/')
    if(previousSize===dimensions)return
    previousSize=dimensions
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
    area.classList.toggle("zoomed",zoom>1)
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
   const turn=dir=>go(page+dir,false,true)
   get('#previous').onclick=()=>turn(-1)
   next.onclick=()=>page===total?options():turn(1)
   get('#counter').onclick=get('#chapters').onclick=()=>options(true)
   get('#dismiss').onclick=get('#shade').onclick=()=>options(false)
   get('form').onsubmit=e=>{e.preventDefault();const n=+jump.value;options(false);go(n)}
   get('#complete').onclick=()=>{finish=true;leave()}
   clock.onclick=()=>{paused=!paused;persist()}
   let start
   on(area,'touchstart',e=>{start=e.touches.length===1?e.touches[0]:null})
   on(area,'touchcancel',()=>{start=null})
   on(area,'touchend',e=>{
    if(!start||zoom>1||window.visualViewport?.scale>1.01)return
    const end=e.changedTouches[0],dx=end.clientX-start.clientX
    if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(end.clientY-start.clientY)*1.5)turn(dx<0?1:-1)
    start=null
   })
   on(dialog,'keydown',e=>{
    if(!panel.hidden||e.target.tagName==='INPUT')return
    if(e.key==='ArrowRight')turn(1)
    if(e.key==='ArrowLeft')turn(-1)
   })
   loaded=true;at=Date.now()
   get('.r-tools').style.visibility='visible'
   persist()
   on(document,'visibilitychange',persist)
   on(window,'pagehide',()=>{away=true;persist()})
   on(window,'pageshow',()=>{away=false;layout();persist()})
   r.interval=setInterval(()=>{tick();if(started&&Date.now()-lastWrite>=15000)persist()},1000)
  }catch(e){if(current===r){abort();toast(problem(e))}}
 }
 return {open,inspect,problem,pack,unpack,validate,abort,get active(){return !!current}}
})()
