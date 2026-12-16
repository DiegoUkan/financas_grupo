import { diaUtil } from './feriados.ts';
import { diaNoMes, somarDias, somarMeses } from './mes.ts';
import type { Conta, Fatura, Lancamento } from './tipos.ts';

export type DatasFatura = { mes: string; fecha_em: string; vence_em: string };

/** O mês da fatura é o do vencimento. Uma data confirmada pela pessoa vale mais que a regra do cartão. */
export function datasDaFatura(c: Conta, mes: string, confirmadas: Fatura[] = []): DatasFatura {
  const certa = confirmadas.find((f) => f.conta_id === c.id && f.mes === mes);
  if (certa) return { mes, fecha_em: certa.fecha_em, vence_em: certa.vence_em };
  // O fechamento conta do dia combinado, e não do dia útil para onde o vencimento passou.
  const dia = diaNoMes(mes, c.dia_vencimento ?? 10), util = c.vencimento_util ? diaUtil(dia) : dia, vence_em = util.startsWith(mes) ? util : dia, valor = c.fechamento_valor ?? 7;
  if (c.fechamento_regra !== 'dia_fixo') return { mes, fecha_em: somarDias(dia, -valor), vence_em };
  const noMes = diaNoMes(mes, valor);
  return { mes, fecha_em: noMes < dia ? noMes : diaNoMes(somarMeses(mes, -1), valor), vence_em };
}

/** Compra feita no dia do fechamento já cai na fatura seguinte. */
export function faturaDaCompra(c: Conta, dia: string, confirmadas: Fatura[] = []): DatasFatura {
  let f = datasDaFatura(c, somarMeses(dia.slice(0, 7), -1), confirmadas);
  while (dia >= f.fecha_em) f = datasDaFatura(c, somarMeses(f.mes, 1), confirmadas);
  return f;
}

export type SituacaoFatura = 'aberta' | 'fechada' | 'atrasada' | 'paga' | 'vazia';
export type ResumoFatura = DatasFatura & { total: number; pago: number; falta: number; situacao: SituacaoFatura };

export function resumoDaFatura(c: Conta, mes: string, lancamentos: Lancamento[], hojeIso: string, confirmadas: Fatura[] = []): ResumoFatura {
  const datas = datasDaFatura(c, mes, confirmadas);
  let total = 0, pago = 0, compras = 0;
  for (const l of lancamentos) {
    if (l.conta_id !== c.id || l.mes_caixa !== mes) continue;
    if (l.tipo === 'pagamento_fatura') pago += l.valor; else { total -= l.valor; if (l.valor < 0) compras++; }
  }
  const falta = total - pago;
  const situacao = !compras && pago <= 0 ? 'vazia' : falta <= 0 ? 'paga' : hojeIso > datas.vence_em ? 'atrasada' : hojeIso >= datas.fecha_em ? 'fechada' : 'aberta';
  return { ...datas, total, pago, falta, situacao };
}

/** A fatura do mês já não pede nada: foi paga, ou fechou sem compras. */
export const faturaEncerrada = (f: ResumoFatura, hojeIso: string) => f.situacao === 'paga' || (f.situacao === 'vazia' && hojeIso >= f.fecha_em);

/**
 * A fatura que interessa agora. No mês de hoje, depois que a do mês foi paga (ou fechou vazia), passa a valer a do mês
 * seguinte: quem paga no começo do mês não fica olhando uma fatura que já acabou. `anterior` é a que ficou para trás.
 * Em outro mês, ou sem as compras do mês seguinte, é sempre a do mês.
 */
export function faturaDaVez(c: Conta, mes: string, doMes: Lancamento[], doSeguinte: Lancamento[] | undefined, hojeIso: string, confirmadas: Fatura[] = []): ResumoFatura & { anterior?: ResumoFatura } {
  const atual = resumoDaFatura(c, mes, doMes, hojeIso, confirmadas);
  if (mes !== hojeIso.slice(0, 7) || !doSeguinte || !faturaEncerrada(atual, hojeIso)) return atual;
  return { ...resumoDaFatura(c, somarMeses(mes, 1), doSeguinte, hojeIso, confirmadas), anterior: atual };
}
