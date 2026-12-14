// npm run importar -- a.csv b.csv            mostra o que entraria, sem gravar nada
// npm run importar:gravar -- a.csv b.csv     grava no espaço, com as mesmas regras da tela Importar
// Se houver mais de um espaço, acrescente --espaco=Nome. Rodar de novo não repete. Dá para desfazer em Importar, no app.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Client, Query, TablesDB, Teams } from 'node-appwrite';
import { BANCO } from '../banco/esquema.ts';
import { permissoesDaLinha } from '../app/dados/appwrite.ts';
import { novoId, POR_GRAVACAO } from '../app/dados/servidor.ts';
import { reais } from '../dominio/lancamento.ts';
import type { Importacao, Lancamento, Linhas } from '../dominio/tipos.ts';
import { combinar } from './minhas-financas.ts';
import { acharConta, conferir, emLotes, juntarArquivos, marcar, montar, parcelasQueFaltam, semContas, tipoProvavel, type Destino } from './preparar.ts';

const { APPWRITE_ENDPOINT, APPWRITE_PROJETO, APPWRITE_CHAVE } = process.env, args = process.argv.slice(2), gravar = args.includes('--gravar'), arquivos = args.filter((a) => !a.startsWith('--')), nomeEspaco = args.find((a) => a.startsWith('--espaco='))?.slice(9);
const parar = (t: string): never => { console.error(t); process.exit(1); };
if (!APPWRITE_ENDPOINT?.startsWith('https://') || !APPWRITE_PROJETO || !APPWRITE_CHAVE) parar('Preencha o .env.local.');
if (!arquivos.length) parar('Informe os arquivos CSV.');
const cliente = new Client().setEndpoint(APPWRITE_ENDPOINT!).setProject(APPWRITE_PROJETO!).setKey(APPWRITE_CHAVE!), db = new TablesDB(cliente), times = new Teams(cliente), databaseId = BANCO.id;

// A família também é um time, mas não guarda contas: fica fora da escolha.
const todos = (await times.list()).teams.filter((t) => (t.prefs as { tipo?: string })?.tipo !== 'familia'), espaco = (nomeEspaco ? todos.filter((t) => t.name === nomeEspaco) : todos);
if (espaco.length !== 1) parar(`Diga em qual espaço gravar com --espaco=Nome. Existem: ${todos.map((t) => t.name).join(', ')}`);
const espacoId = espaco[0]!.$id, donos = (await times.listMemberships({ teamId: espacoId })).memberships.filter((m) => m.confirm && m.roles.includes('owner'));
if (donos.length !== 1) parar('O espaço tem mais de uma pessoa que administra. Use a tela Importar do app.');
const dono = donos[0]!, familia = (espaco[0]!.prefs as { familia?: string })?.familia ?? espacoId;
async function listar<T extends keyof Linhas>(tableId: T, onde = espacoId): Promise<Linhas[T][]> {
  const tudo: Linhas[T][] = [];
  for (let ultimo: string | undefined; ;) {
    const { rows } = await db.listRows({ databaseId, tableId, queries: [Query.equal('espaco_id', onde), Query.limit(500), ...(ultimo ? [Query.cursorAfter(ultimo)] : [])] });
    tudo.push(...rows.map((r) => ({ ...Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('$')).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v])), id: r.$id }) as unknown as Linhas[T]));
    if (rows.length < 500) return tudo;
    ultimo = rows.at(-1)!.$id;
  }
}
const [contas, categorias, series, existentes] = await Promise.all([listar('contas'), familia === espacoId ? listar('categorias') : listar('categorias', familia), listar('series'), listar('lancamentos')]), outros = todos.map((t) => t.$id).filter((id) => id !== espacoId), deFora = (await Promise.all(outros.map((id) => listar('contas', id)))).flat().filter((c) => c.dono_id === dono.userId); // a conta de outra pessoa com o mesmo nome não é esta

const { extrato, despesas, tipadas } = juntarArquivos(arquivos.map((a) => readFileSync(a, 'utf8')), arquivos.map((a) => path.basename(a))), tudo = marcar(combinar(extrato, despesas, tipadas).filter((i) => i.valor !== 0));
// A conta que está em outro espaço fica de fora: ela é importada lá, com --espaco.
const nomes = [...new Set(tudo.flatMap((i) => [i.conta, ...(i.conta_destino ? [i.conta_destino] : [])]))], foraDaqui = nomes.filter((n) => !acharConta(n, contas) && acharConta(n, deFora)), itens = semContas(tudo, new Set(foraDaqui)), destinos: Record<string, Destino> = Object.fromEntries(nomes.map((n) => { const c = acharConta(n, contas); return [n, c ? { id: c.id } : { nova: tipoProvavel(n), saldoHoje: null }]; }));
const situacao = conferir(itens, existentes, (n) => { const d = destinos[n]; return d && 'id' in d ? d.id : null; }, contas), vao = itens.filter((i) => !situacao.has(i.chave)), repetidos = itens.length - vao.length;
if (vao.some((i) => i.tipo === 'indefinido')) parar('Há lançamentos que podem ser receita ou despesa. Use a tela Importar do app para decidir.');
const importacaoId = novoId(), mais = marcar(parcelasQueFaltam(itens.filter((i) => !situacao.has(i.chave) || situacao.get(i.chave) === 'fatura'), itens)), chaves = new Set([...existentes.map((l) => l.origem_chave), ...itens.map((i) => i.chave)]);
const p = montar([...vao, ...mais.filter((i) => !chaves.has(i.chave))], { arquivo: tudo, espacoId, familia, outrosEspacos: outros, ctx: { pessoaId: dono.userId, novoId, faturas: await listar('faturas') }, importacaoId, existentes, contas, categorias, series, destinos, repetirFixas: true }), novos = p.grupos.flat();

console.log(`Espaço: ${espaco[0]!.name}, de ${dono.userName}\nJá importados antes, parecidos ou de fatura que já entrou: ${repetidos}${foraDaqui.length ? `\nContas de outro espaço, deixadas de fora: ${foraDaqui.join(', ')}` : ''}\nContas novas: ${p.contas.map((c) => `${c.nome} (${c.tipo})`).join(', ') || 'nenhuma'}\nCategorias novas: ${p.categorias.map((c) => c.nome).join(', ') || 'nenhuma'}\nFixas e parceladas: ${p.series.length}\nLançamentos: ${novos.length}`);
const porMes = new Map<string, Lancamento[]>(); for (const l of novos) porMes.set(l.vence_em.slice(0, 7), [...(porMes.get(l.vence_em.slice(0, 7)) ?? []), l]);
for (const [m, ls] of [...porMes].sort()) console.log(`  ${m}  ${String(ls.length).padStart(3)}  entradas ${reais(ls.filter((l) => l.tipo === 'receita').reduce((t, l) => t + l.valor, 0)).padStart(12)}  saídas ${reais(ls.filter((l) => l.tipo === 'despesa').reduce((t, l) => t + l.valor, 0)).padStart(13)}`);
if (!novos.length) { console.log('\nNada novo para importar.'); process.exit(0); }
if (!gravar) { console.log('\nNada foi gravado. Para gravar: npm run importar:gravar -- (os mesmos arquivos)'); process.exit(0); }

type Novo = { tabela: keyof Linhas; linha: { id: string; espaco_id: string; dono_id?: string; compartilhado?: boolean } };
/** Grava tudo ou nada. */
async function juntos(linhas: Novo[], action: 'create' | 'update' = 'create') {
  const { $id: transactionId } = await db.createTransaction();
  try {
    await db.createOperations({ transactionId, operations: linhas.map(({ tabela, linha: { id, ...data } }) => ({ action, databaseId, tableId: tabela, rowId: id, data: { ...data, $permissions: permissoesDaLinha(data) } })) });
    await db.updateTransaction({ transactionId, commit: true });
  } catch (e) { await db.updateTransaction({ transactionId, rollback: true }).catch(() => {}); throw e; }
}
const registro: Importacao = { id: importacaoId, espaco_id: espacoId, dono_id: dono.userId, arquivo: arquivos.map((a) => path.basename(a)).join(', ').slice(0, 200), criados: 0, repetidos, situacao: 'em_andamento' };
const base: Novo[] = [{ tabela: 'importacoes', linha: registro }, ...p.contas.map((linha) => ({ tabela: 'contas' as const, linha })), ...p.categorias.map((linha) => ({ tabela: 'categorias' as const, linha })), ...p.series.map((linha) => ({ tabela: 'series' as const, linha }))];
try {
  for (let i = 0; i < base.length; i += POR_GRAVACAO) await juntos(base.slice(i, i + POR_GRAVACAO));
  for (const l of emLotes(p.grupos, POR_GRAVACAO)) await juntos(l.map((linha) => ({ tabela: 'lancamentos' as const, linha })));
  await juntos([{ tabela: 'importacoes', linha: { ...registro, criados: novos.length, situacao: 'concluida' } as Importacao }], 'update');
  console.log(`\nGravado: ${novos.length} lançamentos. Para desfazer, abra Importar no app.`);
} catch (e) { console.error(`\nParou com erro: ${(e as Error).message}\nO que já entrou ficou salvo. Rodar de novo continua sem repetir.`); process.exitCode = 1; }
