import { Account, AppwriteException, Client, ExecutionMethod, Functions, Permission, Query, Role, TablesDB, Teams } from 'appwrite';
import { fimDoMes, hoje, inicioDoMes } from '../../dominio/mes.ts';
import { pendenteDesde } from '../../dominio/saldo.ts';
import type { Lancamento, Linhas, Operacao, Somas } from '../../dominio/tipos.ts';
import type { MensagemIa } from './ferramentas.ts';
import { ErroAmigavel, novoId, POR_GRAVACAO, SessaoExpirada, type ConfigIa, type Convite, type Servidor, type TokenIa } from './servidor.ts';

const databaseId = 'financas';
const PAGINA = 500;

/** Quem enxerga a linha também pode editar e excluir. Categoria é sempre do espaço todo. */
export function permissoesDaLinha(l: { espaco_id: string; dono_id?: string; compartilhado?: boolean }): string[] {
  const papel = l.dono_id === undefined || l.compartilhado ? Role.team(l.espaco_id) : Role.user(l.dono_id);
  return [Permission.read(papel), Permission.update(papel), Permission.delete(papel)];
}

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
  return new ErroAmigavel(`Não foi possível salvar (${e.type || e.code}).`);
}
const tentar = async <T>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw e instanceof ErroAmigavel ? e : traduzir(e); } };

type Crua = Record<string, unknown> & { $id: string };
const ler = <T>(r: Crua): T => {
  const l: Record<string, unknown> = { id: r.$id };
  for (const [k, v] of Object.entries(r)) if (!k.startsWith('$')) l[k] = typeof v === 'bigint' ? Number(v) : v;
  return l as T;
};
const dados = ({ id: _, ...resto }: { id: string }) => resto;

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
  async function somaPorConta(espacoId: string, filtros: string[]): Promise<Record<string, number>> {
    const { rows } = await db.listRows({
      databaseId, tableId: 'lancamentos', total: false,
      queries: [Query.equal('espaco_id', espacoId), ...filtros, Query.sum('valor', 'total'), Query.groupBy(['conta_id']), Query.limit(PAGINA)],
    });
    return Object.fromEntries((rows as unknown as { conta_id: string; total: number | string | null }[]).map((r) => [r.conta_id, Number(r.total ?? 0)]));
  }

  return {
    demonstracao: false,
    async pessoa() {
      try { const u = await contaLogin.get(); return { id: u.$id, nome: u.name || u.email, email: u.email }; }
      catch (e) { if (e instanceof AppwriteException && e.code === 401) return null; throw traduzir(e); }
    },
    entrar: (email, password) => tentar(async () => { await contaLogin.createEmailPasswordSession({ email, password }); }),
    sair: () => tentar(async () => { await contaLogin.deleteSession({ sessionId: 'current' }); }),
    espacos: () => tentar(async () => (await times.list({ queries: [Query.limit(100)] })).teams.map((t) => ({ id: t.$id, nome: t.name }))),
    criarEspaco: (nome) => tentar(async () => {
      const t = await times.create({ teamId: novoId(), name: nome, roles: ['owner'] });
      return { id: t.$id, nome: t.name };
    }),
    listar: <T extends keyof Linhas>(tabela: T, e: string) => tentar(async () => {
      const linhas = await todas<Linhas[T]>(tabela, [Query.equal('espaco_id', e)]);
      // Lista vazia volta do banco como null.
      return tabela === 'orcamentos' ? linhas.map((l) => ({ ...l, categoria_ids: (l as Linhas['orcamentos']).categoria_ids ?? [] })) : linhas;
    }),
    lancamentos: (e, { de, ate, por = 'caixa_em' }) => lista([Query.equal('espaco_id', e), Query.between(por, de, ate), Query.orderDesc(por)]),
    pendentes: (e, ate) => lista([Query.equal('espaco_id', e), Query.isNull('efetivado_em'), Query.lessThanEqual('vence_em', ate), Query.orderAsc('vence_em')]),
    buscar: (e, termo) => tentar(async () => {
      const { rows } = await db.listRows({ databaseId, tableId: 'lancamentos', total: false, queries: [Query.equal('espaco_id', e), Query.contains('descricao', termo), Query.orderDesc('caixa_em'), Query.limit(100)] });
      return rows.map((r) => completo(ler<Lancamento>(r as unknown as Crua)));
    }),
    ligados: (campo, id) => lista([Query.equal(campo, id)]),
    porIds: (e, ids) => lista([Query.equal('espaco_id', e), Query.equal('$id', ids)]),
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
      membros: (teamId) => tentar(async () => (await times.listMemberships({ teamId, queries: [Query.limit(100)] })).memberships.filter((m) => m.confirm).map((m) => ({ id: m.userId, nome: m.userName || m.userEmail || 'Pessoa do espaço', email: m.userEmail, dono: m.roles.includes('owner') }))),
      criar: (espacoId, email, separado) => chamar('/convites/criar', { espacoId, email, separado }),
      ver: (codigo) => chamar<Convite>('/convites/ver', { codigo }),
      aceitar: (codigo, nome, senha) => chamar('/convites/aceitar', { codigo, nome, senha }),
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
