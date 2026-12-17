'use strict'
const $=s=>document.querySelector(s), main=$('#main'), modal=$('#modal')
const icons={
 logo:'<path fill="currentColor" stroke="none" d="M11 6C8.7 3.8 5 3 2 3.7v14c3.4-.7 6.4 0 9 2.4zm2 0c2.3-2.2 6-3 9-2.3v14c-3.4-.7-6.4 0-9 2.4z"/><path d="M1 20q5-1 10 2m12-2q-5-1-10 2" stroke-width="1.25"/>',
 lib:'<path d="M4 4v16M8 4v16m4-13v13m3-15 5 14"/>',
 book:'<path d="M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
 stats:'<path d="M4 20v-7h3v7zm7 0V4h3v16zm7 0V9h3v11z"/>',
 settings:'<circle cx="12" cy="12" r="3.3"/><path d="m10 2-.7 2.4-2 .9-2.4-.8-2 3.6L4.6 10v3.8L3 15.7l2 3.6 2.4-.7 2 .9L10 22h4l.7-2.5 2-.9 2.4.7 2-3.6-1.7-1.9V10l1.7-1.9-2-3.6-2.4.8-2-.9L14 2z"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',plus:'<path d="M5 12h14M12 5v14"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/>',
 search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
 edit:'<path d="M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 4Q5 1 8 3l13 8q2 1 0 2L8 21Q5 23 5 20Z"/>',
 pause:'<path stroke-width="4" d="M8 5v14m8-14v14"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',
 check:'<path d="m4 12 5 5L20 6"/>',mark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
 camera:'<path d="M2 7h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="13" r="4"/>',
 photo:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m4 19 6-6 3 3 3-5 5 6"/>'
}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+icons[k]+'</svg>'
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(a,t,i='',c='',id='')=>`<button type="button" class="${c}" data-action="${a}" data-id="${id}" aria-label="${esc(t)}">${i?icon(i):''}${['tool','circle','switcher','circle light','dot','dot active'].includes(c)?'':esc(t)}</button>`
const labels=['Все','Читаю','Хочу прочитать','Прочитано'], uid=()=>crypto.randomUUID()
let db,state,tab='lib',filter=0,q='',searchOpen=false,selected='',list=false,notice
const samples=[
 ['dune','Дюна','Фрэнк Герберт',704,0,2,0],
 ['master','Мастер и Маргарита','Михаил Булгаков',480,480,3,736],
 ['flowers','Цветы для Элджернона','Дэниел Киз',320,0,2,0],
 ['eye','1984','Джордж Оруэлл',328,328,3,515],
 ['pride','Гордость и предубеждение','Джейн Остен',416,0,2,0],
 ['forest','Норвежский лес','Харуки Мураками',384,156,1,282]]
function demo(){
 return {books:samples.map(([pic,title,author,total,page,status,time])=>({id:uid(),title,author,total,page,status,cover:pic+'.jpg',demo:true,
 sessions:time?[.3,.25,.25,.2].map((share,i)=>({at:Date.now()-(i*2+(status===1?0:8))*86400000,ms:Math.round(time*share)*60000,pages:Math.round(page*share)})):[]})),timer:null,rev:0}
}
const book=id=>state.books.find(b=>b.id===id)
const elapsed=()=>state.timer?state.timer.ms+(state.timer.start?Math.max(0,Date.now()-state.timer.start):0):0
const pad=n=>String(n).padStart(2,'0')
function watch(ms){let n=Math.floor(ms/1000);return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(pad).join(':')}
const duration=ms=>ms>0&&ms<60000?Math.floor(ms/1000)+' сек':(ms>=3600000?Math.floor(ms/3600000)+' ч ':'')+Math.floor(ms%3600000/60000)+' мин'
const sum=b=>b.sessions.reduce((a,s)=>a+s.ms,0)
const statPages=b=>b.sessions.reduce((a,s)=>a+s.pages,0)
const percent=b=>b.total?b.page===b.total?100:Math.min(99,Math.round(b.page/b.total*100)):0
const pageText=b=>b.total?b.page+' из '+b.total+' стр.':b.page+' стр.'
const meter=b=>b.total?`<progress max="${b.total}" value="${b.page}" aria-label="Прочитано ${percent(b)}%"></progress>`:''
const cover=(b,lazy=false)=>b.cover?`<span class="cover"><img ${lazy?'loading="lazy"':''} src="${esc(b.cover)}" alt=""></span>`:`<span class="cover missing" style="background:hsl(${b.title.codePointAt(0)*17%360},28%,32%)"><span>${esc(b.title)}</span>${icon('book')}<small>${esc(b.author)}</small></span>`
function toast(t){clearTimeout(notice);$('#toast').textContent=t;$('#toast').className='show';notice=setTimeout(()=>$('#toast').className='',3500)}
function error(t){
 if(!modal.open){toast(t);return}
 $('#error').textContent=t
 if(t)$('#error').scrollIntoView({block:'nearest'})
}
let saving=false,committed,storedPhotos=new Map()
function copyLibrary(data){
 return {...data,books:data.books.map(b=>({...b,sessions:b.sessions.slice()})),timer:data.timer&&{...data.timer}}
}
function unavailable(message){
 main.textContent=message
 $('#top').replaceChildren()
 $('#mobile').replaceChildren()
}
let persistenceRequested=false
function persistLocally(){
 if(persistenceRequested)return
 persistenceRequested=true
 try{navigator.storage?.persist?.().catch(()=>{})}catch{}
}
function init(){
 let r
 try{r=indexedDB.open('polka',2)}catch{return unavailable('Хранилище недоступно. Откройте приложение в обычном режиме Safari.')}
 r.onblocked=()=>unavailable('Закройте другие вкладки со старой версией Полки. Обновление продолжится автоматически.')
 r.onupgradeneeded=()=>{
  const db=r.result
  if(!db.objectStoreNames.contains('library'))db.createObjectStore('library')
  if(!db.objectStoreNames.contains('photos'))db.createObjectStore('photos')
 }
 r.onerror=()=>unavailable('Не удалось открыть хранилище. Перезапустите приложение, не очищая данные сайта.')
 r.onsuccess=()=>{
  db=r.result
  db.onversionchange=()=>{db.close();location.reload()}
  reloadLibrary(true)
 }
}
function reloadLibrary(initial=false){
 let tx
 try{tx=db.transaction(['library','photos'],initial?'readwrite':'readonly')}
 catch{if(initial)unavailable('Хранилище недоступно. Перезапустите приложение.');return}
 const store=tx.objectStore('library'),req=store.get('data')
 let next,photos=new Map()
 req.onsuccess=()=>{
  const record=req.result
  if(!initial&&(!record||record.rev<=state.rev))return
  next=record||demo()
  if(!record)store.put(next,'data')
  for(const b of next.books){
   if(b.cover!==null)continue
   const photo=tx.objectStore('photos').get(b.id)
   photo.onsuccess=()=>{
    if(!photo.result){tx.abort();return}
    b.cover=photo.result
    photos.set(b.id,b.cover)
   }
  }
 }
 tx.oncomplete=()=>{
  if(!next||(!initial&&(saving||modal.open||Reader.active||next.rev<=state.rev)))return
  if(!initial)selected=next.lastBook||''
  state=next
  storedPhotos=photos
  committed=copyLibrary(state)
  render()
 }
 tx.onabort=()=>{
  const message='Не удалось загрузить библиотеку. Перезапустите приложение, не удаляя данные.'
  if(initial)unavailable(message);else toast(message)
 }
}
function save(after,files=null,quiet=false){
 if(saving)return
 saving=true
 function failed(conflict=false){
  saving=false
  Reader.abort()
  state=copyLibrary(committed)
  modal.close()
  render()
  if(conflict)reloadLibrary()
  toast(conflict?'Данные изменились в другой вкладке. Повторите действие.':'Не удалось сохранить. Проверьте свободное место и перезапустите приложение.')
 }
 let tx
 try{tx=db.transaction(['library','photos'],'readwrite')}catch{return failed()}
 const store=tx.objectStore('library'),photos=tx.objectStore('photos'),req=store.get('data')
 let conflict=false,nextPhotos=new Map()
 req.onsuccess=()=>{
  if(!req.result||req.result.rev!==committed.rev){conflict=true;tx.abort();return}
  // Older libraries contain inline photos. Move them only with the first successful save.
  const books=state.books.map(b=>{
   if(!b.cover.startsWith('data:'))return b
   if(storedPhotos.get(b.id)!==b.cover)photos.put(b.cover,b.id)
   nextPhotos.set(b.id,b.cover)
   return {...b,cover:null}
  })
  for(const id of storedPhotos.keys())if(!nextPhotos.has(id))photos.delete(id)
  const retained=new Set(books.filter(b=>b.digital).map(b=>b.id))
  for(const old of committed.books)if(old.digital&&!retained.has(old.id))store.delete('ebook:'+old.id)
  if(files)for(const [id,file] of files)store.put(file,'ebook:'+id)
  state.rev=committed.rev+1
  store.put({...state,books},'data')
 }
 tx.oncomplete=()=>{
  saving=false
  storedPhotos=nextPhotos
  committed=copyLibrary(state)
  if(quiet){after?.();return}
  modal.close()
  render()
  if(typeof after==='function')after()
  else if(after)toast(after)
 }
 tx.onabort=()=>failed(conflict)
}
function nav(k,l){return btn(k,l,k,'navitem'+(tab===k?' active':''))}
function render(){
 let lib=nav('lib','Библиотека'),stats=nav('stats','Статистика')
 $('#top').innerHTML=`<button class="brand" data-action="lib">${icon('logo')}Полка</button><nav>${lib+stats}</nav><div class="row">${btn('settings','Настройки','settings','circle')+btn('add','Добавить книгу','plus','btn')}</div>`
 $('#mobile').innerHTML=lib+'<button class="btn" aria-label="Добавить книгу" data-action="add">'+icon('plus')+'</button>'+stats
 const hint=state.books.some(b=>b.demo)?`<div class="bar hint"><span>Примеры не учитываются в статистике и исчезнут при добавлении своей книги.</span>${btn('clear','Убрать примеры','','link')}</div>`:''
 if(tab==='stats'){main.innerHTML=statistics()+hint;return}
 const reading=state.books.filter(b=>b.status===1)
 const b=book(state.timer?.id)||reading.find(b=>b.id===(selected||state.lastBook))||reading[0]
 if(!b&&filter===1)filter=0
 main.innerHTML=(b?hero(b,reading):'')+`<div class="bar heading" ${b?'':'style="margin-top:16px"'}><h2>Моя библиотека</h2><div class="tools">${btn('search','Поиск',searchOpen?'close':'search','tool')}<div class="switch">${['grid','list'].map((k,i)=>btn(k,i?'Списком':'Сеткой',k,'switcher').replace('class="switcher"',`class="${i===+list?'active':''}" aria-pressed="${i===+list}"`)).join('')}</div></div></div>
 ${searchOpen?`<input type="search" class="search" placeholder="Название или автор" aria-label="Поиск по библиотеке" value="${esc(q)}">`:''}
 <div class="tabs">${labels.map((l,i)=>`<button class="${filter===i?'active':''}" data-action="filter" data-id="${i}">${l} <span>${state.books.filter(x=>!i||x.status===i).length}</span></button>`).join('')}</div><div id="results"></div>`+hint
 shelf()
 if(searchOpen)$('.search').oninput=e=>{q=e.target.value;shelf()}
 const tabs=$('.tabs'),active=tabs.querySelector('.active');tabs.scrollLeft=Math.max(0,active.offsetLeft+active.offsetWidth-tabs.clientWidth)
}
function hero(b,reading){
 const start=Math.max(0,Math.min(reading.indexOf(b)-2,reading.length-5))
 return `<section class="hero"><button class="feature" data-action="detail" data-id="${b.id}" aria-label="${esc(b.title)}">${cover(b)}</button><div class="info"><div class="intro"><div class="kicker">${icon('book')}Сейчас читаю</div><h1>${btn('detail',b.title,'','title',b.id)}</h1><p class="subtitle ell">${esc(b.author)}</p></div>
 <div class="progress"><div class="meta">${pageText(b)}${b.total?' · '+percent(b)+'%':''}<span class="clock">${icon('clock')+duration(sum(b))}</span></div>${meter(b)}</div>
 <div class="actions">${(b.digital&&!state.timer?btn('read','Читать','book','btn',b.id)+btn('start','Таймер для бумажной книги','clock','circle light',b.id):timerButton(b))+btn('manual','Записать вручную','edit','circle light',b.id)}</div></div>
 ${reading.length>1&&!state.timer?`<div class="more row"><div class="dots">${reading.slice(start,start+5).map(x=>btn('select',x.title,'','dot'+(x===b?' active':''),x.id)).join('')}</div></div>`:''}</section>`
}
function timerButton(b){const t=state.timer
 if(t?.id===b.id)return `<button class="btn" data-action="timer">${icon('clock')}<span data-watch>${watch(elapsed())}</span>${t.start?'':' · Пауза'}</button>`
 return btn('start',b.digital?'Таймер для бумажной книги':'Начать чтение','play',b.digital?'btn soft':'btn',b.id)}
function shelf(){
 let arr=state.books.filter(b=>(!filter||b.status===filter)&&(b.title+' '+b.author).toLowerCase().includes(q.trim().toLowerCase()))
 $('#results').innerHTML=arr.length?`<div class="shelf ${list?'list':''}">${arr.map(b=>`<button class="book" data-id="${b.id}" data-action="detail">${cover(b,true)}<span class="caption"><b>${esc(b.title)}</b><small>${esc(b.author)}</small>${b.status===1&&b.total?meter(b):`<span class="state">${icon(['','book','mark','check'][b.status])}${labels[b.status]}</span>`}</span></button>`).join('')}</div>`:`<div class="empty">${icon('book')}<h3>${q?'Ничего не найдено':filter?'Здесь пока нет книг':'Добавьте первую книгу'}</h3>${q?btn('search','Сбросить поиск','','link'):btn('add','Добавить книгу','','btn')}</div>`
}
function statistics(){
 let a=state.books.filter(b=>!b.demo),s=a.flatMap(b=>b.sessions),total=s.reduce((t,v)=>t+v.ms,0),days=Array.from({length:7},(_,i)=>{let d=new Date();d.setDate(d.getDate()-6+i);return {name:d.toLocaleDateString('ru',{weekday:'short'}),v:s.filter(v=>new Date(v.at).toDateString()===d.toDateString()).reduce((t,v)=>t+v.ms,0)}}),max=Math.max(1,...days.map(d=>d.v))
 return `<div class="bar"><h2>Статистика</h2>${state.timer?timerButton(book(state.timer.id)):''}</div><div class="stats">${[[duration(total),'Всего времени'],[a.filter(b=>b.status===3).length,'Прочитано'],[a.filter(b=>b.status===1).length,'Читаю']].map(([v,l])=>`<div class="metric"><strong>${v}</strong>${l}</div>`).join('')}</div><h3>Последние 7 дней</h3><div class="chart">${days.map(d=>`<div>${d.v?duration(d.v):'—'}<i style="height:${Math.max(3,120*d.v/max)}px"></i>${d.name}</div>`).join('')}</div><h3>Время по книгам</h3>${a.filter(sum).sort((a,b)=>sum(b)-sum(a)).map(b=>`<button class="bar line" style="width:100%" data-action="detail" data-id="${b.id}"><span class="ell">${esc(b.title)}</span><b style="white-space:nowrap">${duration(sum(b))}</b></button>`).join('')||'<p class="note">Здесь появятся завершённые сеансы.</p>'}`
}
function show(title,html){
 modal.innerHTML=`<div class="bar"><h2 id="modalHeading">${esc(title)}</h2>${btn('close','Закрыть','close','tool')}</div>${html}<p id="error" role="alert" class="error"></p>`
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function editionData(x){
 if(!x||typeof x!=='object')return null
 const publisher=typeof x.publisher==='string'?x.publisher.slice(0,150):''
 const year=/^\d{4}$/.test(x.year)?String(x.year):''
 const code=typeof x.code==='string'&&/^[0-9X-]{10,18}$/i.test(x.code)?x.code:''
 return publisher||year||code?{publisher,year,code}:null
}
function editionText(x){
 return x?[x.publisher,x.year,x.code?'ISBN '+x.code:''].filter(Boolean).join(' · '):''
}
function summary(b){return `<div class="row"><div class="mini">${cover(b)}</div><div class="stack"><h3>${esc(b.title)}</h3><p class="note">${esc(b.author)}</p>${b.edition?'<p class="edition-info">'+esc(editionText(b.edition))+'</p>':''}<p class="note">${pageText(b)} · ${duration(sum(b))}</p>${meter(b)}</div></div>`}
function detail(b){
 const speed=sum(b)?statPages(b)*3600000/sum(b):0
 show(labels[b.status],`<div class="stack">${summary(b)}
 ${speed>0&&b.status===1&&b.total>b.page?`<p class="note">При скорости ${Math.round(speed)} стр/ч осталось примерно ${duration((b.total-b.page)*3600000/speed)}.</p>`:''}
 ${b.demo?'<p class="note">Пример книги. При первом чтении история примера обнулится.</p>':''}
 ${b.digital?btn('read','Читать · '+b.digital.kind.toUpperCase(),'book','btn',b.id):''}
 ${timerButton(b)}<div class="pair">${btn('manual','Вручную','clock','btn soft',b.id)+btn('edit','Изменить','edit','btn soft',b.id)}</div></div>
 ${b.sessions.length?'<h3>История чтения</h3>'+b.sessions.slice().reverse().map(s=>`<div class="bar line"><span>${new Date(s.at).toLocaleDateString('ru')}</span><span>${s.pages} стр.</span><b>${duration(s.ms)}</b></div>`).join(''):''}
 ${btn('delete','Удалить книгу','','danger',b.id)}`)
}
function confirmAction(title,note,label,fn){
 show(title,`<div class="stack"><p class="note">${esc(note)}</p><button class="btn" id="confirm">${label}</button>${btn('close','Отмена','','btn soft')}</div>`)
 $('#confirm').onclick=()=>{if(!saving)fn()}
}
function settings(){
 show('Настройки',`<div class="stack"><h3>Данные на устройстве</h3><p class="note">Книги, обложки и время сохраняются на этом устройстве без синхронизации. Копия включает файлы книг. При очистке данных сайта библиотека может исчезнуть. Сохраните копию в «Файлы» → «На моём iPhone».</p>
 <p class="note" id="storageMode">Распознавание обложки работает на устройстве. Для поиска издания в Google Books и Open Library передаётся текст запроса с названием, автором или ISBN. Фото остаётся на устройстве.</p>
 ${state.timer?'<p class="note">Таймер войдёт в копию на паузе.</p>':''}
 ${btn('export','Сохранить копию','','btn')+btn('restore','Загрузить копию','','btn soft')}<input type="file" id="backup" hidden>
 ${state.books.some(b=>b.demo)?btn('clear','Убрать примеры','','link'):''}
 <p class="note">Подсказки из 18 000 записей работают на устройстве. После выбора книги проверяем издания по ISBN. <a href="./sources.html" target="_blank" rel="noopener">Источники каталога</a></p>
 <h3>На экране «Домой»</h3><p class="note">В Safari откройте «Поделиться» и выберите «На экран Домой». Начните заполнять библиотеку прямо из установленного приложения.</p></div>`)
 $('#backup').onchange=restore
 const mode=$('#storageMode')
 navigator.storage?.persisted?.().then(yes=>{
  if(yes&&mode.isConnected)mode.insertAdjacentHTML('beforebegin','<p class="note">Браузер включил постоянное хранение.</p>')
 }).catch(()=>{})
}
async function exportBackup(){
 const t=state.timer
 const control=modal.querySelector('[data-action=export]')
 if(!control||control.disabled)return
 control.disabled=true;control.textContent='Готовим копию…'
 const backup={format:'polka-1',books:state.books,font:state.font,readerTheme:state.readerTheme,lastBook:state.lastBook,timer:t?{...t,start:0,ms:elapsed()}:null}
 try{
  const {blob,suffix}=await Reader.pack(backup)
  if(!modal.open||!control.isConnected)return
  const url=URL.createObjectURL(blob)
  const link=document.createElement('a')
  link.href=url
  link.download='Polka-'+new Date().toISOString().slice(0,10)+suffix
  // Some browser modes require a second, explicit tap after preparing a large file.
  link.textContent='Скачать ещё раз'
  const note=document.createElement('p')
  note.className='note'
  note.append('Копия готова. Если загрузка не началась, нажмите «Скачать ещё раз». ',link)
  control.after(note)
  let timer
  function release(){
   clearTimeout(timer)
   URL.revokeObjectURL(url)
   note.remove()
   modal.removeEventListener('close',release)
   control.removeEventListener('click',release)
  }
  timer=setTimeout(release,120000)
  modal.addEventListener('close',release)
  control.addEventListener('click',release)
  link.click()
 }catch{if(control.isConnected)error('Не удалось создать копию. Проверьте свободное место.')}
 finally{control.disabled=false;control.textContent='Сохранить копию'}
}
function parseBackup(raw){
 const valid=n=>Number.isSafeInteger(n)&&n>=0
 const status=n=>[1,2,3].includes(n)
 const sessions=items=>Array.isArray(items)&&items.every(s=>valid(s.at)&&s.at<=8640000000000000&&valid(s.ms)&&valid(s.pages))
 const cover=c=>typeof c==='string'&&(!c||samples.some(s=>s[0]+'.jpg'===c)||/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(c))
 if(raw.format!=='polka-1'||!Array.isArray(raw.books))throw Error()
 let timer=null
 const books=raw.books.map(b=>{
  if(typeof b.title!=='string'||!b.title.trim()||typeof b.author!=='string'||!status(b.status)||
     !valid(b.total)||!valid(b.page)||(b.total&&b.page>b.total)||!cover(b.cover)||!sessions(b.sessions)||
     (b.demo!==undefined&&typeof b.demo!=='boolean'))throw Error()
  const id=uid()
  if(raw.timer&&raw.timer.id===b.id){
   const t=raw.timer,o=t.original
   if(timer||!b.id||b.status!==1||b.demo||!valid(t.ms)||!o||!status(o.status)||!valid(o.page)||
     (o.demo===true&&!sessions(o.sessions)))throw Error()
   timer={id,start:0,ms:t.ms,original:{status:o.status,page:o.page,...(o.demo===true?{demo:true,sessions:o.sessions}:{})}}
  }
  return {id,digital:Reader.validate(b.digital),title:b.title,author:b.author,edition:editionData(b.edition),status:b.status,page:b.page,total:b.total,cover:b.cover,sessions:b.sessions,demo:b.demo===true}
 })
 if(raw.timer&&!timer)throw Error()
 const font=valid(raw.font)&&raw.font>=14&&raw.font<=36?raw.font:20
 const readerTheme=['paper','sand','night'].includes(raw.readerTheme)?raw.readerTheme:'paper'
 const lastBook=books[raw.books.findIndex(b=>b.id&&b.id===raw.lastBook)]?.id||''
 return {books,timer,font,readerTheme,lastBook}
}
async function restore(e){
 const input=e.target,file=input.files[0]
 if(!file)return
 input.value=''
 try{
  const {next,files}=await Reader.unpack(file)
  if(!modal.open||!input.isConnected)return
  const note='Книг в копии — '+next.books.length+'. Текущие книги и история будут заменены.'+(next.timer?' Таймер восстановится на паузе.':'')
  confirmAction('Восстановить библиотеку?',note,'Восстановить',()=>{
   if(saving)return
   persistLocally()
   Object.assign(state,next)
   selected=state.lastBook
   resetShelf()
   save('Библиотека восстановлена',files)
  })
 }catch{if(input.isConnected)error('Выберите корректный файл резервной копии Полки (.json или .polka).')}
}
function resetShelf(){filter=0;q='';searchOpen=false;tab='lib'}
async function compress(file){
 const img=new Image(),url=URL.createObjectURL(file),c=document.createElement('canvas')
 try{img.src=url;await img.decode();const s=Math.min(1,1000/Math.max(img.width,img.height));c.width=Math.round(img.width*s);c.height=Math.round(img.height*s)
 let ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.84)
 }finally{c.width=c.height=0;URL.revokeObjectURL(url)}
}
const numberField=(name,label,value,needed=false)=>`<label>${label}<input type="number" inputmode="numeric" name="${name}" value="${value}" min="0" max="999999" step="1" ${needed?'required':''}></label>`
function editor(b){
 let pic=b?.cover||'',photoTask=0,searchTask=0,digital=b?.digital,attachment,lastImport
 let ownTotal=!!b?.total&&!b?.digital?.auto
 let edition=editionData(b?.edition),coverURL='',submitting=false
 show(b?'Изменить книгу':'Новая книга',`<form id="edit">
 <div class="filebox"><button class="btn soft" type="button" id="attach">${icon('book')}${digital?'Заменить файл книги':b?'Прикрепить файл книги':'Открыть файл книги'}</button>
 <input type="file" id="ebook" hidden><span class="note" id="fileStatus" role="status">${digital?esc(digital.name):'EPUB, FB2, FB2.ZIP, PDF, TXT, DOCX, CBZ'}</span></div>
 <div class="row"><div id="preview"></div><div class="stack">${btn('camera','Снять обложку','camera','btn soft')+btn('photo','Выбрать фото','photo','btn soft')}</div></div>
 <input id="camera" type="file" accept="image/*" capture="environment" hidden><input type="file" accept="image/*" id="photo" hidden>
 <p id="scanHint" class="note">${b?'Новое фото заменит обложку.':'Снимите обложку целиком. Текст читается на устройстве. В каталоги отправляется только запрос по книге.'}</p>
 <div id="scan" role="status" hidden></div>
 <div class="suggest-box"><label for="bookTitle">Название, автор или ISBN<input id="bookTitle" role="combobox" aria-controls="suggestions" aria-expanded="false" aria-autocomplete="list" autocomplete="off" autocorrect="off" required maxlength="200" name="title" value="${esc(b?.title)}" placeholder="Введите хотя бы 3 буквы"></label>
 <div id="suggestions" role="listbox" aria-label="Подсказки из каталога" hidden></div></div>
 <div id="matches" class="note" hidden></div>
 ${btn('find','Искать в интернете','search','btn soft')}
 <label>Автор<input maxlength="150" name="author" value="${esc(b?.author)}" placeholder="Имя автора"></label>
 <div class="pair">${numberField('total','Всего страниц',b?.total||'')+numberField('page','Текущая страница',b?.page||0)}</div>
 <div id="editionInfo" class="edition-info" hidden></div>
 <label>Статус<select name="status">${labels.slice(1).map((l,i)=>`<option value="${i+1}" ${i+1===(b?.status||1)?'selected':''}>${l}</option>`).join('')}</select></label>
 <button class="btn" type="submit">${b?'Сохранить':'Добавить в библиотеку'}</button></form>`)
 const f=$('#edit'),fields=f.elements,ok=f.querySelector('[type=submit]'),result=$('#matches')
 const thumbnail=f.querySelector('#preview'),scan=f.querySelector('#scan'),hint=f.querySelector('#scanHint')
 const titleField=fields.namedItem('title'),authorField=fields.namedItem('author')
 let request,autofilled=false,fromScan=false
 const editionInfo=f.querySelector('#editionInfo')
 function updateEdition(item){
  edition=editionData(item)
  editionInfo.textContent=editionText(edition)
  editionInfo.hidden=!edition
  coverURL=item?.image||(edition?.code?'https://covers.openlibrary.org/b/isbn/'+edition.code+'-M.jpg?default=false':'')
 }
 updateEdition(edition)
 let hideOptions=()=>{}
 function preview(){thumbnail.innerHTML=pic?`<img class="photo" alt="Обложка" src="${esc(pic)}">`:`<div class="photo">${icon('book')}</div>`}
 preview()
 function active(){return f.isConnected&&modal.open}
 function cancel(){
  hideOptions()
  request?.abort()
  request=null
  result.replaceChildren()
  result.hidden=true
  scan.hidden=true
 }
 function start(){
  cancel()
  request=new AbortController()
  return request.signal
 }
 function message(text,busy=false){
  scan.hidden=false
  scan.classList.toggle('busy',busy)
  scan.replaceChildren()
  const label=document.createElement('span')
  label.textContent=text
  scan.append(label)
  if(busy){
   const stop=document.createElement('button')
   stop.type='button';stop.setAttribute('aria-label','Остановить поиск');stop.innerHTML=icon('close')
   stop.onclick=cancel
   scan.append(stop)
  }
 }
 const fileInput=f.querySelector('#ebook'),fileStatus=f.querySelector('#fileStatus')
 f.querySelector('#attach').onclick=()=>fileInput.click()
 fileInput.onchange=async()=>{
  const file=fileInput.files[0]
  if(!file)return
  fileInput.value=''
  cancel();photoTask++;error('')
  f.inert=true;ok.disabled=true;fileStatus.textContent='Открываем книгу…'
  try{
   const info=await Reader.inspect(file)
   const bytes=await file.arrayBuffer()
   if(!active())return
   if(lastImport){
    if(titleField.value===lastImport.title)titleField.value=''
    if(authorField.value===lastImport.author)authorField.value=''
    if(pic===lastImport.cover)pic=''
   }
   if(!ownTotal)fields.total.value=info.total||''
   digital={kind:info.kind,name:file.name,auto:!ownTotal}
   lastImport={title:!titleField.value.trim()?info.title:null,author:!authorField.value.trim()?info.author:null,cover:!pic?info.cover:null}
   attachment=bytes
   if(!titleField.value.trim())titleField.value=info.title
   if(!authorField.value.trim())authorField.value=info.author
   if(!pic&&info.cover)pic=info.cover
   preview()
   fileStatus.textContent=file.name+(!+fields.total.value?' · Страницы посчитаем при открытии.':'')
   if(!b)updateSubmit()
  }catch(e){
   if(active()){
    fileStatus.textContent=digital?.name||'EPUB, FB2, FB2.ZIP, PDF, TXT, DOCX, CBZ'
    error(Reader.problem(e))
   }
  }finally{if(active()){f.inert=false;ok.disabled=false}}
 }
 function updateSubmit(){
  if(!b)ok.textContent=attachment&&fields.status.value==='1'&&!state.timer?'Добавить и читать':'Добавить в библиотеку'
 }
 fields.status.onchange=updateSubmit
 function manualEdit(e){
  if(e.target===fields.total)ownTotal=!!+fields.total.value
  if(e.target!==fields.total){
   if(autofilled&&e.target===titleField){authorField.value='';fields.total.value='';ownTotal=false}
   updateEdition(null)
  }
  autofilled=false;fromScan=false;cancel()
 }
 for(const input of [titleField,authorField,fields.total])input.addEventListener('input',manualEdit)
 hideOptions=BookCatalog.bind(titleField,f.querySelector('#suggestions'),chooseWork)
 BookCatalog.load().catch(()=>{})
 modal.addEventListener('close',()=>{if(!active())cancel()},{once:true})
 async function photo(file){
  const task=++photoTask
  const current=()=>task===photoTask&&active()
  cancel()
  ok.disabled=true
  try{
   const candidate=await compress(file)
   if(!current())return
   pic=candidate;preview();error('')
    if(fromScan||(!titleField.value.trim()&&!authorField.value.trim()&&!fields.total.value)){
     titleField.value='';authorField.value='';fields.total.value='';ownTotal=false;updateEdition(null)
     recognize(file)
    }else{
     message('Обложка обновлена. Введённые данные сохранены.')
     const again=document.createElement('button')
     again.type='button';again.textContent='Распознать заново';again.className='link'
     again.onclick=()=>recognize(file);scan.append(again)
    }
  }catch{if(current())error('Не удалось загрузить фото. Попробуйте другое изображение.')}
  finally{if(current())ok.disabled=false}
 }
 $('#photo').onchange=$('#camera').onchange=e=>{
  const file=e.target.files[0]
  if(file)photo(file)
  e.target.value=''
 }
 async function recognize(source){
  const signal=start()
  hint.hidden=true
  const live=()=>active()&&!signal.aborted
  let g
  try{
   g=await CoverScan.read(source,signal,text=>{if(live())message(text,true)})
  }catch{
   if(live())message('Не удалось запустить распознавание. При первом запуске нужен интернет. Можно заполнить карточку вручную.')
   return
  }
  if(!live())return
  if(!g.title&&!g.code){message('Не разобрали текст. Снимите обложку прямо, крупно и без бликов.');return}
  const replace=fromScan||(!titleField.value.trim()&&!authorField.value.trim()&&!fields.total.value)
  if(replace){
   fromScan=true
   titleField.value=g.code||g.title
   authorField.value=g.author
   autofilled=true
  }
  await search(g,signal,!replace,true)
 }
 function fill(item,g,automatic){
  const fallback=automatic&&!g.code
  titleField.value=fallback?CoverScan.localTitle(item.title,g.title):item.title
  authorField.value=fallback?CoverScan.localTitle(item.author,g.author):item.author
  fields.total.value=item.pages||''
  ownTotal=!!item.pages
  autofilled=true
  updateEdition(item)
 }
 const describe=x=>[x.publisher,x.year,x.pages?x.pages+' стр.':'',x.code?'ISBN '+x.code:''].filter(Boolean).join(' · ')
 async function chooseWork(entry,isbn){
  const signal=start()
  const live=()=>active()&&!signal.aborted
  fromScan=false
  const g={title:entry.title,author:entry.author,code:isbn}
  hint.hidden=true
  fill(entry,g,false)
  message('Проверяем издания…',true)
  try{
   const chosen=isbn?{...entry,codes:[isbn]}:entry
   const editions=await BookCatalog.editions(chosen,signal)
   if(!live())return
   if(editions.length){
    const select=x=>{
     if(!live())return
     fill(x,g,false)
     scan.hidden=true
     for(const el of result.querySelectorAll('button'))el.setAttribute('aria-pressed',String(el.dataset.code===x.code))
     if(result.firstElementChild)result.firstElementChild.open=false
    }
    if(editions.length===1){select(editions[0]);message('Издание найдено. Проверьте число страниц.');return}
    const panel=document.createElement('details'),head=document.createElement('summary')
    head.textContent='Выберите издание ('+editions.length+')'
    panel.open=true;panel.append(head)
    for(const x of editions){
     const el=document.createElement('button')
     el.type='button';el.className='match';el.dataset.code=x.code
     const name=document.createElement('b'),info=document.createElement('span')
     name.textContent=[x.publisher,x.year,x.pages+' стр.'].filter(Boolean).join(' · ')
     info.textContent='ISBN '+x.code
     el.append(name,info)
     el.onclick=()=>{select(x);head.textContent='Изменить издание ('+editions.length+')'}
     panel.append(el)
    }
    scan.hidden=true
    result.hidden=false
    result.replaceChildren(panel)
    return
   }
   if(!navigator.onLine){message('Нет данных об издании без сети. Число страниц можно вписать вручную.');return}
   await search(g,signal,true,false)
  }catch{if(live())message('Уточните число страниц вручную или найдите издание в интернете.')}
 }
 async function search(g,signal,manual,fromPhoto){
  const live=()=>active()&&!signal.aborted
  message(fromPhoto?'Ищем издание и число страниц…':'Ищем книгу…',true)
  let items
  try{items=await CoverScan.lookup(g,signal,manual)}
  catch{
   if(live())message(fromPhoto?'Текст прочитан. Каталоги недоступны, проверьте данные и укажите страницы вручную.':'Каталоги недоступны. Можно заполнить карточку вручную.')
   return
  }
  if(!live())return
  if(!items.length){message('Издание не найдено. Проверьте название или укажите ISBN.');return}
  const best=items[0]
  const auto=!manual&&CoverScan.rank(best,g)>=3.6
  if(auto)fill(best,g,true)
  const prompt=x=>x.pages?(g.code?'Найдено по ISBN. ':'Проверьте издание. ')+describe(x):'Число страниц не указано. Выберите другое издание или введите вручную.'
  message(auto?prompt(best):'Выберите книгу из списка и проверьте число страниц.')
  const panel=document.createElement('details'),head=document.createElement('summary')
  head.textContent=(auto?'Сверить издание':'Результаты поиска')+' ('+items.length+')'
  panel.append(head)
  panel.open=!auto
  result.replaceChildren(panel)
  result.hidden=false
  for(const item of items){
   const el=document.createElement('button')
   el.type='button';el.className='match'
   const name=document.createElement('b'),info=document.createElement('span')
   const sameWork=auto&&best.work&&item.work===best.work
   name.textContent=(sameWork&&!g.code?[CoverScan.localTitle(item.title,g.title),CoverScan.localTitle(item.author,g.author)]:[item.title,item.author]).filter(Boolean).join(' · ')
   info.textContent=[describe(item),item.source].filter(Boolean).join(' · ')
   el.append(name,info)
   el.onclick=async()=>{
    const pick=++searchTask
    message('Проверяем издание…',true)
    const full=await CoverScan.complete(item,signal)
    if(!live()||pick!==searchTask)return
    fromScan=fromPhoto
    fill(full,g,fromPhoto&&(sameWork||CoverScan.rank(full,g)>=3.6))
    message(prompt(full))
    panel.open=false
   }
   panel.append(el)
  }
 }
 f.querySelector('[data-action=find]').onclick=()=>{
  const term=titleField.value.trim()
  if(!term){titleField.focus();return}
  const code=CoverScan.isbn(term)
  const g={title:term,author:authorField.value.trim(),code}
  search(g,start(),true,false)
 }
 f.onsubmit=async e=>{
 e.preventDefault();if(saving||ok.disabled||submitting)return;const data=Object.fromEntries(new FormData(f)),title=data.title.trim(),total=+data.total,status=+data.status,page=status===3&&total?total:status===2?0:+data.page
 if(!title)return error('Введите название книги.')
 if(total&&page>total)return error('Текущая страница больше объёма книги.')
 if(b&&state.timer?.id===b.id&&(status!==1||page!==b.page||total!==b.total))return error('Завершите таймер перед изменением страниц или статуса.')
 persistLocally()
 cancel()
 submitting=true
 let missedCover=false
 if(!pic&&coverURL&&navigator.onLine){
  ok.disabled=true
  ok.textContent='Сохраняем обложку…'
  f.inert=true
  try{
   const url=new URL(coverURL)
   if(url.protocol!=='https:'||!['covers.openlibrary.org','books.google.com','books.googleusercontent.com'].includes(url.hostname))throw Error()
   const res=await fetch(url,{signal:AbortSignal.timeout(4500),credentials:'omit',referrerPolicy:'no-referrer'})
   if(!res.ok)throw Error()
   const image=await res.blob()
   if(image.size<250)throw Error()
   pic=await compress(image)
  }catch{missedCover=true}
  if(!active())return
 }
 const entry={id:b?.id||uid(),title,author:data.author.trim(),edition,cover:pic,page,total,status,sessions:b&&!b.demo?b.sessions:[]}
 if(digital){
  const keep=!attachment&&page===b.page&&total===b.total
  entry.digital={kind:digital.kind,name:digital.name,auto:!total||!!(digital.auto&&!ownTotal),position:keep?digital.position:null}
 }
 if(b){
  state.books[state.books.indexOf(b)]=entry
  if(state.timer?.id===b.id&&state.timer.original?.demo)state.timer.original={status:1,page}
 }
 else{state.books=state.books.filter(x=>!x.demo);state.books.unshift(entry)}
 if(status===1)selected=state.lastBook=entry.id
 const feedback=missedCover?'Книга сохранена. Обложку можно добавить вручную.':b?'Изменения сохранены':'Книга добавлена'
 resetShelf();save(attachment&&!b&&status===1&&!state.timer?()=>Reader.open(entry):feedback,attachment?new Map([[entry.id,attachment]]):null)
 }
}
function timer(){
 const t=state.timer,b=book(t.id)
 show('Время чтения',summary(b)+`<div class="readout" data-watch>${watch(elapsed())}</div><div class="stack"><div class="pair">${btn('pause',t.start?'Пауза':'Продолжить',t.start?'pause':'play','btn soft')+btn('finish','Завершить','check','btn')}</div>${btn('discard','Отменить сеанс','','danger')}</div>`)
}
function session(b,fromTimer){
 const ms=fromTimer?elapsed():0,previous=b.demo||b.status===3?0:b.page
 show(fromTimer?'Завершить чтение':'Записать чтение',`<form id="session">${summary(b)}
 <div class="pair">${numberField('minutes','Минуты',Math.floor(ms/60000),true)+numberField('seconds','Секунды',ms>0&&ms<1000?1:Math.floor(ms/1000)%60,true)}</div>
 ${numberField('page','На какой странице остановились?',previous,true)}
 <label class="row"><input style="appearance:auto;width:20px;height:20px" type="checkbox" name="done">Книга прочитана</label>
 <button class="btn" type="submit">Сохранить сеанс</button></form>`)
 const form=$('#session')
 let lastPage=previous
 form.elements.seconds.max=59
 form.elements.done.onchange=e=>{
  if(!b.total)return
  const page=form.elements.page
  if(e.target.checked)lastPage=page.value
  page.value=e.target.checked?b.total:lastPage
  page.readOnly=e.target.checked
 }
 form.onsubmit=e=>{
 e.preventDefault()
 let data=Object.fromEntries(new FormData(form)),length=(+data.minutes*60+ +data.seconds)*1000,p=+data.page
 if(saving)return
 if(data.done&&b.total)p=b.total
 if(p<previous)return error('Страница меньше предыдущей. Для исправления откройте «Изменить» в карточке книги.')
 if(b.total&&p>b.total)return error('В книге всего '+b.total+' стр.')
 if(!length&&p===previous&&!data.done)return error('Укажите время или новую страницу.')
 if(b.demo){b.demo=false;b.sessions=[]}
 persistLocally()
 b.sessions.push({ms:length,at:Date.now(),pages:Math.max(0,p-previous)})
 if(b.digital&&b.page!==p)b.digital={...b.digital,position:null}
 b.page=p;b.status=data.done||b.total&&p===b.total?3:1
 if(fromTimer)state.timer=null
 selected=state.lastBook=b.id;save('Сеанс сохранён')
 }
}
document.addEventListener('click',e=>{
 const target=e.target.closest('[data-action]')
 if(!target||saving||!state)return
 const {action:a,id}=target.dataset,b=book(id),t=state.timer
 switch(a){
 case 'lib':case 'stats':tab=a;render();window.scrollTo(0,0);break
 case 'grid':case 'list':list=a==='list';render();break
 case 'select':selected=state.lastBook=id;save();break
 case 'filter':filter=+id;render();break
 case 'search':searchOpen=!searchOpen;q='';render();if(searchOpen)$('.search').focus();break
 case 'detail':detail(b);break
 case 'settings':settings();break
 case 'add':case 'edit':editor(b);break
 case 'photo':case 'camera':$('#'+a).click();break
 case 'close':modal.close();break
 case 'clear':confirmAction('Убрать примеры?','Все ваши книги и сеансы останутся на месте.','Убрать примеры',()=>{state.books=state.books.filter(b=>!b.demo);resetShelf();save()});break
 case 'delete':if(t?.id===id)return error('Сначала остановите таймер.')
 confirmAction('Удалить книгу?',b.title+' и все её сеансы будут удалены.','Удалить',()=>{state.books=state.books.filter(x=>x!==b);save()});break
 case 'export':exportBackup();break
 case 'restore':if(t)return error('Сначала остановите таймер.');$('#backup').click();break
 case 'manual':if(t?.id===id)return timer();session(b,false);break
 case 'read':
 if(t){timer();error('Завершите таймер перед открытием файла.');return}
 Reader.open(b);break
 case 'start':
 if(t){timer();error('Сначала завершите текущий сеанс.');return}
 persistLocally()
 const original={status:b.status,page:b.page,...(b.demo?{demo:true,sessions:b.sessions}:{})}
 if(b.demo||b.status===3)b.page=0
 if(b.demo){b.sessions=[];b.demo=false}
 b.status=1;state.timer={id,start:Date.now(),ms:0,original};save(timer);break
 case 'timer':timer();break
 case 'pause':t.ms=elapsed();t.start=t.start?0:Date.now();save(timer);break
 case 'finish':t.ms=elapsed();t.start=0;save(()=>session(book(t.id),true));break
 case 'discard':confirmAction('Отменить сеанс?','Время этого сеанса не попадёт в статистику.','Отменить сеанс',()=>{if(t.original)Object.assign(book(t.id),t.original);state.timer=null;save()});break
 }
})
setInterval(()=>{if(state?.timer)document.querySelectorAll('[data-watch]').forEach(n=>n.textContent=watch(elapsed()))},400)
function refresh(){
 if(db&&state&&!saving&&!document.hidden&&!modal.open&&!Reader.active)reloadLibrary()
}
document.addEventListener('visibilitychange',refresh)
window.addEventListener('pageshow',refresh)
modal.addEventListener('close',()=>{
 if(!modal.open)modal.replaceChildren()
 refresh()
})
init()
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
