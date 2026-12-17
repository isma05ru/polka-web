'use strict'
// Search the compact, popularity-ordered title index on device. No network calls per keystroke.
const BookCatalog=(()=>{
 const key='polka:edition-cache:1'
 const norm=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim()
 const cover=id=>Number(id)>0?'https://covers.openlibrary.org/b/id/'+Number(id)+'-M.jpg':''
 let loading
 function load(){
  if(!loading)loading=fetch('./catalog.json').then(r=>{
   if(!r.ok)throw Error('catalog')
   return r.json()
  }).then(([rows,editions])=>({
   entries:rows.map(([title,author,codes])=>({title,author,codes,t:norm(title),a:norm(author)})),editions
  })).catch(e=>{loading=null;throw e})
  return loading
 }
 async function suggest(input){
  const query=norm(input)
  if(query.replaceAll(' ','').length<3)return []
  const {entries}=await load()
  const digits=/^[\d -]+$/.test(input.trim())?input.replace(/\D/g,''):''
  const isbn=digits.length>=5
  const bins=[[],[],[],[],[]]
  const parts=query.split(' ')
  for(const entry of entries){
   const {t,a,codes}=entry
   if(isbn){
    if(codes.some(c=>c.startsWith(digits)))bins[0].push(entry)
    continue
   }
   if(t===query)bins[0].push(entry)
   else if(t.startsWith(query))bins[1].push(entry)
   else if(a.startsWith(query)||a.includes(' '+query))bins[2].push(entry)
   else if(t.includes(' '+query))bins[3].push(entry)
   else if(parts.length>1&&parts.every(p=>t.startsWith(p)||a.startsWith(p)||t.includes(' '+p)||a.includes(' '+p)))bins[4].push(entry)
  }
  return bins.flat().slice(0,7)
 }
 function cached(){
  try{
   const data=JSON.parse(localStorage.getItem(key))
   return Array.isArray(data)?data:[]
  }catch{return []}
 }
 function remember(records){
  if(!records.length)return
  try{
   const ids=new Set(records.map(x=>x[0]))
   localStorage.setItem(key,JSON.stringify([...records,...cached().filter(x=>!ids.has(x[0]))].slice(0,200)))
  }catch{}
 }
 function materialize(entry,code,[publisher,year,pages,id]){
  return {title:entry.title,author:entry.author,publisher,year,pages,code,image:cover(id),source:'Каталог Полки'}
 }
 async function editions(entry,signal){
  const {editions}=await load()
  const known=new Map(cached())
  const list=[],unknown=[]
  for(const code of entry.codes){
   const record=editions[code]||known.get(code)
   if(record)list.push(materialize(entry,code,record))
   else unknown.push(code)
  }
  if(list.length||!unknown.length||!navigator.onLine||signal.aborted)return list
  // One lookup for the editions of the selected work, not the entire catalogue.
  try{
   const keys=unknown.map(c=>'ISBN:'+c).join(',')
   const books=await CoverScan.get('https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys='+keys,signal,6500)
   if(signal.aborted)return []
   const saved=[]
   for(const code of unknown){
    const b=books['ISBN:'+code]
    if(!b||!Number.isInteger(b.number_of_pages)||b.number_of_pages<1||b.number_of_pages>999999)continue
    // Reject a conflicting Cyrillic title even when an ISBN is shared or miscatalogued.
    if(/[а-яё]/i.test(b.title)&&!norm(b.title).includes(entry.t)&&!entry.t.includes(norm(b.title)))continue
    const year=String(b.publish_date||'').match(/(?:18|19|20)\d\d/)?.[0]||''
    const publisher=(b.publishers||[]).map(p=>p.name).filter(Boolean).join(', ').slice(0,150)
     .replace(/^(?:AST|ACT)$/,'АСТ').replace(/^(?:Eksmo|Ėksmo)$/i,'Эксмо')
    const image=Number(b.cover?.medium?.match(/\/id\/(\d+)/)?.[1])||0
    const record=[publisher,year,b.number_of_pages,image]
    list.push({...materialize(entry,code,record),source:'Open Library'})
    saved.push([code,record])
   }
   remember(saved)
  }catch{}
  return list
 }
 function bind(input,container,pick){
  let revision=0,position=-1,rows=[]
  const hold=()=>{position=-1;input.removeAttribute('aria-activedescendant')}
  function close(){
   revision++;rows=[];hold();container.hidden=true;container.replaceChildren()
   input.setAttribute('aria-expanded','false')
  }
  function select(index){
   const entry=rows[index]
   if(!entry)return
   const code=input.value.replace(/[^0-9]/g,'')
   close();input.blur()
   pick(entry,entry.codes.includes(code)?code:'')
  }
  async function update(){
   close()
   const id=revision
   if(norm(input.value).replaceAll(' ','').length<3)return
   let items
   try{items=await suggest(input.value)}catch{items=null}
   if(revision!==id||!input.isConnected)return
   container.hidden=false;input.setAttribute('aria-expanded','true')
   requestAnimationFrame(()=>{
    if(revision!==id||document.activeElement!==input)return
    const box=input.closest('dialog')
    const visible=window.visualViewport
    const bottom=visible?visible.offsetTop+visible.height:innerHeight
    const overlap=container.getBoundingClientRect().bottom-Math.min(bottom,box.getBoundingClientRect().bottom)
    if(overlap>0)box.scrollTop+=overlap+12
   })
   if(!items?.length){
    const text=document.createElement('p')
    text.textContent=items?'В каталоге совпадений нет. Попробуйте поиск в интернете.':'Подсказки пока недоступны. Можно заполнить карточку вручную.'
    container.append(text)
    return
   }
   rows=items
   for(const [index,entry] of rows.entries()){
    const item=document.createElement('button')
    item.type='button';item.id='book-option-'+index
    item.setAttribute('role','option');item.setAttribute('aria-selected','false')
    const name=document.createElement('b'),by=document.createElement('span')
    name.textContent=entry.title;by.textContent=entry.author
    item.append(name,by)
    item.onclick=()=>select(index)
    container.append(item)
   }
  }
  input.addEventListener('input',e=>{if(!e.isComposing)update()})
  input.addEventListener('compositionend',update)
  input.addEventListener('keydown',e=>{
   if(container.hidden)return
   if(e.key==='Escape'){e.preventDefault();close();return}
   if(!rows.length)return
   if(e.key==='Enter'){e.preventDefault();select(Math.max(0,position));return}
   if(!['ArrowDown','ArrowUp'].includes(e.key))return
   e.preventDefault()
   position=e.key==='ArrowDown'?(position+1)%rows.length:position<=0?rows.length-1:position-1
   Array.from(container.children).forEach((el,i)=>el.setAttribute('aria-selected',String(i===position)))
   const node=container.children[position]
   input.setAttribute('aria-activedescendant',node.id)
   node.scrollIntoView({block:'nearest'})
  })
  input.form.addEventListener('focusin',e=>{if(e.target!==input&&!container.contains(e.target))close()})
  return close
 }
 return {load,bind,suggest,editions}
})()
