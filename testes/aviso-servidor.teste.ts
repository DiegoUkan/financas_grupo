// O celular manda o aviso do banco ao servidor assim que chega. Aqui, o servidor é o de demonstração.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lancarAviso } from '../app/dados/aviso-servidor.ts';
import { exemplo, MAPA, MEMBROS, PESSOA } from '../app/dados/exemplo.ts';
import { criarSimulado } from '../app/dados/simulado.ts';
import { impressao } from '../dominio/impressao.ts';
// @ts-expect-error a função roda no servidor e é JavaScript puro
import { criarTratador } from '../funcoes/financas/tratador.js';

async function cenario() {
  const m = new Map<string, string>(), s = criarSimulado({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }, { sessao: PESSOA, mapa: MAPA, membros: MEMBROS, ...exemplo('2026-12-10') });
  await s.entrar('a@exemplo.test', 'x');
  const todos = MAPA.espacos.map((x) => x.id), e = { s, pessoaId: PESSOA.id, hoje: '2026-12-10' };
  return { s, e, contar: async () => (await s.lancamentos(todos, { de: '2000-01-01', ate: '2100-01-01' })).length };
}
// 23h em Brasília ainda é dia 10, mesmo já sendo dia 11 no relógio do servidor.
const aviso = (id: string, texto: string, app = 'com.nu.production', nomeApp = 'Nu') => ({ id: id.repeat(32).slice(0, 32), app, nomeApp, titulo: '', texto, quando: Date.UTC(2026, 11, 11, 2, 0) });

test('aviso: compra com conta certa entra na hora, no dia de Brasília, e mandar de novo não duplica', async () => {
  const { s, e, contar } = await cenario(), antes = await contar(), a = aviso('a', 'Compra de R$ 64,93 APROVADA em FARMACIA BOA VIDA para o cartão com final 4821.');
  const r = await lancarAviso({ aviso: a }, e);
  assert.equal(r.situacao, 'lancado');
  assert.deepEqual(r.situacao === 'lancado' && [r.descricao, r.valor, r.conta, r.tipo], ['Farmacia Boa Vida', 6493, 'Nubank', 'despesa']);
  const id = impressao(`aviso|${PESSOA.id}|${a.id}`), [l] = await s.porIds(MAPA.espacos.map((x) => x.id), [id]);
  assert.deepEqual([l!.conta_id, l!.lancado_em, l!.valor, l!.origem, l!.origem_chave], ['cartao-nu', '2026-12-10', -6493, 'notificacao', id]);
  assert.equal(await contar(), antes + 1);
  // A resposta se perdeu e o celular mandou de novo: continua lançado, sem virar "parecido".
  assert.equal((await lancarAviso({ aviso: a }, e)).situacao, 'lancado');
  assert.equal(await contar(), antes + 1);
});

test('aviso: sem conta certa ou com outro igual, espera a pessoa; fatura e aviso torto não lançam', async () => {
  const { e, contar } = await cenario(), antes = await contar();
  const semConta = await lancarAviso({ aviso: aviso('b', 'Você recebeu um Pix de R$ 150,00 de Marcos Lima.', 'com.banco.qualquer', 'Banco Qualquer') }, e);
  assert.deepEqual(semConta, { situacao: 'conferir', tipo: 'receita', descricao: 'Marcos Lima', valor: 15000, motivo: 'conta' });
  // A pessoa já escolheu a conta para esse banco uma vez: o celular manda a escolha junto.
  const lembrou = await lancarAviso({ aviso: aviso('c', 'Você recebeu um Pix de R$ 151,00 de Marcos Lima.', 'com.banco.qualquer', 'Banco Qualquer'), lembradas: { 'Banco Qualquer|conta|': 'itau' } }, e);
  assert.deepEqual(lembrou.situacao === 'lancado' && lembrou.conta, 'Itaú');
  assert.deepEqual(await lancarAviso({ aviso: aviso('d', 'Sua fatura fechou em R$ 1.240,00.') }, e), { situacao: 'outro' });
  assert.deepEqual(await lancarAviso({ aviso: { id: 'x', app: 'a', quando: 1 } }, e), { situacao: 'outro' });
  const duas = aviso('f', 'Compra de R$ 33,33 APROVADA em PADARIA para o cartão com final 4821.');
  assert.equal((await lancarAviso({ aviso: duas }, e)).situacao, 'lancado');
  assert.equal((await lancarAviso({ aviso: { ...duas, id: 'e'.repeat(32) } }, e)).situacao, 'conferir');
  assert.equal(await contar(), antes + 2);
});

test('aviso: a rota pede token que pode lançar e responde em nome de quem o criou', async () => {
  const linhas: any[] = [], Query = { equal: (c: string, v: string) => [c, v], limit: () => null };
  const db = { listRows: async ({ queries }: any) => ({ rows: linhas.filter((l) => queries.every((q: any) => !q || l[q[0]] === q[1])) }), createRow: async ({ rowId, data }: any) => { linhas.push({ $id: rowId, ...data }); }, updateRow: async ({ rowId, data }: any) => Object.assign(linhas.find((l) => l.$id === rowId), data) };
  const teams = { listMemberships: async ({ queries }: any) => ({ memberships: [{ userId: queries[0][1], confirm: true, roles: [] }] }) };
  const t = criarTratador({ db, teams, users: {}, Query, atenderAviso: async (d: object, e: object) => ({ ...d, ...e }) }), pedir = async (c: string, d: object, p: string | null = null) => t(c, JSON.stringify(d), p);
  const ler = (await pedir('/tokens/criar', { espacoId: 'fam', nome: 'Claude', nivel: 'leitura' }, 'ana')).corpo.token, lancar = (await pedir('/tokens/criar', { espacoId: 'fam', nome: 'Celular', nivel: 'lancar' }, 'ana')).corpo.token;
  assert.equal((await pedir('/aviso', { token: ler, aviso: {} })).codigo, 403);
  assert.equal((await pedir('/aviso', { token: 'fin_' + 'a'.repeat(43), aviso: {} })).codigo, 401);
  const r = await pedir('/aviso', { token: lancar, aviso: { id: 'x' }, lembradas: { a: 'b' } });
  assert.deepEqual([r.codigo, r.corpo.pessoaId, r.corpo.aviso, r.corpo.lembradas], [200, 'ana', { id: 'x' }, { a: 'b' }]);
});
