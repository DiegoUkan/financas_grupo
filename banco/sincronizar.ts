// Compara o esquema com o Appwrite e cria só o que falta. Nunca apaga nem altera o que já existe.
import { AppwriteException, Permission, Role, TablesDBIndexType, type TablesDB } from 'node-appwrite';
import { BANCO, TABELAS, type Coluna, type Tabela } from './esquema.ts';

type Opcoes = { aplicar: boolean; avisar: (linha: string) => void; intervalo?: number; tentativas?: number };
type ColunaRemota = { key: string; type: string; status: string; error?: string; size?: number; array?: boolean; required: boolean; elements?: string[] };
type IndiceRemoto = { key: string; type: string; status: string; error?: string; columns: string[] };

async function ouNulo<T>(p: Promise<T>): Promise<T | null> {
  try { return await p; } catch (e) {
    if (e instanceof AppwriteException && e.code === 404) return null;
    throw e;
  }
}

export function permissoes(t: Tabela): string[] {
  // Criar só existe no nível da tabela. Ler, editar e excluir ficam em cada linha.
  return t.acesso === 'linhas' ? [Permission.create(Role.users())] : [];
}

function criarColuna(db: TablesDB, tableId: string, c: Coluna): Promise<unknown> {
  const base = { databaseId: BANCO.id, tableId, key: c.chave, required: c.obrigatoria ?? false, array: c.lista ?? false };
  switch (c.tipo) {
    case 'varchar': return db.createVarcharColumn({ ...base, size: c.tamanho, encrypt: c.cifrada ?? false, xdefault: c.padrao });
    case 'texto': return db.createTextColumn(base);
    case 'texto_medio': return db.createMediumtextColumn(base);
    case 'centavos': return db.createBigIntColumn({ ...base, xdefault: c.padrao });
    case 'inteiro': return db.createIntegerColumn({ ...base, min: c.min, max: c.max, xdefault: c.padrao });
    case 'booleano': return db.createBooleanColumn({ ...base, xdefault: c.padrao });
    case 'opcao': return db.createEnumColumn({ ...base, elements: [...c.opcoes], xdefault: c.padrao });
  }
}

function diferenca(c: Coluna, r: ColunaRemota): string | null {
  if (c.tipo === 'varchar' && r.size !== undefined && r.size !== c.tamanho) return `tamanho ${r.size}, esperado ${c.tamanho}`;
  if (c.tipo === 'opcao' && r.elements && [...r.elements].sort().join() !== [...c.opcoes].sort().join()) return `opções ${r.elements.join('/')}`;
  if (r.required !== (c.obrigatoria ?? false)) return `obrigatória=${r.required}`;
  if (r.array !== undefined && r.array !== (c.lista ?? false)) return `lista=${r.array}`;
  return null;
}

/** O Appwrite cria colunas e índices em segundo plano; só dá para seguir quando ficam prontos. */
async function esperar(listar: () => Promise<{ key: string; status: string; error?: string }[]>, chaves: string[], o: Opcoes) {
  for (let i = 0; i < (o.tentativas ?? 120); i++) {
    const itens = (await listar()).filter((x) => chaves.includes(x.key));
    const falhou = itens.find((x) => x.status === 'failed' || x.status === 'stuck');
    if (falhou) throw new Error(`O Appwrite não conseguiu criar "${falhou.key}": ${falhou.error || falhou.status}`);
    if (itens.length === chaves.length && itens.every((x) => x.status === 'available')) return;
    await new Promise((r) => setTimeout(r, o.intervalo ?? 500));
  }
  throw new Error(`Tempo esgotado esperando: ${chaves.join(', ')}`);
}

export async function sincronizar(db: TablesDB, o: Opcoes) {
  const r = { criados: 0, diferencas: 0 };
  const fazer = async (texto: string, acao: () => Promise<unknown>) => {
    r.criados++;
    o.avisar(`${o.aplicar ? 'criando' : 'falta'}  ${texto}`);
    if (o.aplicar) await acao();
  };
  const difere = (texto: string) => { r.diferencas++; o.avisar(`DIFERENTE  ${texto}`); };

  const banco = await ouNulo(db.get({ databaseId: BANCO.id }));
  if (!banco) await fazer(`banco ${BANCO.id}`, () => db.create({ databaseId: BANCO.id, name: BANCO.nome }));

  for (const t of TABELAS) {
    const alvo = { databaseId: BANCO.id, tableId: t.id };
    const seguranca = t.acesso !== 'servidor';
    const tabela = banco ? await ouNulo(db.getTable(alvo)) : null;
    if (!tabela) {
      await fazer(`tabela ${t.id}`, () => db.createTable({ ...alvo, name: t.nome, permissions: permissoes(t), rowSecurity: seguranca }));
    } else {
      // Permissão diferente é falha de segurança em potencial: avisa alto, mas não mexe sozinho.
      if ([...tabela.$permissions].sort().join() !== permissoes(t).sort().join()) difere(`${t.id}: permissões da tabela ${JSON.stringify(tabela.$permissions)}`);
      if (tabela.rowSecurity !== seguranca) difere(`${t.id}: segurança por linha=${tabela.rowSecurity}`);
    }

    const listarColunas = async () => (await db.listColumns({ ...alvo, total: false, queries: [LIMITE] })).columns as unknown as ColunaRemota[];
    const colunas = tabela ? await listarColunas() : [];
    const novas: string[] = [];
    for (const c of t.colunas) {
      const remota = colunas.find((x) => x.key === c.chave);
      const d = remota && diferenca(c, remota);
      if (d) difere(`${t.id}.${c.chave}: ${d}`);
      if (remota) continue;
      novas.push(c.chave);
      await fazer(`  coluna ${t.id}.${c.chave}`, () => criarColuna(db, t.id, c));
    }
    if (o.aplicar) await esperar(listarColunas, t.colunas.map((c) => c.chave), o);

    const listarIndices = async () => (await db.listIndexes({ ...alvo, total: false, queries: [LIMITE] })).indexes as unknown as IndiceRemoto[];
    const indices = tabela ? await listarIndices() : [];
    for (const i of t.indices) {
      const remoto = indices.find((x) => x.key === i.chave);
      if (remoto && (remoto.type !== i.tipo || remoto.columns.join() !== i.colunas.join())) difere(`${t.id}: índice ${i.chave}`);
      if (remoto) continue;
      await fazer(`  índice ${t.id}.${i.chave}`, () => db.createIndex({
        ...alvo, key: i.chave, columns: i.colunas, type: i.tipo === 'unique' ? TablesDBIndexType.Unique : TablesDBIndexType.Key,
      }));
    }
    if (o.aplicar && t.indices.length) await esperar(listarIndices, t.indices.map((i) => i.chave), o);
  }
  return r;
}

const LIMITE = JSON.stringify({ method: 'limit', values: [100] });
