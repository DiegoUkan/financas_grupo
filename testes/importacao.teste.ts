// Dados inventados: extrato real não entra nos testes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centavos, dataIso, datasCalculadas } from '../dominio/lancamento.ts';
import { combinar, corrigirAcentos, lerDespesas } from '../importacao/minhas-financas.ts';
import { gerarFixas } from '../dominio/series.ts';
import type { Lancamento } from '../dominio/tipos.ts';
import { conferir, emLotes, juntarArquivos, marcar, montar, parcelasQueFaltam, semContas, type Item } from '../importacao/preparar.ts';

const CAB = 'Descrição,Valor,Encargos,Lançamento,Vencimento,Efetivação,Recorrência,Parcela,Parcelas,Categoria,Subcategoria,Cartão,Conta,Observações,Tags';
const DESPESAS = [CAB,
  'Sofá  3/8,200,0,12/05/2026 8:05,10/12/2026,-,Parcelada (mensal),3,8,Moradia,Mobília,-,Banco A,,Sala',
  'Café,0.85,0,08/12/2026 8:01,08/12/2026,08/12/2026,Nenhuma,0,0,Alimentação,Café,-,Banco A,,',
  'Café,0.85,0,08/12/2026 9:30,08/12/2026,08/12/2026,Nenhuma,0,0,Alimentação,Café,-,Banco A,,',
  'Posto,111.50,0,07/12/2026 9:20,07/12/2026,07/12/2026,Nenhuma,0,0,Carro,Combustível,-,Banco A,,',
  'Posto,320,0,07/12/2026 9:20,07/12/2026,07/12/2026,Nenhuma,0,0,Carro,Manutenção,-,Banco A,,',
  'Cartão A,900.10,0,02/12/2026 9:53,02/12/2026,02/12/2026,Nenhuma,0,0,-,-,Cartão A,Banco A,,',
  'Luz,100,2.50,01/11/2026 9:53,15/11/2026,-,Fixa mensal,0,0,Moradia,Fixas,-,Banco A,,',
].join('\r\n');
const EXTRATO = [
  'Salário,2000,06/11/2024,30/12/2026,,Fixa mensal,Salário,Banco A,,,',
  'Reserva,400,05/03/2025,28/12/2026,,,,Banco A ➞ Reserva,,,',
  'Sofá 3/8,200,12/05/2026,10/12/2026,,Moradia,Mobília,Banco A,,,',
  'Café,0.85,08/12/2026,08/12/2026,08/12/2026,Alimentação,Café,Banco A,,,',
  'Café,0.85,08/12/2026,08/12/2026,08/12/2026,Alimentação,Café,Banco A,,,',
  'Posto,431.50,07/12/2026,07/12/2026,07/12/2026,Carro,Combustível,Banco A,,,#Posto',
  'Cartão A,900.1,02/12/2026,02/12/2026,02/12/2026,,,Banco A,,,',
  'Salário,1900,06/11/2024,30/01/2027,,Fixa mensal,Salário,Banco A,,,',
].join('\n');

test('dinheiro vira centavos sem erro de arredondamento', () => {
  assert.deepEqual(['1234.56', '1.234,56', '0.85', '1500', 'R$ 10,5', '-3,40', '1.005.000,01', '0'].map(centavos), [123456, 123456, 85, 150000, 1050, -340, 100500001, 0]);
  for (const ruim of ['', 'abc', '1,234', '1.2.3', '10,5,0', '--1']) assert.throws(() => centavos(ruim), ruim);
});

test('datas', () => {
  assert.equal(dataIso('02/12/2026 9:53'), '2026-12-02');
  for (const ruim of ['31/02/2026', '2026-12-02', '']) assert.throws(() => dataIso(ruim));
  const d = { lancado_em: '2026-11-28', vence_em: '2026-12-10', efetivado_em: '2027-01-02' };
  assert.deepEqual(datasCalculadas(d), { caixa_em: '2027-01-02', mes_caixa: '2027-01', mes_compra: '2026-11' });
  assert.equal(datasCalculadas(d, true).mes_caixa, '2026-12');
  assert.equal(datasCalculadas({ ...d, efetivado_em: null }).caixa_em, '2026-12-10');
});

test('corrige acentos quebrados e não estraga os certos', () => {
  const quebrar = (s: string) => Buffer.from(s, 'utf8').toString('latin1');
  for (const s of ['Descrição', 'Érica', 'Água à vista', 'São João']) {
    assert.equal(corrigirAcentos(quebrar(s)), s);
    assert.equal(corrigirAcentos(s), s);
  }
  assert.deepEqual(lerDespesas(quebrar(DESPESAS)), lerDespesas(DESPESAS));
});

test('junta extrato e despesas sem duplicar nem perder nada', () => {
  const r = combinar(EXTRATO, DESPESAS);
  const de = (t: string) => r.filter((i) => i.tipo === t);
  assert.equal(r.length, 9);
  assert.deepEqual(de('receita').map((i) => [i.valor, i.confirmar]), [[200000, true]]);
  assert.deepEqual(de('transferencia').map((i) => [i.valor, i.conta, i.conta_destino]), [[-40000, 'Banco A', 'Reserva']]);
  assert.deepEqual(de('pagamento_fatura').map((i) => [i.valor, i.cartao]), [[-90010, 'Cartão A']]);
  assert.equal(r.filter((i) => i.descricao === 'Café').length, 2);
  const posto = r.filter((i) => i.descricao === 'Posto');
  assert.equal(posto.length, 1);
  assert.deepEqual(posto[0]!.divisao!.map((p) => [p.valor, p.subcategoria]), [[-11150, 'Combustível'], [-32000, 'Manutenção']]);
  assert.deepEqual(r.find((i) => i.descricao === 'Sofá'), { ...lerDespesas(DESPESAS)[0], parcela: 3, parcelas: 8 });
  assert.equal(r.find((i) => i.descricao === 'Luz')!.valor, -10250); // só nas despesas, com encargos
  assert.deepEqual(de('indefinido').map((i) => i.vence_em), ['2027-01-30']); // mês sem despesas: não chuta
});

test('só o extrato: não inventa entrada nem saída', () => {
  assert.ok(combinar(EXTRATO, null).every((i) => i.tipo === 'transferencia' || (i.tipo === 'indefinido' && i.confirmar)));
});

// Da leitura até o que é gravado.
const CTX = () => { let n = 0; return { pessoaId: 'ana', novoId: () => `id${++n}` }; };
const preparar = (itens: Item[], mais: Partial<Parameters<typeof montar>[1]> = {}) => montar(itens, { espacoId: 'fam', ctx: CTX(), importacaoId: 'imp', contas: [], categorias: [], series: [], destinos: { 'Banco A': { nova: 'corrente' }, Reserva: { nova: 'poupanca' } }, compartilhado: true, repetirFixas: true, hoje: '2026-12-10', ...mais });

test('importar de novo não repete, e compras iguais no mesmo dia continuam sendo duas', () => {
  const a = marcar(combinar(EXTRATO, DESPESAS)), b = marcar(combinar(EXTRATO, DESPESAS));
  assert.equal(new Set(a.map((i) => i.chave)).size, a.length);
  assert.deepEqual(a.map((i) => i.chave), b.map((i) => i.chave));
  const gravados = preparar(a.filter((i) => i.tipo !== 'indefinido')).grupos.flat();
  assert.equal(new Set(gravados.map((l) => l.origem_chave)).size, gravados.length, 'o índice único do banco não pode recusar');
  assert.ok(gravados.every((l) => l.origem_chave!.length <= 64));
  const s = conferir(b, gravados, () => null);
  assert.equal([...s.values()].filter((x) => x === 'repetido').length, gravados.length - 2); // transferência e dividida gravam duas linhas cada
});

test('vários arquivos: a mesma linha em dois arquivos conta uma vez', () => {
  const r = juntarArquivos([EXTRATO, EXTRATO, DESPESAS, DESPESAS]);
  assert.equal(combinar(r.extrato, r.despesas).length, combinar(EXTRATO, DESPESAS).length);
  assert.throws(() => juntarArquivos([DESPESAS, DESPESAS.replace('Tags', 'Outra')]), /colunas diferentes/);
});

test('monta contas, categorias, parcelas e saldo de hoje', () => {
  const itens = marcar(combinar(EXTRATO, DESPESAS)).filter((i) => i.tipo !== 'indefinido'), faltam = marcar(parcelasQueFaltam(itens));
  assert.deepEqual([faltam.length, faltam[0]!.parcela, faltam[0]!.vence_em, faltam.at(-1)!.vence_em], [5, 4, '2027-01-10', '2027-05-10']);
  const r = preparar([...itens, ...faltam], { destinos: { 'Banco A': { nova: 'corrente', saldoHoje: 100000 }, Reserva: { nova: 'poupanca' } } }), ls = r.grupos.flat(), banco = r.contas.find((c) => c.nome === 'Banco A')!;
  assert.deepEqual(r.contas.map((c) => c.nome).sort(), ['Banco A', 'Reserva']);
  assert.equal(banco.saldo_inicial + ls.filter((l) => l.conta_id === banco.id && l.efetivado_em).reduce((t, l) => t + l.valor, 0), 100000);
  const mae = r.categorias.find((c) => c.nome === 'Moradia')!;
  assert.deepEqual(r.categorias.filter((c) => c.pai_id === mae.id).map((c) => c.nome).sort(), ['Fixas', 'Mobília']);
  const sofa = ls.filter((l) => l.descricao === 'Sofá');
  assert.deepEqual([sofa.length, new Set(sofa.map((l) => l.serie_id)).size], [6, 1]);
  assert.deepEqual(r.series.map((s) => [s.tipo, s.descricao, s.gerada_ate]).sort(), [['fixa', 'Luz', '2026-11'], ['fixa', 'Salário', '2026-12'], ['parcelada', 'Sofá', null]]);
  const t = ls.filter((l) => l.tipo === 'transferencia');
  assert.deepEqual([t.length, t.reduce((x, l) => x + l.valor, 0), new Set(t.map((l) => l.grupo_id)).size], [2, 0, 1]);
  // Trazer o mês seguinte depois não repete as parcelas que o app completou.
  const proximo = marcar(lerDespesas([CAB, 'Sofá  4/8,200,0,12/05/2026 8:05,10/01/2027,-,Parcelada (mensal),4,8,Moradia,Mobília,-,Banco A,,Sala'].join('\n')));
  assert.equal(conferir(proximo, ls, () => null).get(proximo[0]!.chave), 'repetido');
});

// Modelo com 12 colunas e sem cabeçalho: compras do cartão uma a uma, sem a fatura.
const DETALHADO = [
  '"Sofá  3/8","200.00","12/05/2026","10/12/2026","","Moradia","Mobília","Banco A","","","","Sofá"',
  '"Posto","431.50","07/12/2026","07/12/2026","07/12/2026","Carro","Combustível","Banco A","","","#Posto","Posto"',
  '"Padaria","600.10","05/11/2026","02/12/2026","02/12/2026","Alimentação","Café","Banco A","","Cartão A","","PAD 01"',
  '"Fone  2/4","350.00","20/10/2026","02/12/2026","02/12/2026","Compras","Outros","Banco A","","Cartão A","","Fone"',
  '"Compra cancelada","-50.00","06/11/2026","02/12/2026","02/12/2026","Compras","Estornos","Banco A","","Cartão A","","Compra cancelada"',
  '"Desistida  1/12","30.00","10/10/2026","02/11/2026","02/11/2026","Compras","Outros","Banco A","","Cartão A","","Desistida"',
].join('\n');
const lerTudo = (textos: string[], nomes: string[] = []) => { const r = juntarArquivos(textos, nomes); return combinar(r.extrato, r.despesas, r.tipadas); };

test('despesas com 12 colunas: lê o cartão, e estorno abate', () => {
  const r = lerTudo([`\uFEFF${DETALHADO}`]);
  assert.ok(r.length === 6 && r.every((i) => i.tipo === 'despesa' && !i.confirmar));
  assert.deepEqual(r.filter((i) => i.cartao && i.vence_em === '2026-12-02').reduce((t, i) => t + i.valor, 0), -90010);
  assert.equal(r.find((i) => i.descricao === 'Compra cancelada')!.valor, 5000);
  const gravado = preparar(marcar(r)).grupos.flat().find((l) => l.descricao === 'Compra cancelada')!;
  assert.deepEqual([gravado.tipo, gravado.valor, gravado.etiquetas], ['despesa', 5000, ['Cartão A']]);
  assert.throws(() => lerTudo(['"a","1.00","01/12/2026"']), /esperava 11 ou 12 colunas, veio 3/);
});

test('sem cabeçalho e sem cartão, o nome do arquivo diz o tipo; sem nome, pergunta', () => {
  const linha = '"Salário","2000.00","01/12/2026","01/12/2026","01/12/2026","Trabalho","","Banco A","","","","Salário"';
  const tipo = (nome?: string) => lerTudo([linha], nome ? [nome] : []).map((i) => [i.tipo, i.valor, i.confirmar])[0];
  assert.deepEqual(tipo('Receitas ana.csv'), ['receita', 200000, false]);
  assert.deepEqual(tipo('Despesas ana.csv'), ['despesa', -200000, false]);
  assert.deepEqual(tipo(), ['indefinido', 200000, true]);
});

test('os três modelos juntos não duplicam: a fatura dá lugar às compras', () => {
  const r = lerTudo([EXTRATO, DESPESAS, DETALHADO]), dez = r.filter((i) => i.vence_em.startsWith('2026-12'));
  assert.equal(r.filter((i) => i.tipo === 'pagamento_fatura' || i.descricao === 'Cartão A').length, 0);
  assert.equal(r.filter((i) => i.descricao === 'Sofá').length, 1);
  assert.equal(r.filter((i) => i.descricao === 'Posto').length, 1);
  assert.deepEqual(r.filter((i) => i.tipo === 'receita').map((i) => i.descricao), ['Salário']);
  const gasto = (l: typeof r) => l.filter((i) => i.tipo === 'despesa' || i.tipo === 'pagamento_fatura').reduce((t, i) => t + i.valor, 0);
  assert.equal(gasto(dez), gasto(combinar(EXTRATO, DESPESAS).filter((i) => i.vence_em.startsWith('2026-12'))));
});

test('fatura já importada: as compras dela ficam de fora, e o contrário também é avisado', () => {
  const antes = marcar(combinar(EXTRATO, DESPESAS)).filter((i) => i.tipo !== 'indefinido'), p = preparar(antes), banco = p.contas.find((c) => c.nome === 'Banco A')!.id;
  const agora = marcar(lerTudo([DETALHADO])), s = conferir(agora, p.grupos.flat(), () => banco), de = (d: string) => s.get(agora.find((i) => i.descricao === d)!.chave);
  assert.deepEqual(['Sofá', 'Posto', 'Padaria', 'Fone', 'Compra cancelada', 'Desistida'].map(de), ['repetido', 'repetido', 'fatura', 'fatura', 'fatura', undefined]);
  const q = preparar(agora), bancoQ = q.contas[0]!.id, fatura = antes.find((i) => i.tipo === 'pagamento_fatura')!;
  assert.equal(conferir([fatura], q.grupos.flat(), () => bancoQ).get(fatura.chave), 'repetido', 'mesmo total das compras');
  assert.equal(conferir([{ ...fatura, valor: -80000 }], q.grupos.flat(), () => bancoQ).get(fatura.chave), 'parecido', 'total diferente: a pessoa decide');
});

test('extrato geral depois das despesas e receitas: só as transferências são novas', () => {
  const receitas = '"Salário","2000.00","06/11/2024","28/12/2026","","Fixa mensal","Salário","Banco A","","","",""';
  const r = juntarArquivos([DETALHADO, receitas], ['Despesas.csv', 'Receitas.csv']), p = preparar(marcar(combinar(r.extrato, r.despesas, r.tipadas))), banco = p.contas.find((c) => c.nome === 'Banco A')!.id;
  const extrato = [
    'Salário,2000,06/11/2024,28/12/2026,,Fixa mensal,Salário,Banco A,,,',
    'Posto,431.50,07/12/2026,07/12/2026,07/12/2026,Carro,Combustível,Banco A,,,#Posto',
    'Cartão A,900.1,02/12/2026,02/12/2026,02/12/2026,,,Banco A,,,',
    'Cartão A,30,02/11/2026,02/11/2026,02/11/2026,,,Banco A,,,',
    'Reserva,350,05/03/2025,25/11/2026,25/11/2026,,,Banco A ➞ Reserva,,,',
  ].join('\n');
  const itens = marcar(combinar(extrato, null)), s = conferir(itens, p.grupos.flat(), (n) => (n === 'Banco A' ? banco : null));
  assert.deepEqual(itens.filter((i) => !s.has(i.chave)).map((i) => [i.tipo, i.descricao]), [['transferencia', 'Reserva']]);
});

test('arquivo de transferências: lê o destino, junta com os outros e não repete o que o extrato também traz', () => {
  const linha = (nome: string, valor: string, dia: string, de: string, para: string) => `"${nome}","${valor}","05/03/2025","${dia}","${dia}","","","${de}","${para}","","",""`;
  const transferencias = [linha('Reserva', '350.00', '25/11/2026', 'Banco A', 'Reserva'), linha('Faltou', '50.00', '29/11/2026', 'Reserva', 'Banco A'), linha('Roupas  3/3', '30.00', '29/11/2026', 'Banco A', 'Reserva')].join('\n');
  const so = lerTudo([transferencias], ['Transferências (2).csv']);
  assert.deepEqual(so.map((i) => [i.tipo, i.conta, i.conta_destino, i.valor, i.confirmar]), [['transferencia', 'Banco A', 'Reserva', -35000, false], ['transferencia', 'Reserva', 'Banco A', -5000, false], ['transferencia', 'Banco A', 'Reserva', -3000, false]]);
  const extrato = 'Reserva,350,05/03/2025,25/11/2026,25/11/2026,,,Banco A ➞ Reserva,,,', juntos = lerTudo([DETALHADO, transferencias, extrato], ['Despesas.csv', 'Transferências.csv', 'Extrato.csv']);
  assert.equal(juntos.filter((i) => i.tipo === 'transferencia').length, 3);
  const gravado = preparar(marcar(juntos)), banco = gravado.contas.find((c) => c.nome === 'Banco A')!.id, reserva = gravado.contas.find((c) => c.nome === 'Reserva')!.id;
  const saldo = (id: string) => gravado.grupos.flat().filter((l) => l.conta_id === id && l.tipo === 'transferencia').reduce((t, l) => t + l.valor, 0);
  assert.deepEqual([saldo(banco), saldo(reserva)], [-33000, 33000]);
  assert.ok(gravado.grupos.flat().some((l) => l.descricao === 'Roupas 3/3'));
  // Importar depois, em outro modelo, é reconhecido como a mesma transferência.
  const depois = marcar(lerTudo([extrato]));
  assert.equal(conferir(depois, gravado.grupos.flat(), (n) => (n === 'Banco A' ? banco : reserva)).get(depois[0]!.chave), 'repetido');
});

test('fixa que parou no meio do arquivo não volta a se repetir', () => {
  const linha = (nome: string, vence: string, efet = vence) => `"${nome}","620.00","06/11/2024","${vence}","${efet}","Fixa mensal","X","Banco A","","","",""`;
  const csv = [linha('Vale antigo', '10/02/2025'), linha('Vale antigo', '10/03/2025'), linha('Férias', '15/05/2026'), linha('Salário', '28/11/2026'), linha('Salário', '28/12/2026', '')].join('\n');
  const todos = marcar(lerTudo([csv], ['Receitas.csv'])), series = (itens: Item[], arquivo = todos) => Object.fromEntries(preparar(itens, { arquivo }).series.map((s) => [s.descricao, [s.ativa, s.termina_em, s.gerada_ate]]));
  assert.deepEqual(series(todos), { 'Vale antigo': [false, '2025-03-10', '2026-11'], Férias: [false, '2026-05-15', '2026-11'], Salário: [true, null, '2026-12'] });
  // O salário de dezembro já estava no app e ficou de fora: quem diz que ele continua é o arquivo inteiro.
  assert.deepEqual(series(todos.filter((i) => i.vence_em !== '2026-12-28')).Salário, [true, null, '2026-11']);
  // Só um mês antigo: não dá para saber se parou, mas o passado não é inventado.
  const janeiro = marcar(lerTudo([linha('Salário', '28/01/2026')], ['Receitas.csv']));
  assert.deepEqual(series(janeiro, janeiro).Salário, [true, null, '2026-11']);
});

test('a mesma fatura com outra data de lançamento parece repetida, e compras iguais de verdade continuam entrando', () => {
  const antes = marcar(combinar(EXTRATO, DESPESAS)).filter((i) => i.tipo !== 'indefinido'), p = preparar(antes), banco = p.contas.find((c) => c.nome === 'Banco A')!.id;
  const cafe = 'Café,0.85,08/12/2026,08/12/2026,08/12/2026,Alimentação,Café,Banco A,,,', outraData = 'Cartão A,900.1,20/11/2026,02/12/2026,02/12/2026,,,Banco A,,,';
  const agora = marcar(combinar([outraData, cafe, cafe, cafe].join('\n'), null)), s = conferir(agora, p.grupos.flat(), () => banco);
  assert.deepEqual(agora.map((i) => [i.descricao, s.get(i.chave)]), [['Cartão A', 'parecido'], ['Café', 'repetido'], ['Café', 'repetido'], ['Café', undefined]]);
});

test('não cria parcela em mês que o arquivo já cobre', () => {
  const faltam = parcelasQueFaltam(lerTudo([DETALHADO]));
  assert.deepEqual(faltam.filter((i) => i.descricao === 'Desistida'), []);
  assert.deepEqual(faltam.filter((i) => i.descricao === 'Fone').map((i) => i.vence_em), ['2027-01-02', '2027-02-02']);
  assert.equal(faltam.filter((i) => i.descricao === 'Sofá').length, 5);
});

test('lotes nunca separam os dois lados de uma transferência', () => {
  const g = Array.from({ length: 30 }, (_, i) => Array.from({ length: (i % 3) + 1 }, () => ({ grupo_id: String(i) }) as Lancamento)), lotes = emLotes(g, 7);
  assert.ok(lotes.every((l) => l.length <= 7) && lotes.flat().length === g.flat().length);
  for (const x of g) assert.equal(lotes.filter((l) => l.some((y) => y.grupo_id === x[0]!.grupo_id)).length, 1);
});

test('conta movida de espaço: fica de fora aqui, e lá a fixa dela não é criada de novo', () => {
  const itens = marcar(combinar(EXTRATO, DESPESAS)).filter((i) => i.tipo !== 'indefinido'), antes = preparar(itens), banco = antes.contas.find((c) => c.nome === 'Banco A')!;
  const aqui = semContas(itens, new Set(['Reserva'])); assert.ok(aqui.length < itens.length && aqui.every((i) => i.conta !== 'Reserva' && i.conta_destino !== 'Reserva'));
  const la = { espacoId: 'loja', contas: [{ ...banco, espaco_id: 'loja' }], series: antes.series.map((s) => ({ ...s, espaco_id: 'loja' })), destinos: { 'Banco A': { id: banco.id }, Reserva: { nova: 'poupanca' as const } } };
  assert.ok(antes.series.length > 1); assert.equal(preparar(itens, { ...la, outrosEspacos: ['fam'] }).series.length, 0); assert.equal(preparar(itens, la).series.length, antes.series.length);
});

test('cartão cadastrado: as compras entram na fatura dele, o que já foi pago vira pagamento, e importar de novo não repete', () => {
  const banco = { ...preparar(marcar(lerTudo([DETALHADO]))).contas[0]!, id: 'banco' }, cartao = { ...banco, id: 'cartao', nome: 'Cartão A', tipo: 'cartao' as const, dia_vencimento: 2, fechamento_regra: 'dias_antes' as const, fechamento_valor: 7, conta_pagamento_id: 'banco', vencimento_util: true };
  const contas = [banco, cartao], destinos = { 'Banco A': { id: 'banco' } }, itens = marcar(lerTudo([DETALHADO])), p = preparar(itens, { contas, destinos }), ls = p.grupos.flat();
  const soma = (conta: string, mes: string) => ls.filter((l) => l.conta_id === conta && l.mes_caixa === mes).reduce((t, l) => t + l.valor, 0);
  assert.deepEqual(p.contas, []);
  assert.deepEqual([soma('cartao', '2026-12'), soma('cartao', '2026-11')], [0, 0], 'fatura paga fecha em zero');
  const pagos = ls.filter((l) => l.tipo === 'pagamento_fatura' && l.conta_id === 'banco').map((l) => [l.valor, l.caixa_em]).sort();
  assert.deepEqual(pagos, [[-3000, '2026-11-02'], [-90010, '2026-12-02']]);
  assert.equal(ls.filter((l) => l.conta_id === 'banco').reduce((t, l) => t + l.valor, 0), preparar(itens).grupos.flat().reduce((t, l) => t + l.valor, 0), 'na conta sai o mesmo dinheiro');
  const fone = ls.find((l) => l.descricao === 'Fone')!;
  assert.deepEqual([fone.conta_id, fone.efetivado_em, fone.vence_em, p.series.find((s) => s.id === fone.serie_id)!.conta_id], ['cartao', '2026-10-20', '2026-12-02', 'cartao']);
  assert.ok([...conferir(marcar(lerTudo([DETALHADO])), ls, () => 'banco', contas).values()].every((s) => s === 'repetido'));
  // Lançada à mão no cartão: avisa que parece a mesma.
  const aMao = ls.filter((l) => l.descricao === 'Padaria').map((l) => ({ ...l, origem_chave: null, importacao_id: null, descricao: 'Pão' }));
  assert.equal(conferir(itens, aMao, () => 'banco', contas).get(itens.find((i) => i.descricao === 'Padaria')!.chave), 'parecido');
  // A fatura já foi paga no app: não paga outra vez.
  const jaPago = ls.filter((l) => l.tipo === 'pagamento_fatura'), soCompra = itens.filter((i) => i.descricao === 'Padaria');
  assert.equal(preparar(soCompra, { contas, destinos, existentes: jaPago }).grupos.flat().filter((l) => l.tipo === 'pagamento_fatura').length, 0);
});

test('fixa no cartão se repete pelo dia da compra', () => {
  const linha = '"Assinatura","30.00","28/11/2026","02/01/2027","","Serviços","","Banco A","","Cartão A","","Assinatura"', [i] = marcar(lerTudo([linha]));
  const banco = { ...preparar(marcar(lerTudo([DETALHADO]))).contas[0]!, id: 'banco' }, cartao = { ...banco, id: 'cartao', nome: 'Cartão A', tipo: 'cartao' as const, dia_vencimento: 2, fechamento_regra: 'dias_antes' as const, fechamento_valor: 7, conta_pagamento_id: 'banco', vencimento_util: false };
  const p = preparar([{ ...i!, recorrencia: 'fixa' }], { contas: [banco, cartao], destinos: { 'Banco A': { id: 'banco' } } }), s = p.series[0]!;
  assert.deepEqual([s.conta_id, s.inicia_em, s.gerada_ate], ['cartao', '2026-11-28', '2026-11']);
  const [seguinte] = gerarFixas(s, [cartao], '2026-12', CTX());
  assert.deepEqual([seguinte!.lancado_em, seguinte!.vence_em], ['2026-12-28', '2027-02-02']);
});
