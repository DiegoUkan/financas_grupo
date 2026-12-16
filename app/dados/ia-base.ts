// Peças comuns das ferramentas da IA: tipos, busca pelo nome e permissão. Quem executa é sempre o app, com a permissão da pessoa.
import { reais, dataIso, type Contexto } from '../../dominio/lancamento.ts';
import { diaCurto } from '../../dominio/mes.ts';
import { nomeDoEspaco, plano } from '../../dominio/visao.ts';
import type { Categoria, Conta, Deposito, Espaco, Fatura, Gente, Lancamento, Meta, Operacao, Orcamento, Serie } from '../../dominio/tipos.ts';
import type { Servidor } from './servidor.ts';

export type ChamadaIa = { id: string; type: 'function'; function: { name: string; arguments: string } };
export type MensagemIa = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: ChamadaIa[]; tool_call_id?: string };

/**
 * A IA age em nome da pessoa, em todos os espaços que ela enxerga. `vendo`: os marcados na tela (no MCP, a visão padrão),
 * que valem quando o pedido não diz outros. Gravar, só onde a pessoa pode mexer.
 */
export type Acesso = {
  s: Servidor; nome: string; todos: Espaco[]; vendo: Espaco[]; familia: string; gente: Gente[];
  /** Contas, cartões e o resto de todos os espaços que a pessoa enxerga. */
  contas: Conta[]; categorias: Categoria[]; faturas: Fatura[]; orcamentos: Orcamento[]; metas: Meta[]; depositos: Deposito[]; ctx: Contexto;
  /** Contas fixas e parcelamentos. Vêm do servidor na primeira ferramenta que precisa. */ series?: Serie[];
  /** A tela aberta no app agora, para a IA entender do que a pessoa fala. */ tela?: string;
  /** Apelidos dados aos lançamentos mostrados nesta conversa. */
  refs: Map<string, Lancamento>; mes: string; hoje?: string;
  /** Sem conversa guardada (MCP), a referência vem do próprio lançamento. */
  refDe?: (l: Lancamento) => string;
};
/** `valor` em centavos; sem valor, a linha mostra só o texto (uma categoria, por exemplo). */
export type LinhaPlano = { titulo: string; detalhe: string; valor?: number; antes?: string };
/** `confirmar` espera a pessoa; `direto` grava na hora e oferece Desfazer. `pergunta`: o título do cartão de confirmação. */
export type Plano = { modo: 'direto' | 'confirmar'; verbo: string; aviso: string; linhas: LinhaPlano[]; ops: Operacao[]; pergunta?: string };
export type Resultado = { texto: string; plano?: Plano; link?: { nome: string; para: string } };
export type Args = Record<string, unknown>;

export const texto = (description: string) => ({ type: 'string', description }), lista = (description: string) => ({ type: 'array', items: { type: 'string' }, description });
export const escolha = (valores: readonly string[], description = '') => ({ type: 'string', enum: [...valores], ...(description ? { description } : {}) });
export const numero = (description = '') => ({ type: 'number', ...(description ? { description } : {}) }), sim = (description = '') => ({ type: 'boolean', ...(description ? { description } : {}) });
export const funcao = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []) => ({ type: 'function' as const, function: { name, description, parameters: { type: 'object', properties, required } } });
export const ESPACOS = lista('Nomes dos espaços a somar. Sem isso, os marcados na tela');

export class Falha extends Error {}
export const nomeEspaco = (a: Acesso, id: string) => { const e = a.todos.find((x) => x.id === id); return e ? nomeDoEspaco(e, a.ctx.pessoaId, a.gente) : 'família'; };
export const pode = (a: Acesso, id: string) => id === a.familia || a.todos.some((e) => e.id === id && e.nivel !== 'ver');
/** Nome que a IA vê. Cartão e conta do mesmo banco, ou de espaços diferentes, não podem se confundir. */
export const rotulo = (a: Acesso, c: Conta) => { const extra = [c.tipo === 'cartao' && 'cartão', a.todos.length > 1 && nomeEspaco(a, c.espaco_id)].filter(Boolean); return extra.length ? `${c.nome} (${extra.join(', ')})` : c.nome; };
export const nomes = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v.trim() ? [v] : []);
/** Os espaços pedidos pelo nome; sem pedir, os marcados na tela. */
export const espacosDe = (a: Acesso, v: unknown): string[] => { const ns = nomes(v); return ns.length ? ns.map((n) => achar(a.todos, (e) => nomeEspaco(a, e.id), n, 'O espaço').id) : a.vendo.map((e) => e.id); };
export const doEspaco = (ids: string[]) => (c: { espaco_id: string }) => ids.includes(c.espaco_id);

/** Acha pelo nome: exato, depois começo, depois parte. Mais de um ou nenhum vira uma explicação para a IA perguntar. */
export function achar<T>(itens: T[], nome: (x: T) => string, pedido: unknown, oque: string): T {
  const p = plano(String(pedido ?? '')), exatos = itens.filter((x) => plano(nome(x)) === p), perto = exatos.length ? exatos : itens.filter((x) => plano(nome(x)).startsWith(p)), algum = perto.length ? perto : itens.filter((x) => plano(nome(x)).includes(p) || p.includes(plano(nome(x))));
  if (p && algum.length === 1) return algum[0]!;
  throw new Falha(algum.length > 1 && p ? `"${String(pedido)}" pode ser: ${algum.map(nome).join('; ')}. Pergunte qual.` : `${oque} "${String(pedido)}" não existe. Opções: ${itens.map(nome).join('; ') || 'nenhuma'}.`);
}
/**
 * `mexer`: só as contas de espaços em que a pessoa pode gravar. `arquivadas`: inclui as arquivadas.
 * Primeiro pelo nome curto ("Nubank", "Nubank (cartão)"); se o mesmo nome existir em dois espaços, pelo nome com o espaço.
 * Um nome exato vale antes de qualquer aproximação: "Nubank (cartão, Casa)" é o cartão, não a conta Nubank.
 */
export function conta(a: Acesso, nome: unknown, mexer = false, arquivadas = false) {
  const cs = a.contas.filter((c) => (arquivadas || !c.arquivada) && (!mexer || pode(a, c.espaco_id))), curto = (c: Conta) => (c.tipo === 'cartao' ? `${c.nome} (cartão)` : c.nome);
  const p = plano(String(nome ?? '')), exata = cs.filter((c) => plano(curto(c)) === p || plano(rotulo(a, c)) === p);
  if (p && exata.length === 1) return exata[0]!;
  try { return achar(cs, curto, nome, 'A conta'); } catch { return achar(cs, (c) => rotulo(a, c), nome, 'A conta'); }
}
/** "Mãe › Filha", para subcategorias com o mesmo nome em mães diferentes. */
export const nomeCategoria = (a: Acesso, id: string | null) => { const c = a.categorias.find((x) => x.id === id), mae = c?.pai_id ? a.categorias.find((x) => x.id === c.pai_id) : undefined; return c ? (mae ? `${mae.nome} › ${c.nome}` : c.nome) : 'Sem categoria'; };
/** Pelo nome curto ou por "Mãe › Filha" (também aceita "Mãe > Filha" ou "Mãe: Filha"). */
export function categoria(a: Acesso, nome: unknown, tipo?: 'despesa' | 'receita', arquivadas = false): Categoria {
  const cs = a.categorias.filter((c) => (arquivadas || !c.arquivada) && (!tipo || c.tipo === tipo)), pedido = String(nome ?? '').replace(/\s*(?:›|>|:|\/)\s*/g, ' › ');
  if (pedido.includes(' › ')) return achar(cs, (c) => nomeCategoria(a, c.id), pedido, 'A categoria');
  // Nome repetido em mães diferentes ("Carro › Combustível" e "Transporte › Combustível"): a dúvida vai com o nome completo, para a IA escolher.
  try { return achar(cs, (c) => c.nome, pedido, 'A categoria'); } catch (e) { try { return achar(cs, (c) => nomeCategoria(a, c.id), pedido, 'A categoria'); } catch (e2) { throw (e2 as Error).message.includes('pode ser') ? e2 : e; } }
}
export const nomeConta = (a: Acesso, id: string | null) => { const c = a.contas.find((x) => x.id === id); return c ? rotulo(a, c) : 'Conta de outro espaço'; };
export const ehCartao = (a: Acesso, id: string) => a.contas.find((x) => x.id === id)?.tipo === 'cartao';

export const centavosDe = (v: unknown, zero = false) => { const n = Math.round(Number(v) * 100); if (!Number.isFinite(n) || (zero ? n < 0 : n <= 0) || n > 1e12) throw new Falha(`O valor precisa ser um número ${zero ? 'positivo' : 'maior que zero'}.`); return n; };
/** Aceita valor negativo (saldo de conta). */
export const centavosComSinal = (v: unknown) => { const n = Math.round(Number(v) * 100); if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new Falha('O valor precisa ser um número.'); return n; };
export const dia = (v: unknown, padrao: string) => { if (v === undefined || v === null || v === '') return padrao; const t = String(v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t); try { return dataIso(m ? `${m[3]}/${m[2]}/${m[1]}` : t); } catch { throw new Falha(`Data inválida: ${t}. Use AAAA-MM-DD.`); } };
export const mesDe = (v: unknown, padrao: string) => { const m = String(v ?? padrao).slice(0, 7); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new Falha('Mês inválido. Use AAAA-MM.'); return m; };
export const textoDe = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

/** Onde criar orçamento e meta: o espaço pedido, "conjunto" para a família, ou o primeiro marcado em que a pessoa pode mexer. */
export function espacoParaCriar(a: Acesso, pedido: unknown, conjunto = true): string {
  if (conjunto && pedido && /^conjunt|^fam[ií]lia/i.test(String(pedido).trim())) return a.familia;
  const e = pedido ? achar(a.todos, (x) => nomeEspaco(a, x.id), pedido, 'O espaço') : a.vendo.find((x) => x.dono === a.ctx.pessoaId && x.nivel !== 'ver') ?? a.vendo.find((x) => x.nivel !== 'ver');
  if (!e || !pode(a, e.id)) throw new Falha(e ? `O espaço ${nomeEspaco(a, e.id)} a pessoa só pode ver.` : 'Nenhum espaço marcado em que a pessoa pode mexer.');
  return e.id;
}

/** O texto só vai para a IA depois de gravar ou de a pessoa recusar. */
export const propor = (p: Plano): Resultado => ({ texto: `Feito: ${p.aviso}. ${p.linhas.slice(0, 10).map((l) => `${l.titulo}${l.valor === undefined ? '' : ` ${reais(l.valor)}`} (${l.detalhe})`).join('; ')}. O app já mostrou os detalhes; responda em uma frase curta.`, plano: p });
/** Liberdade total grava sem perguntar; sem ela, mudar e apagar sempre esperam a pessoa. */
export const modo = (total: boolean, perguntar = true): Plano['modo'] => (perguntar && !total ? 'confirmar' : 'direto');

/** Depois de gravar, as próximas ferramentas da mesma conversa já enxergam o que mudou. */
export function atualizarAcesso(a: Acesso, ops: Operacao[]) {
  const chave = { contas: 'contas', categorias: 'categorias', faturas: 'faturas', orcamentos: 'orcamentos', metas: 'metas', metas_depositos: 'depositos', series: 'series' } as const;
  for (const o of ops) {
    if (o.tabela === 'lancamentos') {
      for (const [r, l] of a.refs) if (o.acao === 'excluir' ? l.id === o.id : l.id === o.linha.id) { if (o.acao === 'excluir') a.refs.delete(r); else a.refs.set(r, o.linha); }
      continue;
    }
    const k = chave[o.tabela as keyof typeof chave];
    if (!k || (k === 'series' && !a.series)) continue;
    const atual = (a[k] ?? []) as { id: string }[], id = o.acao === 'excluir' ? o.id : o.linha.id, sem = atual.filter((x) => x.id !== id);
    (a as Record<string, unknown>)[k] = o.acao === 'excluir' ? sem : o.acao === 'criar' && !atual.some((x) => x.id === id) ? [...atual, o.linha] : atual.map((x) => (x.id === id ? o.linha : x));
  }
  a.ctx = { ...a.ctx, faturas: a.faturas };
}
/** O apelido (#1, #2…) que a IA usa para falar de um lançamento. Ela nunca vê nem inventa o código real. */
export function referencia(a: Acesso, l: Lancamento): string {
  for (const [r, x] of a.refs) if (x.id === l.id) { a.refs.set(r, l); return r; }
  const r = a.refDe?.(l) ?? `#${a.refs.size + 1}`;
  a.refs.set(r, l);
  return r;
}
export const situacao = (a: Acesso, l: Lancamento) => (ehCartao(a, l.conta_id) ? `fatura de ${l.mes_caixa}` : l.efetivado_em ? (l.valor > 0 ? 'recebido' : 'pago') : 'pendente');
export const linhaDoPlano = (a: Acesso, l: Lancamento, extra = ''): LinhaPlano => ({ titulo: l.descricao + extra, detalhe: [l.tipo === 'despesa' || l.tipo === 'receita' ? nomeCategoria(a, l.categoria_id) : null, nomeConta(a, l.conta_id), diaCurto(ehCartao(a, l.conta_id) ? l.lancado_em : l.vence_em)].filter(Boolean).join(', '), valor: l.valor });
/** Os lançamentos pelas referências já mostradas. Num espaço de só ver, recusa. */
export function alvos(a: Acesso, refs: unknown): Lancamento[] {
  const r = nomes(refs).map((x) => (x.startsWith('#') ? x : `#${x}`)), ls = r.map((x) => a.refs.get(x)), falta = r.filter((_, i) => !ls[i]);
  if (!r.length || falta.length) throw new Falha(`Referência desconhecida: ${falta.join(', ') || 'nenhuma informada'}. Consulte os lançamentos primeiro.`);
  const travado = (ls as Lancamento[]).find((l) => !pode(a, l.espaco_id));
  if (travado) throw new Falha(`${travado.descricao} está no espaço ${nomeEspaco(a, travado.espaco_id)}, que a pessoa só pode ver.`);
  return [...new Map((ls as Lancamento[]).map((l) => [l.id, l])).values()];
}

/** As fixas e os parcelamentos de todos os espaços que a pessoa enxerga, lidos uma vez por conversa. */
export async function seriesDe(a: Acesso): Promise<Serie[]> {
  a.series ??= await a.s.listar('series', [...new Set([a.familia, ...a.todos.map((e) => e.id)])]);
  return a.series;
}
