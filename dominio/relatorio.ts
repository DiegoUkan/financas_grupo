// Filtros dos relatórios. Viram texto no endereço, para salvar, voltar e o assistente poder montar um.
import { fimDoMes, inicioDoMes, nomeDoMes, somarMeses } from './mes.ts';
import { recorrenciaDe, SEM_CATEGORIA, type Lado, type Recorrencia } from './resumo.ts';
import { saldoGeral } from './saldo.ts';
import type { Categoria, Conta, Lancamento, Somas } from './tipos.ts';
import { tipoDe } from './visao.ts';

export type Filtro = {
  de: string; ate: string; por: 'caixa_em' | 'lancado_em'; tipo: 'todos' | Lado; situacao: 'todas' | 'pagas' | 'pendentes'; recorrencia: 'todas' | Recorrencia;
  categorias: string[]; contas: string[]; etiquetas: string[]; texto: string; agrupar: 'nada' | 'categoria' | 'subcategoria' | 'conta' | 'mes'; ordem: 'data' | 'valor';
};
export const filtroDoMes = (mes: string): Filtro => ({ de: inicioDoMes(mes), ate: fimDoMes(mes), por: 'caixa_em', tipo: 'despesa', situacao: 'todas', recorrencia: 'todas', categorias: [], contas: [], etiquetas: [], texto: '', agrupar: 'categoria', ordem: 'data' });

const VALORES: { [K in keyof Filtro]?: readonly string[] } = {
  por: ['caixa_em', 'lancado_em'], tipo: ['todos', 'despesa', 'receita'], situacao: ['todas', 'pagas', 'pendentes'], recorrencia: ['todas', 'fixa', 'parcelada', 'variavel'], agrupar: ['nada', 'categoria', 'subcategoria', 'conta', 'mes'], ordem: ['data', 'valor'],
};
export function lerFiltro(p: URLSearchParams, mes: string): Filtro {
  const f = filtroDoMes(mes) as Record<string, unknown>;
  for (const [k, padrao] of Object.entries(f)) {
    const v = p.get(k);
    if (v === null) continue;
    if (Array.isArray(padrao)) f[k] = v.split(',').filter(Boolean);
    else if (k === 'de' || k === 'ate') { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) f[k] = v; } else if (k === 'texto') f[k] = v.slice(0, 80);
    else if (VALORES[k as keyof Filtro]?.includes(v)) f[k] = v;
  }
  const r = f as Filtro;
  return r.de <= r.ate ? r : { ...r, de: r.ate, ate: r.de };
}
/** Só o que difere do padrão do mês entra no endereço. */
export function escreverFiltro(f: Filtro, mes: string): URLSearchParams {
  const p = new URLSearchParams(), padrao = filtroDoMes(mes) as Record<string, unknown>;
  for (const [k, v] of Object.entries(f)) { const t = Array.isArray(v) ? v.join(',') : v; if (t !== (Array.isArray(padrao[k]) ? '' : padrao[k])) p.set(k, t); }
  return p;
}

const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function filtrar(ls: Lancamento[], f: Filtro, categorias: Categoria[]): Lancamento[] {
  const pai = new Map(categorias.map((c) => [c.id, c.pai_id])), cats = new Set(f.categorias), contas = new Set(f.contas), tags = new Set(f.etiquetas), texto = plano(f.texto.trim());
  return ls.filter((l) => {
    // Transferência e pagamento de fatura contariam duas vezes. A transferência de fora da visão, com categoria, conta.
    const tipo = tipoDe(l);
    if (tipo !== 'despesa' && tipo !== 'receita') return false;
    if (l[f.por] < f.de || l[f.por] > f.ate || (f.tipo !== 'todos' && tipo !== f.tipo)) return false;
    if (f.situacao !== 'todas' && (f.situacao === 'pagas') !== !!l.efetivado_em) return false;
    if (f.recorrencia !== 'todas' && recorrenciaDe(l) !== f.recorrencia) return false;
    if (cats.size && !(l.categoria_id ? cats.has(l.categoria_id) || cats.has(pai.get(l.categoria_id) ?? '') : cats.has(SEM_CATEGORIA))) return false;
    if (contas.size && !contas.has(l.conta_id)) return false;
    if (tags.size && !l.etiquetas.some((e) => tags.has(e))) return false;
    return !texto || plano(`${l.descricao} ${l.observacoes ?? ''}`).includes(texto);
  }).sort((a, b) => (f.ordem === 'valor' ? Math.abs(b.valor) - Math.abs(a.valor) : b[f.por].localeCompare(a[f.por]) || b.id.localeCompare(a.id)));
}

export type Grupo = { id: string; nome: string; mae: string | null; cor: string; icone: string | null; entradas: number; saidas: number; linhas: Lancamento[] };
export function agrupar(ls: Lancamento[], f: Filtro, categorias: Categoria[], contas: Conta[]): Grupo[] {
  const cat = new Map(categorias.map((c) => [c.id, c])), conta = new Map(contas.map((c) => [c.id, c])), grupos = new Map<string, Grupo>();
  for (const l of ls) {
    let g: Omit<Grupo, 'entradas' | 'saidas' | 'linhas'>;
    const c = l.categoria_id ? cat.get(l.categoria_id) : undefined, mae = c?.pai_id ? cat.get(c.pai_id) : undefined;
    if (f.agrupar === 'mes') { const m = l[f.por].slice(0, 7); g = { id: m, nome: nomeDoMes(m), mae: null, cor: '#1e88e5', icone: null }; }
    else if (f.agrupar === 'conta') { const x = conta.get(l.conta_id); g = { id: l.conta_id, nome: x?.nome ?? 'Conta particular', mae: null, cor: x?.cor ?? '#546e7a', icone: x?.icone ?? null }; }
    else if (f.agrupar === 'nada') g = { id: 'tudo', nome: 'Todos', mae: null, cor: '#1e88e5', icone: null };
    else { const x = f.agrupar === 'categoria' ? mae ?? c : c; g = { id: x?.id ?? SEM_CATEGORIA, nome: x?.nome ?? 'Sem categoria', mae: f.agrupar === 'subcategoria' ? mae?.nome ?? null : null, cor: x?.cor ?? mae?.cor ?? '#8a94a6', icone: x?.icone ?? mae?.icone ?? null }; }
    const atual = grupos.get(g.id) ?? { ...g, entradas: 0, saidas: 0, linhas: [] };
    grupos.set(g.id, atual);
    if (tipoDe(l) === 'receita') atual.entradas += l.valor; else atual.saidas -= l.valor;
    atual.linhas.push(l);
  }
  return [...grupos.values()].sort((a, b) => (f.agrupar === 'mes' ? a.id.localeCompare(b.id) : Math.abs(b.saidas) + Math.abs(b.entradas) - Math.abs(a.saidas) - Math.abs(a.entradas)));
}

/** Atalhos de período. */
export const PERIODOS = ['mes', 'anterior', 'tres', 'ano', 'doze'] as const;
export const NOMES_PERIODO: Record<(typeof PERIODOS)[number], string> = { mes: 'Este mês', anterior: 'Mês passado', tres: 'Últimos 3 meses', ano: 'Este ano', doze: 'Últimos 12 meses' };
export function periodo(p: (typeof PERIODOS)[number], mes: string): { de: string; ate: string } {
  const de = p === 'anterior' ? somarMeses(mes, -1) : p === 'tres' ? somarMeses(mes, -2) : p === 'doze' ? somarMeses(mes, -11) : p === 'ano' ? `${mes.slice(0, 4)}-01` : mes;
  return { de: inicioDoMes(de), ate: fimDoMes(p === 'anterior' ? de : mes) };
}

/** Planilha com ponto e vírgula e vírgula decimal, como o Excel em português espera. */
export function paraCsv(ls: Lancamento[], categorias: Categoria[], contas: Conta[]): string {
  const cat = new Map(categorias.map((c) => [c.id, c])), conta = new Map(contas.map((c) => [c.id, c.nome]));
  // Um texto que começa com = + - @ seria executado como fórmula ao abrir na planilha.
  const campo = (s: string) => { const t = /^[=+\-@\t]/.test(s) ? `'${s}` : s; return /[;"\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  const linhas = ls.map((l) => {
    const c = l.categoria_id ? cat.get(l.categoria_id) : undefined, mae = c?.pai_id ? cat.get(c.pai_id)?.nome : undefined, data = (d: string | null) => (d ? d.split('-').reverse().join('/') : '');
    return [data(l.lancado_em), data(l.vence_em), data(l.efetivado_em), campo(l.descricao), campo(mae ?? c?.nome ?? ''), campo(mae ? c!.nome : ''), campo(conta.get(l.conta_id) ?? ''), (l.valor / 100).toFixed(2).replace('.', ','), l.parcela && l.parcelas ? `${l.parcela}/${l.parcelas}` : '', campo(l.observacoes ?? '')].join(';');
  });
  return `﻿Data;Vencimento;Pago em;Descrição;Categoria;Subcategoria;Conta;Valor;Parcela;Observações\r\n${linhas.join('\r\n')}\r\n`;
}

/** Saldo ao fim de cada dia do mês. Até hoje é o que aconteceu; depois, o que está previsto, com as faturas no vencimento. */
export function saldoPorDia(contas: Conta[], somas: Somas, doMes: Lancamento[], faturas: { vence_em: string; falta: number }[], mes: string, hojeIso: string): number[] {
  const dias = Number(fimDoMes(mes).slice(8)), mov = Array<number>(dias).fill(0), dentro = new Set(contas.filter((c) => c.no_total && c.tipo !== 'cartao').map((c) => c.id)), s = saldoGeral(contas, somas), fim = fimDoMes(mes);
  const por = (dia: string, v: number) => { const d = dia < inicioDoMes(mes) ? 1 : dia > fim ? dias : Number(dia.slice(8)); mov[d - 1]! += v; };
  // O que já venceu e ainda não saiu cai hoje, não no passado.
  const futuro = (dia: string) => (dia < hojeIso && hojeIso <= fim ? hojeIso : dia);
  for (const l of doMes) if (dentro.has(l.conta_id) && l.mes_caixa === mes) por(l.efetivado_em ?? futuro(l.vence_em), l.valor);
  for (const f of faturas) if (f.falta > 0) por(futuro(f.vence_em), -f.falta);
  const sobra = s.previsto - s.inicial - mov.reduce((t, v) => t + v, 0);
  if (sobra) por(futuro(inicioDoMes(mes)), sobra); // faturas de meses anteriores sem pagar
  let saldo = s.inicial;
  return mov.map((v) => (saldo += v));
}
