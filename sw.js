/* Ortobel · service worker: la app abre aunque no haya cobertura */
const VERSION = 'ortobel-v17b';
const ARCHIVOS = ['./', 'index.html', 'app.js', 'toma.js', 'relleno.js', 'ficha-demo.js', 'hoja-medidas.pdf', 'medidas-lado.png', 'medidas-frente.png', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return; // la API va siempre a la red
  // Red primero (para tener siempre la última versión) y, si no hay cobertura, lo guardado
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => {
      const copia = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request))
  );
});
