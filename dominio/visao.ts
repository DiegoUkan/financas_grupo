// Ver vários espaços somados: o que conta como receita e despesa, o que vem marcado e de quem é cada parte.
import type { Categoria, Espaco, Lancamento, Operacao, Orcamento, Pessoa, Tabela } from './tipos.ts';

/**
 * Marca as transferências cujo outro lado não veio junto (está num espaço fora da visão).
 * Com os dois lados à vista, o dinheiro só mudou de bolso; com um lado só, ele entrou ou saiu de verdade.
 */
export function marcarExternas(ls: Lancamento[]): Lancamento[] {
  const lados = new Map<string, number>();
  for (const l of ls) if (l.grupo_id && l.grupo_tipo === 'transferencia') lados.set(l.grupo_id, (lados.get(l.grupo_id) ?? 0) + 1);
  return ls.map((l) => {
    const externa = !!l.grupo_id && l.grupo_tipo === 'transferencia' && lados.get(l.grupo_id) === 1;
    if (externa === !!l.externa) return l;
    const { externa: _, ...resto } = l;
    return externa ? { ...resto, externa: true } : resto;
  });
}

/**
 * O tipo que conta nas somas. A transferência com categoria vira receita ou despesa quando o outro lado está fora da visão.
 * Sem categoria continua transferência, como no Minhas Finanças.
 */
export function tipoDe(l: Lancamento): Lancamento['tipo'] {
  if (l.tipo === 'transferencia' && l.externa && l.categoria_id) return l.valor >= 0 ? 'receita' : 'despesa';
  return l.tipo;
}

/** Espaços que abrem marcados: o padrão escolhido, ou os da própria pessoa. Nunca fica vazio. */
export function padraoDe(p: Pick<Pessoa, 'id' | 'visao'>, espacos: Espaco[]): string[] {
  // A pessoa guardada no aparelho pela versão anterior não tem visao.
  const existem = (p.visao ?? []).filter((id) => espacos.some((e) => e.id === id));
  if (existem.length) return existem;
  const meus = espacos.filter((e) => e.dono === p.id).map((e) => e.id);
  return meus.length ? meus : espacos.map((e) => e.id);
}

/** Como a visão aparece no botão: um nome, dois nomes juntos, ou quantos são. */
export function nomeDaVisao(vendo: Espaco[], todos: Espaco[], nome: (e: Espaco) => string = (e) => e.nome): string {
  if (vendo.length === todos.length && todos.length > 1) return 'Todos os espaços';
  if (vendo.length <= 2) return vendo.map(nome).join(' + ');
  return `${vendo.length} espaços`;
}

/** Nome do espaço para quem está vendo: os de outra pessoa levam o nome dela, para não confundir dois "Pessoal". */
export function nomeDoEspaco(e: Espaco, eu: string, gente: { id: string; nome: string }[]): string {
  if (e.dono === eu) return e.nome;
  const dela = gente.find((g) => g.id === e.dono)?.nome.split(' ')[0];
  return dela && !e.nome.toLowerCase().includes(dela.toLowerCase()) ? `${e.nome} (${dela})` : e.nome;
}

/** Soma por pessoa: a parte de cada um é de quem é dono do espaço da conta. */
export function porPessoa<T extends { espaco_id: string }>(itens: T[], valor: (x: T) => number, donoDoEspaco: (id: string) => string): Map<string, number> {
  const r = new Map<string, number>();
  for (const x of itens) { const v = valor(x); if (v) { const d = donoDoEspaco(x.espaco_id); r.set(d, (r.get(d) ?? 0) + v); } }
  return r;
}

/** O nome sem acento, maiúscula nem espaço nas pontas: "Alimentação " e "alimentacao" são o mesmo. */
export const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/** Itens de espaços diferentes com o mesmo nome viram um só na visão somada. */
export function juntarPorNome<T extends { nome: string }>(itens: T[]): T[][] {
  const grupos = new Map<string, T[]>();
  for (const x of itens) { const k = plano(x.nome); grupos.set(k, [...(grupos.get(k) ?? []), x]); }
  return [...grupos.values()];
}

/** O que guarda dado do espaço: com qualquer uma dessas linhas, ele não está vazio. */
export const TABELAS_DO_ESPACO: Tabela[] = ['contas', 'lancamentos', 'series', 'faturas', 'orcamentos', 'metas', 'metas_depositos', 'importacoes', 'categorias'];
const NOMES: Partial<Record<Tabela, [string, string]>> = { contas: ['conta ou cartão', 'contas e cartões'], lancamentos: ['lançamento', 'lançamentos'], series: ['fixa ou parcelada', 'fixas e parceladas'], orcamentos: ['orçamento', 'orçamentos'], metas: ['meta', 'metas'], categorias: ['categoria', 'categorias'] };
/** "3 contas e cartões e 120 lançamentos": o que impede excluir. Faturas, depósitos e importações vêm junto das contas e metas. */
export function oQueImpede(tem: Partial<Record<Tabela, number>>): string {
  const partes = Object.entries(tem).filter(([t, n]) => n && NOMES[t as Tabela]).map(([t, n]) => `${n} ${NOMES[t as Tabela]![n === 1 ? 0 : 1]}`);
  const outras = Object.entries(tem).some(([t, n]) => n && !NOMES[t as Tabela]);
  if (!partes.length) return outras ? 'registros antigos' : '';
  return partes.length === 1 ? partes[0]! : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`;
}

/**
 * Ao excluir um espaço vazio, o que é da família e aponta para ele.
 * Categoria: deixa de aparecer nele; se só aparecia nele, vai para as arquivadas.
 * Orçamento conjunto: sai da soma; com um espaço só, vira orçamento desse espaço; sem nenhum, é excluído.
 */
export function semOEspaco(id: string, categorias: Categoria[], orcamentos: Orcamento[]): Operacao[] {
  const ops: Operacao[] = [];
  for (const c of categorias.filter((x) => x.espacos.includes(id))) {
    const resto = c.espacos.filter((x) => x !== id);
    ops.push({ acao: 'atualizar', tabela: 'categorias', linha: resto.length ? { ...c, espacos: resto } : { ...c, espacos: [], arquivada: true } });
  }
  for (const o of orcamentos.filter((x) => x.espacos.includes(id))) {
    const resto = o.espacos.filter((x) => x !== id);
    ops.push(resto.length > 1 ? { acao: 'atualizar', tabela: 'orcamentos', linha: { ...o, espacos: resto } } : resto.length === 1 ? { acao: 'atualizar', tabela: 'orcamentos', linha: { ...o, espaco_id: resto[0]!, espacos: [] } } : { acao: 'excluir', tabela: 'orcamentos', id: o.id });
  }
  return ops;
}
