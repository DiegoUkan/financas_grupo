// Transforma o que foi lido do Minhas Finanças em contas, categorias e lançamentos do app.
import { CORES } from '../dominio/categorias-sugeridas.ts';
import { bancoPeloNome } from '../dominio/bancos.ts';
import { impressao } from '../dominio/impressao.ts';
import { datasDaFatura, faturaDaCompra } from '../dominio/cartao.ts';
import { montarPagamentoFatura, novoLancamento, type Contexto } from '../dominio/lancamento.ts';
import { diaNoMes, hoje, somarMeses } from '../dominio/mes.ts';
import type { Categoria, Conta, Lancamento, Serie, TipoConta } from '../dominio/tipos.ts';
import { corrigirAcentos, lerCsv, type Importado, type Tipadas } from './minhas-financas.ts';

const ehDespesas = (t: string) => /^﻿?"?Descri/.test(t);
/** Sem cabeçalho, quem diz o que o arquivo é são a conta de destino, as compras de cartão (só existem em despesas) ou o nome dele. */
function tipoDoArquivo(texto: string, nome = ''): 'extrato' | keyof Tipadas {
  const linhas = lerCsv(texto).filter((l) => l.length === 12);
  if (linhas.some((l) => l[8])) return 'transferencia';
  if (linhas.some((l) => l[9]) || /despesa/i.test(nome)) return 'despesa';
  return /receita/i.test(nome) ? 'receita' : 'extrato';
}
/** Vários meses de uma vez. Se dois arquivos trazem a mesma linha, ela conta uma vez só. */
export function juntarArquivos(textos: string[], nomes: string[] = []): { extrato: string | null; despesas: string | null; tipadas: Tipadas } {
  const unir = (arquivos: string[], cabecalho: boolean) => {
    if (!arquivos.length) return null;
    const total = new Map<string, number>(), escrever = (l: string[]) => l.map((c) => `"${c.replaceAll('"', '""')}"`).join(',');
    let topo = '';
    for (const t of arquivos) {
      const linhas = lerCsv(corrigirAcentos(t.replace(/^﻿/, ''))).map(escrever), daqui = new Map<string, number>();
      if (cabecalho) { const c = linhas.shift() ?? ''; if (topo && c !== topo) throw new Error('Os arquivos de despesas têm colunas diferentes. Exporte todos do mesmo jeito.'); topo = c; }
      for (const l of linhas) daqui.set(l, (daqui.get(l) ?? 0) + 1);
      for (const [l, n] of daqui) total.set(l, Math.max(total.get(l) ?? 0, n));
    }
    return [...(cabecalho ? [topo] : []), ...[...total].flatMap(([l, n]) => Array<string>(n).fill(l))].join('\n');
  };
  const tipos = textos.map((t, i) => (ehDespesas(t) ? 'completo' : tipoDoArquivo(t, nomes[i]))), so = (tipo: string) => unir(textos.filter((_, i) => tipos[i] === tipo), tipo === 'completo');
  return { extrato: so('extrato'), despesas: so('completo'), tipadas: { despesa: so('despesa'), receita: so('receita'), transferencia: so('transferencia') } };
}

export type Item = Importado & { chave: string };
const textoDa = (i: Importado) => ['mf', i.conta, i.conta_destino ?? '', i.descricao, Math.abs(i.valor), i.lancado_em, i.vence_em, i.parcela ?? ''].join('|');
/** Duas compras iguais no mesmo dia são duas; a mesma linha importada de novo é uma. */
export function marcar(itens: Importado[]): Item[] {
  const vistos = new Map<string, number>();
  return itens.map((i) => { const t = textoDa(i), n = (vistos.get(t) ?? 0) + 1; vistos.set(t, n); return { ...i, chave: impressao(`${t}|${n}`) }; });
}

/**
 * Completa as parcelas que ainda vão vencer e não vieram no arquivo. Se o arquivo (`todos`) traz as despesas do mês em que
 * a próxima venceria e ela não está lá, a compra foi quitada ou cancelada: para ali.
 */
export function parcelasQueFaltam(itens: Importado[], todos = itens): Importado[] {
  const cobertos = new Set(todos.filter((i) => i.tipo === 'despesa').map((i) => i.vence_em.slice(0, 7)));
  const grupos = new Map<string, Importado[]>();
  for (const i of itens) if (i.parcela && i.parcelas && !i.divisao) { const k = `${i.conta}|${i.descricao}|${i.parcelas}|${i.lancado_em}`; grupos.set(k, [...(grupos.get(k) ?? []), i]); }
  return [...grupos.values()].flatMap((g) => {
    const ultima = g.reduce((a, b) => (a.parcela! > b.parcela! ? a : b)), dia = Number(ultima.vence_em.slice(8));
    const faltam = Array.from({ length: ultima.parcelas! - ultima.parcela! }, (_, n): Importado => ({ ...ultima, parcela: ultima.parcela! + n + 1, vence_em: diaNoMes(somarMeses(ultima.vence_em.slice(0, 7), n + 1), dia), efetivado_em: null, confirmar: false }));
    const fim = ultima.tipo === 'despesa' ? faltam.findIndex((i) => cobertos.has(i.vence_em.slice(0, 7))) : -1;
    return fim < 0 ? faltam : faltam.slice(0, fim);
  });
}

const nomeDaFixa = (i: Importado) => `${i.tipo === 'receita' ? 'receita' : 'despesa'}|${i.conta}|${i.descricao}`;
/**
 * Fixas que pararam: a próxima já estaria no arquivo (`itens` é ele inteiro) e não está lá.
 * Se elas continuassem se repetindo, o app criaria receitas e despesas que não existem.
 */
export function fixasQuePararam(itens: Importado[]): Set<string> {
  const lado = (i: Importado) => (i.tipo === 'receita' ? 'receita' : 'despesa'), fim = { receita: '', despesa: '' }, ultimas = new Map<string, Importado>();
  for (const i of itens) {
    if (i.tipo !== 'transferencia' && i.vence_em > fim[lado(i)]) fim[lado(i)] = i.vence_em;
    if (i.recorrencia === 'fixa' && i.vence_em > (ultimas.get(nomeDaFixa(i))?.vence_em ?? '')) ultimas.set(nomeDaFixa(i), i);
  }
  const proxima = (i: Importado) => diaNoMes(somarMeses(i.vence_em.slice(0, 7), 1), Number(i.vence_em.slice(8)));
  return new Set([...ultimas].filter(([, i]) => proxima(i) <= fim[lado(i)]).map(([k]) => k));
}

const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
export const acharConta = (nome: string, contas: Conta[]) => contas.find((c) => c.tipo !== 'cartao' && plano(c.nome) === plano(nome));
/** O cartão cadastrado com o nome que vem no arquivo. Sem ele, a compra entra na conta que paga, com o nome do cartão na etiqueta. */
export const acharCartao = (nome: string | undefined, contas: Conta[]) => (nome ? contas.find((c) => c.tipo === 'cartao' && plano(c.nome) === plano(nome)) : undefined);
export function tipoProvavel(nome: string): TipoConta {
  const n = plano(nome);
  return /carteira|dinheiro|especie/.test(n) ? 'dinheiro' : /poupanca|reserva|cofrinho|caixinha/.test(n) ? 'poupanca' : /\bva\b|\bvr\b|vale|alimentacao|refeicao|beneficio|flash|alelo|sodexo|pluxee|ticket|caju|swile/.test(n) ? 'beneficio' : /invest|corretora|tesouro|cdb/.test(n) ? 'investimento' : 'corrente';
}

export type Situacao = 'repetido' | 'parecido' | 'fatura';
/**
 * O que já está no app: pela impressão digital, ou porque parece igual (mesma conta, valor e vencimento).
 * O que veio de outra importação só parece igual se a descrição também bater: o extrato e o relatório de despesas
 * trazem a mesma fatura com datas de lançamento diferentes, e aí a impressão muda.
 * 'fatura' é a compra de um cartão cuja fatura daquele mês já entrou como uma despesa só.
 * No caminho contrário, a fatura cujas compras já estão aqui é repetida quando o total é o mesmo, e parecida quando não é.
 * A compra que já está em um cartão cadastrado é comparada como o arquivo a mostra: na conta que paga, com o nome do cartão.
 */
export function conferir(itens: Item[], gravados: Lancamento[], contaDe: (nome: string) => string | null, contas: Conta[] = []): Map<string, Situacao> {
  const cartoes = new Map(contas.filter((c) => c.tipo === 'cartao').map((c) => [c.id, c])), existentes = gravados.map((l) => { const c = cartoes.get(l.conta_id); return c ? { ...l, conta_id: c.conta_pagamento_id ?? c.id, vence_em: l.mes_caixa, etiquetas: [...l.etiquetas.filter((e) => plano(e) !== plano(c.nome)), c.nome] } : l; });
  const chaves = new Set(existentes.map((l) => l.origem_chave?.split('.')[0]).filter(Boolean)), iguais = new Map<string, number>(), r = new Map<string, Situacao>();
  const doCartao = (conta: string | null, cartao: string, vence_em: string) => `${conta}|${plano(cartao)}|${vence_em.slice(0, 7)}`, saidas = existentes.filter((l) => l.tipo === 'despesa');
  const faturas = new Set(saidas.map((l) => doCartao(l.conta_id, l.descricao, l.vence_em))), compras = new Map<string, number>();
  for (const l of saidas) for (const e of l.etiquetas) { const k = doCartao(l.conta_id, e, l.vence_em); compras.set(k, (compras.get(k) ?? 0) + l.valor); }
  const daqui = new Set(itens.map((i) => i.chave)), igual = (conta: string | null, valor: number, vence_em: string, descricao = '') => `${conta}|${Math.abs(valor)}|${vence_em}|${plano(descricao)}`;
  for (const l of existentes) {
    const chave = l.origem_chave?.split('.')[0];
    if (chave && daqui.has(chave)) continue; // já tem o seu par neste arquivo
    const k = igual(l.conta_id, l.valor, l.vence_em, l.importacao_id ? l.descricao : ''); // no cartão, vence_em aqui é só o mês
    iguais.set(k, (iguais.get(k) ?? 0) + 1);
  }
  for (const i of itens) {
    if (chaves.has(i.chave)) { r.set(i.chave, 'repetido'); continue; }
    const cartao = i.cartao && doCartao(contaDe(i.conta), i.cartao, i.vence_em);
    if (cartao && i.tipo === 'despesa' && faturas.has(cartao)) { r.set(i.chave, 'fatura'); continue; }
    // O extrato traz a fatura só com o nome do cartão, sem categoria.
    const faturaDe = i.tipo === 'pagamento_fatura' ? cartao : !i.cartao && !i.categoria && (i.tipo === 'indefinido' || i.tipo === 'despesa') ? doCartao(contaDe(i.conta), i.descricao, i.vence_em) : undefined, total = faturaDe ? compras.get(faturaDe) : undefined;
    if (total !== undefined) { r.set(i.chave, total === -Math.abs(i.valor) ? 'repetido' : 'parecido'); continue; }
    const id = contaDe(i.conta), k = [i.vence_em, ...(i.cartao ? [i.vence_em.slice(0, 7)] : [])].flatMap((v) => [igual(id, i.valor, v), igual(id, i.valor, v, i.descricao)]).find((x) => (iguais.get(x) ?? 0) > 0);
    if (id && k) { r.set(i.chave, 'parecido'); iguais.set(k, iguais.get(k)! - 1); }
  }
  return r;
}

/** `saldoHoje` acerta o saldo inicial da conta nova, já que o arquivo não traz o histórico inteiro. */
export type Destino = { id: string } | { nova: TipoConta; saldoHoje?: number | null };
export type Pronto = { contas: Conta[]; categorias: Categoria[]; series: Serie[]; /** Cada grupo é gravado inteiro ou não é gravado. */ grupos: Lancamento[][] };

/** Tira o que é de contas que não vão ser importadas aqui, inclusive as transferências com elas. */
export const semContas = (itens: Item[], fora: Set<string>) => itens.filter((i) => !fora.has(i.conta) && !(i.conta_destino && fora.has(i.conta_destino)));

/** `arquivo` é tudo o que foi lido, inclusive o que não vai entrar: é por ele que se sabe quais fixas pararam. */
export function montar(itens: Item[], o: { arquivo?: Importado[]; hoje?: string; espacoId: string; /** Onde moram as categorias, que são da família toda. */ familia?: string; /** Os outros espaços da pessoa: uma conta movida traz de lá as suas fixas. */ outrosEspacos?: string[]; ctx: Contexto; importacaoId: string; /** O que já está no app: evita pagar de novo uma fatura paga. */ existentes?: Lancamento[]; contas: Conta[]; categorias: Categoria[]; series: Serie[]; destinos: Record<string, Destino>; repetirFixas: boolean }): Pronto {
  const r: Pronto = { contas: [], categorias: [], series: [], grupos: [] }, contaPorNome = new Map<string, Conta>(), base = { espaco_id: o.espacoId, dono_id: o.ctx.pessoaId, compartilhado: true }, familia = o.familia ?? o.espacoId;
  const conta = (nome: string): Conta => {
    const pronta = contaPorNome.get(nome);
    if (pronta) return pronta;
    const d = o.destinos[nome], existente = d && 'id' in d ? o.contas.find((c) => c.id === d.id) : undefined;
    const c: Conta = existente ?? { ...base, id: o.ctx.novoId(), nome: nome.slice(0, 80), tipo: d && 'nova' in d ? d.nova : 'corrente', saldo_inicial: 0, no_total: true, arquivada: false, cor: bancoPeloNome(nome)?.cor ?? CORES[(o.contas.length + r.contas.length) % CORES.length]!, icone: null, ordem: o.contas.length + r.contas.length, limite: null, dia_vencimento: null, fechamento_regra: null, fechamento_valor: null, conta_pagamento_id: null, final_cartao: null, bandeira: null, vencimento_util: false, principal: false };
    if (!existente) r.contas.push(c);
    contaPorNome.set(nome, c);
    return c;
  };
  const categoria = (tipo: 'despesa' | 'receita', nome?: string, filha?: string): string | null => {
    if (!nome) return null;
    const todas = () => [...o.categorias, ...r.categorias], achar = (n: string, pai: string | null) => todas().find((c) => c.tipo === tipo && c.pai_id === pai && plano(c.nome) === plano(n));
    let mae = achar(nome, null);
    if (!mae) { const n = todas().filter((c) => c.tipo === tipo && !c.pai_id).length; mae = { id: o.ctx.novoId(), espaco_id: familia, nome: nome.slice(0, 60), tipo, pai_id: null, cor: CORES[(n * 5) % CORES.length]!, icone: 'category', arquivada: false, espacos: [], conferir: false }; r.categorias.push(mae); }
    if (!filha || plano(filha) === plano(nome)) return mae.id;
    let f = achar(filha, mae.id);
    if (!f) { f = { id: o.ctx.novoId(), espaco_id: familia, nome: filha.slice(0, 60), tipo, pai_id: mae.id, cor: null, icone: null, arquivada: false, espacos: [], conferir: false }; r.categorias.push(f); }
    return f.id;
  };
  const jaTem = new Set(o.series.map((s) => s.id)), ctx: Contexto = { ...o.ctx, origem: 'importacao' }, serieDe = new Map<string, string>(), ultimas = new Map<string, { i: Item; l: Lancamento }>();
  const simples = (i: Importado, chave: string, extra: Partial<Lancamento> = {}): Lancamento => {
    // O relatório com cabeçalho não traz as compras do cartão: nele, a fatura paga entra como uma despesa só.
    const tipo = i.tipo === 'receita' ? 'receita' : 'despesa', cartao = i.tipo === 'despesa' ? acharCartao(i.cartao, o.contas) : undefined, c = cartao ?? conta(i.conta), valor = tipo === 'receita' ? Math.abs(i.valor) : i.valor > 0 && i.tipo === 'indefinido' ? -i.valor : i.valor;
    return novoLancamento(c, ctx, { tipo, descricao: i.descricao.slice(0, 200), valor, categoria_id: i.tipo === 'pagamento_fatura' && !i.categoria ? categoria('despesa', 'Fatura de cartão') : categoria(tipo, i.categoria, i.subcategoria), lancado_em: i.lancado_em, vence_em: cartao ? datasDaFatura(cartao, i.vence_em.slice(0, 7), ctx.faturas).vence_em : i.vence_em, efetivado_em: cartao ? i.lancado_em : i.efetivado_em, observacoes: i.observacoes ?? null, etiquetas: i.etiquetas.map((e) => e.replace(/^#/, '').slice(0, 40)).slice(0, 20), parcela: i.parcela ?? null, parcelas: i.parcelas ?? null, origem_chave: chave, importacao_id: o.importacaoId, ...extra });
  };
  // A compra que o arquivo traz paga vira dívida no cartão e um pagamento por fatura e por dia.
  const pagas = new Map<string, { cartao: Conta; conta: string; mes: string; dia: string; valor: number }>();
  for (const i of itens) {
    const cartao = i.tipo === 'despesa' ? acharCartao(i.cartao, o.contas) : undefined;
    if (cartao && i.efetivado_em) { const mes = i.vence_em.slice(0, 7), k = `${mes}|${i.efetivado_em}|${cartao.id}|${i.conta}`, p = pagas.get(k) ?? { cartao, conta: i.conta, mes, dia: i.efetivado_em, valor: 0 }; p.valor -= i.valor; pagas.set(k, p); }
    if (i.tipo === 'transferencia' && i.conta_destino) {
      const grupo_id = o.ctx.novoId(), [de, para] = [conta(i.conta), conta(i.conta_destino)], x = { tipo: 'transferencia' as const, descricao: `${i.descricao}${i.parcelas ? ` ${i.parcela}/${i.parcelas}` : ''}`.slice(0, 200), lancado_em: i.lancado_em, vence_em: i.vence_em, efetivado_em: i.efetivado_em, observacoes: i.observacoes ?? null, grupo_id, grupo_tipo: 'transferencia' as const, importacao_id: o.importacaoId };
      r.grupos.push([novoLancamento(de, ctx, { ...x, valor: -Math.abs(i.valor), origem_chave: i.chave }), novoLancamento(para, ctx, { ...x, valor: Math.abs(i.valor), origem_chave: `${i.chave}.2` })]);
      continue;
    }
    if (i.divisao) { const grupo_id = o.ctx.novoId(); r.grupos.push(i.divisao.map((p, n) => simples(p, n ? `${i.chave}.${n + 1}` : i.chave, { grupo_id, grupo_tipo: 'divisao' }))); continue; }
    const l = simples(i, i.chave), fixa = i.recorrencia === 'fixa';
    if ((fixa && o.repetirFixas) || i.parcelas) {
      const ids = [o.espacoId, ...(o.outrosEspacos ?? [])].flatMap((e) => [l.conta_id, ...(cartao?.conta_pagamento_id ? [cartao.conta_pagamento_id] : [])].map((c) => [e, c])).map(([e, c]) => impressao(`serie|${e}|${c}|${i.descricao}|${fixa ? 'fixa' : `${i.parcelas}|${i.lancado_em}`}`)), k = ids.find((x) => jaTem.has(x)) ?? ids[0]!;
      serieDe.set(i.chave, k); l.serie_id = k;
      const u = ultimas.get(k);
      if (!u || u.l.vence_em < l.vence_em) ultimas.set(k, { i, l });
    }
    r.grupos.push([l]);
  }
  const aberto = new Map<string, number>(), chaveDe = (l: Lancamento) => `${l.conta_id}|${l.mes_caixa}`;
  for (const l of [...(o.existentes ?? []), ...r.grupos.flat()]) aberto.set(chaveDe(l), (aberto.get(chaveDe(l)) ?? 0) - l.valor);
  for (const [, p] of [...pagas].sort(([a], [b]) => a.localeCompare(b))) {
    const k = `${p.cartao.id}|${p.mes}`, valor = Math.min(p.valor, aberto.get(k) ?? 0);
    if (valor <= 0) continue;
    aberto.set(k, aberto.get(k)! - valor);
    r.grupos.push(montarPagamentoFatura({ valor, dia: p.dia, fatura: datasDaFatura(p.cartao, p.mes, ctx.faturas) }, p.cartao, conta(p.conta), ctx).map((l) => ({ ...l, importacao_id: o.importacaoId })));
  }
  for (const [nome, c] of contaPorNome) {
    const d = o.destinos[nome];
    if (d && 'nova' in d && typeof d.saldoHoje === 'number') c.saldo_inicial = d.saldoHoje - r.grupos.flat().reduce((t, l) => (l.conta_id === c.id && l.efetivado_em ? t + l.valor : t), 0);
  }
  const pararam = fixasQuePararam(o.arquivo ?? itens), mesPassado = somarMeses((o.hoje ?? hoje()).slice(0, 7), -1);
  for (const [id, { i, l }] of ultimas) {
    if (jaTem.has(id)) continue;
    // No cartão, a fixa anda pelo dia da compra, e não pelo vencimento da fatura.
    const cartao = acharCartao(i.cartao, o.contas), compra = cartao && !i.parcelas ? [0, -1, -2].map((n) => diaNoMes(somarMeses(l.mes_caixa, n), Number(l.lancado_em.slice(8)))).find((d) => faturaDaCompra(cartao, d, ctx.faturas).mes === l.mes_caixa) : undefined;
    const parou = !i.parcelas && pararam.has(nomeDaFixa(i)), dia = compra ?? l.vence_em, mes = dia.slice(0, 7);
    // Uma fixa importada só se repete daqui para a frente: o que passou vem do arquivo.
    r.series.push({ id, espaco_id: l.espaco_id, dono_id: l.dono_id, compartilhado: l.compartilhado, tipo: i.parcelas ? 'parcelada' : 'fixa', frequencia: 'mensal', lancamento_tipo: l.tipo as 'despesa', descricao: l.descricao, valor: l.valor, conta_id: l.conta_id, conta_destino_id: null, categoria_id: l.categoria_id, inicia_em: dia, termina_em: parou ? dia : null, parcela_inicial: 1, parcelas: i.parcelas ?? null, gerada_ate: i.parcelas ? null : mes > mesPassado ? mes : mesPassado, ativa: !parou });
  }
  return r;
}

/** Junta os grupos em gravações de até `maximo`, sem separar as partes de uma transferência. */
export function emLotes(grupos: Lancamento[][], maximo: number): Lancamento[][] {
  const lotes: Lancamento[][] = [[]];
  for (const g of grupos) { if (lotes.at(-1)!.length + g.length > maximo) lotes.push([]); lotes.at(-1)!.push(...g); }
  return lotes.filter((l) => l.length);
}
