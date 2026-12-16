// Contas fixas: a série guarda o modelo e cada mês vira lançamentos de verdade, que podem ser pagos e editados.
import { datasDaCompra, montarLancamento, montarTransferencia, novoLancamento, partesDoValor, type Contexto } from './lancamento.ts';
import { diaNoMes, fimDoMes, somarDias, somarMeses } from './mes.ts';
import type { Conta, Frequencia, Lancamento, Serie } from './tipos.ts';

const PASSO: Record<Frequencia, { dias?: number; meses?: number }> = {
  semanal: { dias: 7 }, quinzenal: { dias: 14 }, mensal: { meses: 1 }, bimestral: { meses: 2 }, trimestral: { meses: 3 }, semestral: { meses: 6 }, anual: { meses: 12 },
};

/** Ocorrências depois do mês `depoisDe` (vazio: desde o começo) até o fim do mês `ate`. */
export function ocorrencias(s: Pick<Serie, 'inicia_em' | 'termina_em' | 'frequencia'>, depoisDe: string | null, ate: string): string[] {
  const { dias, meses } = PASSO[s.frequencia], limite = [fimDoMes(ate), s.termina_em ?? '9999'].sort()[0]!, saida: string[] = [];
  for (let i = 0; i < 2000; i++) {
    const dia = dias ? somarDias(s.inicia_em, dias * i) : diaNoMes(somarMeses(s.inicia_em.slice(0, 7), meses! * i), Number(s.inicia_em.slice(8)));
    if (dia > limite) break;
    if (!depoisDe || dia.slice(0, 7) > depoisDe) saida.push(dia);
  }
  return saida;
}

/** O id sai da série e do dia: dois aparelhos gerando juntos não criam em dobro. */
const idFixo = (s: Serie, dia: string, parte = '') => `${s.id.slice(0, 24)}${dia.replaceAll('-', '')}${parte}`;

export function gerarFixas(s: Serie, contas: Conta[], ate: string, ctx: Contexto): Lancamento[] {
  const conta = contas.find((c) => c.id === s.conta_id), destino = contas.find((c) => c.id === s.conta_destino_id);
  if (s.tipo !== 'fixa' || !s.ativa || !conta) return [];
  return ocorrencias(s, s.gerada_ate, ate).flatMap((dia): Lancamento[] => {
    const base = { descricao: s.descricao, lancado_em: dia, vence_em: dia, efetivado_em: null };
    const extra = { serie_id: s.id, origem: 'recorrencia' as const };
    if (s.lancamento_tipo === 'transferencia') {
      if (!destino) return [];
      const [a, b] = montarTransferencia({ ...base, valor: Math.abs(s.valor), categoria_saida: s.categoria_id, categoria_entrada: s.categoria_destino_id ?? null }, conta, destino, ctx, { ...extra, grupo_id: idFixo(s, dia) });
      return [{ ...a, id: idFixo(s, dia, 'a') }, { ...b, id: idFixo(s, dia, 'b') }];
    }
    const l = novoLancamento(conta, ctx, { ...base, ...datasDaCompra(conta, base, ctx.faturas), ...extra, tipo: s.lancamento_tipo, categoria_id: s.categoria_id, valor: s.lancamento_tipo === 'despesa' ? -Math.abs(s.valor) : Math.abs(s.valor) });
    return [{ ...l, id: idFixo(s, dia) }];
  });
}

/** O que muda junto em "este e os próximos": só o que ainda não foi pago. No cartão, toda parcela futura conta. */
export const proximosDaSerie = (atual: Lancamento, linhas: Lancamento[], cartao: boolean) =>
  linhas.filter((l) => l.id !== atual.id && l.vence_em > atual.vence_em && (cartao || !l.efetivado_em));

/** Leva para os próximos a descrição, o valor, a categoria, a conta e, nas mensais, o dia do vencimento. */
export function editarProximos(novo: Lancamento, proximos: Lancamento[], s: Serie | undefined, conta: Conta, ctx: Contexto): { linhas: Lancamento[]; serie: Serie | null } {
  const dia = Number(novo.vence_em.slice(8)), porMes = !s || !['semanal', 'quinzenal'].includes(s.frequencia), cartao = conta.tipo === 'cartao';
  const linhas = proximos.map((l) => {
    const data = porMes && !cartao ? diaNoMes(l.vence_em.slice(0, 7), dia) : l.vence_em;
    const { valor, tipo } = novo, lancado_em = s?.tipo === 'fixa' && !cartao ? data : l.lancado_em;
    const r = { tipo: tipo as 'despesa' | 'receita', descricao: novo.descricao, ...partesDoValor(novo), categoria_id: novo.categoria_id, observacoes: l.observacoes, etiquetas: l.etiquetas, lancado_em, vence_em: data, efetivado_em: null, estorno: tipo === 'despesa' && valor > 0 };
    return montarLancamento(r, conta, ctx, l);
  });
  const serie = s ? { ...s, descricao: novo.descricao, valor: novo.valor, categoria_id: novo.categoria_id, conta_id: conta.id, compartilhado: novo.compartilhado, dono_id: novo.dono_id, ...(s.tipo === 'fixa' && !cartao ? { inicia_em: novo.vence_em } : {}) } : null;
  return { linhas, serie };
}
