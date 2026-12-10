// Avisos dos bancos: o que chegou, o que o app entendeu e para onde vai.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { impressao } from '../../dominio/impressao.ts';
import { montarLancamento } from '../../dominio/lancamento.ts';
import { diasEntre, somarDias, hoje } from '../../dominio/mes.ts';
import { chaveDaOrigem, contaDoAviso, entender, type Aviso, type Entendido } from '../../dominio/notificacao.ts';
import type { Conta, Lancamento } from '../../dominio/tipos.ts';
import { aparelho, nomeDoApp } from './aparelho.ts';
import { useContas, useContexto, useGravar, usePeriodo } from './consultas.ts';
import { useSessao } from './contexto.tsx';
import { criar } from './servidor.ts';

export type Pronto = { aviso: Aviso; e: Entendido; dia: string; conta: Conta | null; categoria_id: string | null; descricao: string; parecido: boolean };
const lerLembradas = (): Record<string, string> => JSON.parse(localStorage.getItem('avisos-contas') ?? '{}') as Record<string, string>;
const dia = (q: number) => { const d = new Date(q); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const lancaSozinho = () => localStorage.getItem('avisos-sozinho') === 'sim';
export function mudarLancaSozinho(v: boolean) { localStorage.setItem('avisos-sozinho', v ? 'sim' : 'nao'); dispatchEvent(new Event('avisos-sozinho')); }

export function useAparelho() {
  return useQuery({ queryKey: ['aparelho'], queryFn: () => aparelho!.estado(), enabled: !!aparelho, networkMode: 'always', staleTime: 0, refetchOnWindowFocus: 'always' });
}

export function useAvisos() {
  const cache = useQueryClient(), { pessoa } = useSessao(), { todas, isPending } = useContas(), ctx = useContexto(), gravar = useGravar();
  const q = useQuery({ queryKey: ['avisos'], queryFn: async () => (await aparelho!.pendentes()).avisos, enabled: !!aparelho, networkMode: 'always', staleTime: 0, refetchOnWindowFocus: 'always' });
  // Os últimos meses servem para achar repetidos e para sugerir a categoria.
  const recentes = usePeriodo(somarDias(hoje(), -75), somarDias(hoje(), 45), 'lancado_em', !!q.data?.length), ls = recentes.data;
  useEffect(() => { if (!aparelho) return; const h = aparelho.addListener('novo', () => { void cache.invalidateQueries({ queryKey: ['avisos'] }); }); return () => { void h.then((x) => x.remove()); }; }, [cache]);

  const { prontos, outros } = useMemo(() => {
    const prontos: Pronto[] = [], outros: Aviso[] = [], lembradas = lerLembradas();
    for (const aviso of [...(q.data ?? [])].sort((a, b) => b.quando - a.quando)) {
      const e = entender(aviso);
      if (!e) { outros.push(aviso); continue; }
      const conta = contaDoAviso({ nomeApp: nomeDoApp(aviso) }, e, todas, lembradas), d = dia(aviso.quando), igual = (ls ?? []).filter((l) => l.tipo === e.tipo && l.descricao.toLowerCase() === e.descricao.toLowerCase()).sort((a, b) => b.lancado_em.localeCompare(a.lancado_em))[0];
      const parecido = (ls ?? []).some((l) => Math.abs(l.valor) === e.valor && l.tipo === e.tipo && Math.abs(diasEntre(l.lancado_em, d)) <= 1 && (!conta || l.conta_id === conta.id));
      prontos.push({ aviso, e, dia: d, conta, categoria_id: igual?.categoria_id ?? null, descricao: igual?.descricao ?? e.descricao, parecido });
    }
    return { prontos, outros };
  }, [q.data, todas, ls]);

  const remover = useCallback(async (ids: string[]) => {
    await aparelho!.remover({ ids });
    cache.setQueryData<Aviso[]>(['avisos'], (a) => a?.filter((x) => !ids.includes(x.id)));
  }, [cache]);
  /** O código sai do aviso: se o mesmo for enviado duas vezes, o servidor guarda um só. */
  const idDe = useCallback((a: Aviso) => impressao(`aviso|${pessoa.id}|${a.id}`), [pessoa.id]);
  const montar = useCallback((p: Pronto, conta: Conta): Lancamento => {
    const id = idDe(p.aviso);
    return { ...montarLancamento({ tipo: p.e.tipo, descricao: p.descricao, valor: p.e.valor, categoria_id: p.categoria_id, lancado_em: p.dia, vence_em: p.dia, efetivado_em: p.dia, observacoes: null, etiquetas: [] }, conta, { ...ctx, origem: 'notificacao' }), id, origem_chave: id };
  }, [ctx, idDe]);
  const lancar = useCallback(async (p: Pronto, conta: Conta, aviso = 'Lançado') => {
    localStorage.setItem('avisos-contas', JSON.stringify({ ...lerLembradas(), [chaveDaOrigem({ nomeApp: nomeDoApp(p.aviso) }, p.e)]: conta.id }));
    await gravar([criar('lancamentos', montar(p, conta))], aviso);
    await remover([p.aviso.id]);
  }, [gravar, montar, remover]);
  return { prontos, outros, carregando: q.isPending || isPending || (!!q.data?.length && recentes.isPending && recentes.fetchStatus !== 'paused'), remover, lancar, montar, idDe, total: prontos.length };
}

/** Com "lançar sozinho" ligado, o que o app reconhece sem dúvida entra assim que ele abre. */
export function useLancarAvisos() {
  const [sozinho, setSozinho] = useState(lancaSozinho);
  useEffect(() => { const f = () => setSozinho(lancaSozinho()); addEventListener('avisos-sozinho', f); return () => removeEventListener('avisos-sozinho', f); }, []);
  const { prontos, carregando, lancar } = useAvisos(), ocupado = useRef(false), falhou = useRef(new Set<string>());
  useEffect(() => {
    if (!aparelho || carregando || ocupado.current || !sozinho) return;
    const certos = prontos.filter((p) => p.conta && !p.parecido && !falhou.current.has(p.aviso.id));
    if (!certos.length) return;
    ocupado.current = true;
    void (async () => {
      for (const p of certos) try { await lancar(p, p.conta!, `${p.descricao} lançado`); } catch { falhou.current.add(p.aviso.id); }
      ocupado.current = false;
    })();
  }, [prontos, carregando, lancar, sozinho]);
}
