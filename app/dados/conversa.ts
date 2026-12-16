// A conversa com o assistente: manda para a IA, executa o que ela pede e guarda tudo no aparelho.
// Depois de 30 minutos sem falar, a próxima mensagem começa uma conversa nova; as anteriores ficam no histórico.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { get, set } from 'idb-keyval';
import { useCallback, useState } from 'react';
import { hoje } from '../../dominio/mes.ts';
import type { Lancamento } from '../../dominio/tipos.ts';
import { useContas, useContexto, useGravar, useLista } from './consultas.ts';
import { useServidor, useSessao } from './contexto.tsx';
import { atualizarAcesso } from './ia-base.ts';
import { executar, FERRAMENTAS, instrucoes, recentes, type Acesso, type MensagemIa, type Plano } from './ferramentas.ts';
import { novoId } from './servidor.ts';

export type EstadoAcao = 'aguardando' | 'feito' | 'desfeito' | 'recusado' | 'vencido';
export type Item = { id: string; quando: number } & (
  | { de: 'eu' | 'ia' | 'erro'; texto: string }
  | { de: 'link'; nome: string; para: string }
  | { de: 'acao'; plano: Omit<Plano, 'ops'>; estado: EstadoAcao }
);
/** `ultima`: a última vez que alguém falou, ou que a conversa foi retomada do histórico. */
export type Sessao = { id: string; inicio: number; ultima: number; itens: Item[]; mensagens: MensagemIa[] };
type Conversas = { atual: Sessao; antigas: Sessao[] };

export const PAUSA = 30 * 60_000;
const VOLTAS = 12, GUARDAR = 80, ANTIGAS = 50, RESUMO = 1500;
const FIM = 'Aviso do app: este pedido chegou ao limite de passos. Responda agora à pessoa com o que já tem, sem chamar ferramentas.';
const nova = (): Sessao => ({ id: novoId(), inicio: Date.now(), ultima: Date.now(), itens: [], mensagens: [] });
// Fora do cache principal: o histórico pode crescer, e o cache é gravado inteiro a cada mudança. Sair da conta apaga (Tela.tsx).
const chaveAtual = (p: string) => `conversa-${p}`, chaveAntigas = (p: string) => `conversas-${p}`;

// Confirmar e desfazer só valem enquanto o app está aberto. Depois disso o cartão aparece como encerrado.
const esperas = new Map<string, (sim: boolean) => void>(), desfazeres = new Map<string, () => Promise<void>>();
const refs = new Map<string, Map<string, Lancamento>>(), trabalhando = new Set<string>();

/** Respostas antigas das ferramentas vão resumidas: a IA só precisa delas inteiras na volta em que pediu. */
const resumir = (ms: MensagemIa[]) => ms.map((m) => (m.role === 'tool' && (m.content?.length ?? 0) > RESUMO ? { ...m, content: `${m.content!.slice(0, RESUMO)}… (resumido)` } : m));

async function carregar(cache: QueryClient, pessoaId: string): Promise<Conversas> {
  const [atual, antigas] = await Promise.all([get<Sessao>(chaveAtual(pessoaId)), get<Sessao[]>(chaveAntigas(pessoaId))]).catch(() => [undefined, undefined] as const);
  // Antes das sessões, a conversa ficava no cache principal.
  const velha = cache.getQueryData<{ itens: Item[]; mensagens: MensagemIa[] }>(['conversa', pessoaId]);
  if (velha) cache.removeQueries({ queryKey: ['conversa', pessoaId] });
  const migrada = !atual && velha?.itens.length ? { id: novoId(), inicio: velha.itens[0]!.quando, ultima: velha.itens.at(-1)!.quando, itens: velha.itens, mensagens: velha.mensagens } : null;
  return { atual: atual ?? migrada ?? nova(), antigas: antigas ?? [] };
}

/** A IA é uma só para a família. */
export function useConfigIa() {
  const s = useServidor(), { familia } = useSessao();
  return useQuery({ queryKey: ['ia', familia], queryFn: () => s.ia.config(familia), staleTime: 5 * 60_000, retry: false });
}

export function useConversa() {
  const cache = useQueryClient(), s = useServidor(), { pessoa, mes, espacos, vendo, familia, gente } = useSessao(), contas = useContas(), categorias = useLista('categorias'), faturas = useLista('faturas'), orcamentos = useLista('orcamentos'), metas = useLista('metas'), depositos = useLista('metas_depositos'), ctx = useContexto(), gravar = useGravar(), config = useConfigIa();
  // A conversa é da pessoa, não do espaço: ela continua igual quando a pessoa marca outros espaços.
  const chave = ['conversas', pessoa.id], q = useQuery({ queryKey: chave, queryFn: () => carregar(cache, pessoa.id), staleTime: Infinity, gcTime: Infinity, networkMode: 'always' }), [pensando, setPensando] = useState(false);
  const vazia: Conversas = { atual: nova(), antigas: [] }, conversa = q.data ?? vazia;

  const mexer = useCallback((f: (c: Conversas) => Conversas) => {
    const antes = cache.getQueryData<Conversas>(['conversas', pessoa.id]);
    if (!antes) return;
    const depois = f(antes);
    if (depois === antes) return;
    cache.setQueryData(['conversas', pessoa.id], depois);
    if (depois.atual !== antes.atual) void set(chaveAtual(pessoa.id), depois.atual).catch(() => {});
    if (depois.antigas !== antes.antigas) void set(chaveAntigas(pessoa.id), depois.antigas).catch(() => {});
  }, [cache, pessoa.id]);
  /** Muda a sessão `id`, esteja ela aberta ou já no histórico. */
  const naSessao = useCallback((id: string, f: (s: Sessao) => Sessao) => mexer((c) => {
    if (c.atual.id === id) return { ...c, atual: f(c.atual) };
    const i = c.antigas.findIndex((x) => x.id === id);
    return i < 0 ? c : { ...c, antigas: c.antigas.with(i, f(c.antigas[i]!)) };
  }), [mexer]);
  const doItem = useCallback((id: string) => { const c = cache.getQueryData<Conversas>(['conversas', pessoa.id]); return c && [c.atual, ...c.antigas].find((x) => x.itens.some((i) => i.id === id))?.id; }, [cache, pessoa.id]);
  const estado = useCallback((id: string, e: EstadoAcao) => { const sid = doItem(id); if (sid) naSessao(sid, (x) => ({ ...x, itens: x.itens.map((i) => (i.id === id && i.de === 'acao' ? { ...i, estado: e } : i)) })); }, [doItem, naSessao]);

  /** Guarda a conversa aberta no histórico e começa outra. Pedidos de confirmação que ficaram para trás são recusados. */
  const arquivar = useCallback((proxima: (c: Conversas) => Sessao = () => nova()) => {
    for (const [id, f] of esperas) { f(false); esperas.delete(id); }
    refs.delete(pessoa.id);
    mexer((c) => { const atual = proxima(c); return { atual, antigas: (c.atual.itens.length ? [{ ...c.atual, mensagens: resumir(c.atual.mensagens) }, ...c.antigas] : c.antigas).filter((x) => x.id !== atual.id).slice(0, ANTIGAS) }; });
  }, [mexer, pessoa.id]);
  /** Depois de 30 minutos parada, a conversa vai para o histórico. Nunca no meio de uma resposta ou de uma confirmação. */
  const renovar = useCallback(() => {
    const c = cache.getQueryData<Conversas>(['conversas', pessoa.id]);
    if (!c || !c.atual.itens.length || Date.now() - c.atual.ultima < PAUSA || trabalhando.has(pessoa.id) || esperas.size) return;
    arquivar();
  }, [arquivar, cache, pessoa.id]);

  async function enviar(texto: string) {
    const t = texto.trim();
    if (!t || trabalhando.has(pessoa.id) || !q.data) return;
    renovar();
    trabalhando.add(pessoa.id); setPensando(true);
    const sid = cache.getQueryData<Conversas>(chave)!.atual.id;
    const juntar = (item: Item) => naSessao(sid, (x) => ({ ...x, ultima: Math.max(x.ultima, item.quando), itens: [...x.itens, item].slice(-GUARDAR) }));
    juntar({ id: novoId(), quando: Date.now(), de: 'eu', texto: t });
    if (!refs.has(pessoa.id)) refs.set(pessoa.id, new Map());
    // Vai junto o que a pessoa está vendo: os espaços marcados agora. Os cadastros são de todos os espaços dela.
    const acesso: Acesso = { s, nome: pessoa.nome, todos: espacos, vendo, familia, gente, contas: contas.tudo, categorias: categorias.tudo, faturas: faturas.tudo, orcamentos: orcamentos.tudo, metas: metas.tudo, depositos: depositos.tudo, ctx, refs: refs.get(pessoa.id)!, mes };
    const total = config.data?.liberdade === 'total', novas: MensagemIa[] = [{ role: 'user', content: t }];
    try {
      const guardadas = cache.getQueryData<Conversas>(chave)?.atual.id === sid ? cache.getQueryData<Conversas>(chave)!.atual.mensagens : [];
      const antes = resumir(recentes(guardadas)), sistema: MensagemIa = { role: 'system', content: instrucoes(acesso) };
      for (let volta = 1; ; volta++) {
        // As ferramentas vão sempre: com o histórico cheio de chamadas, a IA recusa o pedido sem elas. Na última volta, um aviso pede a resposta.
        const ultima = volta >= VOLTAS, r = await s.ia.conversar(familia, [sistema, ...antes, ...novas, ...(ultima ? [{ role: 'user' as const, content: FIM }] : [])], FERRAMENTAS);
        novas.push(r);
        if (r.content) juntar({ id: novoId(), quando: Date.now(), de: 'ia', texto: r.content });
        if (!r.tool_calls?.length) { if (!r.content) juntar({ id: novoId(), quando: Date.now(), de: 'ia', texto: 'Não entendi. Pode dizer de outro jeito?' }); break; }
        if (ultima) {
          // Cada chamada precisa de resposta, senão a próxima mensagem da conversa é recusada.
          novas.push(...r.tool_calls.map((c): MensagemIa => ({ role: 'tool', tool_call_id: c.id, content: 'Não executado: o pedido chegou ao limite de passos.' })));
          juntar({ id: novoId(), quando: Date.now(), de: 'ia', texto: 'Este pedido ficou longo e parei por aqui. Diga **continue** para eu seguir de onde parei.\n[opções: Continue]' });
          break;
        }
        for (const c of r.tool_calls) {
          const feito = await executar(c.function.name, c.function.arguments, acesso, total);
          let resposta = feito.texto;
          if (feito.link) juntar({ id: novoId(), quando: Date.now(), de: 'link', ...feito.link });
          if (feito.plano) {
            const { ops, ...plano } = feito.plano, id = novoId();
            juntar({ id, quando: Date.now(), de: 'acao', plano, estado: 'aguardando' });
            const sim = plano.modo === 'direto' || await new Promise<boolean>((ok) => { esperas.set(id, ok); });
            esperas.delete(id);
            if (!sim) { estado(id, 'recusado'); resposta = 'A pessoa recusou. Nada foi alterado.'; }
            else {
              try {
                const volta = await gravar(ops, plano.aviso, true);
                if (volta) desfazeres.set(id, volta);
                estado(id, 'feito');
                // As próximas ferramentas desta conversa já enxergam o que mudou.
                atualizarAcesso(acesso, ops);
              } catch (e) { estado(id, 'recusado'); resposta = `Erro: ${(e as Error).message}`; juntar({ id: novoId(), quando: Date.now(), de: 'erro', texto: (e as Error).message }); }
            }
          }
          novas.push({ role: 'tool', tool_call_id: c.id, content: resposta });
        }
      }
      naSessao(sid, (x) => ({ ...x, mensagens: recentes([...x.mensagens, ...novas], 60) }));
    } catch (e) { juntar({ id: novoId(), quando: Date.now(), de: 'erro', texto: (e as Error).message }); }
    trabalhando.delete(pessoa.id); setPensando(false);
  }

  const ocupado = pensando || trabalhando.has(pessoa.id);
  return {
    itens: conversa.atual.itens, inicio: conversa.atual.inicio, antigas: conversa.antigas, carregando: !q.data, pensando: ocupado, config, enviar, renovar,
    responder: (id: string, sim: boolean) => { const f = esperas.get(id); if (f) f(sim); else estado(id, 'vencido'); },
    podeDesfazer: (id: string) => desfazeres.has(id),
    desfazer: async (id: string) => {
      const f = desfazeres.get(id), sid = doItem(id);
      if (!f) return;
      await f(); desfazeres.delete(id); estado(id, 'desfeito');
      if (sid) naSessao(sid, (x) => ({ ...x, mensagens: [...x.mensagens, { role: 'user', content: '(Desfiz a última ação pelo app.)' }, { role: 'assistant', content: 'Certo, a ação foi desfeita.' }] }));
    },
    /** A conversa aberta vai para o histórico. */
    novaConversa: () => { if (!ocupado) arquivar(); },
    /** Volta a uma conversa do histórico; a aberta fica no lugar dela. */
    retomar: (id: string) => { if (!ocupado) arquivar((c) => { const x = c.antigas.find((y) => y.id === id); return x ? { ...x, ultima: Date.now() } : c.atual; }); },
    apagar: (id: string) => mexer((c) => ({ ...c, antigas: c.antigas.filter((x) => x.id !== id) })),
    apagarHistorico: () => mexer((c) => (c.antigas.length ? { ...c, antigas: [] } : c)),
    /** Desfaz o apagar. */
    devolver: (xs: Sessao[]) => mexer((c) => ({ ...c, antigas: [...c.antigas, ...xs.filter((x) => !c.antigas.some((y) => y.id === x.id))].sort((a, b) => b.ultima - a.ultima).slice(0, ANTIGAS) })),
    esperando: (id: string) => esperas.has(id), hoje: hoje(),
  };
}
