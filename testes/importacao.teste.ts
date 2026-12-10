// Dados inventados: extrato real não entra nos testes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centavos, dataIso, datasCalculadas } from '../dominio/lancamento.ts';
import { combinar, corrigirAcentos, lerDespesas } from '../importacao/minhas-financas.ts';
import type { Lancamento } from '../dominio/tipos.ts';
import { conferir, emLotes, juntarArquivos, marcar, montar, parcelasQueFaltam, type Item } from '../importacao/preparar.ts';

const CAB = 'Descrição,Valor,Encargos,Lançamento,Vencimento,Efetivação,Recorrência,Parcela,Parcelas,Categoria,Subcategoria,Cartão,Conta,Observações,Tags';
const DESPESAS = [CAB,
  'Sofá  3/8,200,0,13/05/2026 10:21,10/12/2026,-,Parcelada (mensal),3,8,Moradia,Mobília,-,Banco A,,Sala',
  'Café,0.85,0,08/12/2026 8:01,08/12/2026,08/12/2026,Nenhuma,0,0,Alimentação,Café,-,Banco A,,',
  'Café,0.85,0,08/12/2026 9:30,08/12/2026,08/12/2026,Nenhuma,0,0,Alimentação,Café,-,Banco A,,',
  'Posto,122.16,0,04/12/2026 18:35,04/12/2026,04/12/2026,Nenhuma,0,0,Carro,Combustível,-,Banco A,,',
  'Posto,320,0,04/12/2026 18:35,04/12/2026,04/12/2026,Nenhuma,0,0,Carro,Manutenção,-,Banco A,,',
  'Cartão A,900.10,0,02/12/2026 9:53,02/12/2026,02/12/2026,Nenhuma,0,0,-,-,Cartão A,Banco A,,',
  'Luz,100,2.50,01/11/2026 9:53,15/11/2026,-,Fixa mensal,0,0,Moradia,Fixas,-,Banco A,,',
].join('\r\n');
const EXTRATO = [
  'Salário,2000,14/10/2024,30/12/2026,,Fixa mensal,Salário,Banco A,,,',
  'Reserva,400,02/07/2025,28/12/2026,,,,Banco A ➞ Reserva,,,',
  'Sofá 3/8,200,13/05/2026,10/12/2026,,Moradia,Mobília,Banco A,,,',
  'Café,0.85,08/12/2026,08/12/2026,08/12/2026,Alimentação,Café,Banco A,,,',
  'Café,0.85,08/12/2026,08/12/2026,08/12/2026,Alimentação,Café,Banco A,,,',
  'Posto,442.16,04/12/2026,04/12/2026,04/12/2026,Carro,Combustível,Banco A,,,#Posto',
  'Cartão A,900.1,02/12/2026,02/12/2026,02/12/2026,,,Banco A,,,',
  'Salário,1900,14/10/2024,30/01/2027,,Fixa mensal,Salário,Banco A,,,',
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
  assert.deepEqual(posto[0]!.divisao!.map((p) => [p.valor, p.subcategoria]), [[-12216, 'Combustível'], [-32000, 'Manutenção']]);
  assert.deepEqual(r.find((i) => i.descricao === 'Sofá'), { ...lerDespesas(DESPESAS)[0], parcela: 3, parcelas: 8 });
  assert.equal(r.find((i) => i.descricao === 'Luz')!.valor, -10250); // só nas despesas, com encargos
  assert.deepEqual(de('indefinido').map((i) => i.vence_em), ['2027-01-30']); // mês sem despesas: não chuta
});

test('só o extrato: não inventa entrada nem saída', () => {
  assert.ok(combinar(EXTRATO, null).every((i) => i.tipo === 'transferencia' || (i.tipo === 'indefinido' && i.confirmar)));
});

// Da leitura até o que é gravado.
const CTX = () => { let n = 0; return { pessoaId: 'ana', novoId: () => `id${++n}` }; };
const preparar = (itens: Item[], mais: Partial<Parameters<typeof montar>[1]> = {}) => montar(itens, { espacoId: 'fam', ctx: CTX(), importacaoId: 'imp', contas: [], categorias: [], series: [], destinos: { 'Banco A': { nova: 'corrente' }, Reserva: { nova: 'poupanca' } }, compartilhado: true, repetirFixas: true, ...mais });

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
  const proximo = marcar(lerDespesas([CAB, 'Sofá  4/8,200,0,13/05/2026 10:21,10/01/2027,-,Parcelada (mensal),4,8,Moradia,Mobília,-,Banco A,,Sala'].join('\n')));
  assert.equal(conferir(proximo, ls, () => null).get(proximo[0]!.chave), 'repetido');
});

test('lotes nunca separam os dois lados de uma transferência', () => {
  const g = Array.from({ length: 30 }, (_, i) => Array.from({ length: (i % 3) + 1 }, () => ({ grupo_id: String(i) }) as Lancamento)), lotes = emLotes(g, 7);
  assert.ok(lotes.every((l) => l.length <= 7) && lotes.flat().length === g.flat().length);
  for (const x of g) assert.equal(lotes.filter((l) => l.some((y) => y.grupo_id === x[0]!.grupo_id)).length, 1);
});
