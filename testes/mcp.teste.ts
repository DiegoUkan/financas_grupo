import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exemplo, ESPACOS, PESSOA } from '../app/dados/exemplo.ts';
import { atender, ferramentasDe, type Entrada, type Nivel } from '../app/dados/mcp.ts';
import { criarSimulado } from '../app/dados/simulado.ts';
// @ts-expect-error a função roda no servidor e é JavaScript puro
import { criarTratador } from '../funcoes/financas/tratador.js';

async function cenario(nivel: Nivel) {
  const m = new Map<string, string>(), s = criarSimulado({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }, { sessao: PESSOA, espacos: ESPACOS, ...exemplo('2026-12-10') });
  await s.entrar('a@exemplo.test', 'x');
  const e: Entrada = { s, espacoId: ESPACOS[0]!.id, pessoaId: PESSOA.id, nome: 'Ana', nivel, hoje: '2026-12-10' };
  const pedir = async (method: string, params?: object) => (await atender({ jsonrpc: '2.0', id: 1, method, params }, e)).json as { result: any; error?: { code: number } };
  return { s, e, pedir, usar: async (name: string, args: object = {}) => { const { result } = await pedir('tools/call', { name, arguments: args }); return { texto: result.content[0].text as string, erro: result.isError as boolean }; } };
}

test('mcp: apresenta, lista conforme o nível e responde avisos sem corpo', async () => {
  const { pedir, e } = await cenario('leitura');
  assert.equal((await pedir('initialize', { protocolVersion: '2025-03-26' })).result.protocolVersion, '2025-03-26');
  assert.equal((await pedir('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-06-18');
  assert.deepEqual(await atender({ jsonrpc: '2.0', method: 'notifications/initialized' }, e), { http: 202, json: null });
  assert.equal((await pedir('inventado')).error!.code, -32601);
  assert.equal((await atender([], e)).http, 400);
  assert.equal((await pedir('tools/list')).result.tools.length, 4);
  assert.deepEqual([ferramentasDe('lancar').length, ferramentasDe('tudo').length], [8, 10]);
  assert.ok(ferramentasDe('tudo').find((f) => f.name === 'excluir_lancamentos')!.annotations);
});

test('mcp: o nível é conferido na hora de usar, não só na lista', async () => {
  const total = async (c: Awaited<ReturnType<typeof cenario>>) => (await c.s.lancamentos(c.e.espacoId, { de: '2000-01-01', ate: '2100-01-01' })).length, item = { itens: [{ tipo: 'despesa', descricao: 'Feira', valor: 45.9, conta: 'Itaú' }] };
  const l = await cenario('leitura'), antes = await total(l), r = await l.usar('criar_lancamentos', item);
  assert.ok(r.erro && /não permite/.test(r.texto)); assert.equal(await total(l), antes);
  const c = await cenario('lancar'); assert.equal((await c.usar('criar_lancamentos', item)).erro, false); assert.equal(await total(c), antes + 1);
  assert.ok((await c.usar('excluir_lancamentos', { refs: ['#x'] })).erro);
});

test('mcp: consulta em uma chamada, altera e exclui em outra, sem sair do espaço', async () => {
  const { usar, s, e } = await cenario('tudo');
  assert.match((await usar('ver_cadastros')).texto, /Contas: .*Itaú/);
  const q = JSON.parse((await usar('consultar_lancamentos', { de: '2026-12-01', ate: '2026-12-31', tipo: 'despesa' })).texto), ref = q.lancamentos[0].ref as string, id = ref.slice(1);
  assert.equal((await usar('alterar_lancamentos', { refs: [ref], mudancas: { descricao: 'Nome novo' } })).erro, false);
  assert.equal((await s.porIds(e.espacoId, [id]))[0]!.descricao, 'Nome novo');
  const fora = await atender({ id: 1, method: 'tools/call', params: { name: 'excluir_lancamentos', arguments: { refs: [ref] } } }, { ...e, espacoId: 'outro' });
  assert.equal((fora.json as any).result.isError, true); assert.equal((await s.porIds(e.espacoId, [id])).length, 1);
  assert.equal((await usar('excluir_lancamentos', { refs: [ref] })).erro, false); assert.equal((await s.porIds(e.espacoId, [id])).length, 0);
});

test('mcp: token só aparece ao criar, vale só para quem está no espaço e para de valer ao cancelar', async () => {
  const linhas: any[] = [], membros = new Set(['ana', 'bia']), Query = { equal: (c: string, v: string) => [c, v], limit: () => null };
  const db = { listRows: async ({ queries }: any) => ({ rows: linhas.filter((l) => queries.every((q: any) => !q || l[q[0]] === q[1])) }), createRow: async ({ rowId, data, permissions }: any) => { assert.deepEqual(permissions, []); linhas.push({ $id: rowId, $createdAt: '2026-12-10', ...data }); }, updateRow: async ({ rowId, data }: any) => Object.assign(linhas.find((l) => l.$id === rowId), data), deleteRow: async ({ rowId }: any) => linhas.splice(linhas.findIndex((l) => l.$id === rowId), 1) };
  const teams = { listMemberships: async ({ queries }: any) => ({ memberships: membros.has(queries[0][1]) ? [{ userId: queries[0][1], confirm: true, roles: [] }] : [] }) };
  const t = criarTratador({ db, teams, users: {}, Query, atenderMcp: async (_: unknown, e: object) => ({ http: 200, json: e }) }), pedir = async (c: string, d: object, p: string | null = null) => t(c, JSON.stringify(d), p);
  assert.equal((await pedir('/tokens/criar', { espacoId: 'e', nome: 'X', nivel: 'leitura' })).codigo, 401);
  assert.equal((await pedir('/tokens/criar', { espacoId: 'e', nome: 'X', nivel: 'dono' }, 'ana')).codigo, 400);
  const { token } = (await pedir('/tokens/criar', { espacoId: 'e', nome: 'X', nivel: 'leitura' }, 'ana')).corpo;
  assert.ok(!JSON.stringify(linhas).includes(token) && !JSON.stringify((await pedir('/tokens/listar', { espacoId: 'e' }, 'ana')).corpo).includes(linhas[0].token_hash));
  assert.deepEqual((await pedir('/tokens/listar', { espacoId: 'e' }, 'bia')).corpo, { tokens: [] });
  const r = await pedir('/mcp', { token, pedido: {} }); assert.deepEqual([r.codigo, r.corpo.json.pessoaId, r.corpo.json.nivel], [200, 'ana', 'leitura']);
  assert.equal((await pedir('/mcp', { token: 'fin_' + 'a'.repeat(43), pedido: {} })).codigo, 401);
  await pedir('/tokens/cancelar', { espacoId: 'e', id: linhas[0].$id }, 'bia'); assert.equal(linhas.length, 1);
  membros.delete('ana'); assert.equal((await pedir('/mcp', { token, pedido: {} })).codigo, 403); membros.add('ana');
  await pedir('/tokens/cancelar', { espacoId: 'e', id: linhas[0].$id }, 'ana'); assert.equal((await pedir('/mcp', { token, pedido: {} })).codigo, 401);
});
