import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exemplo, MAPA, MEMBROS, PESSOA } from '../app/dados/exemplo.ts';
import { executar, type Acesso } from '../app/dados/ferramentas.ts';
import { atualizarAcesso } from '../app/dados/ia-base.ts';
import { novoId } from '../app/dados/servidor.ts';
import { criarSimulado } from '../app/dados/simulado.ts';
import type { Lancamento, Operacao } from '../dominio/tipos.ts';

const HOJE = '2026-12-10';
async function cenario() {
  const m = new Map<string, string>(), s = criarSimulado({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }, { sessao: PESSOA, mapa: MAPA, membros: MEMBROS, ...exemplo(HOJE) }), ids = ['fam', ...MAPA.espacos.map((e) => e.id)];
  await s.entrar('a@exemplo.test', 'x');
  const [contas, categorias, faturas, orcamentos, metas, depositos] = await Promise.all([s.listar('contas', ids), s.listar('categorias', ids), s.listar('faturas', ids), s.listar('orcamentos', ids), s.listar('metas', ids), s.listar('metas_depositos', ids)]);
  const a: Acesso = { s, nome: 'Ana', todos: MAPA.espacos, vendo: [MAPA.espacos[0]!], familia: 'fam', gente: MAPA.gente, contas, categorias, faturas, orcamentos, metas, depositos, ctx: { pessoaId: PESSOA.id, novoId, faturas }, refs: new Map(), mes: '2026-12', hoje: HOJE };
  const usar = async (nome: string, x: object, total = false) => executar(nome, JSON.stringify(x), a, total);
  /** Grava como o app: no servidor e na memória da conversa. */
  const gravar = async (ops: Operacao[]) => { for (let i = 0; i < ops.length; i += 100) await s.gravar(ops.slice(i, i + 100)); atualizarAcesso(a, ops); };
  const feito = async (nome: string, x: object, total = true) => { const r = await usar(nome, x, total); assert.ok(r.plano, r.texto); await gravar(r.plano.ops); return r.plano; };
  return { a, s, usar, gravar, feito };
}
const linhas = <T>(ops: Operacao[], tabela: string, acao = 'criar') => ops.flatMap((o) => (o.tabela === tabela && o.acao === acao && 'linha' in o ? [o.linha as T] : []));

test('cadastros: a IA lê categorias, cartões, fixas com a próxima referência, ícones e cores', async () => {
  const { usar } = await cenario();
  const r = JSON.parse((await usar('consultar_cadastros', { tipos: ['categorias', 'contas', 'cartoes', 'fixas', 'espacos', 'icones'] })).texto);
  assert.ok(r.categorias.find((c: { nome: string }) => c.nome === 'Alimentação').subcategorias.some((f: { nome: string }) => f.nome === 'Mercado'));
  const nu = r.cartoes.find((c: { nome: string }) => /^Nubank/.test(c.nome));
  assert.deepEqual([nu.vence_dia, nu.fecha, nu.final], [10, '7 dias antes do vencimento', '4821']);
  assert.match(nu.paga_com, /^Nubank/);
  assert.match(r.fixas.find((f: { descricao: string }) => f.descricao === 'Internet').proxima.ref, /^#\d+$/);
  assert.ok(r.espacos.some((e: { acesso: string }) => e.acesso === 'só ver'));
  assert.ok(r.icones.includes('local_gas_station (Combustível)') || r.icones.some((i: string) => i.startsWith('local_gas_station')));
  assert.match((await usar('consultar_cadastros', {})).texto, /^Erro: Diga o que ler/);
});

test('cadastros: cria, altera, arquiva, junta e exclui categorias como a tela', async () => {
  const { a, s, usar, feito } = await cenario();
  const criada = await usar('gerenciar_categorias', { acao: 'criar', nome: 'Pets', cor: 'verde', icone: 'pets' });
  assert.equal(criada.plano?.modo, 'direto', criada.texto);
  await feito('gerenciar_categorias', { acao: 'criar', nome: 'Pets', cor: 'verde', icone: 'pets' });
  const pets = a.categorias.find((c) => c.nome === 'Pets')!;
  assert.deepEqual([pets.cor, pets.icone, pets.espaco_id, pets.pai_id, pets.tipo], ['#43a047', 'pets', 'fam', null, 'despesa']);
  const filhas = await feito('gerenciar_categorias', { acao: 'criar', nomes: ['Ração', 'Veterinário'], dentro_de: 'Pets' });
  assert.deepEqual(linhas<{ pai_id: string; cor: string | null }>(filhas.ops, 'categorias').map((c) => [c.pai_id, c.cor]), [[pets.id, null], [pets.id, null]]);
  assert.match((await usar('gerenciar_categorias', { acao: 'criar', nome: 'pets' })).texto, /Já existe/);
  assert.match((await usar('gerenciar_categorias', { acao: 'criar', nome: 'Petisco', dentro_de: 'Ração' })).texto, /já é subcategoria/);
  assert.match((await usar('gerenciar_categorias', { acao: 'criar', nome: 'X', icone: 'foguete' })).texto, /O ícone "foguete" não existe/);

  // Mudar pede confirmação, com o que muda; com liberdade total, grava direto.
  const mudar = await usar('gerenciar_categorias', { acao: 'alterar', categoria: 'Pets', nome: 'Bichos', icone: 'gato' });
  assert.deepEqual([mudar.plano?.modo, mudar.plano?.pergunta], ['confirmar', 'Alterar a categoria Pets?']);
  await feito('gerenciar_categorias', { acao: 'alterar', categoria: 'Pets', nome: 'Bichos', icone: 'gato' });
  assert.deepEqual([a.categorias.find((c) => c.id === pets.id)!.nome, a.categorias.find((c) => c.id === pets.id)!.icone], ['Bichos', 'cat']);
  assert.match((await usar('gerenciar_categorias', { acao: 'alterar', categoria: 'Bichos', tipo: 'receita' })).texto, /não muda/);

  // Excluir só o que ninguém usa; o resto, juntar.
  assert.match((await usar('gerenciar_categorias', { acao: 'excluir', categoria: 'Mercado' })).texto, /juntar/);
  const restaurante = a.categorias.find((c) => c.nome === 'Restaurante e lanche')!, mercado = a.categorias.find((c) => c.nome === 'Mercado')!, antes = await s.ligados('categoria_id', restaurante.id);
  assert.ok(antes.length > 0);
  const junta = await feito('gerenciar_categorias', { acao: 'juntar', categoria: 'Restaurante e lanche', juntar_com: 'Mercado' });
  assert.deepEqual(junta.ops.at(-1), { acao: 'excluir', tabela: 'categorias', id: restaurante.id });
  assert.ok(linhas<Lancamento>(junta.ops, 'lancamentos', 'atualizar').every((l) => l.categoria_id === mercado.id));
  assert.equal((await s.ligados('categoria_id', restaurante.id)).length, 0);
  assert.equal((await s.ligados('categoria_id', mercado.id)).length >= antes.length, true);

  const arquivar = await feito('gerenciar_categorias', { acao: 'arquivar', categoria: 'Bichos' });
  assert.equal(arquivar.ops.length, 3, 'a mãe e as duas filhas');
  assert.ok(a.categorias.filter((c) => c.id === pets.id || c.pai_id === pets.id).every((c) => c.arquivada));
  const fora = await feito('gerenciar_categorias', { acao: 'excluir', categoria: 'Ração' });
  assert.equal(fora.ops[0]!.acao, 'excluir');
});

test('cadastros: contas e cartões, com padrão, regra do cartão, reajuste e permissões', async () => {
  const { a, usar, feito } = await cenario();
  const caixa = await feito('gerenciar_contas', { acao: 'criar', nome: 'Caixa', tipo: 'poupanca', saldo_inicial: 100, principal: true });
  assert.deepEqual(linhas<{ espaco_id: string; saldo_inicial: number }>(caixa.ops, 'contas').map((c) => [c.espaco_id, c.saldo_inicial]), [['casa', 10000]]);
  assert.equal(a.contas.find((c) => c.id === 'nubank')!.principal, false, 'só uma conta padrão por espaço');
  const cartao = await feito('gerenciar_contas', { acao: 'criar', nome: 'Inter Black', tipo: 'cartao', limite: 5000, dia_vencimento: 20 });
  const c = linhas<{ fechamento_regra: string; fechamento_valor: number; conta_pagamento_id: string; limite: number }>(cartao.ops, 'contas')[0]!;
  assert.deepEqual([c.fechamento_regra, c.fechamento_valor, c.limite, !!c.conta_pagamento_id], ['dias_antes', 7, 500000, true]);
  assert.match((await usar('gerenciar_contas', { acao: 'alterar', conta: 'Inter Black', fechamento_valor: 40 })).texto, /de 1 a 25/);
  assert.match((await usar('gerenciar_contas', { acao: 'alterar', conta: 'Carteira', limite: 10 })).texto, /só valem para cartão/);
  const regra = await usar('gerenciar_contas', { acao: 'alterar', conta: 'Nubank (cartão)', dia_vencimento: 15 });
  assert.equal(regra.plano?.modo, 'confirmar', regra.texto);

  await feito('gerenciar_contas', { acao: 'reajustar_saldo', conta: 'Carteira', saldo_real: 50 });
  const saldos = JSON.parse((await usar('consultar_saldos', {})).texto) as { contas: { nome: string; saldo: string }[] };
  assert.match(saldos.contas.find((x) => x.nome === 'Carteira')!.saldo, /50,00/);
  assert.match((await usar('gerenciar_contas', { acao: 'excluir', conta: 'Itaú' })).texto, /arquivar/);
  assert.match((await usar('gerenciar_contas', { acao: 'alterar', conta: 'Inter', nome: 'Meu Inter' })).texto, /só pode ver/);
  await feito('gerenciar_contas', { acao: 'arquivar', conta: 'Itaú' });
  assert.equal(a.contas.find((x) => x.id === 'itau')!.arquivada, true);
});

test('cadastros: orçamento muda daqui para a frente; meta guarda com transferência', async () => {
  const { a, usar, feito } = await cenario();
  const o = await feito('gerenciar_orcamentos', { acao: 'alterar', orcamento: 'Alimentação', espaco: 'Casa', valor: 999, a_partir_de: '2027-01' });
  assert.deepEqual(o.ops.map((x) => x.acao), ['atualizar', 'criar']);
  assert.deepEqual(linhas<{ mes_inicio: string; valor: number }>(o.ops, 'orcamentos').map((x) => [x.mes_inicio, x.valor]), [['2027-01', 99900]]);
  assert.match((await usar('gerenciar_orcamentos', { acao: 'excluir', orcamento: 'Alimentação', espaco: 'Pessoal' })).texto, /só pode ver/);
  const novo = await feito('gerenciar_orcamentos', { acao: 'criar', categorias: ['Lazer'], valor: 300 });
  assert.equal(linhas<{ espaco_id: string }>(novo.ops, 'orcamentos')[0]!.espaco_id, 'casa');

  const carro = await feito('gerenciar_metas', { acao: 'criar', nome: 'Carro', valor: 20000, conta: 'Reserva' });
  assert.equal(linhas<{ conta_id: string }>(carro.ops, 'metas')[0]!.conta_id, 'reserva');
  const guardar = await feito('gerenciar_metas', { acao: 'guardar', meta: 'Carro', quantia: 100, outra_conta: 'Nubank' });
  assert.deepEqual(guardar.ops.map((x) => x.tabela), ['metas_depositos', 'lancamentos', 'lancamentos']);
  assert.deepEqual(linhas<Lancamento>(guardar.ops, 'lancamentos').map((l) => [l.conta_id, l.valor]), [['nubank', -10000], ['reserva', 10000]]);
  assert.match((await usar('gerenciar_metas', { acao: 'retirar', meta: 'Carro', quantia: 500 })).texto, /A meta tem/);
  assert.equal(a.depositos.filter((d) => d.meta_id === linhas<{ id: string }>(carro.ops, 'metas')[0]!.id).length, 1);
});

test('cadastros: fatura reajustada, com datas próprias e compras para a seguinte', async () => {
  const { usar, feito } = await cenario();
  const r = await feito('gerenciar_fatura', { acao: 'reajustar', cartao: 'Nubank', mes: '2026-12', valor_real: 1 });
  assert.deepEqual(linhas<Lancamento>(r.ops, 'lancamentos').map((l) => [l.descricao, l.conta_id]), [['Ajuste da fatura', 'cartao-nu']]);
  const d = await feito('gerenciar_fatura', { acao: 'mudar_datas', cartao: 'Nubank', mes: '2027-01', fecha_em: '2027-01-02', vence_em: '2027-01-09' });
  assert.deepEqual(linhas<{ mes: string; vence_em: string }>(d.ops, 'faturas').map((f) => [f.mes, f.vence_em]), [['2027-01', '2027-01-09']]);
  assert.match((await usar('gerenciar_fatura', { acao: 'mudar_datas', cartao: 'Nubank', mes: '2027-01', vence_em: '2027-02-03' })).texto, /continuar em/);
  assert.match((await usar('gerenciar_fatura', { acao: 'parcelar', cartao: 'Nubank', mes: '2026-12', vezes: 3 })).texto, /^(Erro: A fatura|Feito)/);
});

test('lançamentos: transferência muda as duas pontas; fixa muda e apaga daqui para a frente', async () => {
  const { a, s, usar, feito } = await cenario();
  const c = JSON.parse((await usar('consultar_lancamentos', { de: '2026-12-01', ate: '2026-12-31', tipo: 'transferencia', texto: 'Guardar na reserva' })).texto) as { quantidade: number; movimentos: { ref: string; de: string; para: string }[] };
  assert.equal(c.quantidade, 1, 'as duas pontas viram uma linha só');
  assert.deepEqual([c.movimentos[0]!.de, c.movimentos[0]!.para].map((n) => n.split(' (')[0]), ['Nubank', 'Reserva']);
  const t = await feito('alterar_lancamentos', { refs: [c.movimentos[0]!.ref], mudancas: { valor: 600 } });
  assert.deepEqual(linhas<Lancamento>(t.ops, 'lancamentos', 'atualizar').map((l) => l.valor).sort((x, y) => x - y), [-60000, 60000]);
  assert.match((await usar('alterar_lancamentos', { refs: [c.movimentos[0]!.ref], mudancas: { valor: 1 }, alcance: 'proximos' })).texto, /uma de cada vez/);

  const i = JSON.parse((await usar('consultar_lancamentos', { de: '2026-12-01', ate: '2026-12-31', texto: 'Internet' })).texto) as { lancamentos: { ref: string; fixa?: boolean }[] };
  assert.equal(i.lancamentos[0]!.fixa, true);
  const ref = i.lancamentos[0]!.ref, serieId = a.refs.get(ref)!.serie_id!;
  const mudou = await feito('alterar_lancamentos', { refs: [ref], mudancas: { valor: 150 }, alcance: 'proximos' });
  assert.ok(linhas<{ valor: number }>(mudou.ops, 'series', 'atualizar').some((x) => x.valor === -15000), 'a fixa leva o valor novo para os próximos meses');
  const apaga = await usar('excluir_lancamentos', { refs: [ref], alcance: 'todos' });
  assert.deepEqual([apaga.plano?.modo, apaga.plano?.pergunta], ['confirmar', 'Excluir a série inteira?']);
  await feito('excluir_lancamentos', { refs: [ref], alcance: 'todos' });
  assert.equal((await s.ligados('serie_id', serieId)).length, 0);
  assert.equal((await s.listar('series', ['casa'])).find((x) => x.id === serieId)!.ativa, false);
});

test('lançamentos: subcategoria com o mesmo nome em duas mães (Carro e Transporte) se escolhe por "Mãe › Filha"', async () => {
  const { a, usar, feito } = await cenario();
  await feito('gerenciar_categorias', { acao: 'criar', nome: 'Carro' });
  await feito('gerenciar_categorias', { acao: 'criar', nome: 'Combustível', dentro_de: 'Carro' });
  const carro = a.categorias.find((c) => c.nome === 'Combustível' && a.categorias.find((m) => m.id === c.pai_id)?.nome === 'Carro')!;
  // Só o nome curto: a dúvida volta com o nome completo das duas, para a IA escolher.
  const duvida = await usar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'Gasolina', valor: 100, conta: 'Nubank', categoria: 'Combustível' }] });
  assert.match(duvida.texto, /Carro › Combustível/); assert.match(duvida.texto, /Transporte › Combustível/);
  for (const nome of ['Carro › Combustível', 'Carro > Combustível', 'carro: combustivel', 'Carro/Combustível']) {
    const r = await usar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'Gasolina', valor: 100, conta: 'Nubank', categoria: nome }] });
    assert.equal(linhas<Lancamento>(r.plano?.ops ?? [], 'lancamentos')[0]?.categoria_id, carro.id, `${nome}: ${r.texto}`);
  }
  // E dá para corrigir um lançamento que já ficou só em Carro.
  const l = linhas<Lancamento>((await feito('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'Gasolina', valor: 100, conta: 'Nubank', categoria: 'Carro' }] })).ops, 'lancamentos')[0]!;
  const c = JSON.parse((await usar('consultar_lancamentos', { de: l.vence_em, ate: l.vence_em, texto: 'Gasolina' })).texto) as { lancamentos: { ref: string }[] };
  const troca = await feito('alterar_lancamentos', { refs: [c.lancamentos[0]!.ref], mudancas: { categoria: 'Carro › Combustível' } });
  assert.equal(linhas<Lancamento>(troca.ops, 'lancamentos', 'atualizar')[0]!.categoria_id, carro.id);
});

test('consultar_habitos: valores e contas mais usados em lançamentos parecidos', async () => {
  const { usar, feito } = await cenario();
  for (const [valor, conta] of [[1.7, 'Nubank'], [1.7, 'Nubank'], [1.7, 'Nubank'], [0.85, 'Nubank'], [0.85, 'Carteira'], [2.55, 'Nubank']] as const) {
    await feito('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'Café', valor, conta }] });
  }
  const r = JSON.parse((await usar('consultar_habitos', { descricao: 'um café para mim' })).texto) as { parecidos: number; valores: { valor: string; vezes: number }[]; contas: { nome: string; vezes: number }[]; descricoes: { descricao: string }[] };
  assert.equal(r.parecidos, 6);
  assert.deepEqual(r.valores.map((v) => [v.valor.replace(/\s/g, ' '), v.vezes]), [['R$ 1,70', 3], ['R$ 0,85', 2], ['R$ 2,55', 1]]);
  // Nome curto; o espaço só entra quando outra conta tem o mesmo nome.
  assert.deepEqual(r.contas.map((c) => c.nome), ['Nubank', 'Carteira']);
  assert.equal(r.descricoes[0]!.descricao, 'Café');
  // O nome completo que a IA vê acha o cartão, e não a conta do mesmo banco.
  const noCartao = await usar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'Café', valor: 1.7, conta: 'Nubank (cartão, Casa)' }] });
  assert.match(noCartao.plano!.linhas[0]!.detalhe, /Nubank \(cartão/);
  // Nada parecido: diz isso e mostra as contas mais usadas em geral.
  const nada = JSON.parse((await usar('consultar_habitos', { descricao: 'helicóptero' })).texto) as { parecidos: number; contas_mais_usadas: unknown[]; dica: string };
  assert.equal(nada.parecidos, 0);
  assert.ok(nada.contas_mais_usadas.length > 0);
  assert.match(nada.dica, /Nada parecido/);
});
