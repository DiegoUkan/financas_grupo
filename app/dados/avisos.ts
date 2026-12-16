// Avisos dos bancos: o que chegou, o que o app entendeu e para onde vai.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { impressao } from '../../dominio/impressao.ts';
import { montarLancamento } from '../../dominio/lancamento.ts';
import { somarDias, hoje } from '../../dominio/mes.ts';
import { chaveDaOrigem, preparar, semDuvida, type Aviso, type Pronto } from '../../dominio/notificacao.ts';
import type { Conta, Lancamento } from '../../dominio/tipos.ts';
import { aparelho, nativo, nomeDoApp } from './aparelho.ts';
import { useContas, useContexto, useGravar, usePeriodo } from './consultas.ts';
import { useServidor, useSessao } from './contexto.tsx';
import { criar } from './servidor.ts';

export type { Pronto };
const lerLembradas = (): Record<string, string> => JSON.parse(localStorage.getItem('avisos-contas') ?? '{}') as Record<string, string>;
export const lancaSozinho = () => localStorage.getItem('avisos-sozinho') === 'sim';
export function mudarLancaSozinho(v: boolean) { localStorage.setItem('avisos-sozinho', v ? 'sim' : 'nao'); dispatchEvent(new Event('avisos-sozinho')); }
/** Nome do token que o celular usa para lançar sozinho. Aparece em Ajustes, onde dá para cancelar. */
export const TOKEN_DO_CELULAR = 'Celular: avisos do banco';

export function useAparelho() {
  return useQuery({ queryKey: ['aparelho'], queryFn: () => aparelho!.estado(), enabled: !!aparelho, networkMode: 'always', staleTime: 0, refetchOnWindowFocus: 'always' });
}

export function useAvisos() {
  const cache = useQueryClient(), { pessoa } = useSessao(), { todas, isPending } = useContas(), ctx = useContexto(), gravar = useGravar();
  const q = useQuery({ queryKey: ['avisos'], queryFn: async () => (await aparelho!.pendentes()).avisos, enabled: !!aparelho, networkMode: 'always', staleTime: 0, refetchOnWindowFocus: 'always' });
  // Os últimos meses servem para achar repetidos e para sugerir a categoria.
  const recentes = usePeriodo(somarDias(hoje(), -75), somarDias(hoje(), 45), 'lancado_em', !!q.data?.length), ls = recentes.data;
  useEffect(() => {
    if (!aparelho) return;
    const h = aparelho.addListener('novo', () => { void cache.invalidateQueries({ queryKey: ['avisos'] }); void cache.invalidateQueries({ queryKey: ['l'] }); void cache.invalidateQueries({ queryKey: ['aparelho'] }); });
    return () => { void h.then((x) => x.remove()); };
  }, [cache]);

  const { prontos, outros } = useMemo(() => {
    const prontos: Pronto[] = [], outros: Aviso[] = [], lembradas = lerLembradas();
    for (const aviso of [...(q.data ?? [])].sort((a, b) => b.quando - a.quando)) {
      const p = preparar(aviso, todas, ls ?? [], lembradas);
      if (p) prontos.push(p); else outros.push(aviso);
    }
    return { prontos, outros };
  }, [q.data, todas, ls]);

  const remover = useCallback(async (ids: string[]) => {
    await aparelho!.remover({ ids });
    cache.setQueryData<Aviso[]>(['avisos'], (a) => a?.filter((x) => !ids.includes(x.id)));
  }, [cache]);
  /** O código sai do aviso: se o mesmo for enviado duas vezes (pela tela e pelo celular), o servidor guarda um só. */
  const idDe = useCallback((a: Aviso) => impressao(`aviso|${pessoa.id}|${a.id}`), [pessoa.id]);
  const montar = useCallback((p: Pronto, conta: Conta): Lancamento => {
    const id = idDe(p.aviso);
    return { ...montarLancamento({ tipo: p.e.tipo, descricao: p.descricao, valor: p.e.valor, categoria_id: p.categoria_id, lancado_em: p.dia, vence_em: p.dia, efetivado_em: p.dia, observacoes: null, etiquetas: [] }, conta, { ...ctx, origem: 'notificacao' }), id, origem_chave: id };
  }, [ctx, idDe]);
  const lancar = useCallback(async (p: Pronto, conta: Conta, aviso = 'Lançado') => {
    const lembradas = { ...lerLembradas(), [chaveDaOrigem({ nomeApp: nomeDoApp(p.aviso) }, p.e)]: conta.id };
    localStorage.setItem('avisos-contas', JSON.stringify(lembradas));
    // O celular também lembra: o próximo aviso igual já entra sozinho, mesmo com o app fechado.
    void aparelho?.ajustar({ sozinho: lancaSozinho(), lembradas }).catch(() => {});
    await gravar([criar('lancamentos', montar(p, conta))], aviso);
    await remover([p.aviso.id]);
  }, [gravar, montar, remover]);
  return { prontos, outros, carregando: q.isPending || isPending || (!!q.data?.length && recentes.isPending && recentes.fetchStatus !== 'paused'), remover, lancar, montar, idDe, total: prontos.length };
}

/**
 * Com "lançar sozinho" ligado, o celular manda cada aviso ao servidor assim que ele chega, mesmo com o app fechado,
 * e mostra um aviso do que entrou. Para isso, o app cria uma vez um token que só pode lançar.
 * Se o celular ainda não tem o token (sem internet ao ligar, por exemplo), a tela lança como antes, ao abrir.
 */
export function useLancarAvisos() {
  const [sozinho, setSozinho] = useState(lancaSozinho), s = useServidor(), { familia } = useSessao(), estado = useAparelho(), e = estado.data;
  useEffect(() => { const f = () => setSozinho(lancaSozinho()); addEventListener('avisos-sozinho', f); return () => removeEventListener('avisos-sozinho', f); }, []);

  // O celular precisa saber o que a tela decidiu, porque é ele que trabalha com o app fechado.
  const temEstado = !!e;
  useEffect(() => { if (aparelho && temEstado) void aparelho.ajustar({ sozinho, lembradas: lerLembradas() }).catch(() => {}); }, [sozinho, temEstado]);

  const ligando = useRef(false);
  useEffect(() => {
    if (!aparelho || !nativo || s.demonstracao || !sozinho || !e?.permitido || e.ligado || ligando.current) return;
    const { VITE_APPWRITE_ENDPOINT: endpoint, VITE_APPWRITE_PROJETO: projeto } = import.meta.env;
    if (!endpoint || !projeto) return;
    ligando.current = true;
    void s.tokens.criar(familia, TOKEN_DO_CELULAR, 'lancar')
      .then(({ token }) => aparelho!.ligar({ endpoint, projeto, token }))
      .then(() => estado.refetch(), () => {})
      .finally(() => { ligando.current = false; });
  }, [s, familia, sozinho, e?.permitido, e?.ligado, estado]);

  // Ligado: o celular manda o que tiver ficado para trás. Se o servidor não responder, a tela lança como antes;
  // o código de cada lançamento sai do aviso, então nada entra duas vezes.
  const [celularFalhou, setCelularFalhou] = useState(false), ligado = !!(e?.ligado && sozinho) && !celularFalhou;
  useEffect(() => { if (e?.ligado && sozinho) void aparelho!.enviar().then((r) => setCelularFalhou(!r.ok), () => setCelularFalhou(true)); }, [e?.ligado, sozinho]);

  const { prontos, carregando, lancar } = useAvisos(), ocupado = useRef(false), falhou = useRef(new Set<string>());
  useEffect(() => {
    if (!aparelho || !e || ligado || carregando || ocupado.current || !sozinho) return;
    const certos = prontos.filter((p) => semDuvida(p) && !falhou.current.has(p.aviso.id));
    if (!certos.length) return;
    ocupado.current = true;
    void (async () => {
      for (const p of certos) try { await lancar(p, p.conta!, `${p.descricao} lançado`); } catch { falhou.current.add(p.aviso.id); }
      ocupado.current = false;
    })();
  }, [prontos, carregando, lancar, sozinho, ligado, e]);
}
