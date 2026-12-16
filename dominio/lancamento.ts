// Regras puras de dinheiro, data e lançamento. O app, a IA e a importação usam as mesmas.
import { datasDaFatura, faturaDaCompra, type DatasFatura } from './cartao.ts';
import { diaNoMes, somarMeses } from './mes.ts';
import type { Conta, Fatura, Lancamento, Visibilidade } from './tipos.ts';

/** '1.234,56', '1234.56', 'R$ 10' ou '-5,5' viram centavos, sem passar por decimal binário. */
export function centavos(texto: string): number {
  const t = texto.replace(/R\$|\s/g, '');
  const m = /^([+-]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(t) ?? /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) throw new Error(`Valor inválido: "${texto}"`);
  const total = Number(m[2]!.replace(/\./g, '')) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(total)) throw new Error(`Valor grande demais: "${texto}"`);
  return m[1] === '-' && total !== 0 ? -total : total;
}

export const reais = (valor: number) => ((valor || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** 'DD/MM/AAAA' (com ou sem hora) vira 'AAAA-MM-DD'. Recusa datas que não existem. */
export function dataIso(texto: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+\d{1,2}:\d{2})?$/.exec(texto.trim());
  const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  const d = new Date(`${iso}T00:00:00Z`);
  if (!m || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error(`Data inválida: "${texto}"`);
  return iso;
}

/** Campos calculados: quem grava um lançamento sempre passa por aqui. */
export function datasCalculadas(l: { lancado_em: string; vence_em: string; efetivado_em?: string | null }, cartao = false) {
  // No cartão, a compra pesa no mês da fatura mesmo depois de paga.
  const caixa_em = cartao ? l.vence_em : (l.efetivado_em ?? l.vence_em);
  return { caixa_em, mes_caixa: caixa_em.slice(0, 7), mes_compra: l.lancado_em.slice(0, 7) };
}

export type Rascunho = {
  tipo: 'receita' | 'despesa';
  descricao: string;
  valor: number; // centavos, como digitado: sempre positivo
  categoria_id: string | null;
  lancado_em: string;
  vence_em: string; // no cartão é ignorado: quem manda é a fatura
  efetivado_em: string | null;
  observacoes?: string | null;
  etiquetas?: string[];
  /** Devolução de uma despesa: entra positiva e abate o total. */ estorno?: boolean;
  /** Só no cartão: a fatura escolhida à mão. Vazio: a data da compra decide. */ fatura_mes?: string | null;
  /**
   * IOF e juros em centavos, somados ao valor digitado: o lançamento guarda o total e, à parte, quanto é cada um.
   * Sem eles, `valor` já é o total e um lançamento que existe mantém os que tinha.
   */
  iof?: number; juros?: number;
};

/** IOF e juros que já estão dentro do valor. */
export const acrescimos = (l: Pick<Lancamento, 'iof' | 'juros'>) => (l.iof ?? 0) + (l.juros ?? 0);
/** Valor e acréscimos de um lançamento que existe, no formato do rascunho: o valor sem eles, e eles à parte. */
export const partesDoValor = (l: Lancamento): Pick<Rascunho, 'valor' | 'iof' | 'juros'> =>
  (l.iof == null && l.juros == null ? { valor: Math.abs(l.valor) } : { valor: Math.abs(l.valor) - acrescimos(l), iof: l.iof ?? 0, juros: l.juros ?? 0 });
export type Contexto = { pessoaId: string; novoId: () => string; faturas?: Fatura[]; origem?: Lancamento['origem'] };

export class ErroDePreenchimento extends Error {}
const exigir = (ok: unknown, texto: string) => { if (!ok) throw new ErroDePreenchimento(texto); };

/** O lançamento fica no espaço da conta, e quem o vê é quem participa do espaço. */
const visibilidade = (c: Conta, pessoaId: string): Visibilidade => ({ espaco_id: c.espaco_id, compartilhado: true, dono_id: pessoaId });

export function novoLancamento(c: Conta, ctx: Contexto, x: Partial<Lancamento> & Pick<Lancamento, 'tipo' | 'descricao' | 'valor' | 'lancado_em' | 'vence_em' | 'efetivado_em'>): Lancamento {
  exigir(x.descricao.trim(), 'Informe uma descrição.');
  exigir(Number.isSafeInteger(x.valor) && x.valor !== 0, 'Informe um valor maior que zero.');
  return {
    id: ctx.novoId(), ...visibilidade(c, ctx.pessoaId), criado_por: ctx.pessoaId, conta_id: c.id, categoria_id: null,
    grupo_id: null, grupo_tipo: null, serie_id: null, parcela: null, parcelas: null,
    origem: ctx.origem ?? 'manual', origem_chave: null, importacao_id: null, ...x,
    descricao: x.descricao.trim().slice(0, 200), observacoes: x.observacoes?.trim() || null, etiquetas: x.etiquetas ?? [],
    ...datasCalculadas(x, c.tipo === 'cartao'),
  };
}

const faturaDe = (c: Conta, r: Pick<Rascunho, 'lancado_em' | 'fatura_mes'>, faturas?: Fatura[]) => (r.fatura_mes ? datasDaFatura(c, r.fatura_mes, faturas) : faturaDaCompra(c, r.lancado_em, faturas));
/** Datas de uma compra: no cartão, a fatura decide o vencimento e a compra já nasce efetivada. */
export function datasDaCompra(c: Conta, r: Pick<Rascunho, 'lancado_em' | 'vence_em' | 'efetivado_em' | 'fatura_mes'>, faturas?: Fatura[]) {
  if (c.tipo !== 'cartao') return { lancado_em: r.lancado_em, vence_em: r.vence_em, efetivado_em: r.efetivado_em };
  return { lancado_em: r.lancado_em, vence_em: faturaDe(c, r, faturas).vence_em, efetivado_em: r.lancado_em };
}

/** Transforma o que a pessoa preencheu no lançamento completo, com sinal, datas e visibilidade certos. */
export function montarLancamento(r: Rascunho, c: Conta, ctx: Contexto, anterior?: Lancamento): Lancamento {
  exigir(Number.isSafeInteger(r.valor) && r.valor > 0, 'Informe um valor maior que zero.');
  exigir([r.iof, r.juros].every((x) => x === undefined || (Number.isSafeInteger(x) && x >= 0)), 'IOF e juros não podem ser negativos.');
  // Editar sem mexer no dia da compra mantém a fatura em que ela já está (a parcela 3 não volta para a fatura 1).
  const mesmaFatura = anterior && !r.fatura_mes && c.tipo === 'cartao' && anterior.conta_id === c.id && anterior.lancado_em === r.lancado_em;
  const datas = mesmaFatura ? { lancado_em: r.lancado_em, vence_em: anterior.vence_em, efetivado_em: r.lancado_em } : datasDaCompra(c, r, ctx.faturas);
  const { lancado_em: _l, vence_em: _v, efetivado_em: _e, fatura_mes: _f, estorno, valor, iof, juros, ...resto } = r, total = valor + (iof ?? 0) + (juros ?? 0);
  const novo = novoLancamento(c, ctx, { ...resto, ...datas, valor: r.tipo === 'despesa' && !estorno ? -total : total, ...(iof === undefined ? {} : { iof }), ...(juros === undefined ? {} : { juros }) });
  if (!anterior) return novo;
  return { ...anterior, ...novo, ...pegar(anterior, 'id', 'criado_por', 'grupo_id', 'grupo_tipo', 'serie_id', 'parcela', 'parcelas', 'origem', 'origem_chave', 'importacao_id'), dono_id: anterior.dono_id };
}
const pegar = <T, K extends keyof T>(x: T, ...ks: K[]) => Object.fromEntries(ks.map((k) => [k, x[k]])) as Pick<T, K>;

/** Divide sem perder centavo: a sobra vai para as primeiras partes. */
export function dividir(total: number, partes: number): number[] {
  const base = Math.floor(total / partes), sobra = total - base * partes;
  return Array.from({ length: partes }, (_, i) => base + (i < sobra ? 1 : 0));
}

export const MAX_PARCELAS = 98; // a série e as parcelas cabem em uma gravação só (limite de 100 do Appwrite)

/**
 * `valores` tem uma posição por parcela a criar; `primeira` permite começar no meio (ex.: parcela 4 de 10).
 * `extras`: IOF e juros de cada parcela, somados ao valor dela.
 */
export function montarParcelas(r: Rascunho, valores: number[], primeira: number, c: Conta, ctx: Contexto, serieId: string, extras?: { iof: number[]; juros: number[] }): Lancamento[] {
  const parcelas = primeira + valores.length - 1;
  exigir(valores.length >= 1 && valores.length <= MAX_PARCELAS, `Use de 1 a ${MAX_PARCELAS} parcelas.`);
  const cartao = c.tipo === 'cartao', fatura = cartao ? faturaDe(c, r, ctx.faturas) : null;
  return valores.map((base, i) => {
    exigir(base > 0, 'O valor é pequeno demais para essa quantidade de parcelas.');
    const iof = extras?.iof[i] ?? 0, juros = extras?.juros[i] ?? 0, valor = base + iof + juros;
    const vence_em = fatura ? datasDaFatura(c, somarMeses(fatura.mes, i), ctx.faturas).vence_em : diaNoMes(somarMeses(r.vence_em.slice(0, 7), i), Number(r.vence_em.slice(8)));
    return novoLancamento(c, ctx, {
      tipo: r.tipo, descricao: r.descricao, valor: r.tipo === 'despesa' ? -valor : valor, categoria_id: r.categoria_id, observacoes: r.observacoes ?? null, etiquetas: r.etiquetas ?? [],
      lancado_em: r.lancado_em, vence_em, efetivado_em: cartao ? r.lancado_em : i === 0 ? r.efetivado_em : null,
      serie_id: serieId, parcela: primeira + i, parcelas, ...(extras ? { iof, juros } : {}),
    });
  });
}

/**
 * Entre espaços diferentes, cada lado pode ter uma categoria (a CNPJ paga "Pró-labore", o pessoal recebe "Salário").
 * Ela só conta como despesa ou receita quando o outro lado está fora da visão; com os dois lados à vista, é só dinheiro mudando de bolso.
 */
export type RascunhoTransferencia = { descricao: string; valor: number; lancado_em: string; vence_em: string; efetivado_em: string | null; observacoes?: string | null; categoria_saida?: string | null; categoria_entrada?: string | null };

/** Duas linhas ligadas: sai de uma conta e entra na outra. */
export function montarTransferencia(r: RascunhoTransferencia, de: Conta, para: Conta, ctx: Contexto, extra: Partial<Lancamento> = {}): [Lancamento, Lancamento] {
  exigir(de.id !== para.id, 'Escolha duas contas diferentes.');
  exigir(de.tipo !== 'cartao' && para.tipo !== 'cartao', 'Para pagar o cartão, use "Pagar fatura".');
  exigir(Number.isSafeInteger(r.valor) && r.valor > 0, 'Informe um valor maior que zero.');
  const grupo = { tipo: 'transferencia' as const, grupo_id: extra.grupo_id ?? ctx.novoId(), grupo_tipo: 'transferencia' as const };
  const base = { ...extra, lancado_em: r.lancado_em, vence_em: r.vence_em, efetivado_em: r.efetivado_em, descricao: r.descricao.trim() || 'Transferência', observacoes: r.observacoes ?? null, ...grupo };
  // No mesmo espaço os dois lados sempre aparecem juntos: categoria ali não teria efeito.
  const entre = de.espaco_id !== para.espaco_id;
  return [novoLancamento(de, ctx, { ...base, valor: -r.valor, categoria_id: entre ? (r.categoria_saida ?? null) : null }), novoLancamento(para, ctx, { ...base, valor: r.valor, categoria_id: entre ? (r.categoria_entrada ?? null) : null })];
}

/** Sai da conta no dia do pagamento e abate a fatura do mês certo, mesmo paga antes ou depois. */
export function montarPagamentoFatura(r: { valor: number; dia: string; fatura: DatasFatura }, cartao: Conta, conta: Conta, ctx: Contexto): [Lancamento, Lancamento] {
  exigir(conta.tipo !== 'cartao', 'Escolha uma conta para pagar a fatura.');
  exigir(Number.isSafeInteger(r.valor) && r.valor > 0, 'Informe um valor maior que zero.');
  const base = { tipo: 'pagamento_fatura' as const, grupo_id: ctx.novoId(), grupo_tipo: 'pagamento_fatura' as const, descricao: `Fatura ${cartao.nome}`, lancado_em: r.dia, efetivado_em: r.dia };
  return [novoLancamento(conta, ctx, { ...base, vence_em: r.dia, valor: -r.valor }), novoLancamento(cartao, ctx, { ...base, vence_em: r.fatura.vence_em, valor: r.valor })];
}
