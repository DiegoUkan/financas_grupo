import { defaultShouldDehydrateQuery, MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';
import { Tooltip } from 'radix-ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { toast, Toaster } from 'sonner';
import { App } from './App.tsx';
import { nativo } from './dados/aparelho.ts';
import { confirmarAbertura } from './dados/atualizacao.ts';
import { criarAppwrite } from './dados/appwrite.ts';
import { cuidarDasBarras } from './dados/barras.ts';
import { prepararGravacao } from './dados/consultas.ts';
import { ContextoServidor } from './dados/contexto.tsx';
import { ErroAmigavel, GUARDADO, SessaoExpirada, type Servidor } from './dados/servidor.ts';
import './estilo.css';

async function servidor(): Promise<Servidor> {
  // No app publicado, DEV é false e a demonstração nem entra no pacote.
  if (import.meta.env.DEV && import.meta.env.MODE === 'demo') {
    const [{ criarSimulado }, { MAPA, MEMBROS, exemplo, PESSOA }] = await Promise.all([import('./dados/simulado.ts'), import('./dados/exemplo.ts')]);
    return criarSimulado(localStorage, { sessao: PESSOA, mapa: MAPA, membros: MEMBROS, ...exemplo() });
  }
  const { VITE_APPWRITE_ENDPOINT: endpoint, VITE_APPWRITE_PROJETO: projeto } = import.meta.env;
  if (!endpoint || !projeto) throw new Error('Faltam VITE_APPWRITE_ENDPOINT e VITE_APPWRITE_PROJETO no .env.local.');
  return criarAppwrite(endpoint, projeto);
}

const SEMANA = 7 * 24 * 60 * 60_000;
// Sessão encerrada em qualquer tela leva de volta ao login.
const aoErrar = (e: unknown) => { if (e instanceof SessaoExpirada) cache.invalidateQueries({ queryKey: ['pessoa'] }); };
const cache: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: aoErrar }),
  mutationCache: new MutationCache({ onError: aoErrar }),
  defaultOptions: { queries: { staleTime: 30_000, gcTime: SEMANA, retry: (n, e) => n < 2 && !(e instanceof ErroAmigavel) } },
});
// Guarda no aparelho o que já foi visto, para abrir sem internet. Sair da conta apaga tudo.
const guarda = createAsyncStoragePersister({ key: GUARDADO, throttleTime: 800, storage: { getItem: async (k) => (await get<string>(k)) ?? null, setItem: (k, v) => set(k, v), removeItem: del } });

if (nativo) cuidarDasBarras();
const raiz = createRoot(document.getElementById('raiz')!);
servidor().then(
  (s) => {
    prepararGravacao(cache, s);
    // A versão baixada do site abriu: ela fica valendo. Sem isso, a próxima abertura volta para a anterior.
    setTimeout(confirmarAbertura, 1500);
    raiz.render(
      <StrictMode>
        <PersistQueryClientProvider client={cache} persistOptions={{ persister: guarda, maxAge: SEMANA, dehydrateOptions: { shouldDehydrateQuery: (q) => defaultShouldDehydrateQuery(q) && q.queryKey[0] !== 'conversas' }, buster: `v2${s.demonstracao ? '-demo' : ''}` }} onSuccess={() => {
          // Primeiro envia o que ficou na fila, depois confere tudo: o que estava guardado pode ter ficado para trás.
          // Espera só a fila: a tela já abre com o que está guardado.
          return cache.resumePausedMutations().then(() => cache.invalidateQueries());
        }}>
          <ContextoServidor value={s}>
            <Tooltip.Provider delayDuration={350} skipDelayDuration={150}><BrowserRouter><App /></BrowserRouter></Tooltip.Provider>
            <Toaster position="top-center" mobileOffset={{ top: 'calc(1rem + env(safe-area-inset-top))' }} theme="system" richColors={false} toastOptions={{ duration: 5000, classNames: { toast: 'rounded-2xl! border-linha! bg-papel! text-texto! font-sans! shadow-xl!', description: 'text-fraco!', actionButton: 'rounded-full! bg-azul-leve! text-azul-forte! font-semibold! min-h-8!' } }} />
          </ContextoServidor>
        </PersistQueryClientProvider>
      </StrictMode>,
    );
  },
  (e: Error) => raiz.render(<main className="grid min-h-dvh place-items-center p-5"><p role="alert">{e.message}</p></main>),
);
// No app do Android os arquivos já vêm no APK; guardar outra cópia só serviria para mostrar versão velha.
if (import.meta.env.PROD && !nativo && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
// No toque, o aviso entende que o dedo continua em cima dele e nunca some, cobrindo o menu. Tocar nele o fecha.
addEventListener('click', (e) => { const alvo = e.target as Element; if (matchMedia('(hover: none)').matches && alvo.closest?.('[data-sonner-toast]') && !alvo.closest('button')) toast.dismiss(); });
// Saiu versão nova enquanto o app estava aberto: a tela antiga não existe mais, então recarrega uma vez.
addEventListener('vite:preloadError', (e) => { const k = 'recarreguei', t = Number(sessionStorage.getItem(k)); if (Date.now() - t > 10_000) { e.preventDefault(); sessionStorage.setItem(k, String(Date.now())); location.reload(); } });
