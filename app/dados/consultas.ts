import { keepPreviousData, onlineManager, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { datasCalculadas, type Contexto } from '../../dominio/lancamento.ts';
import { fimDoMes, hoje, inicioDoMes, somarMeses } from '../../dominio/mes.ts';
import { gerarFixas } from '../../dominio/series.ts';
import type { Categoria, Conta, Lancamento, Linhas, Operacao } from '../../dominio/tipos.ts';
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
export function useLista<T extends TabelaPequena>(tabela: T) {
  const s = useServidor(), { espaco } = useSessao();
  const q = useQuery({ queryKey: ['e', espaco.id, tabela], queryFn: () => s.listar(tabela, espaco.id) });
  const lista = useMemo(() => [...(q.data ?? (VAZIO as Linhas[T][]))].sort(ordenar[tabela] as never), [q.data, tabela]);
  return { ...q, lista };
}
/** Contas e cartões, já separados, e busca por id. */
export function useContas() {
  const q = useLista('contas');
  return useMemo(() => {
    const ativas = q.lista.filter((c) => !c.arquivada);
    return { todas: q.lista, contas: ativas.filter((c) => c.tipo !== 'cartao'), cartoes: ativas.filter((c) => c.tipo === 'cartao'), porId: new Map(q.lista.map((c) => [c.id, c])), isPending: q.isPending, error: q.error, refetch: q.refetch };
  }, [q.lista, q.isPending, q.error, q.refetch]);
}
export function useCategorias() {
  const q = useLista('categorias');
  return useMemo(() => {
    const porId = new Map(q.lista.map((c) => [c.id, c]));
    /** A filha sem cor ou ícone próprio usa os da mãe. */
    const visual = (id: string | null) => {
      const c = id ? porId.get(id) : undefined, mae = c?.pai_id ? porId.get(c.pai_id) : undefined;
      return { nome: c?.nome ?? 'Sem categoria', mae: mae?.nome ?? null, cor: c?.cor ?? mae?.cor ?? '#8a94a6', icone: c?.icone ?? mae?.icone ?? null };
    };
    const opcoes = (tipo: Categoria['tipo']) => q.lista.filter((c) => c.tipo === tipo && !c.pai_id && !c.arquivada).flatMap((mae) => [
      { id: mae.id, nome: mae.nome, cor: mae.cor, icone: mae.icone },
      ...q.lista.filter((f) => f.pai_id === mae.id && !f.arquivada).map((f) => ({ id: f.id, nome: f.nome, cor: f.cor ?? mae.cor, icone: f.icone ?? mae.icone, filha: true, busca: mae.nome })),
    ]);
    return { categorias: q.lista, porId, visual, opcoes, isPending: q.isPending, error: q.error };
  }, [q.lista, q.isPending, q.error]);
}

export function usePeriodo(de: string, ate: string, por: 'caixa_em' | 'lancado_em' = 'caixa_em', ativo = true) {
  const s = useServidor(), { espaco } = useSessao();
  return useQuery({ queryKey: ['l', espaco.id, 'periodo', de, ate, por], queryFn: () => s.lancamentos(espaco.id, { de, ate, por }), enabled: ativo });
}
export function useDoMes(mes?: string) {
  const { mes: atual } = useSessao(), m = mes ?? atual;
  return usePeriodo(inicioDoMes(m), fimDoMes(m));
}
export function usePendentes(ate?: string) {
  const s = useServidor(), { espaco, mes } = useSessao(), fim = ate ?? fimDoMes(mes);
  return useQuery({ queryKey: ['l', espaco.id, 'pendentes', fim], queryFn: () => s.pendentes(espaco.id, fim) });
}
export function useSomas(mes?: string) {
  const s = useServidor(), { espaco, mes: atual } = useSessao(), m = mes ?? atual;
  return useQuery({ queryKey: ['l', espaco.id, 'somas', m], queryFn: () => s.somas(espaco.id, m) });
}
export function useBusca(termo: string) {
  const s = useServidor(), { espaco } = useSessao(), t = termo.trim();
  return useQuery({ queryKey: ['l', espaco.id, 'busca', t], queryFn: () => s.buscar(espaco.id, t), enabled: t.length >= 2, placeholderData: keepPreviousData });
}

export function useContexto(): Contexto {
  const { pessoa } = useSessao(), { lista } = useLista('faturas');
  return useMemo(() => ({ pessoaId: pessoa.id, novoId, faturas: lista }), [pessoa.id, lista]);
}

type Gravacao = { espacoId: string; ops: Operacao[] };
const CHAVE_GRAVAR = ['gravar'];
const doEspaco = (cache: QueryClient, e: string) => cache.getQueryCache().findAll({ predicate: (q) => (q.queryKey[0] === 'e' || q.queryKey[0] === 'l') && q.queryKey[1] === e });

/** Fica registrado no app, não na tela: um lançamento feito sem internet é enviado mesmo depois de fechar e abrir. */
export function prepararGravacao(cache: QueryClient, s: Servidor) {
  const conferir = (_: unknown, __: unknown, { espacoId }: Gravacao) => {
    if (cache.isMutating({ mutationKey: CHAVE_GRAVAR }) > 1) return;
    return cache.invalidateQueries({ predicate: (q) => (q.queryKey[0] === 'e' || q.queryKey[0] === 'l') && q.queryKey[1] === espacoId });
  };
  cache.setMutationDefaults(CHAVE_GRAVAR, {
    mutationFn: ({ ops }: Gravacao) => s.gravar(ops),
    scope: { id: 'gravar' }, // uma de cada vez, na ordem em que foram feitas
    retry: (n, e) => n < 3 && !(e instanceof ErroAmigavel),
    onMutate: async ({ espacoId, ops }: Gravacao) => {
      await cache.cancelQueries({ predicate: (q) => q.queryKey[1] === espacoId });
      const antigos = new Map<string, Lancamento>(), ids = new Set(ops.map((o) => (o.acao === 'excluir' ? o.id : o.linha.id)));
      for (const q of doEspaco(cache, espacoId)) if (q.queryKey[0] === 'l' && Array.isArray(q.state.data)) for (const l of q.state.data as Lancamento[]) if (ids.has(l.id)) antigos.set(l.id, l);
      for (const q of doEspaco(cache, espacoId)) cache.setQueryData(q.queryKey, aplicar(q.queryKey as Chave, q.state.data, ops, antigos));
    },
    onSettled: conferir as never,
  });
}

/** `aviso` mostra a confirmação com Desfazer. Devolve a função de desfazer, quando dá. Lança erro com texto para a pessoa quando não grava. */
export function useGravar() {
  const { espaco } = useSessao(), cache = useQueryClient();
  return useCallback(async (ops: Operacao[], aviso?: string, quieto = false): Promise<(() => Promise<void>) | null> => {
    const enviar = (x: Operacao[]) => cache.getMutationCache().build<void, Error, Gravacao, unknown>(cache, { mutationKey: CHAVE_GRAVAR }).execute({ espacoId: espaco.id, ops: x });
    const semInternet = !onlineManager.isOnline();
    if (semInternet && ops.some((o) => o.acao !== 'criar')) throw new ErroAmigavel('Sem internet só dá para criar lançamentos. Para editar ou excluir, conecte e tente de novo.');
    const achar = (tabela: string, id: string) => {
      for (const q of doEspaco(cache, espaco.id)) {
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
  }, [cache, espaco.id]);
}

/** Marca como pago hoje, ou volta para pendente. Numa transferência, as duas pontas mudam juntas. */
export function useAlternarPago() {
  const gravar = useGravar(), s = useServidor(), { porId } = useContas();
  return useCallback(async (l: Lancamento) => {
    const efetivado_em = l.efetivado_em ? null : hoje();
    const linhas = l.grupo_id && l.grupo_tipo !== 'divisao' ? await s.ligados('grupo_id', l.grupo_id) : [l];
    const texto = !efetivado_em ? 'Voltou para pendente' : l.tipo === 'receita' ? 'Marcado como recebido' : l.tipo === 'transferencia' ? 'Transferência feita' : 'Marcado como pago';
    try {
      await gravar(linhas.map((x) => atualizar('lancamentos', { ...x, efetivado_em, ...datasCalculadas({ ...x, efetivado_em }, porId.get(x.conta_id)?.tipo === 'cartao') })), texto);
    } catch (e) { toast.error((e as Error).message); }
  }, [gravar, s, porId]);
}

/** Transforma as contas fixas em lançamentos até o mês que a pessoa está vendo, com um mês de folga. */
export function useGerarFixas() {
  const { mes } = useSessao(), { todas, isPending } = useContas(), series = useLista('series'), ctx = useContexto(), gravar = useGravar(), ocupado = useRef(false);
  useEffect(() => {
    if (isPending || series.isPending || series.isFetching || ocupado.current || !onlineManager.isOnline()) return;
    const agora = hoje().slice(0, 7), limite = somarMeses(agora, 24), alvo = [somarMeses([mes, agora].sort()[1]!, 1), limite].sort()[0]!;
    const ops: Operacao[] = [];
    for (const serie of series.lista) {
      if (serie.tipo !== 'fixa' || !serie.ativa || (serie.gerada_ate ?? '') >= alvo) continue;
      // Sem a conta aqui (está sendo movida de espaço), espera. Marcar como gerada faria o mês sumir.
      if ([serie.conta_id, serie.conta_destino_id].some((id) => id && !todas.some((c) => c.id === id))) continue;
      const novas = gerarFixas(serie, todas, alvo, ctx);
      if (ops.length + novas.length + 1 > POR_GRAVACAO) break; // o resto vai na próxima volta
      ops.push(...novas.map((l) => criar('lancamentos', l)), atualizar('series', { ...serie, gerada_ate: alvo }));
    }
    if (!ops.length) return;
    ocupado.current = true;
    // Se outro aparelho gerou ao mesmo tempo, o banco recusa a repetição e a lista recarrega certa.
    gravar(ops).catch(() => {}).finally(() => { ocupado.current = false; });
  }, [mes, todas, isPending, series.lista, series.isPending, series.isFetching, ctx, gravar]);
}

/** Compras fixas do cartão que ainda não foram geradas, só para mostrar quanto as próximas faturas devem dar. */
export function useFixasDoCartao(ate: string): Lancamento[] {
  const { todas } = useContas(), { lista } = useLista('series'), ctx = useContexto();
  return useMemo(() => lista.filter((s) => todas.some((c) => c.id === s.conta_id && c.tipo === 'cartao')).flatMap((s) => gerarFixas(s, todas, ate, ctx)), [lista, todas, ctx, ate]);
}

export const nomeDaConta = (c: Conta | undefined) => c?.nome ?? 'Conta particular';
