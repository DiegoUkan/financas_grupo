import { keepPreviousData, onlineManager, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { datasCalculadas, type Contexto } from '../../dominio/lancamento.ts';
import { diaCurto, fimDoMes, hoje, inicioDoMes, somarMeses } from '../../dominio/mes.ts';
import { gerarFixas } from '../../dominio/series.ts';
import type { Categoria, Conta, Lancamento, Linhas, Operacao } from '../../dominio/tipos.ts';
import { marcarExternas } from '../../dominio/visao.ts';
import { useServidor, useSessao } from './contexto.tsx';
import { aplicar, inverso, type Chave } from './otimista.ts';
import { atualizar, criar, ErroAmigavel, novoId, POR_GRAVACAO, type Servidor, type TabelaPequena } from './servidor.ts';

const VAZIO: never[] = [];
const ordenar: { [T in TabelaPequena]?: (a: Linhas[T], b: Linhas[T]) => number } = {
  contas: (a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'),
  categorias: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
  orcamentos: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
  metas: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
  metas_depositos: (a, b) => b.feito_em.localeCompare(a.feito_em),
};
/** Ids em ordem e juntos: a mesma visão sempre dá a mesma chave. */
export const chaveDe = (ids: string[]) => [...new Set(ids)].sort().join(',');
export function useVisao() {
  const { vendo } = useSessao();
  return useMemo(() => { const ids = vendo.map((e) => e.id); return { ids, chave: chaveDe(ids) }; }, [vendo]);
}
/** Todos os espaços que a pessoa enxerga, mais a família: é onde moram as tabelas pequenas. */
export function useTodos() {
  const { espacos, familia } = useSessao();
  return useMemo(() => chaveDe([familia, ...espacos.map((e) => e.id)]), [espacos, familia]);
}

/**
 * Tabelas pequenas vêm de todos os espaços de uma vez, e `lista` mostra só o que está na visão: trocar os espaços marcados é na hora.
 * O que é da família (categorias, orçamento e meta conjuntos) aparece sempre; o conjunto, quando soma algum espaço marcado.
 */
export function useLista<T extends TabelaPequena>(tabela: T) {
  const s = useServidor(), { familia } = useSessao(), todos = useTodos(), { ids } = useVisao();
  const q = useQuery({ queryKey: ['e', todos, tabela], queryFn: () => s.listar(tabela, todos.split(',')) });
  const tudo = useMemo(() => [...(q.data ?? (VAZIO as Linhas[T][]))].sort(ordenar[tabela] as never), [q.data, tabela]);
  const lista = useMemo(() => {
    if (tabela === 'categorias') return tudo;
    const vendo = new Set(ids);
    return tudo.filter((x) => vendo.has(x.espaco_id) || (x.espaco_id === familia && (tabela !== 'orcamentos' || (x as Linhas['orcamentos']).espacos.some((e) => vendo.has(e)))));
  }, [tudo, ids, familia, tabela]);
  return { ...q, lista, tudo };
}
/**
 * Contas e cartões dos espaços marcados, já separados. `porId` acha qualquer conta que a pessoa enxerga, até fora da visão
 * (o outro lado de uma transferência). `paraLancar`: as ativas da visão em que a pessoa pode mexer.
 */
export function useContas() {
  const q = useLista('contas'), { podeMexer } = useSessao();
  return useMemo(() => {
    const ativas = q.lista.filter((c) => !c.arquivada);
    return {
      todas: q.lista, tudo: q.tudo, contas: ativas.filter((c) => c.tipo !== 'cartao'), cartoes: ativas.filter((c) => c.tipo === 'cartao'), paraLancar: ativas.filter((c) => podeMexer(c.espaco_id)),
      porId: new Map(q.tudo.map((c) => [c.id, c])), isPending: q.isPending, error: q.error, refetch: q.refetch,
    };
  }, [q.lista, q.tudo, q.isPending, q.error, q.refetch, podeMexer]);
}
/** Categorias da família. `opcoes` só traz as que aparecem nos espaços pedidos (sem pedir: os marcados). */
export function useCategorias() {
  const q = useLista('categorias'), { ids } = useVisao();
  return useMemo(() => {
    const porId = new Map(q.lista.map((c) => [c.id, c]));
    /** A filha sem cor ou ícone próprio usa os da mãe. */
    const visual = (id: string | null) => {
      const c = id ? porId.get(id) : undefined, mae = c?.pai_id ? porId.get(c.pai_id) : undefined;
      return { nome: c?.nome ?? 'Sem categoria', mae: mae?.nome ?? null, cor: c?.cor ?? mae?.cor ?? '#8a94a6', icone: c?.icone ?? mae?.icone ?? null };
    };
    const aparece = (c: Categoria, em: string[]) => !c.espacos.length || c.espacos.some((e) => em.includes(e));
    const opcoes = (tipo: Categoria['tipo'], em: string[] = ids) => q.lista.filter((c) => c.tipo === tipo && !c.pai_id && !c.arquivada && aparece(c, em)).flatMap((mae) => [
      { id: mae.id, nome: mae.nome, cor: mae.cor, icone: mae.icone },
      ...q.lista.filter((f) => f.pai_id === mae.id && !f.arquivada && aparece(f, em)).map((f) => ({ id: f.id, nome: f.nome, cor: f.cor ?? mae.cor, icone: f.icone ?? mae.icone, filha: true, busca: mae.nome })),
    ]);
    return { categorias: q.lista, porId, visual, opcoes, aparece, isPending: q.isPending, error: q.error };
  }, [q.lista, q.isPending, q.error, ids]);
}

/** Lançamentos dos espaços marcados (ou dos pedidos). Transferência com o outro lado fora deles sai marcada como `externa`. */
export function usePeriodo(de: string, ate: string, por: 'caixa_em' | 'lancado_em' = 'caixa_em', ativo = true, espacos?: string[]) {
  const s = useServidor(), visao = useVisao(), chave = espacos ? chaveDe(espacos) : visao.chave;
  return useQuery({ queryKey: ['l', chave, 'periodo', de, ate, por], queryFn: () => s.lancamentos(chave.split(','), { de, ate, por }), enabled: ativo && !!chave, select: marcarExternas });
}
export function useDoMes(mes?: string) {
  const { mes: atual } = useSessao(), m = mes ?? atual;
  return usePeriodo(inicioDoMes(m), fimDoMes(m));
}
export function usePendentes(ate?: string) {
  const s = useServidor(), { mes } = useSessao(), { chave, ids } = useVisao(), fim = ate ?? fimDoMes(mes);
  return useQuery({ queryKey: ['l', chave, 'pendentes', fim], queryFn: () => s.pendentes(ids, fim) });
}
export function useSomas(mes?: string) {
  const s = useServidor(), { mes: atual } = useSessao(), { chave, ids } = useVisao(), m = mes ?? atual;
  return useQuery({ queryKey: ['l', chave, 'somas', m], queryFn: () => s.somas(ids, m) });
}
export function useBusca(termo: string) {
  const s = useServidor(), { chave, ids } = useVisao(), t = termo.trim();
  return useQuery({ queryKey: ['l', chave, 'busca', t], queryFn: () => s.buscar(ids, t), enabled: t.length >= 2, placeholderData: keepPreviousData });
}

/** As faturas de todos os cartões que a pessoa enxerga: um lançamento pode cair em qualquer um. */
export function useContexto(): Contexto {
  const { pessoa } = useSessao(), { tudo } = useLista('faturas');
  return useMemo(() => ({ pessoaId: pessoa.id, novoId, faturas: tudo }), [pessoa.id, tudo]);
}

/** `espacos`: todos os que a gravação pode mexer, para atualizar só as listas deles. */
type Gravacao = { espacos?: string[]; /** Gravações antigas, guardadas sem internet. */ espacoId?: string; ops: Operacao[] };
const CHAVE_GRAVAR = ['gravar'];
const tocam = (chave: unknown, es: string[]) => String(chave).split(',').some((x) => es.includes(x));
const dosEspacos = (cache: QueryClient, es: string[]) => cache.getQueryCache().findAll({ predicate: (q) => (q.queryKey[0] === 'e' || q.queryKey[0] === 'l') && tocam(q.queryKey[1], es) });
const espacosDa = (g: Gravacao) => g.espacos ?? (g.espacoId ? [g.espacoId] : []);

/** Fica registrado no app, não na tela: um lançamento feito sem internet é enviado mesmo depois de fechar e abrir. */
export function prepararGravacao(cache: QueryClient, s: Servidor) {
  const conferir = (_: unknown, __: unknown, g: Gravacao) => {
    if (cache.isMutating({ mutationKey: CHAVE_GRAVAR }) > 1) return;
    const es = espacosDa(g);
    return cache.invalidateQueries({ predicate: (q) => (q.queryKey[0] === 'e' || q.queryKey[0] === 'l') && tocam(q.queryKey[1], es) });
  };
  cache.setMutationDefaults(CHAVE_GRAVAR, {
    mutationFn: ({ ops }: Gravacao) => s.gravar(ops),
    scope: { id: 'gravar' }, // uma de cada vez, na ordem em que foram feitas
    retry: (n, e) => n < 3 && !(e instanceof ErroAmigavel),
    onMutate: async (g: Gravacao) => {
      const { ops } = g, es = espacosDa(g);
      await cache.cancelQueries({ predicate: (q) => tocam(q.queryKey[1], es) });
      const antigos = new Map<string, Lancamento>(), ids = new Set(ops.map((o) => (o.acao === 'excluir' ? o.id : o.linha.id))), listas = dosEspacos(cache, es);
      for (const q of listas) if (q.queryKey[0] === 'l' && Array.isArray(q.state.data)) for (const l of q.state.data as Lancamento[]) if (ids.has(l.id)) antigos.set(l.id, l);
      for (const q of listas) cache.setQueryData(q.queryKey, aplicar(q.queryKey as Chave, q.state.data, ops, antigos));
    },
    onSettled: conferir as never,
  });
}

/** `aviso` mostra a confirmação com Desfazer. Devolve a função de desfazer, quando dá. Lança erro com texto para a pessoa quando não grava. */
export function useGravar() {
  const todos = useTodos(), cache = useQueryClient();
  return useCallback(async (ops: Operacao[], aviso?: string, quieto = false): Promise<(() => Promise<void>) | null> => {
    const base = todos.split(','), espacos = (x: Operacao[]) => [...new Set([...base, ...x.flatMap((o) => (o.acao === 'excluir' ? [] : [o.linha.espaco_id]))])];
    const enviar = (x: Operacao[]) => cache.getMutationCache().build<void, Error, Gravacao, unknown>(cache, { mutationKey: CHAVE_GRAVAR }).execute({ espacos: espacos(x), ops: x });
    const semInternet = !onlineManager.isOnline();
    if (semInternet && ops.some((o) => o.acao !== 'criar')) throw new ErroAmigavel('Sem internet só dá para criar lançamentos. Para editar ou excluir, conecte e tente de novo.');
    const achar = (tabela: string, id: string) => {
      for (const q of dosEspacos(cache, base)) {
        if (q.queryKey[0] === 'e' ? q.queryKey[2] !== tabela : tabela !== 'lancamentos') continue;
        const l = Array.isArray(q.state.data) && (q.state.data as { id: string }[]).find((x) => x.id === id);
        if (l) return l;
      }
    };
    const volta = aviso && !semInternet ? inverso(ops, achar) : null;
    if (semInternet) { void enviar(ops).catch(() => {}); toast(aviso ?? 'Guardado', { description: 'Sem internet. Será enviado quando a conexão voltar.' }); return null; }
    for (let i = 0; i < ops.length; i += POR_GRAVACAO) await enviar(ops.slice(i, i + POR_GRAVACAO));
    const desfazer = volta && ops.length <= POR_GRAVACAO ? () => enviar(volta) : null;
    if (aviso && !quieto) toast.success(aviso, desfazer ? { action: { label: 'Desfazer', onClick: () => { desfazer().then(() => toast('Desfeito'), (e: Error) => toast.error(e.message)); } } } : undefined);
    return desfazer;
  }, [cache, todos]);
}

/** Marca como pago no `dia` (sem dizer, hoje), ou volta para pendente. Numa transferência, as duas pontas mudam juntas. */
export function useAlternarPago() {
  const gravar = useGravar(), s = useServidor(), { porId } = useContas();
  return useCallback(async (l: Lancamento, dia?: string) => {
    const efetivado_em = l.efetivado_em ? null : (dia ?? hoje());
    const linhas = l.grupo_id && l.grupo_tipo !== 'divisao' ? await s.ligados('grupo_id', l.grupo_id) : [l];
    const quando = efetivado_em && efetivado_em !== hoje() ? ` em ${diaCurto(efetivado_em)}` : '';
    const texto = !efetivado_em ? 'Voltou para pendente' : (l.tipo === 'receita' ? 'Marcado como recebido' : l.tipo === 'transferencia' ? 'Transferência feita' : 'Marcado como pago') + quando;
    try {
      await gravar(linhas.map((x) => atualizar('lancamentos', { ...x, efetivado_em, ...datasCalculadas({ ...x, efetivado_em }, porId.get(x.conta_id)?.tipo === 'cartao') })), texto);
    } catch (e) { toast.error((e as Error).message); }
  }, [gravar, s, porId]);
}

/**
 * Transforma as contas fixas em lançamentos até o mês que a pessoa está vendo, com um mês de folga.
 * Vale para todo espaço em que ela pode mexer, marcado ou não: uma transferência fixa entre dois espaços não espera os dois estarem à vista.
 */
export function useGerarFixas() {
  const { mes, podeMexer } = useSessao(), { tudo: todas, isPending } = useContas(), series = useLista('series'), ctx = useContexto(), gravar = useGravar(), ocupado = useRef(false);
  useEffect(() => {
    if (isPending || series.isPending || series.isFetching || ocupado.current || !onlineManager.isOnline()) return;
    const agora = hoje().slice(0, 7), limite = somarMeses(agora, 24), alvo = [somarMeses([mes, agora].sort()[1]!, 1), limite].sort()[0]!;
    const ops: Operacao[] = [];
    for (const serie of series.tudo) {
      if (serie.tipo !== 'fixa' || !serie.ativa || (serie.gerada_ate ?? '') >= alvo || !podeMexer(serie.espaco_id)) continue;
      // Sem a conta aqui (está sendo movida de espaço), espera. Marcar como gerada faria o mês sumir.
      if ([serie.conta_id, serie.conta_destino_id].some((id) => id && !todas.some((c) => c.id === id && podeMexer(c.espaco_id)))) continue;
      const novas = gerarFixas(serie, todas, alvo, ctx);
      if (ops.length + novas.length + 1 > POR_GRAVACAO) break; // o resto vai na próxima volta
      ops.push(...novas.map((l) => criar('lancamentos', l)), atualizar('series', { ...serie, gerada_ate: alvo }));
    }
    if (!ops.length) return;
    ocupado.current = true;
    // Se outro aparelho gerou ao mesmo tempo, o banco recusa a repetição e a lista recarrega certa.
    gravar(ops).catch(() => {}).finally(() => { ocupado.current = false; });
  }, [mes, todas, isPending, series.tudo, series.isPending, series.isFetching, ctx, gravar, podeMexer]);
}

/** Compras fixas do cartão que ainda não foram geradas, só para mostrar quanto as próximas faturas devem dar. */
export function useFixasDoCartao(ate: string): Lancamento[] {
  const { todas } = useContas(), { lista } = useLista('series'), ctx = useContexto();
  return useMemo(() => lista.filter((s) => todas.some((c) => c.id === s.conta_id && c.tipo === 'cartao')).flatMap((s) => gerarFixas(s, todas, ate, ctx)), [lista, todas, ctx, ate]);
}

export const nomeDaConta = (c: Conta | undefined) => c?.nome ?? 'Conta particular';
