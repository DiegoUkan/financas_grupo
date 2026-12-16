import { Account, AppwriteException, Client, ExecutionMethod, Functions, Permission, Query, Role, TablesDB, Teams } from 'appwrite';
import { fimDoMes, hoje, inicioDoMes } from '../../dominio/mes.ts';
import { pendenteDesde } from '../../dominio/saldo.ts';
import type { Categoria, Espaco, Gente, Lancamento, Linhas, Operacao, Orcamento, Pessoa, Somas, Tabela } from '../../dominio/tipos.ts';
import { oQueImpede, semOEspaco, TABELAS_DO_ESPACO } from '../../dominio/visao.ts';
import type { MensagemIa } from './ferramentas.ts';
import { CORES_PESSOA, ErroAmigavel, nivelDe, novoId, PAPEIS, POR_GRAVACAO, SessaoExpirada, type ConfigIa, type Convite, type Servidor, type TokenIa } from './servidor.ts';

const databaseId = 'financas';
const PAGINA = 500;

/** Quem participa do espaço (ou da família) lê; quem pode mexer muda e exclui. */
export function permissoesDaLinha(l: { espaco_id: string }): string[] {
  return [Permission.read(Role.team(l.espaco_id)), Permission.update(Role.team(l.espaco_id, 'mexer')), Permission.delete(Role.team(l.espaco_id, 'mexer'))];
}
type Prefs = { tipo?: string; familia?: string; dono?: string };
/** A primeira cor que ninguém da família usa. */
export const corLivre = (usadas: string[], i = 0) => CORES_PESSOA.find((c) => !usadas.includes(c)) ?? CORES_PESSOA[i % CORES_PESSOA.length]!;

function traduzir(e: unknown): Error {
  if (!(e instanceof AppwriteException)) return new ErroAmigavel('Sem conexão com o servidor. Confira a internet e tente de novo.');
  if (e.type === 'user_invalid_credentials') return new ErroAmigavel('E-mail ou senha incorretos.');
  if (e.type === 'user_blocked') return new ErroAmigavel('Este acesso está bloqueado.');
  if (e.code === 429) return new ErroAmigavel('Muitas tentativas seguidas. Espere um minuto e tente de novo.');
  if (e.code === 401) return new SessaoExpirada('Sua sessão terminou ou você não tem acesso a isso.');
  if (e.code === 403) return new ErroAmigavel('O servidor recusou este endereço ou você não tem permissão.');
  if (e.code === 409) return new ErroAmigavel('Isso já existe ou foi alterado por outra pessoa agora há pouco. Confira e tente de novo.');
  if (e.code === 404) return new ErroAmigavel('Isso não existe mais. Outra pessoa pode ter excluído.');
  if (e.code >= 500 || !e.code) return new ErroAmigavel('O servidor não respondeu. Tente de novo em instantes.');
  if (/unknown attribute: "(iof|juros)"/i.test(e.message)) return new ErroAmigavel('O banco ainda não tem os campos de IOF e juros. No computador do servidor, rode npm run banco:aplicar uma vez e salve de novo.');
  return new ErroAmigavel(`Não foi possível salvar (${e.type || e.code}).`);
}
const tentar = async <T>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw e instanceof ErroAmigavel ? e : traduzir(e); } };

type Crua = Record<string, unknown> & { $id: string };
const ler = <T>(r: Crua): T => {
  const l: Record<string, unknown> = { id: r.$id };
  for (const [k, v] of Object.entries(r)) if (!k.startsWith('$')) l[k] = typeof v === 'bigint' ? Number(v) : v;
  return l as T;
};
/**
 * `externa` só existe na tela. IOF e juros vazios não vão: assim o app grava normalmente num banco que ainda não tem
 * essas colunas (npm run banco:aplicar cria). Para tirar um valor que existia, o app grava 0.
 */
const dados = ({ id: _, externa: __, ...resto }: { id: string; externa?: unknown }) => {
  const d: Record<string, unknown> = resto;
  for (const k of ['iof', 'juros']) if (d[k] == null) delete d[k];
  return d;
};

export function criarAppwrite(endpoint: string, projeto: string, jwt?: string): Servidor {
  const cliente = new Client().setEndpoint(endpoint).setProject(projeto);
  if (jwt) cliente.setJWT(jwt);
  const contaLogin = new Account(cliente), times = new Teams(cliente), db = new TablesDB(cliente), funcoes = new Functions(cliente);

  /** Chama a função do servidor. Ela devolve { erro } com texto pronto para mostrar. */
  const chamar = <T>(caminho: string, dados: object): Promise<T> => tentar(async () => {
    let r;
    try { r = await funcoes.createExecution({ functionId: 'financas', xpath: caminho, method: ExecutionMethod.POST, body: JSON.stringify(dados), async: false }); } catch (e) {
      if (e instanceof AppwriteException && e.code === 404) throw new ErroAmigavel('Esta parte ainda não foi instalada no servidor.');
      throw e;
    }
    let j: unknown = null;
    try { j = JSON.parse(r.responseBody); } catch { /* tratado abaixo */ }
    if (r.responseStatusCode === 200 && j) return j as T;
    throw new ErroAmigavel((j as { erro?: string } | null)?.erro ?? 'O servidor não conseguiu concluir. Tente de novo.');
  });

  async function todas<T>(tableId: string, filtros: string[]): Promise<T[]> {
    const tudo: T[] = [];
    let ultimo: string | undefined;
    for (;;) {
      const { rows } = await db.listRows({ databaseId, tableId, total: false, queries: [...filtros, Query.limit(PAGINA), ...(ultimo ? [Query.cursorAfter(ultimo)] : [])] });
      tudo.push(...rows.map((r) => ler<T>(r as unknown as Crua)));
      if (rows.length < PAGINA) return tudo;
      ultimo = rows[rows.length - 1]!.$id;
    }
  }
  /** Só conta: uma linha basta para saber que o espaço não está vazio. */
  async function contar(id: string): Promise<Partial<Record<Tabela, number>>> {
    const r = await Promise.all(TABELAS_DO_ESPACO.map(async (tableId) => [tableId, (await db.listRows({ databaseId, tableId, queries: [Query.equal('espaco_id', id), Query.limit(1)] })).total] as const));
    return Object.fromEntries(r.filter(([, n]) => n > 0));
  }
  async function somaPorConta(espacos: string[], filtros: string[]): Promise<Record<string, number>> {
    if (!espacos.length) return {};
    const { rows } = await db.listRows({
      databaseId, tableId: 'lancamentos', total: false,
      queries: [Query.equal('espaco_id', espacos), ...filtros, Query.sum('valor', 'total'), Query.groupBy(['conta_id']), Query.limit(PAGINA)],
    });
    return Object.fromEntries((rows as unknown as { conta_id: string; total: number | string | null }[]).map((r) => [r.conta_id, Number(r.total ?? 0)]));
  }
  /** A linha da pessoa na família, com a cor dela. Cria na primeira vez. */
  async function garantirPessoa(familia: string, p: Pessoa, cor?: string) {
    const atual = await db.getRow({ databaseId, tableId: 'pessoas', rowId: p.id }).catch((e) => { if (e instanceof AppwriteException && e.code === 404) return null; throw e; });
    if (atual && !cor && atual['familia_id'] === familia) return;
    const usadas = atual ? [] : (await todas<Gente>('pessoas', [Query.equal('familia_id', familia)])).map((g) => g.cor);
    const linha = { familia_id: familia, nome: p.nome.slice(0, 80), cor: cor ?? (atual?.['cor'] as string | undefined) ?? corLivre(usadas) };
    const permissions = [Permission.read(Role.team(familia)), Permission.update(Role.user(p.id)), Permission.delete(Role.user(p.id))];
    await (atual ? db.updateRow({ databaseId, tableId: 'pessoas', rowId: p.id, data: linha, permissions }) : db.createRow({ databaseId, tableId: 'pessoas', rowId: p.id, data: linha, permissions }));
  }
  const vazio = <T>(espacos: string[], f: () => Promise<T[]>) => (espacos.length ? f() : Promise.resolve([] as T[]));

  return {
    demonstracao: false,
    async pessoa() {
      try { const u = await contaLogin.get(), visao = (u.prefs as { visao?: unknown }).visao; return { id: u.$id, nome: u.name || u.email, email: u.email, visao: Array.isArray(visao) ? visao.map(String) : [] }; }
      catch (e) { if (e instanceof AppwriteException && e.code === 401) return null; throw traduzir(e); }
    },
    entrar: (email, password) => tentar(async () => { await contaLogin.createEmailPasswordSession({ email, password }); }),
    sair: () => tentar(async () => { await contaLogin.deleteSession({ sessionId: 'current' }); }),
    mapa: (eu) => tentar(async () => {
      const { teams } = await times.list({ queries: [Query.limit(100)] }), fam = teams.find((t) => (t.prefs as Prefs)?.tipo === 'familia'), lista = teams.filter((t) => t !== fam), familia = fam?.$id ?? null;
      const participa = (teamId: string) => times.listMemberships({ teamId, queries: [Query.limit(100)] }).then((r) => r.memberships.filter((m) => m.confirm));
      const [porEspaco, daFamilia, linhas] = await Promise.all([Promise.all(lista.map((t) => participa(t.$id))), familia ? participa(familia) : [], familia ? todas<Gente>('pessoas', [Query.equal('familia_id', familia)]) : []]);
      const espacos: Espaco[] = lista.map((t, i) => {
        const ms = porEspaco[i]!, p = (t.prefs ?? {}) as Prefs;
        // Quem não é dono do time não vê o id dos outros (privacidade do Appwrite): o dono guardado no espaço vale primeiro.
        return { id: t.$id, nome: t.name, familia: p.familia ?? null, dono: p.dono || ms.find((m) => m.roles.includes('owner'))?.userId || eu, nivel: nivelDe(ms.find((m) => m.userId === eu)?.roles ?? []) };
      });
      // Quem ainda não escolheu cor (ou não está na família) ganha uma que ninguém usa.
      const nomes = new Map<string, string>();
      for (const m of [...daFamilia, ...porEspaco.flat()]) if (m.userId && !nomes.has(m.userId)) nomes.set(m.userId, m.userName || m.userEmail || 'Pessoa');
      const gente: Gente[] = linhas.map((g) => ({ id: g.id, nome: g.nome, cor: g.cor }));
      for (const [id, nome] of nomes) if (!gente.some((g) => g.id === id)) gente.push({ id, nome, cor: corLivre(gente.map((g) => g.cor), gente.length) });
      return { espacos, familia, gente };
    }),
    criarEspaco: (nome, familia, pessoa) => tentar(async () => {
      let f = familia;
      if (!f) {
        f = (await times.create({ teamId: novoId(), name: 'Família', roles: PAPEIS.dono })).$id;
        await times.updatePrefs({ teamId: f, prefs: { tipo: 'familia' } });
      }
      const t = await times.create({ teamId: novoId(), name: nome, roles: PAPEIS.dono });
      await times.updatePrefs({ teamId: t.$id, prefs: { familia: f, dono: pessoa.id } });
      await garantirPessoa(f, pessoa);
      return { id: t.$id, nome: t.name, familia: f, dono: pessoa.id, nivel: 'dono' as const };
    }),
    renomearEspaco: (id, nome) => tentar(async () => { await times.updateName({ teamId: id, name: nome }); }),
    oQueTem: (id) => tentar(() => contar(id)),
    excluirEspaco: (id, familia) => tentar(async () => {
      const falta = oQueImpede(await contar(id));
      if (falta) throw new ErroAmigavel(`O espaço ainda tem ${falta}. Mova ou exclua antes.`);
      const [cats, orcs] = await Promise.all([todas<Categoria>('categorias', [Query.equal('espaco_id', familia)]), todas<Orcamento>('orcamentos', [Query.equal('espaco_id', familia)])]);
      const ops = semOEspaco(id, cats.map((c) => ({ ...c, espacos: c.espacos ?? [] })), orcs.map((o) => ({ ...o, espacos: o.espacos ?? [] })));
      for (let i = 0; i < ops.length; i += POR_GRAVACAO) { const lote = ops.slice(i, i + POR_GRAVACAO); await (lote.length === 1 ? uma(lote[0]!) : juntas(lote)); }
      // Por último: se algo acima falhar, o espaço continua lá e dá para tentar de novo.
      await times.delete({ teamId: id });
    }),
    salvarVisao: (ids) => tentar(async () => { const p = await contaLogin.getPrefs(); await contaLogin.updatePrefs({ prefs: { ...p, visao: ids } }); }),
    salvarCor: (familia, pessoa, cor) => tentar(() => garantirPessoa(familia, pessoa, cor)),
    listar: <T extends keyof Linhas>(tabela: T, e: string[]) => tentar(async () => {
      const linhas = await vazio(e, () => todas<Linhas[T]>(tabela, [Query.equal('espaco_id', e)]));
      // Lista vazia volta do banco como null.
      if (tabela === 'orcamentos') return linhas.map((l) => ({ ...l, categoria_ids: (l as Linhas['orcamentos']).categoria_ids ?? [], espacos: (l as Linhas['orcamentos']).espacos ?? [] }));
      if (tabela === 'categorias') return linhas.map((l) => ({ ...l, espacos: (l as Linhas['categorias']).espacos ?? [], conferir: !!(l as Linhas['categorias']).conferir }));
      return linhas;
    }),
    lancamentos: (e, { de, ate, por = 'caixa_em' }) => vazio(e, () => lista([Query.equal('espaco_id', e), Query.between(por, de, ate), Query.orderDesc(por)])),
    pendentes: (e, ate) => vazio(e, () => lista([Query.equal('espaco_id', e), Query.isNull('efetivado_em'), Query.lessThanEqual('vence_em', ate), Query.orderAsc('vence_em')])),
    buscar: (e, termo) => vazio(e, () => tentar(async () => {
      const { rows } = await db.listRows({ databaseId, tableId: 'lancamentos', total: false, queries: [Query.equal('espaco_id', e), Query.contains('descricao', termo), Query.orderDesc('caixa_em'), Query.limit(100)] });
      return rows.map((r) => completo(ler<Lancamento>(r as unknown as Crua)));
    })),
    ligados: (campo, id) => lista([Query.equal(campo, id)]),
    porIds: (e, ids) => vazio(e, () => lista([Query.equal('espaco_id', e), Query.equal('$id', ids)])),
    somas: (e, mes) => tentar(async (): Promise<Somas> => {
      const de = inicioDoMes(mes), fim = fimDoMes(mes);
      const [antes, ate, pendente, vencido, total] = await Promise.all([
        somaPorConta(e, [Query.lessThan('efetivado_em', de)]),
        somaPorConta(e, [Query.lessThanEqual('efetivado_em', fim)]),
        somaPorConta(e, [Query.isNull('efetivado_em'), Query.between('vence_em', pendenteDesde(mes), fim)]),
        somaPorConta(e, [Query.lessThanEqual('caixa_em', fim)]),
        somaPorConta(e, [Query.lessThanEqual('lancado_em', hoje())]),
      ]);
      return { antes, ate, pendente, vencido, total };
    }),
    contaTemLancamentos: (id) => tentar(async () => (await db.listRows({ databaseId, tableId: 'lancamentos', total: false, queries: [Query.equal('conta_id', id), Query.limit(1)] })).rows.length > 0),
    gravar: (ops) => tentar(async () => {
      if (!ops.length) return;
      if (ops.length > POR_GRAVACAO) throw new ErroAmigavel(`Dá para gravar até ${POR_GRAVACAO} itens de uma vez.`);
      try { await (ops.length === 1 ? uma(ops[0]!) : juntas(ops)); } catch (e) {
        // A resposta pode ter se perdido depois de gravar. Se o que seria criado já está lá, deu certo.
        const criada = ops.find((o) => o.acao === 'criar');
        if (!(e instanceof AppwriteException && e.code === 409 && criada && 'linha' in criada && ops.every((o) => o.acao === 'criar'))) throw e;
        await db.getRow({ databaseId, tableId: criada.tabela, rowId: criada.linha.id });
      }
    }),
    ia: {
      config: (espacoId) => chamar<ConfigIa>('/ia/config', { espacoId }),
      modelos: (espacoId, d) => chamar('/ia/modelos', { espacoId, ...d }),
      salvar: async (espacoId, d) => { await chamar('/ia/salvar', { espacoId, ...d }); },
      desligar: async (espacoId) => { await chamar('/ia/desligar', { espacoId }); },
      conversar: (espacoId, mensagens, ferramentas) => chamar<MensagemIa>('/ia/conversar', { espacoId, mensagens, ferramentas }),
    },
    tokens: {
      listar: async (espacoId) => (await chamar<{ tokens: TokenIa[] }>('/tokens/listar', { espacoId })).tokens,
      criar: (espacoId, nome, nivel) => chamar('/tokens/criar', { espacoId, nome, nivel }),
      cancelar: async (espacoId, id) => { await chamar('/tokens/cancelar', { espacoId, id }); },
    },
    convites: {
      membros: (teamId) => tentar(async () => (await times.listMemberships({ teamId, queries: [Query.limit(100)] })).memberships.filter((m) => m.confirm).map((m) => ({ id: m.userId, membro: m.$id, nome: m.userName || m.userEmail || 'Pessoa do espaço', email: m.userEmail, nivel: nivelDe(m.roles) }))),
      criar: (familia, email, separado) => chamar('/convites/criar', { familia, email, separado }),
      ver: (codigo) => chamar<Convite>('/convites/ver', { codigo }),
      aceitar: (codigo, nome, senha) => chamar('/convites/aceitar', { codigo, nome, senha }),
    },
    divisao: {
      // Entrar num time pelo app pede convite por e-mail; o servidor põe a pessoa direto, depois de conferir que é da família.
      dividir: async (espacoId, pessoaId, nivel) => { await chamar('/espacos/dividir', { espacoId, pessoaId, nivel }); },
      mudar: (teamId, membershipId, nivel) => tentar(async () => { await times.updateMembership({ teamId, membershipId, roles: PAPEIS[nivel] }); }),
      tirar: (teamId, membershipId) => tentar(async () => { await times.deleteMembership({ teamId, membershipId }); }),
    },
  };

  function lista(queries: string[]) { return tentar(async () => (await todas<Lancamento>('lancamentos', queries)).map(completo)); }
  async function uma(o: Operacao) {
    const alvo = { databaseId, tableId: o.tabela };
    if (o.acao === 'excluir') await db.deleteRow({ ...alvo, rowId: o.id });
    else {
      const linha = { ...alvo, rowId: o.linha.id, data: dados(o.linha), permissions: permissoesDaLinha(o.linha) };
      await (o.acao === 'criar' ? db.createRow(linha) : db.updateRow(linha));
    }
  }
  async function juntas(ops: Operacao[]) {
    const { $id: transactionId } = await db.createTransaction();
    try {
      await db.createOperations({
        transactionId,
        operations: ops.map((o) => (o.acao === 'excluir'
          ? { action: 'delete', databaseId, tableId: o.tabela, rowId: o.id }
          : { action: o.acao === 'criar' ? 'create' : 'update', databaseId, tableId: o.tabela, rowId: o.linha.id, data: { ...dados(o.linha), $permissions: permissoesDaLinha(o.linha) } })),
      });
      await db.updateTransaction({ transactionId, commit: true });
    } catch (e) {
      await db.updateTransaction({ transactionId, rollback: true }).catch(() => {});
      throw e;
    }
  }
}
const completo = (l: Lancamento): Lancamento => ({ ...l, etiquetas: l.etiquetas ?? [] });
