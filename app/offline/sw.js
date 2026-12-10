// Guarda só a casca do app (telas e código). Dados financeiros nunca passam por aqui.
// A lista abaixo é preenchida na hora de montar o app (vite.config.ts), para toda tela abrir sem internet.
const VERSAO = '__VERSAO__', ARQUIVOS = /* __ARQUIVOS__ */ [];
const CACHE = `casca-${VERSAO}`;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', ...ARQUIVOS])).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Tenta a versão nova; sem internet, abre a guardada.
    e.respondWith(fetch(e.request).then((r) => (r.status < 500 ? r : Promise.reject(r))).catch(async (r) => (await caches.match('/', { ignoreVary: true })) ?? (r instanceof Response ? r : Response.error())));
  } else if (ARQUIVOS.includes(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((r) => r ?? fetch(e.request)));
  }
});
