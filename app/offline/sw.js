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

// Notificação do assistente (Windows, Mac, navegador do celular). Um botão responde na conversa; o corpo abre a tela.
self.addEventListener('notificationclick', (e) => {
  const d = e.notification.data;
  if (!d?.sessao) return;
  e.notification.close();
  const n = /^o(\d+)$/.exec(e.action ?? '');
  const resposta = e.action === 'sim' || e.action === 'nao' ? (d.confirmar ? { sessao: d.sessao, acao: d.confirmar.acao, sim: e.action === 'sim' } : null)
    : n && d.botoes?.[Number(n[1])] ? { sessao: d.sessao, texto: d.botoes[Number(n[1])] } : null;
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const janela = janelas.find((j) => j.focused) ?? janelas.find((j) => j.visibilityState === 'visible') ?? janelas[0];
    if (janela) {
      // Respondeu pelo botão: a conversa segue com o site onde está. Clicou no corpo: a janela vem para a frente na conversa.
      janela.postMessage({ tipo: 'assistente', resposta, rota: resposta ? null : d.rota });
      if (!resposta) await janela.focus().catch(() => {});
      return;
    }
    // Site fechado: abre na conversa, com a resposta guardada para o app mandar assim que carregar.
    if (resposta) await caches.open('respostas').then((c) => c.put('/resposta', new Response(JSON.stringify(resposta), { headers: { 'content-type': 'application/json' } })));
    await self.clients.openWindow(d.rota);
  })());
});
