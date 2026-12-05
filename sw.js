// 離線快取：同源檔案採「網路優先，失敗用快取」，確保更新後立即生效
const CACHE = 'rehab-v2';
const CORE = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/audio.js', 'js/figure.js', 'js/player.js', 'js/recorder.js', 'js/config.js', 'data/categories.json', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
