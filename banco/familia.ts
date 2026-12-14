// Leva os espaços antigos para a família: um time "Família" com todos, categorias únicas e permissões novas nas linhas.
//   node --env-file=.env.local banco/familia.ts            só mostra o que faria, sem gravar nada
//   node --env-file=.env.local banco/familia.ts --gravar   faz uma cópia em saida/ e grava
// Opção: --outros=ver deixa só vendo quem hoje participa do espaço de outra pessoa (o padrão é poder mexer, como hoje).
// Rodar de novo continua de onde parou: só muda o que ainda está no formato antigo.
import { permissoesDaLinha } from '../app/dados/appwrite.ts';
import { CORES_PESSOA, POR_GRAVACAO } from '../app/dados/servidor.ts';
import { plano as chave } from '../dominio/visao.ts';
import type { Categoria, Linhas, Operacao, Tabela } from '../dominio/tipos.ts';

export const TABELAS_DE_LINHAS: Tabela[] = ['contas', 'faturas', 'categorias', 'series', 'lancamentos', 'metas', 'metas_depositos', 'orcamentos', 'importacoes'];
type Prefs = { tipo?: string; familia?: string; dono?: string };
export type Time = { id: string; nome: string; criado: string; prefs: Prefs };
export type Membro = { id: string; time: string; pessoa: string; nome: string; papeis: string[]; confirmado: boolean };
type ComPermissoes<T> = T & { permissoes: string[] };
export type Estado = {
  times: Time[]; membros: Membro[];
  pessoas: { id: string; familia_id: string; nome: string; cor: string }[];
  linhas: { [T in Tabela]: ComPermissoes<Linhas[T]>[] };
  servidor: { tabela: 'ia_config' | 'ia_tokens'; id: string; espaco_id: string; pessoa_id?: string }[];
};
export type Plano = {
  familia: { id: string; nome: string; criar: boolean; dono: string };
  prefs: { time: string; prefs: Prefs }[];
  membros: { time: string; pessoa: string; membro: string | null; papeis: string[] }[];
  pessoas: { id: string; familia_id: string; nome: string; cor: string }[];
  grupos: { nome: string; ops: Operacao[] }[];
  servidor: { tabela: 'ia_config' | 'ia_tokens'; id: string; espaco_id: string }[];
  resumo: { juntadas: { nome: string; tipo: string; vezes: number }[]; conferir: string[]; soEm: { nome: string; espacos: string[] }[]; linhas: Record<string, number> };
};

const mesmo = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
const limpa = <T extends object>(l: ComPermissoes<T>): T => { const { permissoes: _p, ...r } = l; return r as unknown as T; };
const emLotes = <T>(xs: T[], n = POR_GRAVACAO) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));

/** Só calcula. `novoId` cria o id do time da família quando ele ainda não existe. */
export function planejarFamilia(e: Estado, novoId: () => string, outros: 'ver' | 'mexer' = 'mexer'): Plano {
  const existente = e.times.find((t) => t.prefs.tipo === 'familia');
  // Os espaços em ordem de criação: o primeiro é a base (as categorias dele ficam com o nome e a cor que têm).
  const espacos = e.times.filter((t) => t !== existente).sort((a, b) => a.criado.localeCompare(b.criado));
  if (!espacos.length) throw new Error('Não há espaços para levar à família.');
  const confirmados = e.membros.filter((m) => m.confirmado), donoDe = (time: string) => confirmados.find((m) => m.time === time && m.papeis.includes('owner'))?.pessoa;
  const dono = (existente && donoDe(existente.id)) ?? donoDe(espacos[0]!.id);
  if (!dono) throw new Error(`O espaço ${espacos[0]!.nome} não tem dono.`);
  const familia = { id: existente?.id ?? novoId(), nome: existente?.nome ?? 'Família', criar: !existente, dono };
  const particulares = TABELAS_DE_LINHAS.flatMap((t) => (e.linhas[t] as { compartilhado: boolean }[]).filter((l) => l.compartilhado === false));
  if (particulares.length) throw new Error(`${particulares.length} linhas são particulares (só de uma pessoa). No formato novo tudo do espaço é visto por quem participa dele: mova essas contas para um espaço só da pessoa antes de continuar.`);

  // 1. Times: a família com todos que participam de algum espaço; cada espaço sabe a família e o dono.
  const gente = [...new Set([dono, ...espacos.flatMap((t) => confirmados.filter((m) => m.time === t.id).map((m) => m.pessoa))])];
  const prefs: Plano['prefs'] = [];
  if (existente?.prefs.tipo !== 'familia') prefs.push({ time: familia.id, prefs: { tipo: 'familia' } });
  for (const t of espacos) { const d = donoDe(t.id) ?? t.prefs.dono; if (t.prefs.familia !== familia.id || t.prefs.dono !== d) prefs.push({ time: t.id, prefs: { ...t.prefs, familia: familia.id, ...(d ? { dono: d } : {}) } }); }
  const membros: Plano['membros'] = [], quer = (time: string, pessoa: string, papeis: string[]) => {
    const m = confirmados.find((x) => x.time === time && x.pessoa === pessoa);
    if (!m || !mesmo(m.papeis, papeis)) membros.push({ time, pessoa, membro: m?.id ?? null, papeis });
  };
  for (const p of gente) quer(familia.id, p, p === dono ? ['owner', 'mexer'] : [...new Set([...(confirmados.find((m) => m.time === familia.id && m.pessoa === p)?.papeis.filter((x) => x !== 'owner') ?? []), 'mexer'])]);
  for (const t of espacos) for (const m of confirmados.filter((x) => x.time === t.id)) {
    if (m.papeis.includes('owner')) quer(t.id, m.pessoa, ['owner', 'mexer']);
    else if (!m.papeis.includes('mexer') && outros === 'mexer') quer(t.id, m.pessoa, ['mexer']);
  }

  // 2. Cada pessoa com a sua cor: a dona da família primeiro.
  const nomeDe = (p: string) => confirmados.find((m) => m.pessoa === p)?.nome || 'Pessoa', usadas = e.pessoas.filter((p) => p.familia_id === familia.id).map((p) => p.cor);
  const pessoas = gente.filter((p) => !e.pessoas.some((x) => x.id === p && x.familia_id === familia.id)).map((p) => {
    const cor = CORES_PESSOA.find((c) => !usadas.includes(c)) ?? CORES_PESSOA[usadas.length % CORES_PESSOA.length]!; usadas.push(cor);
    return { id: p, familia_id: familia.id, nome: nomeDe(p).slice(0, 80), cor };
  });

  // 3. Categorias: as de mesmo tipo, mãe e nome viram uma só, da família. "Aparece em" guarda de quais espaços cada uma veio.
  const ordem = (c: Categoria) => (c.espaco_id === familia.id ? -1 : espacos.findIndex((t) => t.id === c.espaco_id));
  const cats = [...e.linhas.categorias].sort((a, b) => ordem(a) - ordem(b) || Number(a.arquivada) - Number(b.arquivada) || a.id.localeCompare(b.id));
  const grupoDe = new Map<string, string>(), grupos = new Map<string, typeof cats>();
  for (const c of cats.filter((x) => !x.pai_id)) grupoDe.set(c.id, `${c.tipo}|${chave(c.nome)}`);
  for (const c of cats.filter((x) => x.pai_id)) grupoDe.set(c.id, `${grupoDe.get(c.pai_id!) ?? `solta:${c.pai_id}`}|${chave(c.nome)}`);
  for (const c of cats) grupos.set(grupoDe.get(c.id)!, [...(grupos.get(grupoDe.get(c.id)!) ?? []), c]);
  const para = new Map<string, string>(), mantidas = new Map<string, Categoria>(), resumo: Plano['resumo'] = { juntadas: [], conferir: [], soEm: [], linhas: {} };
  const nomeEspaco = (id: string) => espacos.find((t) => t.id === id)?.nome ?? id, todosIds = espacos.map((t) => t.id);
  for (const g of grupos.values()) {
    const fica = g[0]!, origem = [...new Set(g.flatMap((c) => (c.espaco_id === familia.id ? (c.espacos?.length ? c.espacos : todosIds) : [c.espaco_id])))];
    for (const c of g.slice(1)) para.set(c.id, fica.id);
    const emTodos = todosIds.every((id) => origem.includes(id)), veioDeOutro = g.length === 1 && fica.espaco_id !== familia.id && donoDe(fica.espaco_id) !== dono; // de outra pessoa e sem par: pode ser a mesma com outro nome
    mantidas.set(fica.id, { ...limpa(fica), espaco_id: familia.id, espacos: emTodos ? [] : origem.filter((id) => todosIds.includes(id)), arquivada: g.every((c) => c.arquivada), conferir: fica.espaco_id === familia.id ? !!fica.conferir : veioDeOutro });
    if (g.length > 1) resumo.juntadas.push({ nome: fica.nome, tipo: fica.tipo, vezes: g.length });
    if (!emTodos) resumo.soEm.push({ nome: fica.nome, espacos: origem.map(nomeEspaco) });
  }
  for (const c of mantidas.values()) if (c.pai_id) c.pai_id = para.get(c.pai_id) ?? c.pai_id;
  // A filha de uma mãe que já vai para conferir segue a mãe: juntar a mãe leva as filhas.
  for (const c of mantidas.values()) if (c.conferir && c.pai_id && mantidas.get(c.pai_id)?.conferir) c.conferir = false;
  const origemDe = new Map(e.linhas.categorias.map((c) => [c.id, c.espaco_id]));
  for (const c of mantidas.values()) if (c.conferir && origemDe.get(c.id) !== familia.id) resumo.conferir.push(`${c.pai_id ? `${mantidas.get(c.pai_id)?.nome} > ` : ''}${c.nome} (${nomeEspaco(origemDe.get(c.id)!)})`);

  // 4. Linhas: categorias trocadas, colunas novas preenchidas e permissões do formato novo (ver: quem participa; mudar: quem pode mexer).
  const cat = (id: string | null) => (id ? (para.get(id) ?? id) : null);
  const muda = <T extends Tabela>(tabela: T, antes: ComPermissoes<Linhas[T]>, depois: Linhas[T]): Operacao | null => {
    const iguais = JSON.stringify(limpa(antes)) === JSON.stringify(depois) && mesmo(antes.permissoes, permissoesDaLinha(depois));
    return iguais ? null : ({ acao: 'atualizar', tabela, linha: depois } as Operacao);
  };
  const plano: Plano['grupos'] = [], juntar = (nome: string, ops: (Operacao | null)[]) => {
    const vale = ops.filter((o): o is Operacao => !!o);
    resumo.linhas[nome] = (resumo.linhas[nome] ?? 0) + vale.length;
    emLotes(vale).forEach((lote, i, todos) => plano.push({ nome: todos.length > 1 ? `${nome} (${i + 1} de ${todos.length})` : nome, ops: lote }));
  };
  juntar('categorias', e.linhas.categorias.filter((c) => mantidas.has(c.id)).map((c) => muda('categorias', c, { ...limpa(c), ...mantidas.get(c.id)! })));
  juntar('lancamentos', e.linhas.lancamentos.map((l) => muda('lancamentos', l, { ...limpa(l), categoria_id: cat(l.categoria_id) })));
  juntar('series', e.linhas.series.map((s) => muda('series', s, { ...limpa(s), categoria_id: cat(s.categoria_id), categoria_destino_id: cat(s.categoria_destino_id ?? null) })));
  juntar('orcamentos', e.linhas.orcamentos.map((o) => muda('orcamentos', o, { ...limpa(o), categoria_ids: [...new Set((o.categoria_ids ?? []).map((id) => cat(id)!))], espacos: o.espacos ?? [] })));
  for (const t of ['contas', 'faturas', 'metas', 'metas_depositos', 'importacoes'] as const) juntar(t, (e.linhas[t] as ComPermissoes<Linhas[typeof t]>[]).map((l) => muda(t, l as never, limpa(l) as never)));
  // Por último, as repetidas: nada mais aponta para elas.
  juntar('categorias repetidas', [...para.keys()].map((id) => ({ acao: 'excluir', tabela: 'categorias', id }) as Operacao));

  // 5. A IA e os tokens passam a ser da família. Fica a configuração do primeiro espaço que tiver uma.
  const servidor: Plano['servidor'] = [], configs = e.servidor.filter((x) => x.tabela === 'ia_config');
  if (!configs.some((c) => c.espaco_id === familia.id)) { const c = configs.sort((a, b) => espacos.findIndex((t) => t.id === a.espaco_id) - espacos.findIndex((t) => t.id === b.espaco_id))[0]; if (c) servidor.push({ tabela: 'ia_config', id: c.id, espaco_id: familia.id }); }
  for (const t of e.servidor.filter((x) => x.tabela === 'ia_tokens' && x.espaco_id !== familia.id)) servidor.push({ tabela: 'ia_tokens', id: t.id, espaco_id: familia.id });

  return { familia, prefs, membros, pessoas, grupos: plano, servidor, resumo };
}

if (process.argv[1]?.endsWith('familia.ts')) {
  const { writeFileSync } = await import('node:fs'), { Client, ID, Permission, Query, Role, TablesDB, Teams } = await import('node-appwrite'), { BANCO } = await import('./esquema.ts');
  const { APPWRITE_ENDPOINT, APPWRITE_PROJETO, APPWRITE_CHAVE } = process.env, gravar = process.argv.includes('--gravar'), outros = process.argv.includes('--outros=ver') ? 'ver' : 'mexer';
  if (!APPWRITE_ENDPOINT?.startsWith('https://') || !APPWRITE_PROJETO || !APPWRITE_CHAVE) { console.error('Preencha o .env.local (o endereço precisa começar com https://).'); process.exit(1); }
  const cliente = new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJETO).setKey(APPWRITE_CHAVE), db = new TablesDB(cliente), times = new Teams(cliente), databaseId = BANCO.id;
  const todas = async (tableId: string): Promise<Record<string, unknown>[]> => {
    const r: Record<string, unknown>[] = [];
    for (let u: string | undefined; ;) {
      const { rows } = await db.listRows({ databaseId, tableId, queries: [Query.limit(500), ...(u ? [Query.cursorAfter(u)] : [])] });
      r.push(...rows.map((x) => ({ ...Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith('$')).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v])), id: x.$id, permissoes: x.$permissions })));
      if (rows.length < 500) return r;
      u = rows.at(-1)!.$id;
    }
  };
  const lista = (await times.list({ queries: [Query.limit(100)] })).teams, membrosDe = await Promise.all(lista.map((t) => times.listMemberships({ teamId: t.$id, queries: [Query.limit(100)] })));
  const estado: Estado = {
    times: lista.map((t) => ({ id: t.$id, nome: t.name, criado: t.$createdAt, prefs: (t.prefs ?? {}) as Prefs })),
    membros: membrosDe.flatMap((r) => r.memberships.map((m) => ({ id: m.$id, time: m.teamId, pessoa: m.userId, nome: m.userName, papeis: m.roles, confirmado: m.confirm }))),
    // A tabela pessoas só existe depois de npm run banco:aplicar.
    pessoas: (await todas('pessoas').catch((e) => { if (gravar) throw new Error(`Rode npm run banco:aplicar antes de gravar. (${(e as Error).message})`); return []; })) as Estado['pessoas'],
    linhas: Object.fromEntries(await Promise.all(TABELAS_DE_LINHAS.map(async (t) => [t, await todas(t)]))) as Estado['linhas'],
    servidor: [...(await todas('ia_config')).map((x) => ({ tabela: 'ia_config' as const, id: String(x['id']), espaco_id: String(x['espaco_id']) })), ...(await todas('ia_tokens')).map((x) => ({ tabela: 'ia_tokens' as const, id: String(x['id']), espaco_id: String(x['espaco_id']) }))],
  };
  const p = planejarFamilia(estado, () => ID.unique(), outros), nome = (id: string) => estado.membros.find((m) => m.pessoa === id)?.nome || 'Pessoa', time = (id: string) => (id === p.familia.id ? p.familia.nome : `${estado.times.find((t) => t.id === id)?.nome ?? id} de ${nome(estado.membros.find((m) => m.time === id && m.papeis.includes('owner'))?.pessoa ?? '')}`);
  const papel = (ps: string[]) => (ps.includes('owner') ? 'dono' : ps.includes('mexer') ? 'pode mexer' : 'só ver');
  console.log(`Família: ${p.familia.nome}${p.familia.criar ? ' (nova)' : ''}, criada por ${nome(p.familia.dono)}`);
  for (const m of p.membros) console.log(`  ${nome(m.pessoa)} em ${time(m.time)}: ${m.membro ? 'passa a' : 'entra como'} ${papel(m.papeis)}`);
  for (const g of p.pessoas) console.log(`  cor de ${g.nome}: ${g.cor}`);
  console.log(`\nCategorias juntadas (${p.resumo.juntadas.length}): ${p.resumo.juntadas.map((j) => `${j.nome} (${j.vezes}x)`).join(', ') || 'nenhuma'}`);
  console.log(`Para conferir depois, em Categorias (${p.resumo.conferir.length}): ${p.resumo.conferir.join(', ') || 'nenhuma'}`);
  console.log(`Só aparecem em alguns espaços: ${p.resumo.soEm.length}`);
  console.log(`\nLinhas a mudar: ${Object.entries(p.resumo.linhas).map(([t, n]) => `${t} ${n}`).join(', ')}`);
  console.log(`Transações: ${p.grupos.length}. IA e tokens levados para a família: ${p.servidor.length}`);
  writeFileSync('saida/familia-plano.json', JSON.stringify({ ...p, grupos: p.grupos.map((g) => ({ nome: g.nome, ops: g.ops.length })) }, null, 1));
  if (!gravar) { console.log('\nSó simulação. Nada foi gravado no banco. O plano está em saida/familia-plano.json.'); process.exit(0); }

  const copia = `saida/copia-do-banco-${new Date().toISOString().slice(0, 10)}-antes-da-familia.json`;
  writeFileSync(copia, JSON.stringify(estado)); console.log(`\nCópia: ${copia}`);
  if (p.familia.criar) await times.create({ teamId: p.familia.id, name: p.familia.nome });
  for (const x of p.prefs) await times.updatePrefs({ teamId: x.time, prefs: x.prefs });
  for (const m of p.membros) await (m.membro ? times.updateMembership({ teamId: m.time, membershipId: m.membro, roles: m.papeis }) : times.createMembership({ teamId: m.time, userId: m.pessoa, roles: m.papeis }));
  for (const g of p.pessoas) await db.createRow({ databaseId, tableId: 'pessoas', rowId: g.id, data: { familia_id: g.familia_id, nome: g.nome, cor: g.cor }, permissions: [Permission.read(Role.team(g.familia_id)), Permission.update(Role.user(g.id)), Permission.delete(Role.user(g.id))] });
  console.log('times, papéis e cores: gravado');
  for (const g of p.grupos) {
    const { $id: transactionId } = await db.createTransaction();
    try {
      await db.createOperations({ transactionId, operations: g.ops.map((o) => { if (o.acao === 'excluir') return { action: 'delete', databaseId, tableId: o.tabela, rowId: o.id }; const { id, ...data } = o.linha as { id: string }; return { action: 'update', databaseId, tableId: o.tabela, rowId: id, data: { ...data, $permissions: permissoesDaLinha(o.linha) } }; }) });
      await db.updateTransaction({ transactionId, commit: true }); console.log('gravado:', g.nome);
    } catch (e) { await db.updateTransaction({ transactionId, rollback: true }).catch(() => {}); console.error(`Parou em "${g.nome}": ${(e as Error).message}. Rodar de novo continua daqui.`); process.exit(1); }
  }
  for (const x of p.servidor) await db.updateRow({ databaseId, tableId: x.tabela, rowId: x.id, data: { espaco_id: x.espaco_id } });
  console.log('Pronto.');
}
