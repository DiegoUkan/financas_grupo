// Leva uma conta ou um cartão para outro espaço, com o histórico, as fixas, as parcelas e as categorias que usa.
import type { Categoria, Conta, Fatura, Lancamento, Meta, Operacao, Serie } from './tipos.ts';

const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export type Origem = { contas: Conta[]; categorias: Categoria[]; series: Serie[]; faturas: Fatura[]; metas: Meta[]; /** Tudo que está na conta. */ lancamentos: Lancamento[] };
export type Mudanca = {
  /** Na ordem em que devem ser gravadas. A conta vai por último: se parar no meio, mover de novo continua de onde parou. */
  ops: Operacao[];
  lancamentos: number; repeticoes: number; categorias: Categoria[];
  /** Transferências e pagamentos de fatura com contas que ficam: cada conta guarda o seu lado. */
  transferencias: number;
  /** Cartões que ficam e eram pagos por esta conta, e metas que guardavam dinheiro nela. */
  cartoes: Conta[]; metas: Meta[];
  impedimento: string | null;
};

export function moverConta(conta: Conta, destino: { id: string; contas: Conta[]; categorias: Categoria[] }, de: Origem, novoId: () => string, noTotal = true): Mudanca {
  const espaco_id = destino.id, porId = new Map(de.categorias.map((c) => [c.id, c])), novas: Categoria[] = [], par = new Map<string, string>();
  /** A mesma categoria no outro espaço, pelo nome. Se não existir, é criada com a cor e o ícone de cá. */
  const levar = (id: string | null): string | null => {
    const c = id ? porId.get(id) : undefined;
    if (!c) return null;
    const pronta = par.get(c.id);
    if (pronta) return pronta;
    const pai_id = c.pai_id ? levar(c.pai_id) : null, igual = [...destino.categorias, ...novas].find((x) => x.tipo === c.tipo && x.pai_id === pai_id && plano(x.nome) === plano(c.nome));
    const la = igual ?? { ...c, id: novoId(), espaco_id, pai_id, arquivada: false };
    if (!igual) novas.push(la);
    par.set(c.id, la.id);
    return la.id;
  };
  const ls = de.lancamentos.filter((l) => l.conta_id === conta.id && l.espaco_id !== espaco_id), series = de.series.filter((s) => s.conta_id === conta.id), faturas = de.faturas.filter((f) => f.conta_id === conta.id);
  const cartoes = de.contas.filter((c) => c.conta_pagamento_id === conta.id), metas = de.metas.filter((m) => m.conta_id === conta.id);
  const lancamentos = ls.map((l) => ({ ...l, espaco_id, categoria_id: levar(l.categoria_id) })), seriesLa = series.map((s) => ({ ...s, espaco_id, categoria_id: levar(s.categoria_id) }));
  const nova: Conta = { ...conta, espaco_id, no_total: noTotal, ordem: destino.contas.length, conta_pagamento_id: destino.contas.some((c) => c.id === conta.conta_pagamento_id) ? conta.conta_pagamento_id : null };
  // Uma transferência que se repete precisa das duas contas no mesmo espaço para continuar sendo criada.
  const presa = de.series.find((s) => s.ativa && s.lancamento_tipo === 'transferencia' && (s.conta_id === conta.id || s.conta_destino_id === conta.id)), outra = presa && de.contas.find((c) => c.id === (presa.conta_id === conta.id ? presa.conta_destino_id : presa.conta_id));
  const gravar = (acao: 'criar' | 'atualizar', tabela: Operacao['tabela'], linhas: object[]) => linhas.map((linha) => ({ acao, tabela, linha }) as unknown as Operacao);
  return {
    ops: [
      ...gravar('criar', 'categorias', novas), ...gravar('atualizar', 'lancamentos', lancamentos), ...gravar('atualizar', 'faturas', faturas.map((f) => ({ ...f, espaco_id }))),
      ...gravar('atualizar', 'metas', metas.map((m) => ({ ...m, conta_id: null }))), ...gravar('atualizar', 'series', seriesLa), ...gravar('atualizar', 'contas', [...cartoes.map((c) => ({ ...c, conta_pagamento_id: null })), nova]),
    ],
    lancamentos: ls.length, repeticoes: series.filter((s) => s.ativa).length, categorias: novas, transferencias: ls.filter((l) => l.grupo_id && l.grupo_tipo !== 'divisao').length, cartoes, metas,
    impedimento: presa ? `A transferência fixa "${presa.descricao}" ${outra ? `com ${outra.nome} ` : ''}precisa das duas contas no mesmo espaço. Encerre essa repetição antes de mover.` : null,
  };
}
