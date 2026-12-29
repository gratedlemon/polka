// Чтобы приложение открывалось без интернета: свежие файлы из сети, а если сети нет, сохранённые
const BOX = 'polka-files-1';
const FILES = ['./', 'index.html', 'style.css', 'config.js', 'store.js', 'fresh.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(BOX).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('polka-files-') && n != BOX).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method != 'GET' || new URL(e.request.url).origin != location.origin) return;
  e.respondWith((async () => {
    const box = await caches.open(BOX), saved = await box.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) e.waitUntil(box.put(e.request, r.clone())); return r; });
    if (!saved) return net;
    // при плохой связи не ждём дольше 3 секунд
    return Promise.race([net.catch(() => saved), new Promise((ok) => setTimeout(() => ok(saved), 3000))]);
  })());
});
