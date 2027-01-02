const CACHE='dj-planner-v2-dev6';
const ASSETS=[
  './',
  './index.html',
  './styles.css?v=1.4.2',
  './app.js?v=2.0-dev6',
  './business-engine.js?v=2.0-dev6',
  './asset-engine.js?v=2.0-dev6',
  './asset-studio.js?v=2.0-dev6',
  './quote-engine.js?v=2.0-dev6',
  './quote-studio.js?v=2.0-dev6',
  './finance-engine.js?v=2.0-dev6',
  './finance-studio.js?v=2.0-dev6',
  './backup-engine.js?v=2.0-dev6',
  './backup-studio.js?v=2.0-dev6',
  './recipe-mode.js?v=2.0-dev6',
  './business-studio.js?v=2.0-dev6',
  './business-studio.css?v=2.0-dev6',
  './google-sync.js?v=2.0-dev6',
  './manifest.webmanifest?v=1.4.2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE)
      .then(cache=>cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'}))))
      .then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(k=>k.startsWith('dj-planner-v2-dev')&&k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin) return;

  const isCritical =
    event.request.mode==='navigate' ||
    /\.(?:js|css|webmanifest)$/.test(url.pathname);

  if(isCritical){
    event.respondWith(
      fetch(new Request(event.request,{cache:'no-store'}))
        .then(response=>{
          if(!response.ok)return response;
          const copy=response.clone();
          caches.open(CACHE).then(cache=>cache.put(event.request,copy));
          return response;
        })
        .catch(()=>caches.match(event.request).then(r=>r||caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached=>
      cached || fetch(event.request).then(response=>{
        if(!response.ok)return response;
          const copy=response.clone();
        caches.open(CACHE).then(cache=>cache.put(event.request,copy));
        return response;
      })
    )
  );
});
