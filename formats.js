/* Local file decoders. No markup or external resource URLs from a book enter the app. */
export const formats=['epub','fb2','fb2.zip','fbz','txt','docx','pdf','cbz']
export const extension=name=>formats.find(k=>name.toLowerCase().endsWith('.'+k))
const decoder=new TextDecoder()
const clean=s=>s?.replace(/\s+/g,' ').trim()||''
function label(value){
 if(Array.isArray(value))return value.map(label).filter(Boolean).join(', ')
 if(value&&typeof value==='object')return label(value.name||value.ru||Object.values(value)[0])
 return typeof value==='string'?clean(value):''
}
function lines(bytes){
 const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8'
 let value
 try{value=new TextDecoder(encoding,{fatal:true}).decode(bytes)}
 catch{value=new TextDecoder('windows-1251').decode(bytes)}
 if(value.includes('\0'))throw Error()
 return value.split(/\r\n?|\n/).map(clean).filter(Boolean).map(text=>({text,heading:/^(глава|часть|chapter|part)\s.{1,80}$/iu.test(text)}))
}
async function archive(file,kind){
 const {unzipSync}=await import('./engine/fflate.js')
 let size=0,count=0
 const entries=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:e=>{
  if(++count>12000)throw Error()
  if(kind==='cbz'&&!/\.(png|jpe?g|gif|webp)$/i.test(e.name))return false
  if(kind==='docx'&&!['docProps/core.xml','word/document.xml'].includes(e.name))return false
  if(['fb2.zip','fbz'].includes(kind)&&!e.name.toLowerCase().endsWith('.fb2'))return false
  if(e.name.includes('__MACOSX/')||e.name.includes('..')||e.name.startsWith('/'))return false
  if((size+=e.originalSize)>140*1024*1024)throw Error('limit')
  return true
 }})
 return new Map(Object.entries(entries))
}
function word(files){
 const xml=key=>new DOMParser().parseFromString(decoder.decode(files.get(key)),'application/xml')
 const meta=xml('docProps/core.xml'),doc=xml('word/document.xml')
 const attr=name=>meta.getElementsByTagNameNS('*',name)[0]?.textContent
 const blocks=Array.from(doc.getElementsByTagNameNS('*','p'),p=>{
  const style=p.getElementsByTagNameNS('*','pStyle')[0]?.getAttribute('w:val')
  const text=Array.from(p.getElementsByTagNameNS('*','t'),t=>t.textContent).join('')
  return {text:clean(text),heading:/^(Heading|Title|Заголовок)/i.test(style)}
 }).filter(x=>x.text)
 return {title:attr('title'),author:attr('creator'),blocks}
}
function chapters(doc,section,files,blocks){
 const root=doc.querySelector('body')||doc.documentElement
 if(doc.querySelector('parsererror'))throw Error()
 let text='',heading=false
 function flush(){
  const s=clean(text)
  if(s)blocks.push({text:s,heading})
  text=''
 }
 function visit(el){
  if(el.nodeType===3||el.nodeType===4){text+=el.textContent;return}
  const name=el.localName
  if(!name||/^(head|script|style|iframe|object|audio|video|noscript|nav|template|form|link)$/i.test(name))return
  if(name==='img'||name==='image'){
   const src=el.getAttribute('src')||el.getAttribute('href')||el.getAttribute('xlink:href')||''
   let image
   if(/^data:image\/(?:jpeg|png|gif|webp);base64,/i.test(src))image=src
   else if(files&&src&&!/^(?:\w+:|\/\/)/.test(src)){
    try{
     const path=section.resolveHref(src).split('#')[0],data=files.get(path)
     if(data&&/\.(png|jpe?g|gif|webp)$/i.test(path))image=new Blob([data])
    }catch{}
   }
   if(image){flush();blocks.push({image})}
   return
  }
  const title=/^h[1-6]$/.test(name)||el.classList.contains('title')
  const block=title||/^(p|li|div|section|blockquote|br|tr|pre|figcaption|article)$/.test(name)
  const prior=heading
  if(block)flush()
  heading=heading||title
  for(const node of el.childNodes)visit(node)
  if(name==='td')text+=' '
  if(block)flush()
  heading=prior
 }
 visit(root);flush()
}
async function flow(file,kind,files){
 let book
 if(kind==='epub'){
  const {EPUB}=await import('./engine/epub.js')
  book=await new EPUB({
   loadText:key=>files.has(key)?decoder.decode(files.get(key)):null,
   loadBlob:key=>files.has(key)?new Blob([files.get(key)]):null,
   getSize:key=>files.get(key)?.length||0
  }).init()
 }else{
  const {makeFB2}=await import('./engine/fb2.js')
  book=await makeFB2(files?new Blob([files.values().next().value]):file)
 }
 try{
  const blocks=[]
  for(const section of book.sections){
   const doc=await section.createDocument()
   chapters(doc,section,files,blocks)
  }
  let cover
  try{cover=await book.getCover()}catch{}
  return {title:label(book.metadata.title),author:label(book.metadata.author),cover,blocks}
 }finally{book.destroy?.()}
}
async function pdf(file,inspect){
 const lib=await import('./engine/pdf.js')
 lib.GlobalWorkerOptions.workerSrc=new URL('./engine/pdf.worker.js',import.meta.url).href
 const job=lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,wasmUrl:new URL('./engine/wasm/',import.meta.url).href})
 try{
  const doc=await job.promise
  async function paint(n,width){
   const page=await doc.getPage(n),base=page.getViewport({scale:1})
   const scale=Math.min(width/base.width,3800/base.height,Math.sqrt(6000000/(base.width*base.height)))
   const viewport=page.getViewport({scale}),canvas=document.createElement('canvas')
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
   try{
    await page.render({canvasContext:canvas.getContext('2d'),viewport,intent:'print'}).promise
    return canvas
   }catch(e){canvas.width=canvas.height=0;throw e}
   finally{page.cleanup()}
  }
  const result={total:doc.numPages,paint,destroy:()=>job.destroy()}
  if(inspect){
   // Missing document properties or a damaged thumbnail must not block other pages.
   try{
    const {info}=await doc.getMetadata()
    result.title=info.Title;result.author=info.Author
   }catch{}
   let thumbnail
   try{
    thumbnail=await paint(1,420)
    result.cover=await new Promise(resolve=>thumbnail.toBlob(resolve,'image/jpeg'))
   }catch{}finally{if(thumbnail)thumbnail.width=thumbnail.height=0}
  }
  return result
 }catch(e){await job.destroy();throw e}
}
export async function decode(file,kind,inspect=false){
 if(!file?.size)throw Error('empty')
 if(file.size>80*1024*1024)throw Error('limit')
 if(kind==='pdf')return pdf(file,inspect)
 let result
 if(kind==='txt')result={blocks:lines(new Uint8Array(await file.arrayBuffer()))}
 else{
  const files=kind==='fb2'?null:await archive(file,kind)
  if(kind==='cbz'){
   const pages=[...files.keys()].filter(k=>/\.(jpe?g|png|webp|gif)$/i.test(k)).sort(new Intl.Collator('ru',{numeric:true}).compare)
   if(!pages.length)throw Error()
   const image=n=>new Blob([files.get(pages[n-1])])
   return {total:pages.length,cover:image(1),image}
  }
  result=kind==='docx'?word(files):await flow(file,kind,files)
 }
 if(!result.blocks.length||result.blocks.length>150000)throw Error()
 return result
}
