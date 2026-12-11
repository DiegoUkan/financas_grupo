import { fimDoMes, hoje, inicioDoMes } from './mes.ts';
import type { Conta, Lancamento, Somas } from './tipos.ts';

/**
 * A partir de quando o que está pendente entra no previsto: do começo do mês aberto, como no Minhas Finanças.
 * Em mês que ainda vai chegar, junta também o que falta do mês atual. Atrasado de mês anterior não entra, só aparece no aviso.
 */
export const pendenteDesde = (mes: string, hojeIso = hoje()) => inicioDoMes([mes, hojeIso.slice(0, 7)].sort()[0]!);

/** Mesma conta que o banco faz com SUM. O modo de demonstração e os testes usam esta versão. */
export function somar(lancamentos: Lancamento[], mes: string, hojeIso = hoje()): Somas {
  const s: Somas = { antes: {}, ate: {}, pendente: {}, vencido: {}, total: {} };
  const de = inicioDoMes(mes), ate = fimDoMes(mes), desde = pendenteDesde(mes, hojeIso);
  for (const l of lancamentos) {
    const por = (k: keyof Somas) => { s[k][l.conta_id] = (s[k][l.conta_id] ?? 0) + l.valor; };
    if (l.efetivado_em && l.efetivado_em < de) por('antes');
    if (l.efetivado_em && l.efetivado_em <= ate) por('ate');
    if (!l.efetivado_em && l.vence_em >= desde && l.vence_em <= ate) por('pendente');
    if (l.caixa_em <= ate) por('vencido');
    if (l.lancado_em <= hojeIso) por('total'); // conta fixa que ainda vai acontecer não ocupa o limite
  }
  return s;
}

export type Saldo = { inicial: number; atual: number; previsto: number };

/** Faturas que vencem até o fim do mês e ainda não foram pagas: zero ou negativo. */
export const faturasAbertas = (cartao: Conta, s: Somas) => Math.min(0, cartao.saldo_inicial + (s.vencido[cartao.id] ?? 0));
/** Quanto do limite está em uso, contando parcelas futuras. Sempre positivo ou zero. */
export const limiteUsado = (cartao: Conta, s: Somas) => Math.max(0, -(cartao.saldo_inicial + (s.total[cartao.id] ?? 0)));

/** O previsto já desconta as faturas dos cartões que são pagos por esta conta. */
export function saldoDaConta(c: Conta, s: Somas, contas: Conta[] = []): Saldo {
  const atual = c.saldo_inicial + (s.ate[c.id] ?? 0);
  const faturas = contas.filter((x) => x.tipo === 'cartao' && x.conta_pagamento_id === c.id).reduce((t, x) => t + faturasAbertas(x, s), 0);
  return { inicial: c.saldo_inicial + (s.antes[c.id] ?? 0), atual, previsto: atual + (s.pendente[c.id] ?? 0) + faturas };
}

/** De onde veio o saldo do mês: cada tipo de movimento, separando o que já aconteceu do que falta. */
export type Detalhes = Record<'receitas' | 'creditadas' | 'debitadas' | 'despesas' | 'faturas' | 'ajustes', { feito: number; falta: number }>;
export function detalhesDaConta(c: Conta, doMes: Lancamento[]): Detalhes {
  const r: Detalhes = { receitas: { feito: 0, falta: 0 }, creditadas: { feito: 0, falta: 0 }, debitadas: { feito: 0, falta: 0 }, despesas: { feito: 0, falta: 0 }, faturas: { feito: 0, falta: 0 }, ajustes: { feito: 0, falta: 0 } };
  for (const l of doMes) if (l.conta_id === c.id) r[l.tipo === 'receita' ? 'receitas' : l.tipo === 'despesa' ? 'despesas' : l.tipo === 'ajuste' ? 'ajustes' : l.tipo === 'pagamento_fatura' ? 'faturas' : l.valor > 0 ? 'creditadas' : 'debitadas'][l.efetivado_em ? 'feito' : 'falta'] += l.valor;
  return r;
}

/** O cartão não entra no saldo atual, só no previsto: a dívida vira saída quando a fatura é paga. */
export function saldoGeral(contas: Conta[], s: Somas): Saldo {
  const t: Saldo = { inicial: 0, atual: 0, previsto: 0 };
  for (const c of contas) {
    if (!c.no_total) continue;
    if (c.tipo === 'cartao') { t.previsto += faturasAbertas(c, s); continue; }
    const x = saldoDaConta(c, s);
    t.inicial += x.inicial; t.atual += x.atual; t.previsto += x.previsto;
  }
  return t;
}
