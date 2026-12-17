const scope=self.registration.scope
const cachePrefix='polka:'+scope+':'
const nameCache=cachePrefix+'5'
const root=new URL('./',scope).href
const home=new Set([root,new URL('index.html',scope).href])
const files=['./','./reader.css','./reader.js','./formats.js',
 ...['epub.js','epubcfi.js','fb2.js','fflate.js','pdf.js','pdf.worker.js','wasm/openjpeg.wasm','wasm/jbig2.wasm','wasm/qcms_bg.wasm','wasm/openjpeg_nowasm_fallback.js'].map(x=>'./engine/'+x),'./index.html','./style.css','./app.js','./catalog.js','./catalog.json','./recognition.js','./icon.png','./sources.html','./app.webmanifest',...['lake','eye','pride','dune','master','flowers','forest'].map(k=>'./'+k+'.jpg')]
const ocr=new Set(['core.js','worker.min.js','tesseract.min.js','rus.traineddata.gz','eng.traineddata.gz'].map(file=>new URL('./ocr/'+file,self.location.href).href))
const local=new Set(files.map(path=>new URL(path,self.location.href).href))
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(nameCache)
 // Bound background transfers while the first book is opening.
 const queue=files.slice().sort((a,b)=>Number(heavy(a))-Number(heavy(b)))
 function heavy(path){return /pdf|wasm|catalog\.json/.test(path)}
 async function installAsset(file){
  const res=await fetch(file,{cache:'reload',priority:'low'})
  if(!res.ok||res.redirected)throw Error('Missing local asset')
  await cache.put(file,res)
 }
 await Promise.all(Array.from({length:4},async()=>{
  while(queue.length)await installAsset(queue.shift())
 }))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 // Keep already downloaded recognition models when upgrading the app shell.
 const cache=await caches.open(nameCache)
 for(const key of await caches.keys()){
  if(!key.startsWith(cachePrefix)||key===nameCache)continue
  const old=await caches.open(key)
  for(const path of ocr){
   const response=await old.match(path)
   if(response&&!await cache.match(path))await cache.put(path,response)
  }
  await caches.delete(key)
 }
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||url.origin!==self.location.origin)return
 const page=req.mode==='navigate'&&home.has(url.origin+url.pathname)
 if(!page&&!local.has(url.href)&&!ocr.has(url.href))return
 event.respondWith((async()=>{
  // The installed release is complete. A poor connection must not block opening a book.
  const cache=await caches.open(nameCache)
  const hit=await cache.match(page?root:req)
  if(hit)return hit
  const response=await fetch(req)
  if(response.ok&&!response.redirected&&!response.headers.get('content-type')?.includes('text/html')){
   try{await cache.put(req,response.clone())}catch{}
  }
  return response
 })())
})
