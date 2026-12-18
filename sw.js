const CACHE='splits-v2b';
const SHELL=['./','index.html','app.js','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png',
 'geist-sans-latin-400-normal.woff2','geist-sans-latin-500-normal.woff2','geist-sans-latin-600-normal.woff2','geist-sans-latin-700-normal.woff2',
 'geist-mono-latin-500-normal.woff2','geist-mono-latin-600-normal.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  // network first for the page and app code so updates arrive; cache first for fonts and icons
  if(e.request.mode==='navigate'||u.pathname.endsWith('app.js')){
    e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request.mode==='navigate'?'index.html':e.request,c));return r}).catch(()=>caches.match(e.request.mode==='navigate'?'index.html':e.request)));return}
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});
