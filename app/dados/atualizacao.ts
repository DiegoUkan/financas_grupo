// Versão nova do app do Android, vinda do site: procura, baixa e troca sem passar pela loja.
// No navegador quem cuida disso é o sw.js, que já abre a versão nova da próxima vez.
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { comparar, type Novidade, type Versao } from '../../dominio/versao.ts';
import { nativo } from './aparelho.ts';

interface Atualizador {
  estado(): Promise<{ codigo: number; nome: string; baixada: boolean; voltou: boolean }>;
  ler(x: { url: string }): Promise<{ texto: string }>;
  baixar(x: { base: string; versao: string; arquivos: Versao['arquivos'] }): Promise<{ pasta: string }>;
  /** Troca a tela pela pasta baixada. A página recarrega na hora. */
  usar(x: { pasta: string }): Promise<void>;
  /** A tela abriu: sem isso, a próxima abertura volta para a versão anterior. */
  confirmar(): Promise<void>;
  /** `permitir`: o Android abriu a tela para deixar o Finanças instalar apps; depois chame `instalarApp`. */
  baixarApp(x: { url: string }): Promise<{ permitir: boolean }>;
  instalarApp(): Promise<void>;
  addListener(evento: 'progresso', f: (x: { parte: number }) => void): Promise<PluginListenerHandle>;
}

const demo = import.meta.env.DEV && import.meta.env.MODE === 'demo';
const doAmbiente = (import.meta.env['VITE_ENDERECO_DO_APP'] as string | undefined)?.replace(/\/+$/, '') || undefined;
if (nativo && doAmbiente) localStorage.setItem('site', doAmbiente);
/** Endereço do site. No app do Android vem do APK montado aqui; as versões baixadas do site lembram dele. */
export const SITE: string | null = doAmbiente ?? (nativo ? localStorage.getItem('site') : location.origin);

/** Na demonstração: `localStorage['demo-atualizacao'] = 'tela'` ou `'app'` mostra uma versão nova de mentira. */
function simulado(): Atualizador {
  let f: ((x: { parte: number }) => void) | null = null;
  const andar = async () => { for (let i = 1; i <= 5; i++) { await new Promise((r) => setTimeout(r, 250)); f?.({ parte: i / 5 }); } };
  return {
    estado: async () => ({ codigo: 62, nome: '1.62', baixada: false, voltou: false }),
    ler: async () => {
      const tipo = localStorage.getItem('demo-atualizacao');
      return { texto: JSON.stringify(tipo ? { ...LOCAL_DEMO, versao: 'b0b0b0b0', data: new Date().toISOString(), nativo: tipo === 'app' ? 'outro' : LOCAL_DEMO.nativo, apk: true } : LOCAL_DEMO) };
    },
    baixar: async () => { await andar(); return { pasta: 'demo' }; },
    usar: async () => { localStorage.removeItem('demo-atualizacao'); location.reload(); },
    confirmar: async () => {},
    baixarApp: async () => { await andar(); localStorage.removeItem('demo-atualizacao'); return { permitir: false }; },
    instalarApp: async () => {},
    addListener: async (_, g) => { f = g; return { remove: async () => { f = null; } }; },
  };
}
const LOCAL_DEMO: Versao = { versao: 'a0a0a0a0', data: '2026-12-16T04:31:00.000Z', nativo: 'nativo', arquivos: [] };

export const atualizador: Atualizador | null = nativo ? registerPlugin<Atualizador>('Atualizacao') : demo ? simulado() : null;

export type Estado = {
  /** A versão aberta agora e a do site. */
  local?: Versao; remota?: Versao; app?: { codigo: number; nome: string };
  novidade?: Novidade;
  procurando: boolean;
  /** De 0 a 1 enquanto baixa. */
  baixando: number | null;
  /** O Android abriu a tela de permitir instalar; falta tocar de novo depois de permitir. */
  permitir: boolean;
  /** A versão baixada da última vez não abriu e o app voltou para a anterior. */
  voltou: boolean;
  erro: string | null;
};
let estado: Estado = { procurando: false, baixando: null, permitir: false, voltou: false, erro: null };
const ouvintes = new Set<() => void>();
const mudar = (x: Partial<Estado>) => { estado = { ...estado, ...x }; for (const f of ouvintes) f(); };
const assinar = (f: () => void) => { ouvintes.add(f); return () => ouvintes.delete(f); };
export const useAtualizacao = () => useSyncExternalStore(assinar, () => estado);

const versaoLocal = async (): Promise<Versao> => (demo ? LOCAL_DEMO : (await (await fetch('/versao.json', { cache: 'no-store' })).json() as Versao));
const mensagem = (e: unknown) => (e as Error | undefined)?.message || 'Não deu para atualizar.';
let ultima = 0;

/** Confere no site se há versão nova. `manual`: a pessoa tocou em procurar, então o erro aparece. */
export async function procurar(manual = false) {
  if (!atualizador || !SITE || estado.procurando || estado.baixando !== null) return;
  ultima = Date.now();
  mudar({ procurando: true, erro: null });
  try {
    const [local, app] = await Promise.all([versaoLocal(), atualizador.estado()]);
    const texto = (await atualizador.ler({ url: `${SITE}/versao.json?t=${Date.now()}` })).texto;
    let remota: Versao;
    try { remota = JSON.parse(texto) as Versao; } catch { throw new Error('O site ainda não tem a atualização pelo app. Atualize o site no CasaOS.'); }
    mudar({ local, remota, app: { codigo: app.codigo, nome: app.nome }, voltou: app.voltou, novidade: comparar(local, remota), procurando: false });
  } catch (e) {
    mudar({ procurando: false, erro: manual ? mensagem(e) : null });
  }
}

/** Baixa e troca. Espera terminar o que está sendo gravado, para nada se perder na recarga. */
export async function atualizar(gravando: () => number) {
  const { novidade, remota } = estado;
  if (!atualizador || !SITE || !remota || estado.baixando !== null || (novidade !== 'tela' && novidade !== 'app')) return;
  mudar({ baixando: 0, erro: null });
  const h = await atualizador.addListener('progresso', ({ parte }) => mudar({ baixando: parte }));
  try {
    if (estado.permitir) { await atualizador.instalarApp(); mudar({ permitir: false }); return; }
    if (novidade === 'app') { const r = await atualizador.baixarApp({ url: `${SITE}/Financas.apk?v=${remota.versao}` }); mudar({ permitir: r.permitir }); return; }
    const { pasta } = await atualizador.baixar({ base: SITE, versao: remota.versao, arquivos: remota.arquivos });
    for (let i = 0; i < 60 && gravando() > 0; i++) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 1200)); // o cache guardado no aparelho é escrito a cada segundo
    await atualizador.usar({ pasta });
  } catch (e) {
    mudar({ erro: mensagem(e) });
  } finally {
    mudar({ baixando: null });
    void h.remove();
  }
}

/** A tela abriu: a versão baixada fica valendo. Sem isso, a próxima abertura volta para a anterior. */
export const confirmarAbertura = () => { void atualizador?.confirmar().catch(() => {}); };

/** Procura versão nova logo depois de abrir e de novo ao voltar para o app, a cada 30 minutos. */
export function iniciarAtualizacao() {
  if (!atualizador) return () => {};
  const t = setTimeout(() => void procurar(), 3000);
  const voltar = () => { if (document.visibilityState === 'visible' && Date.now() - ultima > 30 * 60_000) void procurar(); };
  document.addEventListener('visibilitychange', voltar);
  return () => { clearTimeout(t); document.removeEventListener('visibilitychange', voltar); };
}

/** Avisa uma vez por versão, com o botão de atualizar, e acompanha o que foi começado pelo aviso. Só quando dá para atualizar daqui. */
export function avisarVersaoNova(e: Estado, gravando: () => number, aviso: { versao?: string; tocou?: boolean }) {
  // preventDefault: o aviso continua aberto e vira o progresso, em vez de sumir.
  const { novidade, remota } = e, id = 'atualizacao', comecar = (ev?: { preventDefault(): void }) => { ev?.preventDefault(); aviso.tocou = true; void atualizar(gravando); };
  if (aviso.tocou) {
    if (e.baixando !== null) toast.loading(`Baixando a versão nova: ${Math.round(e.baixando * 100)}%`, { id, duration: Infinity, description: undefined, action: undefined });
    else if (e.erro) { aviso.tocou = false; toast.error(e.erro, { id, duration: 8000, description: undefined, action: { label: 'Tentar de novo', onClick: comecar } }); }
    else if (e.permitir) toast('Permita que o Finanças instale o app novo', { id, duration: Infinity, description: 'Ligue a opção na tela que abriu, volte aqui e toque em instalar.', action: { label: 'Instalar', onClick: comecar } });
    else { aviso.tocou = false; toast.dismiss(id); }
    return;
  }
  if (!remota || aviso.versao === remota.versao || !(novidade === 'tela' || (novidade === 'app' && remota.apk))) return;
  aviso.versao = remota.versao;
  toast('Versão nova do Finanças', {
    id, duration: Infinity,
    description: novidade === 'tela' ? 'Toque em atualizar. Leva poucos segundos.' : 'Ela muda a parte do Android: o app novo é baixado e o Android pede para instalar.',
    action: { label: 'Atualizar', onClick: comecar },
  });
}
