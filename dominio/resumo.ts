// Números que viram gráfico: ranking, recorrência, totais, orçamentos.
import { diaNoMes } from './mes.ts';
import type { Categoria, Lancamento, Orcamento } from './tipos.ts';
import { tipoDe } from './visao.ts';

export type Lado = 'despesa' | 'receita';
/** Positivo no sentido do lado. Estorno de despesa abate a despesa. Transferência de fora da visão, com categoria, conta como receita ou despesa. */
export const noLado = (l: Lancamento, lado: Lado) => (tipoDe(l) !== lado ? 0 : lado === 'despesa' ? -l.valor : l.valor);
export const totalDo = (ls: Lancamento[], lado: Lado) => ls.reduce((t, l) => t + noLado(l, lado), 0);

export const SEM_CATEGORIA = 'sem-categoria';
export type Fatia = { id: string; nome: string; cor: string; icone: string | null; total: number; parte: number };

/** Soma por categoria principal, ou pelas filhas de uma delas quando `dentroDe` é informado. */
export function ranking(ls: Lancamento[], categorias: Categoria[], lado: Lado, dentroDe?: string): Fatia[] {
  const por = new Map(categorias.map((c) => [c.id, c])), somas = new Map<string, number>();
  for (const l of ls) {
    const v = noLado(l, lado);
    if (!v) continue;
    const c = l.categoria_id ? por.get(l.categoria_id) : undefined, mae = c?.pai_id ?? c?.id;
    if (dentroDe && (mae ?? SEM_CATEGORIA) !== dentroDe) continue;
    const id = (dentroDe ? c?.id : mae) ?? SEM_CATEGORIA;
    somas.set(id, (somas.get(id) ?? 0) + v);
  }
  const lista = [...somas].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), total = lista.reduce((t, [, v]) => t + v, 0);
  return lista.map(([id, v]) => {
    const c = por.get(id), mae = c?.pai_id ? por.get(c.pai_id) : undefined;
    return { id, nome: c?.nome ?? 'Sem categoria', cor: c?.cor ?? mae?.cor ?? '#8a94a6', icone: c?.icone ?? mae?.icone ?? null, total: v, parte: v / total };
  });
}

export type Recorrencia = 'fixa' | 'parcelada' | 'variavel';
export const recorrenciaDe = (l: Lancamento): Recorrencia => (l.parcelas ? 'parcelada' : l.serie_id ? 'fixa' : 'variavel');
export function porRecorrencia(ls: Lancamento[], lado: Lado): Record<Recorrencia, number> {
  const r = { fixa: 0, parcelada: 0, variavel: 0 };
  for (const l of ls) r[recorrenciaDe(l)] += noLado(l, lado);
  return r;
}

/** Variação contra o mês anterior, em fração. Vazio quando não há com o que comparar. */
export const variacao = (agora: number, antes: number) => (antes === 0 ? null : (agora - antes) / Math.abs(antes));

/** Total por dia do mês, do dia 1 ao último. */
export function porDia(ls: Lancamento[], lado: Lado, mes: string): number[] {
  const dias = Array<number>(Number(diaNoMes(mes, 31).slice(8))).fill(0);
  for (const l of ls) if (l.mes_caixa === mes) dias[Number(l.caixa_em.slice(8)) - 1]! += noLado(l, lado);
  return dias;
}

/** De onde o orçamento soma: o espaço dele, ou os espaços escolhidos no conjunto. */
export const espacosDoOrcamento = (o: Pick<Orcamento, 'espaco_id' | 'espacos'>) => (o.espacos.length ? o.espacos : [o.espaco_id]);
export const orcamentosDoMes = (os: Orcamento[], mes: string) => os.filter((o) => o.mes_inicio <= mes && (!o.mes_fim || o.mes_fim >= mes));

/** Orçamento de uma categoria vale também para as subcategorias. O conjunto só soma os espaços dele. */
/** `porEspaco`: o que já foi pago, separado pelo espaço de onde saiu (é o que mostra a parte de cada pessoa). */
export function gastoDoOrcamento(o: Orcamento, ls: Lancamento[], categorias: Categoria[], mes: string): { pago: number; previsto: number; porEspaco: Map<string, number> } {
  const alvo = new Set(o.categoria_ids), pai = new Map(categorias.map((c) => [c.id, c.pai_id])), de = espacosDoOrcamento(o);
  let pago = 0, previsto = 0;
  const porEspaco = new Map<string, number>();
  for (const l of ls) {
    if ((o.base === 'compra' ? l.mes_compra : l.mes_caixa) !== mes || !de.includes(l.espaco_id)) continue;
    if (alvo.size && !(l.categoria_id && (alvo.has(l.categoria_id) || alvo.has(pai.get(l.categoria_id) ?? '')))) continue;
    const v = noLado(l, 'despesa');
    previsto += v;
    if (l.efetivado_em) { pago += v; porEspaco.set(l.espaco_id, (porEspaco.get(l.espaco_id) ?? 0) + v); }
  }
  return { pago, previsto, porEspaco };
}
