import assert from 'node:assert/strict';
import { test } from 'node:test';
import { executar, FERRAMENTAS, instrucoes, recentes, type Acesso, type MensagemIa } from '../app/dados/ferramentas.ts';
import { exemplo, MAPA, MEMBROS, PESSOA } from '../app/dados/exemplo.ts';
import { iaSimulada } from '../app/dados/ia-simulada.ts';
import { novoId } from '../app/dados/servidor.ts';
import { criarSimulado } from '../app/dados/simulado.ts';
// @ts-expect-error a função roda no servidor e é JavaScript puro
import { arrumarUrl, criarTratador, ehInterno } from '../funcoes/financas/tratador.js';

const HOJE = '2026-12-10';
async function cenario() {
  const m = new Map<string, string>(), dados = exemplo(HOJE), s = criarSimulado({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }, { sessao: PESSOA, mapa: MAPA, membros: MEMBROS, ...dados }), ids = ['fam', ...MAPA.espacos.map((e) => e.id)];
  await s.entrar('a@exemplo.test', 'x');
  const [contas, categorias, faturas, orcamentos, metas, depositos] = await Promise.all([s.listar('contas', ids), s.listar('categorias', ids), s.listar('faturas', ids), s.listar('orcamentos', ids), s.listar('metas', ids), s.listar('metas_depositos', ids)]);
  // A Ana está vendo só a Casa; Empresa e o espaço do Bruno existem, mas não estão marcados.
  const a: Acesso = { s, nome: 'Ana', todos: MAPA.espacos, vendo: [MAPA.espacos[0]!], familia: 'fam', gente: MAPA.gente, contas, categorias, faturas, orcamentos, metas, depositos, ctx: { pessoaId: PESSOA.id, novoId, faturas }, refs: new Map(), mes: '2026-12', hoje: HOJE };
  return { a, s, usar: (nome: string, x: object, total = false) => executar(nome, JSON.stringify(x), a, total) };
}

test('assistente: lança direto, com categoria, cartão, parcelas e conta fixa', async () => {
  const { a, s, usar } = await cenario();
  const r = await usar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'Feira', valor: 45.9, conta: 'nubank', categoria: 'mercado' }] });
  // "nubank" serve para a conta e para o cartão: o nome exato ganha.
  assert.equal(r.plano?.modo, 'direto', r.texto);
  const l = r.plano!.ops[0]!; assert.ok(l.acao === 'criar' && l.tabela === 'lancamentos');
  assert.deepEqual([l.linha.valor, l.linha.lancado_em, l.linha.efetivado_em, l.linha.origem, a.contas.find((c) => c.id === l.linha.conta_id)!.tipo], [-4590, HOJE, HOJE, 'ia', 'corrente']);
  await s.gravar(r.plano!.ops);
  const p = await usar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'TV', valor: 1000, conta: 'Nubank (cartão)', parcelas: 3, data: '2026-12-09' }] }), ls = p.plano!.ops.flatMap((o) => (o.acao === 'criar' && o.tabela === 'lancamentos' ? [o.linha] : []));
  assert.deepEqual([ls.map((x) => x.valor), ls.map((x) => x.mes_caixa)], [[-33334, -33333, -33333], ['2027-01', '2027-02', '2027-03']]);
  const f = await usar('criar_lancamentos', { itens: [{ tipo: 'receita', descricao: 'Aluguel', valor: 800, conta: 'Itaú', repetir: 'mensal', data: '2026-12-20' }] });
  assert.deepEqual(f.plano!.ops.map((o) => o.tabela), ['series', 'lancamentos']);
  const t = await usar('criar_lancamentos', { itens: [{ tipo: 'transferencia', valor: 500, conta: 'Nubank', conta_destino: 'Carteira' }] });
  assert.equal(t.plano!.ops.reduce((x, o) => x + (o.acao === 'criar' && o.tabela === 'lancamentos' ? o.linha.valor : 0), 0), 0);
});

test('assistente: pedido errado vira explicação para a IA e nunca grava', async () => {
  const { usar } = await cenario(), erro = async (x: object, nome = 'criar_lancamentos') => { const r = await usar(nome, x); assert.equal(r.plano, undefined); assert.match(r.texto, /^Erro: /); return r.texto; };
  assert.match(await erro({ itens: [{ tipo: 'despesa', descricao: 'X', valor: -5, conta: 'Nubank' }] }), /maior que zero/);
  assert.match(await erro({ itens: [{ tipo: 'despesa', descricao: 'X', valor: 5 }] }), /Falta a conta/);
  assert.match(await erro({ itens: [{ tipo: 'despesa', descricao: 'X', valor: 5, conta: 'Banco da Lua' }] }), /não existe/);
  assert.match(await erro({ itens: [{ tipo: 'despesa', descricao: 'X', valor: 5, conta: 'Nubank', data: '2026-02-31' }] }), /Data inválida/);
  assert.match(await erro({ refs: ['#99'] }, 'excluir_lancamentos'), /Referência desconhecida/);
  assert.match(await erro({}, 'apagar_tudo'), /não existe/);
  assert.match((await executar('criar_lancamentos', '{quebrado', (await cenario()).a, true)).texto, /JSON/);
});

test('assistente: alterar, excluir e lote pedem confirmação, a não ser com liberdade total', async () => {
  const { a, s, usar } = await cenario();
  const c = JSON.parse((await usar('consultar_lancamentos', { de: '2026-12-01', ate: '2026-12-31', tipo: 'despesa', categorias: ['Alimentação'] })).texto) as { quantidade: number; saidas: string; lancamentos: { ref: string; descricao: string }[] };
  assert.ok(c.quantidade > 1 && c.lancamentos[0]!.ref === '#1' && /^R\$/.test(c.saidas));
  assert.ok(!JSON.stringify(c).includes(a.refs.get('#1')!.id), 'o código real não vai para a IA');
  const m = await usar('alterar_lancamentos', { refs: ['#1', '2'], mudancas: { categoria: 'Lazer' } });
  assert.deepEqual([m.plano!.modo, m.plano!.linhas.length, (await usar('alterar_lancamentos', { refs: ['#1'], mudancas: { valor: 10 } }, true)).plano!.modo], ['confirmar', 2, 'direto']);
  assert.match(m.plano!.linhas[0]!.antes!, /Alimentação/);
  const e = await usar('excluir_lancamentos', { refs: ['#1'] });
  assert.equal(e.plano!.modo, 'confirmar');
  await s.gravar(e.plano!.ops);
  assert.equal((await s.ligados('conta_id', a.refs.get('#1')!.conta_id)).some((l) => l.id === a.refs.get('#1')!.id), false);
  const seis = Array.from({ length: 6 }, (_, i) => ({ tipo: 'despesa', descricao: `Item ${i}`, valor: 1, conta: 'Itaú' }));
  assert.equal((await usar('criar_lancamentos', { itens: seis })).plano!.modo, 'confirmar');
  assert.equal((await usar('criar_lancamentos', { itens: seis.slice(1) })).plano!.modo, 'direto');
});

test('assistente: fatura, saldos, orçamentos, metas e relatório', async () => {
  const { s, a, usar } = await cenario();
  const antes = JSON.parse((await usar('consultar_saldos', {})).texto) as { cartoes: { nome: string; falta_pagar: string }[] };
  assert.match(antes.cartoes[0]!.nome, /\(cartão, Casa\)$/);
  const p = await usar('pagar_fatura', { cartao: 'Nubank (cartão)' });
  assert.equal(p.plano!.modo, 'direto', p.texto);
  await s.gravar(p.plano!.ops);
  assert.match((await usar('pagar_fatura', { cartao: 'nubank' })).texto, /não tem valor a pagar/);
  // Na Casa entram o orçamento dela e o conjunto; o Alimentação do Bruno fica de fora.
  const om = JSON.parse((await usar('consultar_orcamentos_e_metas', {})).texto) as { orcamentos: { nome: string; espaco: string }[] };
  assert.deepEqual(om.orcamentos.map((o) => o.nome).sort(), a.orcamentos.filter((o) => o.espaco_id === 'casa' || o.espacos.includes('casa')).map((o) => o.nome).sort());
  assert.ok(om.orcamentos.some((o) => /^conjunto de/.test(o.espaco)));
  const novo = (await usar('gerenciar_orcamentos', { acao: 'criar', categorias: ['Lazer'], valor: 300 })).plano!.ops[0]!;
  assert.ok(novo.acao === 'criar' && novo.tabela === 'orcamentos' && novo.linha.espaco_id === 'casa');
  assert.match((await usar('gerenciar_orcamentos', { acao: 'criar', categorias: ['Lazer'], valor: 300, espaco: 'Pessoal' })).texto, /só pode ver/);
  assert.match((await usar('abrir_relatorio', { de: '2026-01-01', ate: '2026-12-31', agrupar: 'mes' })).link!.para, /^\/relatorios\?.*agrupar=mes/);
  const i = instrucoes(a);
  assert.ok(i.includes('Nubank (cartão, Casa)') && i.includes('Mercado') && !a.contas.some((c) => c.id.length > 8 && i.includes(c.id)));
});

test('assistente: consulta vários espaços, não mexe onde só pode ver e transferência entre espaços conta como gasto', async () => {
  const { a, usar } = await cenario();
  const dez = { de: '2026-12-01', ate: '2026-12-31' }, ver = async (x: object) => JSON.parse((await usar('consultar_lancamentos', { ...dez, ...x })).texto) as { quantidade: number; entradas: string; espacos?: string[]; lancamentos: { conta: string; conta_como?: string }[] };
  const casa = await ver({}), tudo = await ver({ espacos: ['Casa', 'Empresa', 'Pessoal'] });
  assert.ok(tudo.quantidade > casa.quantidade && tudo.espacos!.length === 3);
  // O pró-labore sai da Empresa para a Casa: vendo só a Casa, é receita; vendo os dois juntos, não é.
  const pro = (r: typeof casa) => r.lancamentos.filter((l) => l.conta_como);
  assert.ok(pro(casa).some((l) => l.conta_como === 'receita'));
  assert.ok(!pro(await ver({ espacos: ['Casa', 'Empresa'] })).some((l) => /Conta PJ|Itaú/.test(l.conta) && l.conta_como));
  // A conta do Bruno aparece para consultar, mas não para lançar.
  assert.match((await usar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'X', valor: 5, conta: 'Inter' }] })).texto, /só pode ver|não existe/);
  const i = instrucoes(a);
  assert.ok(i.includes('Casa') && i.includes('Empresa') && /Bruno/.test(i));
});

test('assistente: a conversa cortada começa sempre em uma fala da pessoa', () => {
  const ms: MensagemIa[] = Array.from({ length: 30 }, (_, i) => [{ role: 'user' as const, content: `p${i}` }, { role: 'assistant' as const, content: null, tool_calls: [] }, { role: 'tool' as const, content: 'r', tool_call_id: 'x' }]).flat();
  const r = recentes(ms, 10);
  assert.ok(r.length <= 10 && r[0]!.role === 'user' && r.at(-1) === ms.at(-1));
});

test('demonstração do assistente usa as ferramentas de verdade', async () => {
  const { a } = await cenario(), nomes = new Set(FERRAMENTAS.map((f) => f.function.name));
  for (const pedido of ['gastei 45,90 no mercado', 'quanto gastei este mês?', 'crie um relatório', 'quais despesas vencem?', 'apague o mercado', 'qual o total das minhas faturas?']) {
    const c = iaSimulada([{ role: 'user', content: pedido }], HOJE).tool_calls![0]!;
    assert.ok(nomes.has(c.function.name), pedido);
    const r = await executar(c.function.name, c.function.arguments, a, false);
    assert.doesNotMatch(r.texto, /^Erro/, pedido);
  }
});

// Parte do servidor, com um Appwrite e uma IA de mentira.
type Linha = Record<string, unknown> & { $id: string };
function servidorFalso(resposta: (url: string, init: RequestInit) => unknown = () => ({})) {
  const tabelas: Record<string, Linha[]> = { ia_config: [], convites: [] }, pessoas: Record<string, unknown>[] = [{ $id: 'ana', email: 'ana@exemplo.test' }], membros = [{ teamId: 'fam', userId: 'ana', roles: ['owner'], confirm: true }, { teamId: 'fam', userId: 'bia', roles: [] as string[], confirm: true }], pedidos: { url: string; init: RequestInit }[] = [];
  const cond = (qs: string[]) => qs.map((q) => JSON.parse(q) as { c: string; v: unknown } | null).filter((x) => x) as { c: string; v: unknown }[], filtra = <T extends object>(ls: T[], qs: string[]) => ls.filter((l) => cond(qs).every((q) => (l as Record<string, unknown>)[q.c] === q.v));
  let relogio = new Date('2026-12-10T12:00:00Z');
  const tratar = criarTratador({
    Query: { equal: (c: string, v: unknown) => JSON.stringify({ c, v }), limit: () => 'null' }, agora: () => relogio,
    db: { listRows: async (x: { tableId: string; queries: string[] }) => ({ rows: filtra(tabelas[x.tableId]!, x.queries) }), createRow: async (x: { tableId: string; rowId: string; data: object }) => { tabelas[x.tableId]!.push({ $id: x.rowId, ...x.data }); }, updateRow: async (x: { tableId: string; rowId: string; data: object }) => { Object.assign(tabelas[x.tableId]!.find((l) => l.$id === x.rowId)!, x.data); }, deleteRow: async (x: { tableId: string; rowId: string }) => { tabelas[x.tableId] = tabelas[x.tableId]!.filter((l) => l.$id !== x.rowId); } },
    users: { list: async (x: { queries: string[] }) => ({ users: filtra(pessoas, x.queries) }), create: async (x: { userId: string; email: string }) => { pessoas.push({ $id: x.userId, email: x.email }); } },
    teams: { listMemberships: async (x: { teamId: string; queries: string[] }) => ({ memberships: filtra(membros.filter((m) => m.teamId === x.teamId), x.queries) }), createMembership: async (x: { teamId: string; userId: string; roles?: string[] }) => { membros.push({ ...x, roles: x.roles ?? [], confirm: true }); }, get: async () => ({ name: 'Família', prefs: { tipo: 'familia' } }) },
    resolver: async (h: string) => [{ address: h === 'casa.test' ? '192.168.0.10' : '93.184.216.34' }],
    buscar: async (url: string, init: RequestInit) => { pedidos.push({ url, init }); const r = resposta(url, init); return r instanceof Response ? r : new Response(JSON.stringify(r)); },
  }) as (c: string, corpo: string, p: string | null) => Promise<{ codigo: number; corpo: Record<string, unknown> }>;
  return { chamar: (c: string, d: object, p: string | null = 'ana') => tratar(c, JSON.stringify(d), p), tabelas, pessoas, membros, pedidos, avancar: (dias: number) => { relogio = new Date(relogio.getTime() + dias * 86_400_000); } };
}

test('função da IA: só quem criou configura, a chave nunca volta e só vai para o endereço dela', async () => {
  const f = servidorFalso((url) => (url.endsWith('/models') ? { data: [{ id: 'b' }, { id: 'a' }] } : { choices: [{ message: { content: '<think>hm</think>Oi', tool_calls: [{ id: 't', function: { name: 'x', arguments: { a: 1 } } }] } }] }));
  const d = { espacoId: 'fam', url: 'https://ia.exemplo.test/v1/chat/completions/', chave: 'segredo-123', modelo: 'a', liberdade: 'padrao' };
  assert.equal((await f.chamar('/ia/salvar', d, 'bia')).codigo, 403);
  assert.equal((await f.chamar('/ia/salvar', d, 'estranho')).codigo, 403);
  assert.equal((await f.chamar('/ia/config', { espacoId: 'fam' }, null)).codigo, 401);
  assert.equal((await f.chamar('/ia/salvar', d)).codigo, 200);
  const c = await f.chamar('/ia/config', { espacoId: 'fam' }, 'bia');
  assert.deepEqual(c.corpo, { podeMudar: false, url: 'https://ia.exemplo.test/v1', modelo: 'a', liberdade: 'padrao', temChave: true });
  assert.ok(!JSON.stringify(c).includes('segredo'));
  assert.deepEqual((await f.chamar('/ia/modelos', { espacoId: 'fam', url: 'https://ia.exemplo.test/v1' })).corpo, { url: 'https://ia.exemplo.test/v1', modelos: ['a', 'b'] });
  assert.equal((f.pedidos.at(-1)!.init.headers as Record<string, string>)['authorization'], 'Bearer segredo-123');
  await f.chamar('/ia/modelos', { espacoId: 'fam', url: 'https://outro.exemplo.test/v1' });
  assert.equal((f.pedidos.at(-1)!.init.headers as Record<string, string>)['authorization'], undefined, 'a chave não vai para outro endereço');
  await f.chamar('/ia/salvar', { ...d, chave: '', url: 'https://outro.exemplo.test/v1' });
  assert.equal(f.tabelas['ia_config']![0]!['chave'], null);
  const r = await f.chamar('/ia/conversar', { espacoId: 'fam', mensagens: [{ role: 'user', content: 'oi' }], ferramentas: [] }, 'bia');
  assert.deepEqual(r.corpo, { role: 'assistant', content: 'Oi', tool_calls: [{ id: 't', type: 'function', function: { name: 'x', arguments: '{"a":1}' } }] });
});

test('função da IA: bloqueia a rede da casa, traduz falhas e recusa caminho estranho', async () => {
  const f = servidorFalso(() => new Response('{}', { status: 401 }));
  assert.match(String((await f.chamar('/ia/modelos', { espacoId: 'fam', url: 'http://casa.test:11434/v1' })).corpo['erro']), /rede da casa/);
  assert.equal(f.pedidos.length, 0);
  assert.match(String((await f.chamar('/ia/modelos', { espacoId: 'fam', url: 'https://ia.exemplo.test/v1' })).corpo['erro']), /chave da IA foi recusada/);
  for (const c of ['/nada', 'constructor', '/ia/../x']) assert.equal((await f.chamar(c, {})).codigo, 404);
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '169.254.169.254', '100.100.1.1', '::1', 'fd00::1', '::ffff:192.168.1.1', 'lixo']) assert.equal(ehInterno(ip), true, ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(ehInterno(ip), false, ip);
  assert.equal(arrumarUrl(' https://api.openai.com/v1/ '), 'https://api.openai.com/v1');
  for (const u of ['file:///etc/passwd', 'https://a:b@x.test', 'abc']) assert.throws(() => arrumarUrl(u));
});

test('convites: usam uma vez, vencem, criam a conta certa e não tomam conta existente', async () => {
  const f = servidorFalso(), novo = async (email: string, separado = false) => String((await f.chamar('/convites/criar', { familia: 'fam', email, separado })).corpo['codigo']);
  assert.equal((await f.chamar('/convites/criar', { familia: 'fam', email: 'x@y.test' }, 'bia')).codigo, 403);
  const c = await novo('Caio@Exemplo.test');
  assert.ok(!JSON.stringify(f.tabelas).includes(c), 'o código não fica guardado');
  assert.deepEqual((await f.chamar('/convites/ver', { codigo: c }, null)).corpo, { email: 'caio@exemplo.test', espaco: 'Família', familia: true, temConta: false });
  assert.equal((await f.chamar('/convites/aceitar', { codigo: c, nome: 'Caio', senha: '123' }, null)).codigo, 400);
  assert.equal((await f.chamar('/convites/aceitar', { codigo: c, nome: 'Caio', senha: 'uma-senha-boa' }, null)).codigo, 200);
  assert.equal(f.membros.filter((m) => m.teamId === 'fam').length, 3);
  assert.deepEqual(f.membros.at(-1)!.roles, ['mexer'], 'quem entra na família pode mexer nas categorias');
  assert.equal((await f.chamar('/convites/aceitar', { codigo: c, nome: 'Caio', senha: 'uma-senha-boa' }, null)).codigo, 410);
  const pai = await novo('pai@exemplo.test', true);
  await f.chamar('/convites/aceitar', { codigo: pai, nome: 'Pai', senha: 'uma-senha-boa' }, null);
  assert.deepEqual([f.pessoas.length, f.membros.length], [3, 3]); // conta criada, sem entrar no espaço de ninguém
  const a = await novo('ana@exemplo.test');
  assert.equal((await f.chamar('/convites/aceitar', { codigo: a, nome: 'Outra', senha: 'uma-senha-boa' }, 'bia')).codigo, 409);
  const v = await novo('tarde@exemplo.test');
  f.avancar(8);
  assert.match(String((await f.chamar('/convites/ver', { codigo: v }, null)).corpo['erro']), /venceu/);
});
