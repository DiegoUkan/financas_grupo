// O que dá para fazer com uma fatura além de pagar: acertar o valor, parcelar, passar compras para a seguinte e trocar a regra das datas.
import { datasDaFatura, type DatasFatura } from './cartao.ts';
import { datasCalculadas, dividir, ErroDePreenchimento, montarPagamentoFatura, novoLancamento, reais, type Contexto } from './lancamento.ts';
import { nomeDoMes, somarDias, somarMeses } from './mes.ts';
import type { Conta, Fatura, Lancamento, Serie } from './tipos.ts';

/** Um dia dentro do período da fatura: hoje, se ela ainda está aberta, ou o último antes de fechar. */
const diaNaFatura = (f: DatasFatura, hoje: string) => (hoje < f.fecha_em ? hoje : somarDias(f.fecha_em, -1));

/** Uma linha com a diferença, para a fatura do app ficar igual à do banco. */
export function montarReajuste(cartao: Conta, f: DatasFatura, atual: number, certo: number, ctx: Contexto, hoje: string, categoria_id: string | null = null): Lancamento {
  const dia = diaNaFatura(f, hoje);
  return novoLancamento(cartao, ctx, { tipo: 'despesa', descricao: 'Ajuste da fatura', valor: atual - certo, categoria_id, lancado_em: dia, vence_em: f.vence_em, efetivado_em: dia });
}

export type Parcelamento = { entrada: number; dia: string; vezes: number; /** Com juros, as parcelas somam mais do que falta pagar. */ parcela: number; primeira: 'proxima' | 'atual' };
/** Divide sem perder centavo quando a parcela é a sugerida; se a pessoa digitou a do banco, todas são iguais. */
export const valoresDasParcelas = (resto: number, p: Pick<Parcelamento, 'vezes' | 'parcela'>) => { const certas = dividir(resto, p.vezes); return p.parcela === certas[0] ? certas : Array<number>(p.vezes).fill(p.parcela); };

/** A entrada é paga agora, o resto sai desta fatura e volta em parcelas nas próximas. */
export function montarParcelamento(cartao: Conta, conta: Conta, f: DatasFatura, falta: number, p: Parcelamento, ctx: Contexto, hoje: string, categoria_id: string | null = null): { serie: Serie; lancamentos: Lancamento[] } {
  const resto = falta - p.entrada, valores = valoresDasParcelas(resto, p), soma = valores.reduce((t, v) => t + v, 0);
  if (p.entrada < 0 || resto <= 0) throw new ErroDePreenchimento('A entrada precisa ser menor que o total da fatura.');
  if (p.vezes < 1 || p.vezes > 48) throw new ErroDePreenchimento('Use de 1 a 48 parcelas.');
  if (soma < resto) throw new ErroDePreenchimento(`As parcelas somam ${reais(soma)}, menos que os ${reais(resto)} que faltam.`);
  const dia = diaNaFatura(f, hoje), nome = `Fatura de ${nomeDoMes(f.mes, false).toLowerCase()} parcelada`, mes = p.primeira === 'atual' ? f.mes : somarMeses(f.mes, 1);
  const base = { tipo: 'despesa' as const, descricao: nome, categoria_id, lancado_em: dia, efetivado_em: dia, parcelas: p.vezes };
  const serie: Serie = { id: ctx.novoId(), espaco_id: cartao.espaco_id, dono_id: cartao.compartilhado ? ctx.pessoaId : cartao.dono_id, compartilhado: cartao.compartilhado, tipo: 'parcelada', frequencia: 'mensal', lancamento_tipo: 'despesa', descricao: nome, valor: -valores[0]!, conta_id: cartao.id, conta_destino_id: null, categoria_id, inicia_em: dia, termina_em: null, parcela_inicial: 1, parcelas: p.vezes, gerada_ate: null, ativa: true };
  return {
    serie,
    lancamentos: [
      ...(p.entrada > 0 ? montarPagamentoFatura({ valor: p.entrada, dia: p.dia, fatura: f }, cartao, conta, ctx) : []),
      novoLancamento(cartao, ctx, { ...base, valor: resto, vence_em: f.vence_em, serie_id: serie.id }),
      ...valores.map((v, i) => novoLancamento(cartao, ctx, { ...base, valor: -v, vence_em: datasDaFatura(cartao, somarMeses(mes, i), ctx.faturas).vence_em, serie_id: serie.id, parcela: i + 1 })),
    ],
  };
}

/** Passa compras para a fatura do mês seguinte (ou a anterior, com -1). */
export const mudarDeFatura = (ls: Lancamento[], cartao: Conta, faturas: Fatura[], meses = 1): Lancamento[] =>
  ls.map((l) => { const vence_em = datasDaFatura(cartao, somarMeses(l.mes_caixa, meses), faturas).vence_em; return { ...l, vence_em, ...datasCalculadas({ ...l, vence_em }, true) }; });

/** Trocar o dia do fechamento ou do vencimento vale daqui para a frente: o que já fechou guarda as datas que tinha. */
export function mudarRegra(antes: Conta, depois: Conta, ls: Lancamento[], confirmadas: Fatura[], hoje: string, novoId: () => string): { faturas: Fatura[]; lancamentos: Lancamento[] } {
  const r: { faturas: Fatura[]; lancamentos: Lancamento[] } = { faturas: [], lancamentos: [] }, { espaco_id, dono_id, compartilhado } = depois, certas = new Set(confirmadas.filter((f) => f.conta_id === antes.id).map((f) => f.mes));
  for (const mes of [...new Set(ls.filter((l) => l.conta_id === antes.id).map((l) => l.mes_caixa))].sort()) {
    if (certas.has(mes)) continue;
    const a = datasDaFatura(antes, mes), d = datasDaFatura(depois, mes);
    if (a.vence_em === d.vence_em && a.fecha_em === d.fecha_em) continue;
    if (a.fecha_em <= hoje) { r.faturas.push({ id: novoId(), espaco_id, dono_id, compartilhado, conta_id: antes.id, mes, fecha_em: a.fecha_em, vence_em: a.vence_em }); continue; }
    r.lancamentos.push(...ls.filter((l) => l.conta_id === antes.id && l.mes_caixa === mes && l.vence_em !== d.vence_em).map((l) => ({ ...l, vence_em: d.vence_em, caixa_em: d.vence_em })));
  }
  return r;
}
