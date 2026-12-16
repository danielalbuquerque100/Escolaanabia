/* Offline: tenta a rede primeiro (para pegar atualizações) e cai no cache sem internet. */
const CACHE = 'escola-v4';
const FILES = ['./', 'index.html', 'css/style.css', 'js/data.js', 'js/lessons.js', 'js/audio-index.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // áudios gravados têm nome pelo conteúdo: guardados uma vez, servidos do cache (funciona offline)
  if (/\/audio\//.test(e.request.url)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(x => { if (x.ok) { const c = x.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return x; })));
    return;
  }
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
