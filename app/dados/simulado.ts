// Servidor de demonstração: tudo fica no navegador. Só existe em `npm run demo`, nunca no app publicado.
import { somar } from '../../dominio/saldo.ts';
import type { Espaco, Lancamento, Linhas, Pessoa, Tabela } from '../../dominio/tipos.ts';
import { hoje } from '../../dominio/mes.ts';
import { iaSimulada } from './ia-simulada.ts';
import { ErroAmigavel, novoId, type ConfigIa, type Servidor, type TokenIa } from './servidor.ts';

type Banco = { sessao: Pessoa | null; espacos: Espaco[]; ia?: Omit<ConfigIa, 'podeMudar'>; tokens?: TokenIa[] } & { [T in Tabela]: Linhas[T][] };
const CHAVE = 'financas-demo-2';
const VAZIO: Banco = { sessao: null, espacos: [], contas: [], categorias: [], lancamentos: [], series: [], faturas: [], orcamentos: [], metas: [], metas_depositos: [], importacoes: [] };
const simples = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function criarSimulado(guarda: Pick<Storage, 'getItem' | 'setItem'> = localStorage, inicio: Partial<Banco> = {}): Servidor {
  const ler = (): Banco => JSON.parse(guarda.getItem(CHAVE) ?? 'null') ?? structuredClone({ ...VAZIO, ...inicio });
  const mudar = (f: (b: Banco) => void) => { const b = ler(); f(b); guarda.setItem(CHAVE, JSON.stringify(b)); };
  const visivel = (x: object & { dono_id?: string; compartilhado?: boolean }) => x.compartilhado !== false || x.dono_id === ler().sessao?.id;
  const lancamentos = (f: (l: Lancamento) => boolean) => ler().lancamentos.filter((l) => visivel(l) && f(l));
  return {
    demonstracao: true,
    pessoa: async () => ler().sessao,
    entrar: async (email) => {
      if (email.startsWith('erro')) throw new ErroAmigavel('E-mail ou senha incorretos.');
      mudar((b) => { b.sessao = inicio.sessao ?? { id: 'demo', nome: 'Pessoa Teste', email }; });
    },
    sair: async () => mudar((b) => { b.sessao = null; }),
    espacos: async () => ler().espacos,
    criarEspaco: async (n) => { const e = { id: novoId(), nome: n }; mudar((b) => { b.espacos.push(e); }); return e; },
    listar: async (t, e) => (ler()[t] as Linhas[typeof t][]).filter((x) => x.espaco_id === e && visivel(x as object)),
    lancamentos: async (e, { de, ate, por = 'caixa_em' }) => lancamentos((l) => l.espaco_id === e && l[por] >= de && l[por] <= ate).sort((a, b) => b[por].localeCompare(a[por])),
    pendentes: async (e, ate) => lancamentos((l) => l.espaco_id === e && !l.efetivado_em && l.vence_em <= ate).sort((a, b) => a.vence_em.localeCompare(b.vence_em)),
    buscar: async (e, termo) => lancamentos((l) => l.espaco_id === e && simples(l.descricao).includes(simples(termo))).sort((a, b) => b.caixa_em.localeCompare(a.caixa_em)).slice(0, 100),
    porIds: async (e, ids) => lancamentos((l) => l.espaco_id === e && ids.includes(l.id)),
    ligados: async (campo, id) => lancamentos((l) => l[campo] === id),
    somas: async (e, mes) => somar(lancamentos((l) => l.espaco_id === e), mes),
    contaTemLancamentos: async (id) => ler().lancamentos.some((l) => l.conta_id === id),
    gravar: async (ops) => mudar((b) => {
      for (const o of ops) {
        const lista = b[o.tabela] as { id: string }[], id = o.acao === 'excluir' ? o.id : o.linha.id, i = lista.findIndex((x) => x.id === id);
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
      membros: async () => { const p = ler().sessao!; return [{ ...p, dono: true }, { id: 'par', nome: 'Bruno Souza', email: 'bruno@exemplo.test', dono: false }]; },
      criar: async () => ({ codigo: 'convite-de-demonstracao', expira_em: new Date(Date.now() + 7 * 86_400_000).toISOString() }),
      ver: async () => ({ email: 'bruno@exemplo.test', espaco: 'Família', temConta: false }),
      aceitar: async () => ({ email: 'bruno@exemplo.test' }),
    },
  };
}
