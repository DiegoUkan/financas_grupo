// A resposta do assistente chega quando a pessoa não está olhando a conversa. Em outra tela do app, aparece um aviso
// com os botões de resposta; com o app por trás (outra janela no computador, outro app no celular), uma notificação
// do sistema, também com os botões. Responder por ali manda para a mesma conversa, sem precisar abrir.
import { useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { ehOutro, paraAviso } from '../../dominio/opcoes.ts';
import { Estrela } from '../ui/Icone.tsx';
import { cx } from '../ui/pecas.tsx';
import { aparelho, nativo, type RespostaDeFora } from './aparelho.ts';

export type { RespostaDeFora };
/** `rota`: a tela da conversa. `confirmar`: a IA espera a pessoa confirmar um pedido. */
export type NotaIa = { sessao: string; rota: string; titulo: string; texto: string; confirmar?: { acao: string; verbo: string } };

// Ligado por padrão. A licença do sistema é pedida no primeiro pedido ao assistente, ou na chave dos Ajustes.
const LIGADO = 'avisos-ia', PEDIU = 'avisos-ia-pedido';
export const avisosLigados = () => localStorage.getItem(LIGADO) !== 'nao';
export const temNotificacao = typeof window !== 'undefined' && (nativo || 'Notification' in window);
/** Licença do navegador: 'negada' só se resolve no cadeado da barra de endereço. */
export const licencaDoNavegador = (): 'sim' | 'nao' | 'negada' => (nativo || !('Notification' in window) ? 'sim' : Notification.permission === 'granted' ? 'sim' : Notification.permission === 'denied' ? 'negada' : 'nao');

/**
 * Pede a licença de notificar, no gesto da pessoa (o navegador só pergunta assim). Sem `daChave`, pergunta uma vez só
 * por aparelho e nunca abre os ajustes do Android: é o primeiro pedido ao assistente, não um pedido de notificação.
 */
export function pedirLicenca(daChave = false): Promise<boolean> {
  if (daChave) localStorage.setItem(LIGADO, 'sim');
  else if (!avisosLigados() || localStorage.getItem(PEDIU)) return Promise.resolve(false);
  localStorage.setItem(PEDIU, 'sim');
  if (nativo && aparelho) return aparelho.pedirAvisar({ semAjustes: !daChave }).then((r) => r.avisar, () => false);
  if (!('Notification' in window)) return Promise.resolve(false);
  if (Notification.permission !== 'default') return Promise.resolve(Notification.permission === 'granted');
  return Notification.requestPermission().then((p) => p === 'granted', () => false);
}
export function desligarAvisos() { localStorage.setItem(LIGADO, 'nao'); }

// Que conversas estão na tela agora: a do assistente, ou a de um lançamento aberto para editar.
const naTela = new Map<string, number>();
const olhando = (sessao: string) => (naTela.get(sessao) ?? 0) > 0 && document.visibilityState === 'visible' && document.hasFocus();
/** Enquanto a tela está aberta, a conversa não gera aviso, e a notificação que já estava na barra sai. */
export function useConversaNaTela(sessao: string | undefined) {
  useEffect(() => {
    if (!sessao) return;
    naTela.set(sessao, (naTela.get(sessao) ?? 0) + 1);
    const limpar = () => { if (document.visibilityState === 'visible') void limparAviso(sessao); };
    limpar();
    document.addEventListener('visibilitychange', limpar);
    return () => { document.removeEventListener('visibilitychange', limpar); const n = (naTela.get(sessao) ?? 1) - 1; if (n) naTela.set(sessao, n); else naTela.delete(sessao); };
  }, [sessao]);
}

// Cada aviso dentro do app tem o seu código: reusar o de um que acabou de sair faz o novo sumir junto com ele.
const avisoNaTela = new Map<string, string>();
let avisos = 0;
function tirarAviso(sessao: string) { const id = avisoNaTela.get(sessao); if (id) { toast.dismiss(id); avisoNaTela.delete(sessao); } }

async function limparAviso(sessao: string) {
  tirarAviso(sessao);
  if (nativo && aparelho) { await aparelho.limparIa({ sessao }).catch(() => {}); return; }
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  for (const n of (await reg?.getNotifications({ tag: `ia-${sessao}` }).catch(() => [])) ?? []) n.close();
}

// Quem leva às telas é a casca do app; o aviso fica fora das rotas.
let navegar: ((rota: string) => void) | null = null;

// Respostas de fora esperando a conversa: a casca monta quem responde só quando chega a primeira.
let fila: RespostaDeFora[] = [];
const quemOuve = new Set<() => void>();
const mudouFila = () => { for (const f of quemOuve) f(); };
export function responderDeFora(r: RespostaDeFora) { fila = [...fila, r]; mudouFila(); }
export const useFilaDeRespostas = () => useSyncExternalStore((f) => { quemOuve.add(f); return () => { quemOuve.delete(f); }; }, () => fila);
export function tirarDaFila(): RespostaDeFora | undefined { const [r, ...resto] = fila; if (r) { fila = resto; mudouFila(); } return r; }

/** Liga o app às respostas que chegam de fora: botões da notificação (Android e navegador) e o que ficou guardado com o app fechado. */
export function useAvisosDeFora(ir: (rota: string) => void) {
  useEffect(() => { navegar = ir; return () => { if (navegar === ir) navegar = null; }; }, [ir]);
  useEffect(() => {
    if (nativo && aparelho) {
      const h = aparelho.addListener('responder', responderDeFora);
      void aparelho.respostasGuardadas().then(({ respostas }) => respostas.forEach(responderDeFora), () => {});
      return () => { void h.then((x) => x.remove()); };
    }
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const f = (e: MessageEvent<{ tipo?: string; resposta?: RespostaDeFora | null; rota?: string | null }>) => {
      if (e.data?.tipo !== 'assistente') return;
      if (e.data.resposta) responderDeFora(e.data.resposta);
      if (e.data.rota) navegar?.(e.data.rota);
    };
    sw.addEventListener('message', f);
    // Respondeu na notificação com o site fechado: o service worker abriu o site e guardou a resposta.
    void caches.open('respostas').then(async (c) => { const r = await c.match('/resposta'); if (r) { await c.delete('/resposta'); responderDeFora(await r.json() as RespostaDeFora); } }).catch(() => {});
    return () => sw.removeEventListener('message', f);
  }, []);
}

/**
 * Avisa a resposta (ou o pedido de confirmação) de uma conversa que a pessoa não está olhando.
 * No app, em outra tela: um aviso com os botões. Com o app por trás: notificação do sistema, se ela deixou.
 */
export async function notificarIa(n: NotaIa) {
  if (olhando(n.sessao)) return;
  const { corpo, opcoes } = paraAviso(n.texto), visivel = document.visibilityState === 'visible', aqui = (naTela.get(n.sessao) ?? 0) > 0;
  if (avisosLigados()) {
    if (nativo && aparelho) {
      // O Android sabe se o app está na frente; só mostra com ele por trás.
      await aparelho.mostrarIa({ sessao: n.sessao, titulo: n.titulo, texto: corpo, rota: n.rota, opcoes: opcoes.map((o) => ({ texto: o, escrever: ehOutro(o) })), ...(n.confirmar ? { confirmar: n.confirmar } : {}) }).catch(() => null);
    } else if (!visivel || !document.hasFocus()) await noSistema(n, corpo, opcoes).catch(() => {});
  }
  if (visivel && !aqui) mostrarAviso(n, corpo, opcoes);
}

/** No navegador: pelo service worker, com botões (o Windows mostra até dois). Sem ele, uma notificação simples. */
async function noSistema(n: NotaIa, corpo: string, opcoes: string[]) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const botoes = opcoes.filter((o) => !ehOutro(o)), max = (Notification as unknown as { maxActions?: number }).maxActions ?? 0;
  const actions = (n.confirmar ? [{ action: 'sim', title: n.confirmar.verbo }, { action: 'nao', title: 'Cancelar' }] : botoes.map((o, i) => ({ action: `o${i}`, title: o }))).slice(0, max);
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined), tag = `ia-${n.sessao}`, icon = '/icone-192.png';
  if (reg) {
    await reg.showNotification(n.titulo, { body: corpo, tag, icon, badge: icon, renotify: true, actions, data: { sessao: n.sessao, rota: n.rota, botoes, confirmar: n.confirmar ?? null } } as NotificationOptions);
    return;
  }
  const x = new Notification(n.titulo, { body: corpo, tag, icon });
  x.onclick = () => { focus(); navegar?.(n.rota); x.close(); };
}

function mostrarAviso(n: NotaIa, corpo: string, opcoes: string[]) {
  tirarAviso(n.sessao);
  const id = `ia-${n.sessao}-${++avisos}`, abrir = () => { tirarAviso(n.sessao); navegar?.(n.rota); };
  const responder = (r: RespostaDeFora) => { tirarAviso(n.sessao); responderDeFora(r); };
  avisoNaTela.set(n.sessao, id);
  const botao = (rotulo: string, f: () => void, forte = false) => <button key={rotulo} type="button" onClick={f} className={cx('min-h-9 rounded-full px-3.5 text-sm font-semibold transition-colors', forte ? 'bg-azul-botao text-white hover:brightness-110' : 'border border-azul/50 text-azul-forte hover:bg-azul-leve')}>{rotulo}</button>;
  const botoes = n.confirmar
    ? [botao('Cancelar', () => responder({ sessao: n.sessao, acao: n.confirmar!.acao, sim: false })), botao(n.confirmar.verbo, () => responder({ sessao: n.sessao, acao: n.confirmar!.acao, sim: true }), true)]
    : opcoes.length ? opcoes.map((o) => botao(o, () => (ehOutro(o) ? abrir() : responder({ sessao: n.sessao, texto: o }))))
    : [botao('Abrir', abrir)];
  toast.custom(() => (
    <div role="status" className="flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2.5 rounded-2xl border border-linha bg-papel p-3.5 text-texto shadow-xl">
      <button type="button" onClick={abrir} className="-m-1 flex items-start gap-2.5 rounded-xl p-1 text-left hover:bg-manso">
        <Estrela className="mt-0.5 size-5" />
        <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold">{n.titulo}</span><span className="line-clamp-3 block text-sm text-pretty whitespace-pre-line text-fraco">{corpo}</span></span>
      </button>
      <div className="flex flex-wrap justify-end gap-1.5">{botoes}</div>
    </div>
  ), { id, duration: n.confirmar || opcoes.length ? 15_000 : 8000, onAutoClose: () => { if (avisoNaTela.get(n.sessao) === id) avisoNaTela.delete(n.sessao); } });
}
