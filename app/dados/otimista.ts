// Aplica na tela, na hora, o que acabou de ser gravado. O servidor confirma logo depois.
import { somar } from '../../dominio/saldo.ts';
import type { Lancamento, Operacao, Somas } from '../../dominio/tipos.ts';

/**
 * Chaves: ['e', espaços, tabela] | ['l', espaços, 'periodo', de, ate, por] | ['l', espaços, 'pendentes', ate]
 *         ['l', espaços, 'somas', mes] | ['l', espaços, 'busca', termo]
 * `espaços` são os ids separados por vírgula: a lista é dos espaços marcados (ou de todos, nas tabelas pequenas).
 */
export type Chave = readonly unknown[];
type ComId = { id: string };
const idDe = (o: Operacao) => (o.acao === 'excluir' ? o.id : o.linha.id);

export function aplicar(chave: Chave, dados: unknown, ops: Operacao[], antigos: Map<string, Lancamento>): unknown {
  const [raiz, espacos, tipo, a, b, por] = chave as string[], meus = new Set(String(espacos).split(','));
  const minhas = ops.filter((o) => (raiz === 'e' ? o.tabela === tipo : o.tabela === 'lancamentos') && (o.acao === 'excluir' || meus.has(o.linha.espaco_id)));
  if (!dados || !minhas.length) return dados;

  if (raiz === 'l' && tipo === 'somas') {
    const s = structuredClone(dados) as Somas;
    const mexer = (l: Lancamento | undefined, sinal: 1 | -1) => {
      if (!l) return;
      const d = somar([l], a!);
      for (const k of Object.keys(d) as (keyof Somas)[]) for (const [conta, v] of Object.entries(d[k])) s[k][conta] = (s[k][conta] ?? 0) + sinal * v;
    };
    for (const o of minhas) {
      if (o.acao !== 'criar') mexer(antigos.get(idDe(o)), -1);
      if (o.acao !== 'excluir') mexer(o.linha as Lancamento, 1);
    }
    return s;
  }

  const cabe = (l: ComId): boolean => {
    if (raiz === 'e') return true;
    const x = l as Lancamento;
    if (tipo === 'pendentes') return !x.efetivado_em && x.vence_em <= a!;
    if (tipo === 'busca') return (dados as ComId[]).some((y) => y.id === x.id);
    const dia = x[(por ?? 'caixa_em') as 'caixa_em'];
    return dia >= a! && dia <= b!;
  };
  const mexidas = new Set(minhas.map(idDe));
  const novas = minhas.flatMap((o) => (o.acao === 'excluir' || !cabe(o.linha) ? [] : [o.linha as ComId]));
  const trocadas = (dados as ComId[]).flatMap((x) => (mexidas.has(x.id) ? novas.filter((n) => n.id === x.id) : [x]));
  const lista = [...trocadas, ...novas.filter((n) => !trocadas.some((t) => t.id === n.id))];
  if (raiz !== 'l' || tipo === 'busca') return lista;
  const campo = tipo === 'pendentes' ? 'vence_em' : ((por ?? 'caixa_em') as 'caixa_em'), sentido = tipo === 'pendentes' ? 1 : -1;
  return (lista as Lancamento[]).sort((x, y) => sentido * x[campo].localeCompare(y[campo]));
}

/** O que gravar para voltar atrás. Vazio quando não dá para saber como era antes. */
export function inverso(ops: Operacao[], antes: (tabela: Operacao['tabela'], id: string) => unknown): Operacao[] | null {
  const volta: Operacao[] = [];
  for (const o of ops) {
    if (o.acao === 'criar') { volta.unshift({ acao: 'excluir', tabela: o.tabela, id: o.linha.id } as Operacao); continue; }
    const linha = antes(o.tabela, idDe(o));
    if (!linha) return null;
    volta.unshift({ acao: o.acao === 'excluir' ? 'criar' : 'atualizar', tabela: o.tabela, linha } as Operacao);
  }
  return volta;
}
