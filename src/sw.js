// Praca bez internetu w przeglądarce. VERSION i FILES dopisuje vite.config.ts.
// Nowa wersja czeka, aż ktoś zamknie starą: podmiana w trakcie urwałaby ekrany, które jeszcze się nie wczytały.
const PREFIX = 'doroszowe-melodie-', CACHE = PREFIX + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE)
    .then((c) => c.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true, ignoreVary: true }))
    .then((hit) => hit ?? fetch(request)));
});
