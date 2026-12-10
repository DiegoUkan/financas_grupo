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
    por('total');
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
