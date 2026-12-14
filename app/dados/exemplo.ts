// Dados inventados para a demonstração. Usa as mesmas regras do app, então serve também de teste.
import { datasDaFatura, resumoDaFatura } from '../../dominio/cartao.ts';
import { CATEGORIAS_SUGERIDAS } from '../../dominio/categorias-sugeridas.ts';
import { montarLancamento, montarPagamentoFatura, montarParcelas, montarTransferencia, type Contexto, type Rascunho } from '../../dominio/lancamento.ts';
import { diaNoMes, hoje as agora, somarDias, somarMeses } from '../../dominio/mes.ts';
import { gerarFixas } from '../../dominio/series.ts';
import type { Categoria, Conta, Lancamento, Linhas, Mapa, Pessoa, Serie, Tabela } from '../../dominio/tipos.ts';
import type { Membro } from './servidor.ts';

export const PESSOA: Pessoa = { id: 'ana', nome: 'Ana Souza', email: 'ana@exemplo.test', visao: [] };
/** A Ana tem Casa e Empresa; o Bruno divide o espaço dele com ela só para ver. As categorias são da família. */
export const MAPA: Mapa = {
  familia: 'fam',
  espacos: [
    { id: 'casa', nome: 'Casa', familia: 'fam', dono: 'ana', nivel: 'dono' },
    { id: 'empresa', nome: 'Empresa', familia: 'fam', dono: 'ana', nivel: 'dono' },
    { id: 'bruno', nome: 'Pessoal', familia: 'fam', dono: 'bruno', nivel: 'ver' },
  ],
  gente: [{ id: 'ana', nome: 'Ana Souza', cor: '#1e88e5' }, { id: 'bruno', nome: 'Bruno Souza', cor: '#e91e63' }],
};
const ana = { nome: 'Ana Souza', email: 'ana@exemplo.test' }, bruno = { nome: 'Bruno Souza', email: 'bruno@exemplo.test' };
export const MEMBROS: Record<string, Membro[]> = {
  casa: [{ id: 'ana', membro: 'm1', ...ana, nivel: 'dono' }, { id: 'bruno', membro: 'm2', ...bruno, nivel: 'mexer' }],
  empresa: [{ id: 'ana', membro: 'm3', ...ana, nivel: 'dono' }],
  bruno: [{ id: 'bruno', membro: 'm4', ...bruno, nivel: 'dono' }, { id: 'ana', membro: 'm5', ...ana, nivel: 'ver' }],
};

export function exemplo(hoje = agora()): { [T in Tabela]: Linhas[T][] } {
  let n = 0, semente = 7;
  const sorte = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  const entre = (a: number, b: number) => Math.round((a + sorte() * (b - a)) * 100);
  const novoId = () => `ex${String(++n).padStart(5, '0')}`;
  const ctx: Contexto = { pessoaId: PESSOA.id, novoId }, doBruno: Contexto = { pessoaId: 'bruno', novoId }, espaco_id = 'casa', mes = hoje.slice(0, 7);
  const dono = { espaco_id, dono_id: PESSOA.id, compartilhado: true }, familia = { ...dono, espaco_id: 'fam' };

  const categorias: Categoria[] = CATEGORIAS_SUGERIDAS.flatMap(({ filhas, ...c }) => {
    const id = novoId(), base = { espaco_id: 'fam', tipo: c.tipo, arquivada: false, espacos: [], conferir: false };
    return [{ ...base, ...c, id, pai_id: null }, ...filhas.map(([nome, icone]) => ({ ...base, id: novoId(), nome, icone, cor: null, pai_id: id }))];
  });
  // Só da empresa, e uma que veio do espaço do Bruno sem par: aparece para conferir em Categorias.
  const so = (nome: string, tipo: Categoria['tipo'], cor: string, icone: string, espacos: string[], conferir = false) => categorias.push({ id: novoId(), espaco_id: 'fam', nome, tipo, pai_id: null, cor, icone, arquivada: false, espacos, conferir });
  so('Pró-labore', 'despesa', '#5e35b1', 'badge', ['empresa']); so('Clientes', 'receita', '#00897b', 'storefront', ['empresa']); so('Uber', 'despesa', '#37474f', 'local_taxi', ['bruno'], true);
  const cat = (nome: string, tipo = 'despesa') => categorias.find((c) => c.nome === nome && c.tipo === tipo)!.id;

  const conta = (id: string, nome: string, tipo: Conta['tipo'], cor: string, saldo: number, m: Partial<Conta> = {}): Conta => ({
    ...dono, id, nome, tipo, cor, saldo_inicial: saldo, no_total: true, arquivada: false, icone: null, ordem: 0, principal: false,
    limite: null, dia_vencimento: null, fechamento_regra: null, fechamento_valor: null, conta_pagamento_id: null, final_cartao: null, bandeira: null, vencimento_util: false, ...m,
  });
  const nubank = conta('nubank', 'Nubank', 'corrente', '#8a05be', 238000, { principal: true }), itau = conta('itau', 'Itaú', 'corrente', '#ec7000', 96000, { ordem: 1 });
  const dinheiro = conta('dinheiro', 'Carteira', 'dinheiro', '#43a047', 12000, { ordem: 2 });
  const reserva = conta('reserva', 'Reserva', 'poupanca', '#1e88e5', 620000, { ordem: 3, no_total: false });
  const cNu = conta('cartao-nu', 'Nubank', 'cartao', '#8a05be', 0, { limite: 800000, dia_vencimento: 10, fechamento_regra: 'dias_antes', fechamento_valor: 7, conta_pagamento_id: 'nubank', final_cartao: '4821', bandeira: 'mastercard', vencimento_util: true });
  const cItau = conta('cartao-itau', 'Itaú Platinum', 'cartao', '#ec7000', 0, { ordem: 1, limite: 600000, dia_vencimento: 17, fechamento_regra: 'dia_fixo', fechamento_valor: 9, conta_pagamento_id: 'itau', final_cartao: '1097', bandeira: 'visa' });
  const pj = conta('pj', 'Conta PJ', 'corrente', '#ec7000', 1450000, { espaco_id: 'empresa', principal: true });
  const inter = conta('inter', 'Inter', 'corrente', '#ff7a00', 183000, { espaco_id: 'bruno', dono_id: 'bruno', principal: true });
  const cInter = conta('cartao-inter', 'Inter', 'cartao', '#ff7a00', 0, { espaco_id: 'bruno', dono_id: 'bruno', ordem: 1, limite: 500000, dia_vencimento: 15, fechamento_regra: 'dias_antes', fechamento_valor: 7, conta_pagamento_id: 'inter', bandeira: 'mastercard' });
  const contas = [nubank, itau, dinheiro, reserva, cNu, cItau, pj, inter, cInter];

  const lancamentos: Lancamento[] = [], series: Serie[] = [], primeiro = somarMeses(mes, -6);
  const gasto = (c: Conta, descricao: string, categoria: string, valor: number, dia: string, m: Partial<Rascunho> = {}) => {
    if (dia <= hoje) lancamentos.push(montarLancamento({ tipo: 'despesa', descricao, valor, categoria_id: cat(categoria), lancado_em: dia, vence_em: dia, efetivado_em: dia, ...m }, c, ctx));
  };
  const serie = (m: Partial<Serie> & Pick<Serie, 'descricao' | 'valor' | 'conta_id' | 'inicia_em'>): Serie => {
    const s: Serie = { ...dono, id: novoId(), tipo: 'fixa', frequencia: 'mensal', lancamento_tipo: 'despesa', conta_destino_id: null, categoria_id: null, termina_em: null, parcela_inicial: 1, parcelas: null, gerada_ate: null, ativa: true, ...m };
    series.push(s);
    return s;
  };

  const fixas: [string, string, number, number, Conta][] = [
    ['Financiamento da casa', 'Aluguel ou financiamento', 184000, 8, itau], ['Condomínio', 'Condomínio', 39000, 10, itau], ['Internet', 'Internet', 11990, 12, nubank],
    ['Energia', 'Energia', 23740, 18, nubank], ['Água', 'Água', 8760, 20, nubank], ['Escola', 'Educação', 78000, 5, itau], ['Plano de saúde', 'Plano de saúde', 52000, 15, itau],
    ['Streaming', 'Assinaturas', 5590, 6, cNu], ['Celular', 'Celular', 6490, 22, cNu], ['Dízimo', 'Dízimo', 92000, 7, nubank],
  ];
  for (const [descricao, categoria, valor, dia, c] of fixas) serie({ descricao, valor: -valor, conta_id: c.id, categoria_id: cat(categoria), inicia_em: diaNoMes(primeiro, dia) });
  serie({ descricao: 'Salário Ana', valor: 420000, conta_id: 'nubank', lancamento_tipo: 'receita', categoria_id: cat('Salário', 'receita'), inicia_em: diaNoMes(primeiro, 5) });
  // O pró-labore sai da empresa e entra em casa: com os dois espaços marcados, não é receita nem despesa.
  serie({ espaco_id: 'empresa', descricao: 'Pró-labore', valor: 600000, conta_id: 'pj', conta_destino_id: 'itau', lancamento_tipo: 'transferencia', categoria_id: cat('Pró-labore'), categoria_destino_id: cat('Salário', 'receita'), inicia_em: diaNoMes(primeiro, 6) });
  serie({ espaco_id: 'empresa', descricao: 'Contador', valor: -45000, conta_id: 'pj', categoria_id: cat('Impostos e taxas'), inicia_em: diaNoMes(primeiro, 12) });
  serie({ espaco_id: 'bruno', dono_id: 'bruno', descricao: 'Salário Bruno', valor: 560000, conta_id: 'inter', lancamento_tipo: 'receita', categoria_id: cat('Salário', 'receita'), inicia_em: diaNoMes(primeiro, 5) });
  serie({ descricao: 'Guardar na reserva', valor: 50000, conta_id: 'nubank', conta_destino_id: 'reserva', lancamento_tipo: 'transferencia', inicia_em: diaNoMes(primeiro, 9) });
  for (const s of series) {
    // Contas passadas já pagas; uma ficou atrasada de propósito, para mostrar o aviso.
    const geradas = gerarFixas(s, contas, somarMeses(mes, 1), s.espaco_id === 'bruno' ? doBruno : ctx).map((l) => (l.efetivado_em || l.vence_em > hoje || (s.descricao === 'Condomínio' && l.mes_caixa === mes) ? l : { ...l, efetivado_em: l.vence_em }));
    lancamentos.push(...geradas);
    s.gerada_ate = somarMeses(mes, 1);
  }

  const parcelada = (c: Conta, descricao: string, categoria: string, valor: number, vezes: number, dia: string) => {
    const s = serie({ tipo: 'parcelada', descricao, valor: -valor, conta_id: c.id, categoria_id: cat(categoria), inicia_em: dia, parcelas: vezes });
    lancamentos.push(...montarParcelas({ tipo: 'despesa', descricao, valor, categoria_id: cat(categoria), lancado_em: dia, vence_em: dia, efetivado_em: null }, Array<number>(vezes).fill(valor), 1, c, ctx, s.id));
  };
  parcelada(cItau, 'Geladeira', 'Outros', 31990, 10, diaNoMes(somarMeses(mes, -4), 14));
  parcelada(cNu, 'Tênis', 'Roupas', 11660, 3, diaNoMes(somarMeses(mes, -1), 20));
  parcelada(cNu, 'Pneus', 'Manutenção', 24500, 6, diaNoMes(somarMeses(mes, -2), 11));

  for (let i = 0; i <= 6; i++) {
    const m = somarMeses(primeiro, i), d = (x: number) => diaNoMes(m, x);
    for (const dia of [2, 9, 16, 23, 29]) gasto(cNu, ['Mercado Bom Preço', 'Atacado da Vila', 'Hortifruti'][dia % 3]!, 'Mercado', entre(110, 330), d(dia));
    for (const dia of [3, 8, 13, 19, 25]) gasto(dia % 2 ? cItau : cNu, ['Pizzaria', 'Padaria', 'Lanchonete', 'Almoço'][dia % 4]!, 'Restaurante e lanche', entre(22, 120), d(dia));
    for (const dia of [4, 15, 26]) gasto(cItau, 'Posto Avenida', 'Combustível', entre(140, 240), d(dia));
    gasto(nubank, 'Farmácia', 'Farmácia', entre(35, 130), d(7)); gasto(cItau, 'Cinema', 'Passeios', entre(60, 130), d(14));
    gasto(dinheiro, 'Feira', 'Mercado', entre(30, 60), d(6)); gasto(nubank, 'Presente de aniversário', 'Presentes', entre(50, 160), d(21));
    if (i % 3 === 0) gasto(cNu, 'Roupas das crianças', 'Roupas', entre(150, 320), d(17));
    if (m < mes || d(8) <= hoje) lancamentos.push(...montarTransferencia({ descricao: 'Saque', valor: 10000, lancado_em: d(8), vence_em: d(8), efetivado_em: d(8) }, nubank, dinheiro, ctx));
    if (i % 2) lancamentos.push(montarLancamento({ tipo: 'receita', descricao: 'Serviço extra', valor: entre(250, 600), categoria_id: cat('Serviços prestados', 'receita'), lancado_em: d(3), vence_em: d(3), efetivado_em: d(3) <= hoje ? d(3) : null }, nubank, ctx));
    if (d(10) <= hoje) lancamentos.push(montarLancamento({ tipo: 'receita', descricao: 'Projeto do mês', valor: entre(7000, 11000), categoria_id: cat('Clientes', 'receita'), lancado_em: d(10), vence_em: d(10), efetivado_em: d(10) }, pj, ctx));
    for (const dia of [5, 12, 19, 27]) if (d(dia) <= hoje) lancamentos.push(montarLancamento({ tipo: 'despesa', descricao: ['Mercado', 'Feira', 'Açougue', 'Mercado'][dia % 4]!, valor: entre(60, 240), categoria_id: cat('Mercado'), lancado_em: d(dia), vence_em: d(dia), efetivado_em: d(dia) }, cInter, doBruno));
    for (const dia of [9, 24]) if (d(dia) <= hoje) lancamentos.push(montarLancamento({ tipo: 'despesa', descricao: 'Posto', valor: entre(120, 200), categoria_id: cat('Combustível'), lancado_em: d(dia), vence_em: d(dia), efetivado_em: d(dia) }, inter, doBruno));
  }
  for (const [cartao, paga] of [[cNu, nubank], [cItau, itau], [cInter, inter]] as const) {
    for (let m = primeiro; m <= mes; m = somarMeses(m, 1)) {
      const f = resumoDaFatura(cartao, m, lancamentos, hoje), dia = datasDaFatura(cartao, m).vence_em;
      if (f.falta > 0 && dia < hoje) lancamentos.push(...montarPagamentoFatura({ valor: f.falta, dia, fatura: f }, cartao, paga, cartao === cInter ? doBruno : ctx));
    }
  }
  const orc = (nome: string, valor: number, m: Partial<Linhas['orcamentos']> = {}) => ({ ...dono, id: novoId(), nome, categoria_ids: [cat(nome)], valor, base: 'caixa' as const, mes_inicio: primeiro, mes_fim: null, espacos: [], ...m });
  const viagem = novoId();
  return {
    contas, categorias, lancamentos, series, faturas: [], importacoes: [],
    orcamentos: [
      orc('Alimentação', 180000), orc('Lazer', 30000), orc('Transporte', 70000), orc('Saúde', 65000),
      // Mesmo nome em outro espaço: na visão somada vira uma linha só. E um conjunto, com a parte de cada um.
      orc('Alimentação', 90000, { espaco_id: 'bruno', dono_id: 'bruno' }), orc('Mercado', 260000, { ...familia, nome: 'Mercado da família', espacos: ['casa', 'bruno'] }),
    ],
    metas: [
      { ...dono, id: novoId(), nome: 'Reserva de emergência', valor_alvo: 3000000, valor_inicial: 0, prazo: null, conta_id: 'reserva', concluida_em: null, cor: '#1e88e5', icone: 'savings' },
      { ...familia, id: viagem, nome: 'Viagem em família', valor_alvo: 800000, valor_inicial: 120000, prazo: diaNoMes(somarMeses(mes, 7), 15), conta_id: null, concluida_em: null, cor: '#fb8c00', icone: 'flight' },
    ],
    metas_depositos: [-3, -2, -1].flatMap((i) => [{ ...familia, id: novoId(), meta_id: viagem, valor: 60000, feito_em: somarDias(diaNoMes(somarMeses(mes, i), 11), 0), observacao: null }, { ...familia, dono_id: 'bruno', id: novoId(), meta_id: viagem, valor: 40000, feito_em: diaNoMes(somarMeses(mes, i), 13), observacao: null }]),
  };
}
