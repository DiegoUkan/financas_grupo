import assert from 'node:assert/strict';
import { test } from 'node:test';
import { permissoesDaLinha } from '../app/dados/appwrite.ts';
import { exemplo } from '../app/dados/exemplo.ts';
import { atualizar, criar, excluir, novoId } from '../app/dados/servidor.ts';
import { aplicar, inverso } from '../app/dados/otimista.ts';
import { criarSimulado } from '../app/dados/simulado.ts';
import { TABELAS } from '../banco/esquema.ts';
import { bancoPeloNome, iniciais } from '../dominio/bancos.ts';
import { datasDaFatura, faturaDaCompra, resumoDaFatura } from '../dominio/cartao.ts';
import { CATEGORIAS_SUGERIDAS } from '../dominio/categorias-sugeridas.ts';
import { dividir, montarLancamento, montarPagamentoFatura, montarParcelas, montarTransferencia, type Contexto, type Rascunho } from '../dominio/lancamento.ts';
import { ponta, saldosDoExtrato, tituloDoDia, transferencias } from '../dominio/extrato.ts';
import { diaNoMes, diasEntre, fimDoMes, hoje, mesesEntre, nomeDoDia, somarDias, somarMeses } from '../dominio/mes.ts';
import { moverConta } from '../dominio/mover.ts';
import { juntarPorNome, marcarExternas, nomeDaVisao, oQueImpede, padraoDe, semOEspaco, tipoDe } from '../dominio/visao.ts';
import { gastoDoOrcamento, porDia, porRecorrencia, ranking, totalDo } from '../dominio/resumo.ts';
import { limiteUsado, saldoDaConta, saldoGeral, somar } from '../dominio/saldo.ts';
import { agrupar, escreverFiltro, filtrar, filtroDoMes, lerFiltro, paraCsv, saldoPorDia } from '../dominio/relatorio.ts';
import { editarProximos, gerarFixas, ocorrencias, proximosDaSerie } from '../dominio/series.ts';
import type { Categoria, Conta, Serie } from '../dominio/tipos.ts';

const ctx: Contexto = { pessoaId: 'ana', novoId };
const conta = (m: Partial<Conta> = {}): Conta => ({
  id: 'c1', espaco_id: 'e1', dono_id: 'ana', compartilhado: true, nome: 'Banco', tipo: 'corrente', saldo_inicial: 10000, no_total: true, arquivada: false, cor: null, icone: null, ordem: 0,
  limite: null, dia_vencimento: null, fechamento_regra: null, fechamento_valor: null, conta_pagamento_id: null, final_cartao: null, bandeira: null, vencimento_util: false, principal: false, ...m,
});
const cartao = (m: Partial<Conta> = {}) => conta({ id: 'k1', nome: 'Cartão', tipo: 'cartao', saldo_inicial: 0, limite: 100000, dia_vencimento: 10, fechamento_regra: 'dias_antes', fechamento_valor: 7, conta_pagamento_id: 'c1', ...m });
const rascunho = (m: Partial<Rascunho> = {}): Rascunho => ({ tipo: 'despesa', descricao: 'Pão', valor: 500, categoria_id: null, lancado_em: '2026-12-05', vence_em: '2026-12-05', efetivado_em: '2026-12-05', ...m });
const lanc = (r: Partial<Rascunho>, c = conta()) => montarLancamento(rascunho(r), c, ctx);
const serie = (m: Partial<Serie> = {}): Serie => ({ id: 's'.repeat(32), espaco_id: 'e1', dono_id: 'ana', compartilhado: true, tipo: 'fixa', frequencia: 'mensal', lancamento_tipo: 'despesa', descricao: 'Aluguel', valor: -1000, conta_id: 'c1', conta_destino_id: null, categoria_id: null, inicia_em: '2026-10-31', termina_em: null, parcela_inicial: 1, parcelas: null, gerada_ate: null, ativa: true, ...m });

test('datas: vira o ano, acerta o último dia e não escorrega no fuso', () => {
  assert.deepEqual([somarMeses('2026-12', 1), somarMeses('2026-01', -1), somarMeses('2026-05', -17)], ['2027-01', '2025-12', '2024-12']);
  assert.deepEqual(['2026-02', '2028-02', '2026-12', '2026-04'].map(fimDoMes), ['2026-02-28', '2028-02-29', '2026-12-31', '2026-04-30']);
  assert.equal(hoje(new Date(2026, 11, 10, 23, 30)), '2026-12-10'); // 23h30 no Brasil já é dia 11 em UTC
  assert.deepEqual([diaNoMes('2026-02', 31), somarDias('2026-12-31', 1), diasEntre('2026-12-31', '2027-01-02'), mesesEntre('2026-11', '2027-02')], ['2026-02-28', '2027-01-01', 2, 3]);
  assert.deepEqual([nomeDoDia('2026-12-09', '2026-12-10'), nomeDoDia('2026-12-11', '2026-12-10')], ['Ontem', 'Amanhã']);
});

test('lançamento: sinal e espaço seguem a conta, e editar não troca de quem é', () => {
  assert.deepEqual([lanc({}).valor, lanc({ tipo: 'receita' }).valor], [-500, 500]);
  const daBia = conta({ id: 'c2', espaco_id: 'e2', dono_id: 'bia' }), original = lanc({});
  const movido = montarLancamento(rascunho(), daBia, { ...ctx, pessoaId: 'bia' }, original);
  assert.deepEqual([movido.id, movido.espaco_id, movido.dono_id, movido.compartilhado, movido.criado_por], [original.id, 'e2', 'ana', true, 'ana']);
  assert.equal(montarLancamento(rascunho(), daBia, { ...ctx, pessoaId: 'bia' }).dono_id, 'bia'); // novo: de quem lançou
  assert.equal(montarLancamento(rascunho(), conta(), { ...ctx, pessoaId: 'bia' }, original).dono_id, 'ana'); // editar não troca quem criou
  for (const ruim of [{ valor: 0 }, { valor: -1 }, { valor: 1.5 }, { descricao: '  ' }]) assert.throws(() => lanc(ruim));
});

test('saldos: o previsto soma só o que vence no mês, sem atrasado antigo nem mês seguinte, e desconta a fatura aberta', () => {
  const l = [
    lanc({ efetivado_em: '2026-11-30', valor: 1000 }), lanc({ tipo: 'receita', valor: 5000 }),
    lanc({ efetivado_em: null, vence_em: '2026-10-11', valor: 700 }), // atrasado
    lanc({ efetivado_em: null, vence_em: '2026-12-31', valor: 300 }), lanc({ efetivado_em: null, vence_em: '2027-01-01', valor: 9999 }),
  ];
  const no = (mes: string) => saldoDaConta(conta(), somar(l, mes, '2026-12-10'));
  assert.deepEqual(no('2026-12'), { inicial: 9000, atual: 14000, previsto: 13700 });
  assert.deepEqual([no('2026-10').previsto, no('2026-11').previsto], [9300, 9000], 'mês que passou: só o que ficou pendente nele');
  assert.equal(no('2027-01').previsto, 14000 - 300 - 9999, 'mês que vem: junta o que falta deste');
  const comCartao = [...l, lanc({ valor: 2000, lancado_em: '2026-11-20' }, cartao())], s = somar(comCartao, '2026-12', '2026-12-10'), contas = [conta(), cartao(), conta({ id: 'y', no_total: false })];
  assert.deepEqual(saldoGeral(contas, s), { inicial: 9000, atual: 14000, previsto: 11700 });
  assert.equal(saldoDaConta(conta(), s, contas).previsto, 11700);
  assert.equal(limiteUsado(cartao(), s), 2000);
});

test('cartão: a compra cai na fatura certa', () => {
  const k = cartao(); // vence dia 10, fecha 7 dias antes: dia 3
  assert.deepEqual(datasDaFatura(k, '2026-12'), { mes: '2026-12', fecha_em: '2026-12-03', vence_em: '2026-12-10' });
  assert.deepEqual(['2026-12-02', '2026-12-03', '2026-12-31', '2026-11-03'].map((d) => faturaDaCompra(k, d).mes), ['2026-12', '2027-01', '2027-01', '2026-12']);
  const fixo = cartao({ fechamento_regra: 'dia_fixo', fechamento_valor: 28, dia_vencimento: 5 });
  assert.deepEqual(datasDaFatura(fixo, '2027-01'), { mes: '2027-01', fecha_em: '2026-12-28', vence_em: '2027-01-05' });
  // Data confirmada vale mais que a regra.
  const certa = { id: 'f', espaco_id: 'e1', dono_id: 'ana', compartilhado: true, conta_id: 'k1', mes: '2026-12', fecha_em: '2026-12-05', vence_em: '2026-12-12' };
  assert.equal(faturaDaCompra(k, '2026-12-04', [certa]).vence_em, '2026-12-12');
  const compra = lanc({ lancado_em: '2026-12-04', efetivado_em: null }, k);
  assert.deepEqual([compra.vence_em, compra.efetivado_em, compra.mes_caixa, compra.mes_compra], ['2027-01-10', '2026-12-04', '2027-01', '2026-12']);
});

test('fatura: aberta, fechada, atrasada e paga; pagamento não muda o total gasto', () => {
  const k = cartao(), compras = [lanc({ valor: 3000, lancado_em: '2026-11-20' }, k), lanc({ valor: 1001, lancado_em: '2026-11-21' }, k)];
  const r = (dia: string, l = compras) => { const { total, falta, situacao } = resumoDaFatura(k, '2026-12', l, dia); return [total, falta, situacao]; };
  assert.deepEqual([r('2026-12-02'), r('2026-12-03'), r('2026-12-11')], [[4001, 4001, 'aberta'], [4001, 4001, 'fechada'], [4001, 4001, 'atrasada']]);
  const pago = montarPagamentoFatura({ valor: 4001, dia: '2026-12-12', fatura: datasDaFatura(k, '2026-12') }, k, conta(), ctx);
  assert.deepEqual(r('2026-12-13', [...compras, ...pago]), [4001, 0, 'paga']);
  assert.equal(pago[0].valor + pago[1].valor, 0);
  assert.equal(totalDo([...compras, ...pago], 'despesa'), 4001);
  const s = somar([...compras, ...pago], '2026-12', '2026-12-13');
  assert.deepEqual(saldoDaConta(conta(), s, [conta(), k]), { inicial: 10000, atual: 5999, previsto: 5999 });
  assert.equal(limiteUsado(k, s), 0);
});

test('parcelas: não perdem centavo, andam uma fatura por vez e podem começar no meio', () => {
  assert.deepEqual(dividir(10000, 3), [3334, 3333, 3333]);
  const k = montarParcelas(rascunho({ lancado_em: '2026-12-04' }), dividir(10000, 3), 1, cartao(), ctx, 'serie');
  assert.deepEqual(k.map((l) => [l.mes_caixa, l.valor, l.parcela, l.parcelas]), [['2027-01', -3334, 1, 3], ['2027-02', -3333, 2, 3], ['2027-03', -3333, 3, 3]]);
  const c = montarParcelas(rascunho({ vence_em: '2026-12-31', efetivado_em: '2026-12-31' }), [100, 100, 100], 4, conta(), ctx, 'serie');
  assert.deepEqual(c.map((l) => [l.vence_em, l.parcela, l.parcelas, !!l.efetivado_em]), [['2026-12-31', 4, 6, true], ['2027-01-31', 5, 6, false], ['2027-02-28', 6, 6, false]]);
  // Editar a descrição da parcela 3 não a devolve para a primeira fatura.
  assert.equal(montarLancamento(rascunho({ lancado_em: '2026-12-04', descricao: 'Outra' }), cartao(), ctx, k[2]).mes_caixa, '2027-03');
  assert.throws(() => montarParcelas(rascunho(), Array(99).fill(1), 1, conta(), ctx, 's'));
});

test('transferência: sai de uma, entra na outra, sem mudar o total', () => {
  const cats = { categoria_saida: 'pro', categoria_entrada: 'sal' }, r = { descricao: '', valor: 700, lancado_em: '2026-12-05', vence_em: '2026-12-05', efetivado_em: '2026-12-05', ...cats };
  const [a, b] = montarTransferencia(r, conta(), conta({ id: 'c2', espaco_id: 'e2' }), ctx);
  assert.deepEqual([a.valor, b.valor, a.grupo_id === b.grupo_id, a.espaco_id, b.espaco_id, a.descricao], [-700, 700, true, 'e1', 'e2', 'Transferência']);
  // Entre espaços cada lado tem a sua categoria; no mesmo espaço, nenhuma.
  assert.deepEqual([a.categoria_id, b.categoria_id], ['pro', 'sal']);
  assert.deepEqual(montarTransferencia(r, conta(), conta({ id: 'c2' }), ctx).map((l) => l.categoria_id), [null, null]);
  // Só conta como gasto ou ganho quando o outro lado não está na visão.
  assert.deepEqual([marcarExternas([a, b]).map(tipoDe), marcarExternas([a]).map(tipoDe), marcarExternas([b]).map(tipoDe)], [['transferencia', 'transferencia'], ['despesa'], ['receita']]);
  assert.equal(totalDo([a, b], 'despesa') + totalDo([a, b], 'receita'), 0);
  assert.throws(() => montarTransferencia({ descricao: '', valor: 700, lancado_em: '2026-12-05', vence_em: '2026-12-05', efetivado_em: null }, conta(), conta(), ctx));
});

test('fixas: dia 31 se ajusta, não gera em dobro e respeita o fim', () => {
  assert.deepEqual(ocorrencias(serie(), null, '2027-02'), ['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28']);
  assert.deepEqual(ocorrencias(serie({ termina_em: '2026-12-30' }), '2026-10', '2027-02'), ['2026-11-30']);
  assert.deepEqual(ocorrencias(serie({ frequencia: 'quinzenal', inicia_em: '2026-12-04' }), null, '2026-12'), ['2026-12-04', '2026-12-18']);
  const [um, dois] = [gerarFixas(serie(), [conta()], '2026-12', ctx), gerarFixas(serie(), [conta()], '2026-12', ctx)];
  assert.deepEqual(um.map((l) => l.id), dois.map((l) => l.id));
  assert.equal(new Set(um.map((l) => l.id)).size, 3);
  const t = gerarFixas(serie({ lancamento_tipo: 'transferencia', conta_destino_id: 'c2' }), [conta(), conta({ id: 'c2' })], '2026-10', ctx);
  assert.ok(t.length === 2 && t.every((l) => l.id.length <= 36) && t[0]!.grupo_id === t[1]!.grupo_id);
  assert.deepEqual(gerarFixas(serie({ ativa: false }), [conta()], '2026-12', ctx), []);
});

test('ranking, recorrência e orçamento somam pela categoria principal', () => {
  const cat = (id: string, pai_id: string | null = null): Categoria => ({ id, pai_id, espaco_id: 'e1', nome: id, tipo: 'despesa', cor: '#123456', icone: null, arquivada: false, espacos: [], conferir: false });
  const cats = [cat('casa'), cat('luz', 'casa'), cat('lazer')];
  const ls = [lanc({ valor: 100, categoria_id: 'casa' }), lanc({ valor: 200, categoria_id: 'luz' }), lanc({ valor: 100, categoria_id: 'lazer' }), { ...lanc({ valor: 50, categoria_id: 'lazer' }), valor: 50 }, lanc({ valor: 50 }), lanc({ tipo: 'receita', valor: 900 })];
  assert.deepEqual(ranking(ls, cats, 'despesa').map((f) => [f.id, f.total]), [['casa', 300], ['lazer', 50], ['sem-categoria', 50]]);
  assert.deepEqual(ranking(ls, cats, 'despesa', 'casa').map((f) => [f.id, f.total]), [['luz', 200], ['casa', 100]]);
  assert.deepEqual(porRecorrencia([...ls, { ...lanc({ valor: 10 }), serie_id: 's' }, { ...lanc({ valor: 20 }), serie_id: 's', parcelas: 2 }], 'despesa'), { fixa: 10, parcelada: 20, variavel: 400 });
  assert.equal(porDia(ls, 'despesa', '2026-12')[4], 400);
  const orc = { id: 'o', espaco_id: 'e1', dono_id: 'ana', compartilhado: true, nome: 'Casa', categoria_ids: ['casa'], valor: 1000, base: 'caixa' as const, mes_inicio: '2026-01', mes_fim: null, espacos: [] };
  const deOutro = { ...lanc({ valor: 70, categoria_id: 'luz' }), espaco_id: 'e2' }, pendente = lanc({ valor: 30, categoria_id: 'luz', efetivado_em: null });
  assert.deepEqual(gastoDoOrcamento(orc, [...ls, deOutro, pendente], cats, '2026-12'), { pago: 300, previsto: 330, porEspaco: new Map([['e1', 300]]) });
  // O conjunto soma os espaços dele e separa o que saiu de cada um.
  const junto = { ...orc, espaco_id: 'fam', espacos: ['e1', 'e2'] };
  assert.deepEqual(gastoDoOrcamento(junto, [...ls, deOutro, pendente], cats, '2026-12'), { pago: 370, previsto: 400, porEspaco: new Map([['e1', 300], ['e2', 70]]) });
});

test('permissões: quem é do espaço vê, só quem pode mexer muda, e nunca aberto a todos', () => {
  const p = permissoesDaLinha(conta());
  assert.deepEqual(p, ['read("team:e1")', 'update("team:e1/mexer")', 'delete("team:e1/mexer")']);
  assert.ok(permissoesDaLinha({ espaco_id: 'fam' }).every((x) => x.includes('team:fam'))); // categoria da família
  assert.ok(!p.some((x) => /any|users/.test(x)));
});

test('visão: abre nos espaços da pessoa, o padrão salvo vale enquanto existir, e soma pelo nome', () => {
  const e = (id: string, dono: string) => ({ id, nome: id, familia: 'fam', dono, nivel: 'dono' as const }), todos = [e('casa', 'ana'), e('empresa', 'ana'), e('dele', 'bia')];
  assert.deepEqual(padraoDe({ id: 'ana', visao: [] }, todos), ['casa', 'empresa']);
  assert.deepEqual(padraoDe({ id: 'ana', visao: ['casa', 'dele', 'apagado'] }, todos), ['casa', 'dele']);
  assert.deepEqual(padraoDe({ id: 'ana', visao: ['apagado'] }, todos), ['casa', 'empresa']);
  assert.deepEqual(padraoDe({ id: 'novo', visao: [] }, todos), ['casa', 'empresa', 'dele']);
  assert.deepEqual([nomeDaVisao(todos.slice(0, 1), todos), nomeDaVisao(todos.slice(0, 2), todos), nomeDaVisao(todos, todos)], ['casa', 'casa + empresa', 'Todos os espaços']);
  assert.deepEqual(juntarPorNome([{ nome: 'Alimentação' }, { nome: 'alimentacao ' }, { nome: 'Lazer' }]).map((g) => g.length), [2, 1]);
});

test('excluir espaço: só vazio, e a família deixa de apontar para ele', async () => {
  assert.deepEqual([oQueImpede({}), oQueImpede({ contas: 1 }), oQueImpede({ contas: 3, lancamentos: 120, faturas: 2 }), oQueImpede({ importacoes: 1 })], ['', '1 conta ou cartão', '3 contas e cartões e 120 lançamentos', 'registros antigos']);
  const c = (id: string, espacos: string[]): Categoria => ({ id, espaco_id: 'fam', nome: id, tipo: 'despesa', pai_id: null, cor: '#000000', icone: null, arquivada: false, espacos, conferir: false });
  const o = (id: string, espacos: string[]) => ({ id, espaco_id: 'fam', dono_id: 'ana', compartilhado: true, nome: id, categoria_ids: [], valor: 1, base: 'caixa' as const, mes_inicio: '2026-01', mes_fim: null, espacos });
  const ops = semOEspaco('x', [c('todas', []), c('duas', ['x', 'y']), c('so', ['x'])], [o('tres', ['x', 'y', 'z']), o('dois', ['x', 'y']), o('um', ['x'])]);
  assert.deepEqual(ops.map((p) => (p.acao === 'excluir' ? [p.id, 'excluir'] : [p.linha.id, p.linha.espaco_id, (p.linha as { espacos: string[] }).espacos, (p.linha as { arquivada?: boolean }).arquivada])), [
    ['duas', 'fam', ['y'], false], ['so', 'fam', [], true], ['tres', 'fam', ['y', 'z'], undefined], ['dois', 'y', [], undefined], ['um', 'excluir'],
  ]);
  const mapa = { familia: 'fam', gente: [], espacos: [{ id: 'e1', nome: 'Casa', familia: 'fam', dono: 'ana', nivel: 'dono' as const }, { id: 'vazio', nome: 'Vazio', familia: 'fam', dono: 'ana', nivel: 'dono' as const }, { id: 'dele', nome: 'Dele', familia: 'fam', dono: 'bia', nivel: 'mexer' as const }] };
  const s = criarSimulado(memoria(), { mapa, categorias: [c('so', ['vazio'])] }); await s.entrar('a@exemplo.test', 'x');
  await s.gravar([criar('contas', conta())]);
  await assert.rejects(s.excluirEspaco('e1', 'fam'), /ainda tem 1 conta ou cartão/);
  await assert.rejects(s.excluirEspaco('dele', 'fam'), /Só quem criou/);
  assert.deepEqual(await s.oQueTem('vazio'), {});
  await s.excluirEspaco('vazio', 'fam');
  assert.deepEqual([(await s.mapa('ana')).espacos.map((e) => e.id), (await s.listar('categorias', ['fam']))[0]!.arquivada], [['e1', 'dele'], true]);
});

test('bancos: acha pelo nome, com ou sem acento', () => {
  assert.deepEqual(['Conta Itau', 'cartão nubank', 'Banco do Brasil', 'Banco Inter', 'Carteira'].map((n) => bancoPeloNome(n)?.nome), ['Itaú', 'Nubank', 'Banco do Brasil', 'Inter', undefined]);
  assert.deepEqual([iniciais('Nubank'), iniciais('Minha carteira azul')], ['nu', 'MC']);
});

test('o que o app grava cabe nas colunas do banco', () => {
  const dados = exemplo('2026-12-10');
  for (const [tabela, linhas] of Object.entries(dados)) {
    const cols = new Map(TABELAS.find((t) => t.id === tabela)!.colunas.map((c) => [c.chave, c]));
    for (const linha of linhas as Record<string, unknown>[]) {
      assert.deepEqual(Object.keys(linha).filter((k) => k !== 'id' && !cols.has(k)), [], `${tabela}: campo que não existe no banco`);
      for (const c of cols.values()) {
        const v = linha[c.chave];
        if (c.obrigatoria) assert.ok(v !== null && v !== undefined, `${tabela}: falta ${c.chave}`);
        if (c.tipo === 'varchar' && typeof v === 'string') assert.ok(v.length <= c.tamanho, `${tabela}.${c.chave} não cabe: ${v}`);
        if (c.tipo === 'opcao' && v != null) assert.ok(c.opcoes.includes(v as string), `${tabela}.${c.chave}: ${String(v)}`);
      }
      assert.ok(String(linha.id).length <= 36);
    }
  }
  assert.ok(CATEGORIAS_SUGERIDAS.reduce((s, c) => s + 1 + c.filhas.length, 0) <= 100, 'as categorias sugeridas precisam caber em uma gravação');
});

test('demonstração: grava tudo ou nada, repete sem duplicar e não grava onde só pode ver', async () => {
  const m = new Map<string, string>(), mapa = { familia: 'fam', gente: [], espacos: [{ id: 'e1', nome: 'Casa', familia: 'fam', dono: 'ana', nivel: 'dono' as const }, { id: 'e2', nome: 'Dele', familia: 'fam', dono: 'bia', nivel: 'ver' as const }] };
  const s = criarSimulado({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }, { mapa });
  await s.entrar('a@exemplo.test', 'x');
  await s.gravar([criar('contas', conta())]);
  await assert.rejects(s.gravar([criar('contas', conta({ id: 'c2', espaco_id: 'e2' }))]), /permissão/);
  assert.deepEqual((await s.listar('contas', ['e1', 'e2'])).map((c) => c.id), ['c1']);
  const l = lanc({ efetivado_em: null, vence_em: '2026-10-11' }), dezembro = { de: '2026-12-01', ate: '2026-12-31' };
  await s.gravar([criar('lancamentos', l), criar('lancamentos', lanc({}))]);
  await s.gravar([criar('lancamentos', l)]);
  assert.equal((await s.pendentes(['e1'], '2026-12-31')).length, 1);
  assert.equal((await s.lancamentos(['e1'], dezembro)).length, 1);
  assert.equal((await s.lancamentos(['e2'], dezembro)).length, 0);
  await assert.rejects(s.gravar([excluir('lancamentos', l.id), atualizar('lancamentos', lanc({}))]));
  assert.equal((await s.pendentes(['e1'], '2026-12-31')).length, 1); // nada foi gravado pela metade
  await s.gravar([excluir('lancamentos', l.id)]);
  assert.equal((await s.pendentes(['e1'], '2026-12-31')).length, 0);
});

test('editar este e os próximos: leva valor, conta e dia, e não mexe no que já foi pago', () => {
  const s = serie({ gerada_ate: '2027-01' }), ls = gerarFixas(serie(), [conta()], '2027-01', ctx); // 31/10, 30/11, 31/12 e 31/01
  const pagos = ls.map((l, i) => (i === 3 ? { ...l, efetivado_em: '2027-01-31' } : l)), novo = montarLancamento(rascunho({ descricao: 'Aluguel novo', valor: 1500, lancado_em: '2026-11-05', vence_em: '2026-11-05', efetivado_em: null }), conta({ id: 'c2' }), ctx, pagos[1]);
  const prox = proximosDaSerie(pagos[1]!, pagos, false);
  assert.deepEqual(prox.map((l) => l.vence_em), ['2026-12-31']);
  const r = editarProximos(novo, prox, s, conta({ id: 'c2' }), ctx);
  assert.deepEqual(r.linhas.map((l) => [l.id, l.vence_em, l.lancado_em, l.valor, l.conta_id, l.descricao, l.mes_caixa]), [[ls[2]!.id, '2026-12-05', '2026-12-05', -1500, 'c2', 'Aluguel novo', '2026-12']]);
  assert.deepEqual([r.serie!.valor, r.serie!.inicia_em, r.serie!.conta_id, r.serie!.gerada_ate], [-1500, '2026-11-05', 'c2', '2027-01']);
  assert.deepEqual(gerarFixas(r.serie!, [conta({ id: 'c2' })], '2027-02', ctx).map((l) => l.vence_em), ['2027-02-05']); // continua de onde parou, no dia novo
});

test('tela otimista: o que se vê na hora é igual ao que o servidor responde, e desfazer volta ao começo', () => {
  const a = lanc({}), b = lanc({ valor: 900, efetivado_em: null, vence_em: '2026-12-20' }), c = lanc({ valor: 100 }), antes = [a, b], mes = '2026-12';
  const b2 = montarLancamento(rascunho({ valor: 700, vence_em: '2027-01-03', efetivado_em: null }), conta(), ctx, b), ops = [criar('lancamentos', c), atualizar('lancamentos', b2), excluir('lancamentos', a.id)], depois = [b2, c], antigos = new Map(antes.map((l) => [l.id, l]));
  const ids = (x: unknown) => (x as { id: string }[]).map((l) => l.id).sort(), zeros = (x: ReturnType<typeof somar>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v['c1'] ?? 0]));
  assert.deepEqual(zeros(aplicar(['l', 'e1', 'somas', mes], somar(antes, mes), ops, antigos) as ReturnType<typeof somar>), zeros(somar(depois, mes)));
  assert.deepEqual(ids(aplicar(['l', 'e1', 'periodo', '2026-12-01', '2026-12-31', 'caixa_em'], antes, ops, antigos)), [c.id]);
  assert.deepEqual(ids(aplicar(['l', 'e1', 'pendentes', '2027-01-31'], [b], ops, antigos)), [b.id]);
  assert.equal(aplicar(['l', 'outro', 'somas', mes], 'igual', [criar('lancamentos', c)], antigos), 'igual'); // outro espaço não muda
  assert.deepEqual(ids(aplicar(['l', 'e0,e1', 'periodo', '2026-12-01', '2026-12-31', 'caixa_em'], antes, ops, antigos)), [c.id]); // vários espaços somados
  const volta = inverso(ops, (_, id) => antigos.get(id))!, agora = new Map(depois.map((l) => [l.id, l]));
  assert.deepEqual(ids(aplicar(['l', 'e1', 'periodo', '2026-12-01', '2026-12-31', 'caixa_em'], [c], volta, agora)), ids(antes));
  assert.equal(inverso([excluir('lancamentos', 'x')], () => undefined), null);
});

test('relatório: filtros, grupos, endereço e planilha', () => {
  const cats: Categoria[] = [{ id: 'ali', nome: 'Alimentação', pai_id: null }, { id: 'mer', nome: 'Mercado', pai_id: 'ali' }].map((c) => ({ espaco_id: 'e1', tipo: 'despesa', cor: '#7e57c2', icone: null, arquivada: false, espacos: [], conferir: false, ...c }));
  const ls = [lanc({ categoria_id: 'mer', valor: 3000, descricao: 'Feira' }), lanc({ categoria_id: 'ali', valor: 1000 }), lanc({ valor: 500, efetivado_em: null }), lanc({ tipo: 'receita', valor: 9000 }), ...montarTransferencia({ descricao: 'T', valor: 700, lancado_em: '2026-12-05', vence_em: '2026-12-05', efetivado_em: '2026-12-05' }, conta(), conta({ id: 'c2' }), ctx)];
  const f = filtroDoMes('2026-12'), total = (m: Partial<typeof f>) => filtrar(ls, { ...f, ...m }, cats).reduce((t, l) => t + l.valor, 0);
  assert.deepEqual([total({}), total({ categorias: ['ali'] }), total({ categorias: ['mer'] }), total({ categorias: ['sem-categoria'] }), total({ situacao: 'pendentes' }), total({ tipo: 'todos' }), total({ texto: 'FEÍRA' }), total({ de: '2027-01-01', ate: '2027-01-31' })], [-4500, -4000, -3000, -500, -500, 4500, -3000, 0]);
  assert.deepEqual(agrupar(filtrar(ls, f, cats), f, cats, [conta()]).map((g) => [g.nome, g.saidas]), [['Alimentação', 4000], ['Sem categoria', 500]]);
  const g = { ...f, categorias: ['mer', 'ali'], agrupar: 'mes' as const, de: '2026-01-01' };
  assert.deepEqual(lerFiltro(escreverFiltro(g, '2026-12'), '2026-12'), g);
  assert.equal(escreverFiltro(f, '2026-12').toString(), '');
  assert.deepEqual(lerFiltro(new URLSearchParams('tipo=hack&de=ontem&ordem=valor'), '2026-12'), { ...f, ordem: 'valor' });
  const csv = paraCsv([lanc({ descricao: '=SOMA(A1);"x"', valor: 123456 })], cats, [conta()]);
  assert.match(csv, /'=SOMA\(A1\);""x""/); assert.match(csv, /;-1234,56;/);
});

test('saldo dia a dia termina no previsto, com fatura no vencimento e atrasado em hoje', () => {
  const k = cartao(), contas = [conta(), k], hojeIso = '2026-12-10';
  const todos = [lanc({ valor: 1000, lancado_em: '2026-12-02', vence_em: '2026-12-02', efetivado_em: '2026-12-02' }), lanc({ valor: 200, vence_em: '2026-12-20', efetivado_em: null }), lanc({ valor: 300, vence_em: '2026-12-04', efetivado_em: null }), lanc({ valor: 50, vence_em: '2026-11-04', efetivado_em: null }), lanc({ valor: 4000, lancado_em: '2026-11-20', vence_em: '', efetivado_em: null }, k)];
  const doMes = todos.filter((l) => l.mes_caixa === '2026-12'), s = somar(todos, '2026-12', hojeIso), f = resumoDaFatura(k, '2026-12', doMes, hojeIso), d = saldoPorDia(contas, s, doMes, [f], '2026-12', hojeIso);
  assert.equal(d.length, 31);
  assert.deepEqual([d[0], d[1], d[8], d[9], d[19], d[30]], [10000, 9000, 9000, 4700, 4500, 4500]); // dia 10: fatura de 40,00 e atrasado de 3,00; o de novembro fica fora
  assert.equal(d[30], saldoGeral(contas, s).previsto);
});

test('extrato: a transferência aparece pelo lado da conta aberta, e na lista geral pelo lado que entra no total', () => {
  const t = (de: string, para: string) => transferencias(montarTransferencia({ descricao: 'T', valor: 700, lancado_em: '2026-12-05', vence_em: '2026-12-05', efetivado_em: null }, conta({ id: de }), conta({ id: para }), ctx)).values().next().value!;
  const dentro = (id: string) => id !== 'fora', ver = (de: string, para: string, aberta: string | null = null) => { const p = ponta(t(de, para), aberta, dentro); return [p.l.conta_id, p.l.valor, p.neutra]; };
  assert.deepEqual([ver('c1', 'c2', 'c1'), ver('c1', 'c2', 'c2')], [['c1', -700, false], ['c2', 700, false]]);
  assert.deepEqual([ver('c1', 'fora'), ver('fora', 'c1'), ver('c1', 'c2')], [['c1', -700, false], ['c1', 700, false], ['c1', -700, true]]);
  // A outra conta pode ser particular de outra pessoa: só existe uma ponta.
  const so = { entra: t('c1', 'c2').entra! }; assert.equal(ponta(so, null, dentro).l.valor, 700);
});

test('extrato: saldo no fim de cada dia conta o pendente, e o título do dia diz o mês quando é outro', () => {
  const s = saldosDoExtrato(1000, [{ caixa_em: '2026-12-10', valor: -300 }, { caixa_em: '2026-12-02', valor: 500 }, { caixa_em: '2026-12-10', valor: -100 }]);
  assert.deepEqual([...s], [['2026-12-02', 1500], ['2026-12-10', 1100]]);
  const t = (dia: string) => tituloDoDia(dia, '2026-12', '2026-12-10');
  assert.deepEqual(['2026-12-10', '2026-12-09', '2026-12-01', '2026-07-15', '2025-07-15'].map(t), ['10 • quinta-feira (hoje)', '09 • quarta-feira (ontem)', '01 • terça-feira', '15 de julho • quarta-feira', '15 de julho de 2025 • terça-feira']);
});

const memoria = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

test('mover conta: leva histórico e fixas, usa as categorias da família e pode continuar se parar no meio', async () => {
  const dados = exemplo('2026-12-10'), mapa = { familia: 'fam', gente: [], espacos: [{ id: 'casa', nome: 'Casa', familia: 'fam', dono: 'ana', nivel: 'dono' as const }, { id: 'loja', nome: 'Loja', familia: 'fam', dono: 'ana', nivel: 'dono' as const }] };
  const s = criarSimulado(memoria(), { ...dados, sessao: { id: 'ana', nome: 'Ana', email: '', visao: [] }, mapa });
  const c = dados.contas.find((x) => x.id === 'itau')!, lado = async (e: string) => ({ contas: await s.listar('contas', [e]), categorias: await s.listar('categorias', ['fam', e]) });
  const plano = async () => moverConta(c, { id: 'loja', ...(await lado('loja')) }, { ...(await lado('casa')), series: await s.listar('series', ['casa']), faturas: await s.listar('faturas', ['casa']), metas: await s.listar('metas', ['casa']), lancamentos: await s.ligados('conta_id', c.id) }, novoId, true);
  const antes = await s.ligados('conta_id', c.id), fixas = (await s.listar('series', ['casa'])).filter((x) => x.conta_id === c.id).length, p = await plano();
  assert.equal(p.impedimento, null); assert.deepEqual([p.lancamentos, p.categorias.length, p.ops.at(-1)!.tabela], [antes.length, 0, 'contas']); assert.ok(antes.length > 5 && fixas > 0);
  // Parou depois de parte dos lançamentos: mover de novo termina.
  await s.gravar(p.ops.slice(0, 3));
  const q = await plano(); assert.equal(q.lancamentos, antes.length - 3); await s.gravar(q.ops);
  const la = await lado('loja'), ls = await s.ligados('conta_id', c.id);
  assert.deepEqual([la.contas.map((x) => x.id), (await lado('casa')).contas.some((x) => x.id === c.id)], [['itau'], false]);
  assert.deepEqual([ls.length, ls.every((l) => l.espaco_id === 'loja'), ls.reduce((t, l) => t + l.valor, 0)], [antes.length, true, antes.reduce((t, l) => t + l.valor, 0)]);
  for (const l of antes) assert.equal(ls.find((x) => x.id === l.id)!.categoria_id, l.categoria_id, l.descricao);
  assert.equal((await s.listar('series', ['loja'])).length, fixas);
});

test('mover conta: transferência fixa entre espaços continua, cartão que fica perde a conta de pagamento', () => {
  const d = exemplo('2026-12-10'), mover = (id: string) => moverConta(d.contas.find((c) => c.id === id)!, { id: 'loja', contas: [], categorias: [] }, d, novoId, false);
  assert.equal(mover('reserva').impedimento, null);
  const cartao = d.contas.find((c) => c.tipo === 'cartao' && c.conta_pagamento_id === 'itau')!, p = mover('itau'), contas = p.ops.filter((o) => o.tabela === 'contas').map((o) => (o as { linha: Conta }).linha);
  assert.deepEqual(contas.map((c) => [c.id, c.espaco_id, c.conta_pagamento_id, c.no_total]), [[cartao.id, 'casa', null, true], ['itau', 'loja', null, false]]);
});
