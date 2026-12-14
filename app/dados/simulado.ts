// Servidor de demonstração: tudo fica no navegador. Só existe em `npm run demo`, nunca no app publicado.
import { somar } from '../../dominio/saldo.ts';
import type { Espaco, Lancamento, Linhas, Mapa, Pessoa, Tabela } from '../../dominio/tipos.ts';
import { oQueImpede, semOEspaco, TABELAS_DO_ESPACO } from '../../dominio/visao.ts';
import { hoje } from '../../dominio/mes.ts';
import { iaSimulada } from './ia-simulada.ts';
import { CORES_PESSOA, ErroAmigavel, novoId, type ConfigIa, type Membro, type Servidor, type TokenIa } from './servidor.ts';

type Banco = { sessao: Pessoa | null; mapa: Mapa; membros?: Record<string, Membro[]>; ia?: Omit<ConfigIa, 'podeMudar'>; tokens?: TokenIa[] } & { [T in Tabela]: Linhas[T][] };
const CHAVE = 'financas-demo-3';
const VAZIO: Banco = { sessao: null, mapa: { espacos: [], familia: null, gente: [] }, contas: [], categorias: [], lancamentos: [], series: [], faturas: [], orcamentos: [], metas: [], metas_depositos: [], importacoes: [] };
const simples = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function criarSimulado(guarda: Pick<Storage, 'getItem' | 'setItem'> = localStorage, inicio: Partial<Banco> = {}): Servidor {
  const ler = (): Banco => JSON.parse(guarda.getItem(CHAVE) ?? 'null') ?? structuredClone({ ...VAZIO, ...inicio });
  const mudar = (f: (b: Banco) => void) => { const b = ler(); f(b); guarda.setItem(CHAVE, JSON.stringify(b)); };
  const lancamentos = (e: string[], f: (l: Lancamento) => boolean) => ler().lancamentos.filter((l) => e.includes(l.espaco_id) && f(l));
  const contar = (b: Banco, id: string) => Object.fromEntries(TABELAS_DO_ESPACO.map((t) => [t, (b[t] as { espaco_id: string }[]).filter((x) => x.espaco_id === id).length] as const).filter(([, n]) => n > 0)) as Partial<Record<Tabela, number>>;
  const membros = (b: Banco, id: string): Membro[] => b.membros?.[id] ?? (b.sessao ? [{ id: b.sessao.id, membro: `m-${id}`, nome: b.sessao.nome, email: b.sessao.email, nivel: 'dono' }] : []);
  return {
    demonstracao: true,
    pessoa: async () => { const p = ler().sessao; return p ? { ...p, visao: p.visao ?? [] } : null; },
    entrar: async (email) => {
      if (email.startsWith('erro')) throw new ErroAmigavel('E-mail ou senha incorretos.');
      mudar((b) => { b.sessao = inicio.sessao ?? { id: 'demo', nome: 'Pessoa Teste', email, visao: [] }; });
    },
    sair: async () => mudar((b) => { b.sessao = null; }),
    mapa: async () => ler().mapa,
    criarEspaco: async (nome, familia, p) => {
      const e: Espaco = { id: novoId(), nome, familia: familia ?? 'familia-demo', dono: p.id, nivel: 'dono' };
      mudar((b) => {
        b.mapa.familia ??= e.familia;
        b.mapa.espacos.push(e);
        if (!b.mapa.gente.some((g) => g.id === p.id)) b.mapa.gente.push({ id: p.id, nome: p.nome, cor: CORES_PESSOA[b.mapa.gente.length % CORES_PESSOA.length]! });
      });
      return e;
    },
    renomearEspaco: async (id, nome) => mudar((b) => { const e = b.mapa.espacos.find((x) => x.id === id); if (e) e.nome = nome; }),
    oQueTem: async (id) => contar(ler(), id),
    excluirEspaco: async (id, familia) => mudar((b) => {
      if (b.mapa.espacos.find((e) => e.id === id)?.nivel !== 'dono') throw new ErroAmigavel('Só quem criou o espaço pode excluir.');
      const falta = oQueImpede(contar(b, id));
      if (falta) throw new ErroAmigavel(`O espaço ainda tem ${falta}. Mova ou exclua antes.`);
      for (const o of semOEspaco(id, b.categorias.filter((c) => c.espaco_id === familia), b.orcamentos.filter((x) => x.espaco_id === familia))) {
        const lista = b[o.tabela] as { id: string }[], i = lista.findIndex((x) => x.id === (o.acao === 'excluir' ? o.id : o.linha.id));
        if (o.acao === 'excluir') lista.splice(i, 1); else lista[i] = o.linha;
      }
      b.mapa.espacos = b.mapa.espacos.filter((e) => e.id !== id);
      if (b.membros) delete b.membros[id];
    }),
    salvarVisao: async (ids) => mudar((b) => { if (b.sessao) b.sessao.visao = ids; }),
    salvarCor: async (_, p, cor) => mudar((b) => { const g = b.mapa.gente.find((x) => x.id === p.id); if (g) g.cor = cor; }),
    listar: async (t, e) => (ler()[t] as Linhas[typeof t][]).filter((x) => e.includes(x.espaco_id)),
    lancamentos: async (e, { de, ate, por = 'caixa_em' }) => lancamentos(e, (l) => l[por] >= de && l[por] <= ate).sort((a, b) => b[por].localeCompare(a[por])),
    pendentes: async (e, ate) => lancamentos(e, (l) => !l.efetivado_em && l.vence_em <= ate).sort((a, b) => a.vence_em.localeCompare(b.vence_em)),
    buscar: async (e, termo) => lancamentos(e, (l) => simples(l.descricao).includes(simples(termo))).sort((a, b) => b.caixa_em.localeCompare(a.caixa_em)).slice(0, 100),
    porIds: async (e, ids) => lancamentos(e, (l) => ids.includes(l.id)),
    ligados: async (campo, id) => { const b = ler(), vejo = new Set(b.mapa.espacos.map((e) => e.id)); return b.lancamentos.filter((l) => vejo.has(l.espaco_id) && l[campo] === id); },
    somas: async (e, mes) => somar(lancamentos(e, () => true), mes),
    contaTemLancamentos: async (id) => ler().lancamentos.some((l) => l.conta_id === id),
    gravar: async (ops) => mudar((b) => {
      const pode = (espaco: string) => espaco === b.mapa.familia || b.mapa.espacos.some((e) => e.id === espaco && e.nivel !== 'ver');
      for (const o of ops) {
        const lista = b[o.tabela] as { id: string; espaco_id: string }[], id = o.acao === 'excluir' ? o.id : o.linha.id, i = lista.findIndex((x) => x.id === id);
        if (!pode(o.acao === 'excluir' ? (lista[i]?.espaco_id ?? '') : o.linha.espaco_id)) throw new ErroAmigavel('O servidor recusou este endereço ou você não tem permissão.');
        if (o.acao === 'criar') { if (i < 0) lista.push(o.linha); continue; }
        if (i < 0) throw new ErroAmigavel('Isso não existe mais. Outra pessoa pode ter excluído.');
        if (o.acao === 'excluir') lista.splice(i, 1); else lista[i] = o.linha;
      }
    }),
    ia: {
      config: async () => ({ ...(ler().ia ?? { url: 'https://exemplo.test/v1', modelo: 'modelo-de-demonstracao', liberdade: 'padrao' as const, temChave: true }), podeMudar: true }),
      modelos: async (_, { url }) => { if (!/^https?:/.test(url)) throw new ErroAmigavel('O endereço da IA não é válido.'); return { url, modelos: ['modelo-de-demonstracao', 'modelo-grande', 'modelo-rapido'] }; },
      salvar: async (_, { chave, ...d }) => mudar((b) => { b.ia = { ...d, temChave: !!chave || !!b.ia?.temChave }; }),
      desligar: async () => mudar((b) => { b.ia = { url: '', modelo: null, liberdade: 'padrao', temChave: false }; }),
      conversar: async (_, mensagens) => { await new Promise((r) => setTimeout(r, 450)); return iaSimulada(mensagens, hoje()); },
    },
    tokens: {
      listar: async () => ler().tokens ?? [],
      criar: async (_, nome, nivel) => { const token = `fin_demonstracao${novoId()}`; mudar((b) => { b.tokens = [...(b.tokens ?? []), { id: novoId(), nome, nivel, final: token.slice(-4), criado_em: new Date().toISOString(), usado_em: null }]; }); return { token }; },
      cancelar: async (_, id) => mudar((b) => { b.tokens = (b.tokens ?? []).filter((t) => t.id !== id); }),
    },
    convites: {
      membros: async (id) => membros(ler(), id),
      criar: async () => ({ codigo: 'convite-de-demonstracao', expira_em: new Date(Date.now() + 7 * 86_400_000).toISOString() }),
      ver: async () => ({ email: 'carla@exemplo.test', espaco: 'Família', familia: true, temConta: false }),
      aceitar: async () => ({ email: 'carla@exemplo.test' }),
    },
    divisao: {
      dividir: async (espacoId, pessoaId, nivel) => mudar((b) => {
        const g = b.mapa.gente.find((x) => x.id === pessoaId), ms = membros(b, espacoId).filter((m) => m.id !== pessoaId);
        b.membros = { ...b.membros, [espacoId]: [...ms, { id: pessoaId, membro: novoId(), nome: g?.nome ?? 'Pessoa', email: `${pessoaId}@exemplo.test`, nivel }] };
      }),
      mudar: async (espacoId, membro, nivel) => mudar((b) => { b.membros = { ...b.membros, [espacoId]: membros(b, espacoId).map((m) => (m.membro === membro ? { ...m, nivel } : m)) }; }),
      tirar: async (espacoId, membro) => mudar((b) => { b.membros = { ...b.membros, [espacoId]: membros(b, espacoId).filter((m) => m.membro !== membro) }; }),
    },
  };
}
