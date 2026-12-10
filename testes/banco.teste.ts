import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppwriteException, type TablesDB } from 'node-appwrite';
import { TABELAS } from '../banco/esquema.ts';
import { permissoes, sincronizar } from '../banco/sincronizar.ts';

/** Appwrite de mentira: guarda em memória e deixa colunas "processing" na primeira leitura, como o real. */
function falso() {
  const tabelas = new Map<string, any>();
  let banco = false;
  const chamadas: string[] = [];
  const falta = () => { throw new AppwriteException('não encontrado', 404); };
  const pronto = (l: any[]) => l.map((x) => { const c = { ...x }; x.status = 'available'; return c; });
  const coluna = (type: string) => async (p: any) => {
    chamadas.push(`coluna ${p.tableId}.${p.key}`);
    if (p.required && p.xdefault !== undefined) throw new Error('padrão em coluna obrigatória');
    tabelas.get(p.tableId).columns.push({ key: p.key, type, size: p.size, array: p.array, required: p.required, elements: p.elements, status: 'processing' });
  };
  const db = {
    get: async () => (banco ? {} : falta()),
    create: async () => { banco = true; chamadas.push('banco'); },
    getTable: async (p: any) => tabelas.get(p.tableId) ?? falta(),
    createTable: async (p: any) => { chamadas.push(`tabela ${p.tableId}`); tabelas.set(p.tableId, { $permissions: p.permissions, rowSecurity: p.rowSecurity, columns: [], indexes: [] }); },
    listColumns: async (p: any) => ({ columns: pronto(tabelas.get(p.tableId).columns) }),
    listIndexes: async (p: any) => ({ indexes: pronto(tabelas.get(p.tableId).indexes) }),
    createIndex: async (p: any) => {
      const t = tabelas.get(p.tableId);
      for (const c of p.columns) assert.equal(t.columns.find((x: any) => x.key === c)?.status, 'available', `índice antes da coluna ${c}`);
      chamadas.push(`indice ${p.tableId}.${p.key}`);
      t.indexes.push({ key: p.key, type: p.type, columns: p.columns, status: 'processing' });
    },
    createVarcharColumn: coluna('varchar'), createTextColumn: coluna('text'), createMediumtextColumn: coluna('mediumtext'),
    createBigIntColumn: coluna('bigint'), createIntegerColumn: coluna('integer'), createBooleanColumn: coluna('boolean'), createEnumColumn: coluna('enum'),
  };
  return { db: db as unknown as TablesDB, tabelas, chamadas };
}
const mudo = { avisar: () => {}, intervalo: 0 };
const total = 1 + TABELAS.reduce((s, t) => s + 1 + t.colunas.length + t.indices.length, 0);

test('a estrutura não tem erro de digitação', () => {
  assert.equal(new Set(TABELAS.map((t) => t.id)).size, TABELAS.length);
  for (const t of TABELAS) {
    const chaves = t.colunas.map((c) => c.chave);
    assert.equal(new Set(chaves).size, chaves.length, `${t.id}: coluna repetida`);
    assert.ok([t.id, ...chaves].every((c) => /^[a-z][a-z0-9_]{0,35}$/.test(c)), `${t.id}: nome inválido`);
    for (const c of t.colunas) {
      const padrao = 'padrao' in c ? c.padrao : undefined;
      assert.ok(!(c.obrigatoria && padrao !== undefined), `${t.id}.${c.chave}: obrigatória não aceita padrão`);
      if (c.tipo === 'opcao' && padrao !== undefined) assert.ok(c.opcoes.includes(padrao as string));
      if (c.tipo === 'varchar' && c.cifrada) assert.ok(!t.indices.some((i) => i.colunas.includes(c.chave)), 'coluna cifrada não pode ter índice');
    }
    for (const i of t.indices) {
      const cols = i.colunas.map((k) => t.colunas.find((c) => c.chave === k));
      assert.ok(cols.every(Boolean), `${t.id}.${i.chave}: coluna inexistente`);
      const letras = cols.reduce((s, c) => s + (c!.tipo === 'varchar' ? c!.tamanho : 0), 0);
      assert.ok(letras < 768, `${t.id}.${i.chave}: índice grande demais`);
    }
  }
});

test('tabelas de segredo ficam fechadas para o app', () => {
  for (const nome of ['ia_config', 'convites']) {
    const t = TABELAS.find((x) => x.id === nome)!;
    assert.equal(t.acesso, 'servidor');
    assert.deepEqual(permissoes(t), []);
  }
  // Nenhuma tabela pode dar leitura, edição ou exclusão geral.
  assert.ok(TABELAS.every((t) => permissoes(t).every((p) => p.startsWith('create('))));
});

test('sem --aplicar, nada é criado', async () => {
  const f = falso();
  assert.equal((await sincronizar(f.db, { ...mudo, aplicar: false })).criados, total);
  assert.deepEqual(f.chamadas, []);
});

test('cria tudo uma vez e não repete na segunda', async () => {
  const f = falso();
  assert.deepEqual(await sincronizar(f.db, { ...mudo, aplicar: true }), { criados: total, diferencas: 0 });
  assert.equal(f.chamadas.length, total);
  assert.deepEqual(await sincronizar(f.db, { ...mudo, aplicar: true }), { criados: 0, diferencas: 0 });
  assert.equal(f.chamadas.length, total);
});

test('continua de onde parou e avisa quando algo está diferente', async () => {
  const f = falso();
  await sincronizar(f.db, { ...mudo, aplicar: true });
  const t = f.tabelas.get('lancamentos');
  t.columns = t.columns.filter((c: any) => c.key !== 'observacoes');
  t.columns.find((c: any) => c.key === 'descricao').size = 50;
  t.$permissions = ['read("any")'];
  assert.deepEqual(await sincronizar(f.db, { ...mudo, aplicar: true }), { criados: 1, diferencas: 2 });
});
