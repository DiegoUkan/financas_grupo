// A conversa com o assistente: manda para a IA, executa o que ela pede e guarda tudo no aparelho.
// Depois de 30 minutos sem falar, a próxima mensagem começa uma conversa nova; as anteriores ficam no histórico.
// Uma conversa pode ser sobre um lançamento só, aberta na tela de edição dele: ele é o #1, e o que muda só nele grava direto.
// A resposta que chega sem a pessoa olhar vira aviso (avisos-ia.tsx).
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { get, set } from 'idb-keyval';
import { useCallback, useSyncExternalStore } from 'react';
import { reais } from '../../dominio/lancamento.ts';
import { hoje } from '../../dominio/mes.ts';
import type { Lancamento, Operacao } from '../../dominio/tipos.ts';
import { notificarIa } from './avisos-ia.tsx';
import { useContas, useContexto, useGravar, useLista } from './consultas.ts';
import { useServidor, useSessao } from './contexto.tsx';
import { atualizarAcesso, linhaDoPlano, situacao } from './ia-base.ts';
import { executar, FERRAMENTAS, instrucoes, recentes, type Acesso, type MensagemIa, type Plano } from './ferramentas.ts';
import { novoId } from './servidor.ts';

export type EstadoAcao = 'aguardando' | 'feito' | 'desfeito' | 'recusado' | 'vencido';
export type Item = { id: string; quando: number } & (
  | { de: 'eu' | 'ia' | 'erro'; texto: string }
  | { de: 'link'; nome: string; para: string }
  | { de: 'acao'; plano: Omit<Plano, 'ops'>; estado: EstadoAcao }
);
/** `ultima`: a última vez que alguém falou, ou que a conversa foi retomada do histórico. `alvo`: o lançamento de que a conversa trata, como está agora. */
export type Sessao = { id: string; inicio: number; ultima: number; itens: Item[]; mensagens: MensagemIa[]; alvo?: Lancamento };
type Conversas = { atual: Sessao; antigas: Sessao[] };

export const PAUSA = 30 * 60_000;
const VOLTAS = 12, GUARDAR = 80, ANTIGAS = 50, RESUMO = 1500;
const FIM = 'Aviso do app: este pedido chegou ao limite de passos. Responda agora à pessoa com o que já tem, sem chamar ferramentas.';
const nova = (alvo?: Lancamento): Sessao => ({ id: novoId(), inicio: Date.now(), ultima: Date.now(), itens: [], mensagens: [], ...(alvo ? { alvo } : {}) });
// Fora do cache principal: o histórico pode crescer, e o cache é gravado inteiro a cada mudança. Sair da conta apaga (Tela.tsx).
const chaveAtual = (p: string) => `conversa-${p}`, chaveAntigas = (p: string) => `conversas-${p}`;

// Confirmar e desfazer só valem enquanto o app está aberto. Depois disso o cartão aparece como encerrado.
const esperas = new Map<string, { sessao: string; ok: (sim: boolean) => void }>(), desfazeres = new Map<string, () => Promise<void>>();
/** Os apelidos (#1, #2…) de cada conversa. */
const refs = new Map<string, Map<string, Lancamento>>();

// Conversas esperando a IA. Fica fora da tela: a resposta pode ter sido pedida pela notificação, e a tela aberta mostra que está pensando.
const ocupadas = new Set<string>(), quemOuve = new Set<() => void>();
let retrato = '';
function ocupar(sid: string, sim: boolean) { if (sim) ocupadas.add(sid); else ocupadas.delete(sid); retrato = [...ocupadas].join(','); for (const f of quemOuve) f(); }
const useOcupadas = () => useSyncExternalStore((f) => { quemOuve.add(f); return () => { quemOuve.delete(f); }; }, () => retrato);

// A IA mudou (ou desfez) o lançamento de uma conversa: a tela de edição dele passa a mostrar como ficou. Null: foi excluído.
const doAlvo = new Set<(id: string, l: Lancamento | null) => void>();
export function ouvirAlvo(id: string, f: (l: Lancamento | null) => void) { const g = (x: string, l: Lancamento | null) => { if (x === id) f(l); }; doAlvo.add(g); return () => { doAlvo.delete(g); }; }
const mudouAlvo = (id: string, l: Lancamento | null) => { for (const f of doAlvo) f(id, l); };

/** Respostas antigas das ferramentas vão resumidas: a IA só precisa delas inteiras na volta em que pediu. */
const resumir = (ms: MensagemIa[]) => ms.map((m) => (m.role === 'tool' && (m.content?.length ?? 0) > RESUMO ? { ...m, content: `${m.content!.slice(0, RESUMO)}… (resumido)` } : m));

/** Só mexe no lançamento da conversa (e na outra ponta, se for transferência): grava sem perguntar, com Desfazer. */
const soNoAlvo = (ops: Operacao[], l: Lancamento) => ops.length > 0 && ops.every((o) => o.tabela === 'lancamentos' && o.acao === 'atualizar' && (o.linha.id === l.id || (!!l.grupo_id && o.linha.grupo_id === l.grupo_id)));

/** O que a IA precisa saber quando a conversa é sobre um lançamento. */
function sobreOAlvo(a: Acesso, l: Lancamento): string {
  return `

Esta conversa é sobre um lançamento só, o #1: ${l.descricao}, ${reais(l.valor)} (${l.tipo}), ${linhaDoPlano(a, l).detalhe}, ${situacao(a, l)}${l.observacoes ? `. Observações: ${l.observacoes}` : ''}.
A pessoa está na tela de edição dele e conta mais detalhes, quase sempre falando. Aplique no #1 o que ela disser, com alterar_lancamentos, sem consultar antes: descrição mais clara, categoria, valor, conta, data, pago ou pendente e observações. O que não couber nesses campos vai para as observações, junto do que já estava lá. Se ela pedir para dividir a compra ou lançar outra coisa junto, use as outras ferramentas.
Depois de mudar, responda em uma frase curta só com o que mudou. Se faltar algo para decidir, pergunte com opções.`;
}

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
  const chave = ['conversas', pessoa.id], q = useQuery({ queryKey: chave, queryFn: () => carregar(cache, pessoa.id), staleTime: Infinity, gcTime: Infinity, networkMode: 'always' });
  const vazia: Conversas = { atual: nova(), antigas: [] }, conversa = q.data ?? vazia, emCurso = useOcupadas().split(',');
  const ler = useCallback(() => cache.getQueryData<Conversas>(['conversas', pessoa.id]), [cache, pessoa.id]);

  const mexer = useCallback((f: (c: Conversas) => Conversas) => {
    const antes = ler();
    if (!antes) return;
    const depois = f(antes);
    if (depois === antes) return;
    cache.setQueryData(['conversas', pessoa.id], depois);
    if (depois.atual !== antes.atual) void set(chaveAtual(pessoa.id), depois.atual).catch(() => {});
    if (depois.antigas !== antes.antigas) void set(chaveAntigas(pessoa.id), depois.antigas).catch(() => {});
  }, [cache, ler, pessoa.id]);
  /** Muda a sessão `id`, esteja ela aberta ou já no histórico. */
  const naSessao = useCallback((id: string, f: (s: Sessao) => Sessao) => mexer((c) => {
    if (c.atual.id === id) return { ...c, atual: f(c.atual) };
    const i = c.antigas.findIndex((x) => x.id === id);
    return i < 0 ? c : { ...c, antigas: c.antigas.with(i, f(c.antigas[i]!)) };
  }), [mexer]);
  const sessaoDoItem = useCallback((id: string) => { const c = ler(); return c && [c.atual, ...c.antigas].find((x) => x.itens.some((i) => i.id === id)); }, [ler]);
  const estado = useCallback((id: string, e: EstadoAcao) => { const sid = sessaoDoItem(id)?.id; if (sid) naSessao(sid, (x) => ({ ...x, itens: x.itens.map((i) => (i.id === id && i.de === 'acao' ? { ...i, estado: e } : i)) })); }, [sessaoDoItem, naSessao]);
  /** O lançamento da conversa mudou: a conversa guarda como ficou e a tela de edição dele mostra. */
  const novoAlvo = useCallback((sid: string, id: string, l: Lancamento | null) => {
    if (l) { refs.get(sid)?.set('#1', l); naSessao(sid, (x) => ({ ...x, alvo: l })); }
    mudouAlvo(id, l);
  }, [naSessao]);

  /** Guarda a conversa aberta no histórico e começa outra. Pedidos de confirmação que ficaram para trás nela são recusados. */
  const arquivar = useCallback((proxima: (c: Conversas) => Sessao = () => nova()) => {
    const atual = ler()?.atual.id;
    for (const [id, e] of esperas) if (e.sessao === atual) { e.ok(false); esperas.delete(id); }
    if (atual) refs.delete(atual);
    mexer((c) => { const atual = proxima(c); return { atual, antigas: (c.atual.itens.length ? [{ ...c.atual, mensagens: resumir(c.atual.mensagens) }, ...c.antigas] : c.antigas).filter((x) => x.id !== atual.id).slice(0, ANTIGAS) }; });
  }, [ler, mexer]);
  /** Depois de 30 minutos parada, a conversa vai para o histórico. Nunca no meio de uma resposta ou de uma confirmação. */
  const renovar = useCallback(() => {
    const c = ler();
    if (!c || !c.atual.itens.length || Date.now() - c.atual.ultima < PAUSA || ocupadas.has(c.atual.id) || [...esperas.values()].some((e) => e.sessao === c.atual.id)) return;
    arquivar();
  }, [arquivar, ler]);

  /** Manda para a conversa `qual` (sem dizer, a aberta). Avisa a resposta se a pessoa não estiver olhando. */
  async function enviar(texto: string, qual?: string) {
    const t = texto.trim();
    if (!t || !ler()) return;
    if (!qual) renovar();
    const c = ler()!, sid = qual ?? c.atual.id, sessao = [c.atual, ...c.antigas].find((x) => x.id === sid);
    if (!sessao || ocupadas.has(sid)) return;
    ocupar(sid, true);
    const alvo = sessao.alvo, aviso = { sessao: sid, rota: alvo ? `/lancamentos?abrir=${alvo.id}` : '/assistente', titulo: alvo ? `Assistente: ${alvo.descricao}` : 'Assistente' };
    const juntar = (item: Item) => naSessao(sid, (x) => ({ ...x, ultima: Math.max(x.ultima, item.quando), itens: [...x.itens, item].slice(-GUARDAR) }));
    juntar({ id: novoId(), quando: Date.now(), de: 'eu', texto: t });
    if (!refs.has(sid)) refs.set(sid, new Map(alvo ? [['#1', alvo]] : []));
    // Vai junto o que a pessoa está vendo: os espaços marcados agora. Os cadastros são de todos os espaços dela.
    const acesso: Acesso = { s, nome: pessoa.nome, todos: espacos, vendo, familia, gente, contas: contas.tudo, categorias: categorias.tudo, faturas: faturas.tudo, orcamentos: orcamentos.tudo, metas: metas.tudo, depositos: depositos.tudo, ctx, refs: refs.get(sid)!, mes };
    const total = config.data?.liberdade === 'total', novas: MensagemIa[] = [{ role: 'user', content: t }];
    let resposta: string | null = null;
    const dizer = (texto: string) => { juntar({ id: novoId(), quando: Date.now(), de: 'ia', texto }); resposta = texto; };
    try {
      const antes = resumir(recentes(sessao.mensagens)), sistema: MensagemIa = { role: 'system', content: instrucoes(acesso) + (alvo ? sobreOAlvo(acesso, alvo) : '') };
      for (let volta = 1; ; volta++) {
        // As ferramentas vão sempre: com o histórico cheio de chamadas, a IA recusa o pedido sem elas. Na última volta, um aviso pede a resposta.
        const ultima = volta >= VOLTAS, r = await s.ia.conversar(familia, [sistema, ...antes, ...novas, ...(ultima ? [{ role: 'user' as const, content: FIM }] : [])], FERRAMENTAS);
        novas.push(r);
        if (r.content) dizer(r.content);
        if (!r.tool_calls?.length) { if (!r.content) dizer('Não entendi. Pode dizer de outro jeito?'); break; }
        if (ultima) {
          // Cada chamada precisa de resposta, senão a próxima mensagem da conversa é recusada.
          novas.push(...r.tool_calls.map((c): MensagemIa => ({ role: 'tool', tool_call_id: c.id, content: 'Não executado: o pedido chegou ao limite de passos.' })));
          dizer('Este pedido ficou longo e parei por aqui. Diga **continue** para eu seguir de onde parei.\n[opções: Continue]');
          break;
        }
        for (const c of r.tool_calls) {
          const feito = await executar(c.function.name, c.function.arguments, acesso, total);
          let devolve = feito.texto;
          if (feito.link) juntar({ id: novoId(), quando: Date.now(), de: 'link', ...feito.link });
          if (feito.plano) {
            const { ops, ...p } = feito.plano, id = novoId(), direto = p.modo === 'direto' || (!!alvo && soNoAlvo(ops, alvo)), plano = { ...p, modo: direto ? 'direto' as const : p.modo };
            juntar({ id, quando: Date.now(), de: 'acao', plano, estado: 'aguardando' });
            if (!direto) {
              const n = plano.linhas.length, pergunta = plano.pergunta ?? `${plano.verbo} ${n === 1 ? 'este lançamento' : `estes ${n} lançamentos`}?`;
              void notificarIa({ ...aviso, texto: [pergunta, ...plano.linhas.slice(0, 3).map((l) => `- ${l.titulo}${l.valor === undefined ? '' : `, ${reais(Math.abs(l.valor))}`}`)].join('\n'), confirmar: { acao: id, verbo: plano.verbo } });
            }
            const sim = direto || await new Promise<boolean>((ok) => { esperas.set(id, { sessao: sid, ok }); });
            esperas.delete(id);
            if (!sim) { estado(id, 'recusado'); devolve = 'A pessoa recusou. Nada foi alterado.'; }
            else {
              try {
                const desfazer = await gravar(ops, plano.aviso, true);
                if (desfazer) desfazeres.set(id, desfazer);
                estado(id, 'feito');
                // As próximas ferramentas desta conversa já enxergam o que mudou.
                atualizarAcesso(acesso, ops);
                const doAlvo = alvo && ops.find((o) => o.tabela === 'lancamentos' && (o.acao === 'excluir' ? o.id : o.linha.id) === alvo.id);
                if (doAlvo) novoAlvo(sid, alvo.id, doAlvo.acao === 'excluir' ? null : doAlvo.linha as Lancamento);
              } catch (e) { estado(id, 'recusado'); devolve = `Erro: ${(e as Error).message}`; juntar({ id: novoId(), quando: Date.now(), de: 'erro', texto: (e as Error).message }); }
            }
          }
          novas.push({ role: 'tool', tool_call_id: c.id, content: devolve });
        }
      }
      naSessao(sid, (x) => ({ ...x, mensagens: recentes([...x.mensagens, ...novas], 60) }));
    } catch (e) { juntar({ id: novoId(), quando: Date.now(), de: 'erro', texto: (e as Error).message }); resposta = `Não deu certo: ${(e as Error).message}`; }
    ocupar(sid, false);
    if (resposta) void notificarIa({ ...aviso, texto: resposta });
  }

  /** A conversa recente sobre este lançamento, se houver. Depois de 30 minutos parada, a próxima começa outra. */
  const sessaoDo = (lancamentoId: string) => [conversa.atual, ...conversa.antigas].filter((x) => x.alvo?.id === lancamentoId && Date.now() - x.ultima < PAUSA).sort((a, b) => b.ultima - a.ultima)[0];
  const ocupada = (sid: string | undefined) => !!sid && emCurso.includes(sid);
  return {
    id: conversa.atual.id, itens: conversa.atual.itens, inicio: conversa.atual.inicio, antigas: conversa.antigas, carregando: !q.data, pensando: ocupada(conversa.atual.id), config, enviar, renovar, sessaoDo, ocupada,
    /** Tudo carregado para mandar: a conversa guardada, as contas e a configuração da IA. */
    pronta: !!q.data && !contas.isPending && !!config.data?.modelo,
    /** Conta à IA um detalhe do lançamento. Continua a conversa recente sobre ele, ou começa uma, já com ele como está agora. */
    enviarSobre: async (l: Lancamento, texto: string) => {
      let sid = sessaoDo(l.id)?.id;
      if (sid) naSessao(sid, (x) => ({ ...x, alvo: l }));
      else { const x = nova(l); sid = x.id; mexer((c) => ({ ...c, antigas: [x, ...c.antigas].slice(0, ANTIGAS) })); }
      refs.get(sid)?.set('#1', l);
      await enviar(texto, sid);
    },
    responder: (id: string, sim: boolean) => { const e = esperas.get(id); if (e) e.ok(sim); else estado(id, 'vencido'); },
    podeDesfazer: (id: string) => desfazeres.has(id),
    desfazer: async (id: string) => {
      const f = desfazeres.get(id), x = sessaoDoItem(id);
      if (!f) return;
      await f(); desfazeres.delete(id); estado(id, 'desfeito');
      if (!x) return;
      naSessao(x.id, (y) => ({ ...y, mensagens: [...y.mensagens, { role: 'user', content: '(Desfiz a última ação pelo app.)' }, { role: 'assistant', content: 'Certo, a ação foi desfeita.' }] }));
      // O lançamento da conversa voltou a ser o que era: a tela dele mostra.
      if (x.alvo) { const [l] = await s.porIds([x.alvo.espaco_id], [x.alvo.id]).catch(() => []); if (l) novoAlvo(x.id, l.id, l); }
    },
    /** A conversa aberta vai para o histórico. */
    novaConversa: () => { if (!ocupada(conversa.atual.id)) arquivar(); },
    /** Volta a uma conversa do histórico; a aberta fica no lugar dela. */
    retomar: (id: string) => { if (!ocupada(conversa.atual.id) && !ocupada(id)) arquivar((c) => { const x = c.antigas.find((y) => y.id === id); return x ? { ...x, ultima: Date.now() } : c.atual; }); },
    apagar: (id: string) => mexer((c) => ({ ...c, antigas: c.antigas.filter((x) => x.id !== id) })),
    apagarHistorico: () => mexer((c) => (c.antigas.length ? { ...c, antigas: c.antigas.filter((x) => ocupadas.has(x.id)) } : c)),
    /** Desfaz o apagar. */
    devolver: (xs: Sessao[]) => mexer((c) => ({ ...c, antigas: [...c.antigas, ...xs.filter((x) => !c.antigas.some((y) => y.id === x.id))].sort((a, b) => b.ultima - a.ultima).slice(0, ANTIGAS) })),
    esperando: (id: string) => esperas.has(id), hoje: hoje(),
  };
}
