import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { novoId } from '../app/dados/servidor.ts';
import { BANCOS, BANDEIRAS, bancoPeloNome, logoDaConta } from '../dominio/bancos.ts';
import { datasDaFatura, faturaDaCompra, faturaDaVez, resumoDaFatura } from '../dominio/cartao.ts';
import { montarParcelamento, montarReajuste, mudarDeFatura, mudarRegra } from '../dominio/fatura.ts';
import { diaUtil, feriado } from '../dominio/feriados.ts';
import { montarLancamento, montarPagamentoFatura, montarParcelas, partesDoValor, type Contexto, type Rascunho } from '../dominio/lancamento.ts';
import { totalDo } from '../dominio/resumo.ts';
import { detalhesDaConta, limiteUsado, saldoDaConta, somar } from '../dominio/saldo.ts';
import { editarProximos } from '../dominio/series.ts';
import type { Conta, Lancamento } from '../dominio/tipos.ts';
import { conciliar, lerExtratoBanco } from '../importacao/extrato-banco.ts';

const ctx: Contexto = { pessoaId: 'ana', novoId }, HOJE = '2026-12-10';
const conta = (m: Partial<Conta> = {}): Conta => ({
  id: 'c1', espaco_id: 'e1', dono_id: 'ana', compartilhado: true, nome: 'Banco', tipo: 'corrente', saldo_inicial: 0, no_total: true, arquivada: false, cor: null, icone: null, ordem: 0, principal: false,
  limite: null, dia_vencimento: null, fechamento_regra: null, fechamento_valor: null, conta_pagamento_id: null, final_cartao: null, bandeira: null, vencimento_util: false, ...m,
});
const k = (m: Partial<Conta> = {}) => conta({ id: 'k1', nome: 'Cartão', tipo: 'cartao', limite: 100000, dia_vencimento: 2, fechamento_regra: 'dias_antes', fechamento_valor: 7, conta_pagamento_id: 'c1', vencimento_util: true, ...m });
const compra = (m: Partial<Rascunho> = {}, c = k()) => montarLancamento({ tipo: 'despesa', descricao: 'Compra', valor: 1000, categoria_id: null, lancado_em: '2026-12-05', vence_em: '', efetivado_em: null, ...m }, c, ctx);
const total = (ls: Lancamento[], mes: string, c = k()) => { const { total, falta, situacao } = resumoDaFatura(c, mes, ls, HOJE); return [total, falta, situacao]; };

test('dia útil: pula fim de semana e feriado nacional, inclusive os que mudam de data', () => {
  assert.deepEqual(['2026-02-16', '2026-04-03', '2026-06-04', '2026-11-20', '2027-03-26'].map(feriado), [true, true, true, true, true]);
  assert.deepEqual(['2026-11-02', '2027-01-02', '2026-12-02', '2026-02-14'].map(diaUtil), ['2026-11-03', '2027-01-04', '2026-12-02', '2026-02-18']);
});

test('vencimento em dia útil: muda o dia de pagar, não o de fechar, e nunca sai do mês', () => {
  assert.deepEqual(datasDaFatura(k(), '2027-01'), { mes: '2027-01', fecha_em: '2026-12-26', vence_em: '2027-01-04' });
  assert.equal(datasDaFatura(k({ vencimento_util: false }), '2027-01').vence_em, '2027-01-02');
  assert.equal(datasDaFatura(k({ dia_vencimento: 31 }), '2027-01').vence_em, '2027-01-31', 'domingo, último dia: fica no mês');
  assert.equal(faturaDaCompra(k(), '2026-12-26').mes, '2027-02');
});

test('estorno: entra positivo, abate a fatura e o total gasto, e continua estorno ao editar', () => {
  const c = compra(), e = compra({ valor: 300, estorno: true });
  assert.deepEqual([c.valor, e.valor, e.tipo], [-1000, 300, 'despesa']);
  assert.deepEqual(total([c, e], '2027-01'), [700, 700, 'aberta']);
  assert.equal(totalDo([c, e], 'despesa'), 700);
  const outro = { ...compra({ valor: 200, estorno: true }), serie_id: 's' };
  assert.equal(editarProximos(e, [outro], undefined, k(), ctx).linhas[0]!.valor, 300);
});

test('IOF e juros: o valor guarda o total, cada um fica à parte e editar sem eles não perde nada', () => {
  const c = compra({ valor: 10000, iof: 350, juros: 120 });
  assert.deepEqual([c.valor, c.iof, c.juros], [-10470, 350, 120]);
  assert.deepEqual(partesDoValor(c), { valor: 10000, iof: 350, juros: 120 });
  // Quem muda outra coisa (a IA, por exemplo) manda o total como valor: os acréscimos ficam como estavam.
  const outra = montarLancamento({ tipo: 'despesa', descricao: 'Outra', valor: 10470, categoria_id: null, lancado_em: c.lancado_em, vence_em: '', efetivado_em: null }, k(), ctx, c);
  assert.deepEqual([outra.valor, outra.iof, outra.juros, outra.descricao], [-10470, 350, 120, 'Outra']);
  // Tirar: grava 0, e o total volta a ser só o valor.
  const sem = montarLancamento({ ...partesDoValor(c), iof: 0, juros: 0, tipo: 'despesa', descricao: 'Compra', categoria_id: null, lancado_em: c.lancado_em, vence_em: '', efetivado_em: null }, k(), ctx, c);
  assert.deepEqual([sem.valor, sem.iof, sem.juros], [-10000, 0, 0]);
  // Lançamento comum não ganha os campos: o banco sem as colunas continua aceitando.
  assert.ok(!('iof' in compra()) && !('juros' in compra()));
  assert.deepEqual(partesDoValor(compra()), { valor: 1000 });
  // Parcelado: cada parcela leva a parte dela, e "esta e as próximas" leva junto.
  const r = { tipo: 'despesa' as const, descricao: 'Tênis', valor: 300, categoria_id: null, lancado_em: '2026-12-05', vence_em: '', efetivado_em: null };
  const ps = montarParcelas(r, [100, 100, 100], 1, k(), ctx, 's', { iof: [4, 3, 3], juros: [10, 10, 10] });
  assert.deepEqual(ps.map((l) => [l.valor, l.iof, l.juros]), [[-114, 4, 10], [-113, 3, 10], [-113, 3, 10]]);
  const mudada = { ...ps[0]!, valor: -125, iof: 15 };
  assert.deepEqual(editarProximos(mudada, [ps[1]!], undefined, k(), ctx).linhas.map((l) => [l.valor, l.iof, l.juros]), [[-125, 15, 10]]);
});

test('fatura escolhida à mão vale mais que a data da compra, também nas parcelas', () => {
  assert.equal(compra({ fatura_mes: '2027-03' }).vence_em, '2027-03-02');
  const r = { tipo: 'despesa' as const, descricao: 'Tênis', valor: 300, categoria_id: null, lancado_em: '2026-12-05', vence_em: '', efetivado_em: null, fatura_mes: '2027-02' };
  assert.deepEqual(montarParcelas(r, [100, 100, 100], 1, k(), ctx, 's').map((l) => l.vence_em), ['2027-02-02', '2027-03-02', '2027-04-02']);
});

test('reajustar a fatura cria só a diferença, dentro do período dela', () => {
  const ls = [compra()], f = datasDaFatura(k(), '2027-01');
  const mais = montarReajuste(k(), f, 1000, 1250, ctx, HOJE), menos = montarReajuste(k(), f, 1000, 900, ctx, '2027-02-20');
  assert.deepEqual([mais.valor, mais.lancado_em, mais.mes_caixa], [-250, HOJE, '2027-01']);
  assert.deepEqual([menos.valor, menos.lancado_em, menos.mes_caixa], [100, '2026-12-25', '2027-01']);
  assert.equal(total([...ls, mais], '2027-01')[0], 1250); assert.equal(total([...ls, menos], '2027-01')[0], 900);
});

test('parcelar a fatura: quita esta, espalha nas próximas, sem criar nem sumir dinheiro', () => {
  const ls = [compra({ valor: 10000 })], f = datasDaFatura(k(), '2027-01');
  const p = montarParcelamento(k(), conta(), f, 10000, { entrada: 1000, dia: HOJE, vezes: 4, parcela: 2250, primeira: 'proxima' }, ctx, HOJE), tudo = [...ls, ...p.lancamentos];
  assert.deepEqual(total(tudo, '2027-01').slice(1), [0, 'paga']);
  assert.deepEqual(['2027-02', '2027-03', '2027-04', '2027-05', '2027-06'].map((m) => total(tudo, m)[0]), [2250, 2250, 2250, 2250, 0]);
  assert.equal(limiteUsado(k(), somar(tudo, '2026-12', HOJE)), 9000);
  assert.equal(totalDo(tudo, 'despesa'), 10000, 'o total gasto não muda');
  const juros = montarParcelamento(k(), conta(), f, 10000, { entrada: 0, dia: HOJE, vezes: 2, parcela: 5500, primeira: 'atual' }, ctx, HOJE);
  assert.deepEqual(['2027-01', '2027-02'].map((m) => total([...ls, ...juros.lancamentos], m)[0]), [5500, 5500]);
  assert.throws(() => montarParcelamento(k(), conta(), f, 10000, { entrada: 0, dia: HOJE, vezes: 2, parcela: 100, primeira: 'atual' }, ctx, HOJE), /menos que/);
});

test('mover para o próximo vencimento leva a compra para a fatura seguinte', () => {
  const [l] = mudarDeFatura([compra()], k(), []);
  assert.deepEqual([l!.vence_em, l!.mes_caixa, l!.lancado_em, l!.mes_compra], ['2027-02-02', '2027-02', '2026-12-05', '2026-12']);
});

test('trocar o dia do cartão: as faturas fechadas ficam como estavam e as abertas andam', () => {
  const antes = k({ dia_vencimento: 30, vencimento_util: false }), depois = k({ dia_vencimento: 15, vencimento_util: false });
  const velha = compra({ lancado_em: '2026-10-25' }, antes), aberta = compra({ lancado_em: '2026-12-05' }, antes);
  assert.deepEqual([velha.vence_em, aberta.vence_em], ['2026-11-30', '2026-12-30']);
  const r = mudarRegra(antes, depois, [velha, aberta], [], HOJE, novoId);
  // A de dezembro fechava dia 23 e passaria a vencer dia 15: continua aberta hoje, então anda junto.
  assert.deepEqual(r.faturas.map((f) => [f.mes, f.fecha_em, f.vence_em]), [['2026-11', '2026-11-23', '2026-11-30']]);
  assert.deepEqual(r.lancamentos.map((l) => [l.id, l.vence_em, l.mes_caixa]), [[aberta.id, '2026-12-15', '2026-12']]);
  assert.equal(datasDaFatura(depois, '2026-11', r.faturas).vence_em, '2026-11-30');
  assert.deepEqual(mudarRegra(antes, depois, [velha, aberta], r.faturas, HOJE, novoId).faturas, [], 'salvar de novo não repete');
});

test('limite: parcela futura ocupa, conta fixa que ainda vai acontecer não', () => {
  const ls = [compra(), compra({ fatura_mes: '2027-06' }), compra({ lancado_em: '2027-03-05' })];
  assert.equal(limiteUsado(k(), somar(ls, '2026-12', HOJE)), 2000);
});

test('detalhes da conta fecham com o saldo atual e o previsto', () => {
  const c = conta({ saldo_inicial: 5000 }), na = (m: Partial<Rascunho>) => montarLancamento({ tipo: 'despesa', descricao: 'x', valor: 100, categoria_id: null, lancado_em: '2026-12-01', vence_em: '2026-12-01', efetivado_em: '2026-12-01', ...m }, c, ctx);
  const ls = [na({}), na({ tipo: 'receita', valor: 900 }), na({ valor: 250, vence_em: '2026-12-20', efetivado_em: null }), ...montarPagamentoFatura({ valor: 400, dia: '2026-12-02', fatura: datasDaFatura(k(), '2026-12') }, k(), c, ctx)];
  const d = detalhesDaConta(c, ls), s = saldoDaConta(c, somar(ls, '2026-12', HOJE)), soma = (q: 'feito' | 'falta') => Object.values(d).reduce((t, x) => t + x[q], 0);
  assert.deepEqual([d.receitas.feito, d.despesas.feito, d.despesas.falta, d.faturas.feito], [900, -100, -250, -400]);
  assert.deepEqual([s.inicial + soma('feito'), s.atual + soma('falta')], [s.atual, s.previsto]);
});

test('logos: cada banco da lista tem o arquivo, e o nome da conta acha o certo', () => {
  const tem = new Set(readdirSync('app/ui/logos').map((f) => f.split('.')[0]));
  for (const b of [...BANCOS.filter((x) => !x.semLogo), ...BANDEIRAS]) assert.ok(tem.has(b.id), `falta o logo ${b.id}`);
  assert.equal(new Set(BANCOS.map((b) => b.id)).size, BANCOS.length); assert.ok(existsSync('app/ui/logos.ts'));
  assert.deepEqual(['Nubank_cartao', 'Nu Invest', 'VR Benefícios', 'PLUXEE', 'Mercado', 'Conta Interna'].map((n) => logoDaConta(n, null)), ['nubank', 'nuinvest', 'vr', 'pluxee', null, null]);
  assert.deepEqual([logoDaConta('Reserva', 'banco:itau'), logoDaConta('Nubank', 'savings'), bancoPeloNome('Alelo')?.nome, logoDaConta('Alelo', null)], ['itau', null, 'Alelo', null]);
});

test('extrato do banco: lê OFX e CSV de jeitos diferentes', () => {
  const ofx = '<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205120000[-3:BRT]<TRNAMT>-45.90<MEMO>Padaria &amp; Cia\n</STMTTRN><STMTTRN><DTPOSTED>20261206<TRNAMT>1200.00<NAME>Salario</STMTTRN></BANKTRANLIST></OFX>';
  assert.deepEqual(lerExtratoBanco(ofx), [{ dia: '2026-12-05', valor: -4590, descricao: 'Padaria & Cia' }, { dia: '2026-12-06', valor: 120000, descricao: 'Salario' }]);
  assert.deepEqual(lerExtratoBanco('Data,Valor,Identificador,Descrição\n05/12/2026,-45.90,abc,"Padaria, Cia"\n'), [{ dia: '2026-12-05', valor: -4590, descricao: 'Padaria, Cia' }]);
  assert.deepEqual(lerExtratoBanco('Extrato\n\nData;Histórico;Crédito;Débito;Saldo\n05/12/26;Pix;;1.234,56;0,00\n06/12/26;Depósito;10,00;;10,00\nTotal;;;;\n').map((l) => l.valor), [-123456, 1000]);
  assert.deepEqual(lerExtratoBanco('date,title,amount\n2026-12-05,Loja,30.00\n2026-12-06,Posto,50.50\n2026-12-07,Pagamento recebido,-80.50\n', true).map((l) => l.valor), [-3000, -5050, 8050]);
  assert.throws(() => lerExtratoBanco('nome;idade\nana;3'), /colunas/);
});

test('conciliação: casa pelo valor e pelo dia mais perto, uma vez cada', () => {
  const c = conta(), na = (dia: string, valor: number) => montarLancamento({ tipo: 'despesa', descricao: `${valor}`, valor, categoria_id: null, lancado_em: dia, vence_em: dia, efetivado_em: dia }, c, ctx);
  const ls = [na('2026-12-05', 500), na('2026-12-07', 500), na('2026-12-01', 900), na('2026-12-02', 70)], b = (dia: string, valor: number) => ({ dia, valor: -valor, descricao: 'b' });
  const r = conciliar([b('2026-12-07', 500), b('2026-12-06', 500), b('2026-12-09', 900), b('2026-12-03', 71)], ls);
  assert.deepEqual([r.batem.get(ls[0]!.id)?.dia, r.batem.get(ls[1]!.id)?.dia], ['2026-12-06', '2026-12-07']);
  assert.deepEqual([r.soNoApp.map((l) => l.valor), r.soNoBanco.map((l) => l.valor)], [[-900, -70], [-900, -71]]);
});

test('fatura da vez: paga a do mês de hoje, a seguinte entra no lugar; em outro mês, vale sempre a do mês', () => {
  const c = k({ dia_vencimento: 10, vencimento_util: false }), dez = compra({ lancado_em: '2026-11-20' }, c), jan = compra({ lancado_em: '2026-12-08', valor: 2500 }, c);
  const paga = montarPagamentoFatura({ valor: 1000, dia: '2026-12-05', fatura: datasDaFatura(c, '2026-12') }, c, conta(), ctx)[1];
  const vez = (doMes: Lancamento[], hoje = '2026-12-16', mes = '2026-12') => faturaDaVez(c, mes, doMes, [jan], hoje);
  // Sem pagar, continua a de dezembro, mesmo depois de vencer.
  assert.deepEqual([vez([dez]).mes, vez([dez]).situacao, vez([dez]).anterior], ['2026-12', 'atrasada', undefined]);
  // Paga: aparece a de janeiro, e a de dezembro fica lembrada.
  const j = vez([dez, paga]);
  assert.deepEqual([j.mes, j.total, j.situacao, j.anterior?.mes, j.anterior?.situacao], ['2027-01', 2500, 'aberta', '2026-12', 'paga']);
  // Fechou sem compras: também passa para a seguinte. Aberta e vazia, ainda é a do mês.
  assert.equal(vez([], '2026-12-04').mes, '2027-01');
  assert.equal(faturaDaVez(c, '2027-01', [], [], '2026-12-16').mes, '2027-01', 'mês que ainda vem: a dele');
  assert.equal(vez([dez, paga], '2027-01-05', '2026-12').mes, '2026-12', 'mês que passou: a dele');
  assert.equal(faturaDaVez(c, '2026-12', [dez, paga], undefined, '2026-12-16').mes, '2026-12', 'sem as compras do mês seguinte, fica a do mês');
});
