// Entende o aviso que o banco manda no celular. Na dúvida, não inventa: devolve null e nada é sugerido.
import { bancoPeloNome } from './bancos.ts';
import { centavos } from './lancamento.ts';
import { diasEntre } from './mes.ts';
import type { Conta, Lancamento } from './tipos.ts';

/** O que o aparelho guarda de cada aviso. `quando` é o horário em milissegundos. */
export type Aviso = { id: string; app: string; nomeApp: string; titulo: string; texto: string; quando: number };
export type Entendido = { tipo: 'despesa' | 'receita'; valor: number; descricao: string; final: string | null; cartao: boolean };

// Propaganda, cobrança, código de segurança e compra que não aconteceu não viram lançamento.
const IGNORAR = /n[ãa]o (foi )?(aprovad|autorizad|realizad|conclu)|recusad|negad|cancelad|estornad|expirou|c[óo]digo|token|senha|fatura (fech|est[áa]|dispon|venc|chegou|de \w+ (fech|venc|chegou))|vence (hoje|amanh[ãa]|em)|lembrete|agendad|limite|empr[ée]stimo|oferta|promo[çc]|aproveite|ganhe|cupom|convid|simul|contrate|renegoci|aumente|sorteio/i;
const ENTROU = /\b(voc[êe] recebeu|recebid[oa]|recebemos|caiu na (sua )?conta|creditad[oa]|dep[óo]sito|te enviou|enviou (um pix )?(para|pra) voc[êe]|sal[áa]rio)\b/i;
const SAIU = /\b(compra|pagamento|voc[êe] pagou|pago|pix enviado|pix realizado|voc[êe] (enviou|transferiu|fez)|transfer[êe]ncia (enviada|realizada)|enviad[oa]|d[ée]bito|debitad[oa]|saque|aprovad[oa])\b/i;
const FIM = String.raw`(?=\s*(?:[,;!|]|\.(?:\s|$)|$|\bno valor\b|\bde R\$|\bR\$|\bcom (?:o |seu |sua )?(?:cart|final)|\b(?:no|pelo|com o|para o|do) (?:seu )?cart[ãa]o|\bfinal \d|\bfoi\b|(?<!\p{L})(?:às|as) \d|\b(?:em|no dia|dia) \d{1,2}[/h:]|\bnesta\b|\bhoje\b|\bvia\b|\bna (?:sua )?(?:conta|fun[çc][ãa]o)\b|\bno (?:d[ée]bito|cr[ée]dito)\b|\bem \d+ ?x\b|\b\d{1,2}/\d{1,2}))`;
const LOCAL = new RegExp(String.raw`\b(?:no estabelecimento|na loja|local:|em|no|na)\s+(?!valor|d[ée]bito|cr[ée]dito|cart|sua|seu|conta|dia|\d)([\p{L}\d][^\n]{1,60}?)${FIM}`, 'iu');
const DE = new RegExp(String.raw`\b(?:de|do|da)\s+(?!R\$|cart|sua|seu|conta|\d)([\p{L}][^\n]{1,60}?)${FIM}`, 'iu');
const PARA = new RegExp(String.raw`\b(?:para|pra|a favor de|ao?)\s+(?!voc|o cart|sua|seu|conta|\d)([\p{L}][^\n]{1,60}?)${FIM}`, 'iu');

/** "MERCADO SAO JOSE" vira "Mercado Sao Jose"; nomes já escritos direito ficam como estão. */
const bonito = (s: string) => { const t = s.replace(/\s+/g, ' ').replace(/^[\s*-]+|[\s*.-]+$/g, '').trim(); return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s/*-])\p{L}/gu, (c) => c.toUpperCase()).replace(/\b(D[aeo]s?|E)\b/g, (c) => c.toLowerCase()) : t; };

export function entender(a: Pick<Aviso, 'titulo' | 'texto'>): Entendido | null {
  const texto = `${a.titulo}. ${a.texto}`.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(), dinheiro = /R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?!\d)/.exec(texto);
  if (!dinheiro || IGNORAR.test(texto)) return null;
  const entrou = ENTROU.test(texto), saiu = SAIU.test(texto);
  if (!entrou && !saiu) return null;
  const tipo = entrou ? 'receita' : 'despesa';
  let valor: number;
  try { valor = centavos(/^\d+$/.test(dinheiro[1]!) || /,/.test(dinheiro[1]!) ? dinheiro[1]! : /^\d{1,3}(\.\d{3})+$/.test(dinheiro[1]!) ? dinheiro[1]!.replaceAll('.', '') : dinheiro[1]!); } catch { return null; }
  if (!(valor > 0)) return null;
  const final = /(?:final|\*{2,}|•{2,}|x{4})\s*(?:n[º°o.]*\s*)?(\d{4})\b/i.exec(texto)?.[1] ?? null, pix = /\bpix\b/i.test(texto), debito = /\bd[ée]bito\b/i.test(texto);
  const corpo = `${a.texto} `.replace(/\u00a0/g, ' ').replace(/\s+/g, ' '), nome = (tipo === 'receita' ? (DE.exec(corpo) ?? /^([\p{L} ]{3,60}?) (?:te )?enviou/iu.exec(corpo)) : pix || /transfer/i.test(texto) ? PARA.exec(corpo) : (LOCAL.exec(corpo) ?? PARA.exec(corpo)))?.[1];
  const descricao = (nome && bonito(nome)) || (pix ? (entrou ? 'Pix recebido' : 'Pix enviado') : entrou ? 'Dinheiro recebido' : /saque/i.test(texto) ? 'Saque' : /pagamento|boleto/i.test(texto) ? 'Pagamento' : 'Compra');
  return { tipo, valor, descricao: descricao.slice(0, 80), final, cartao: tipo === 'despesa' && !pix && !debito && !/saque|boleto|transfer/i.test(texto) && (/cr[ée]dito|cart[ãa]o/i.test(texto) || /\bcompra\b/i.test(texto) || !!final) };
}

/** A conta ou o cartão do aviso: primeiro pelo final do cartão, depois pelo nome do banco. Se houver duas possíveis, não escolhe. */
export function contaDoAviso(a: Pick<Aviso, 'nomeApp'>, e: Entendido, contas: Conta[], lembradas: Record<string, string> = {}): Conta | null {
  const ativas = contas.filter((c) => !c.arquivada), porFinal = e.final && ativas.filter((c) => c.final_cartao === e.final);
  if (porFinal && porFinal.length === 1 && (e.cartao || porFinal[0]!.tipo !== 'cartao')) return porFinal[0]!;
  const lembrada = ativas.find((c) => c.id === lembradas[chaveDaOrigem(a, e)]);
  if (lembrada) return lembrada;
  const banco = bancoPeloNome(a.nomeApp), doBanco = ativas.filter((c) => (banco ? bancoPeloNome(c.nome)?.nome === banco.nome : c.nome.toLowerCase() === a.nomeApp.toLowerCase()) && (c.tipo === 'cartao') === e.cartao);
  return doBanco.length === 1 && !(e.cartao && e.final && doBanco[0]!.final_cartao) ? doBanco[0]! : null;
}
/** O que identifica "de onde veio", para lembrar a escolha da pessoa na próxima vez. */
export const chaveDaOrigem = (a: Pick<Aviso, 'nomeApp'>, e: Entendido) => `${a.nomeApp}|${e.cartao ? 'cartao' : 'conta'}|${e.cartao ? e.final ?? '' : ''}`;

/** O dia do aviso no fuso da pessoa. Sem fuso, vale o do aparelho; no servidor, o de Brasília. */
export function diaDoAviso(quando: number, fuso?: string): string {
  if (fuso) return new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date(quando));
  const d = new Date(quando);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Alguns apps de banco têm um nome diferente do banco no celular. */
export const BANCO_DO_APP: Record<string, string> = { 'com.nu.production': 'Nubank', 'com.itau': 'Itaú', 'br.com.intermedium': 'Inter', 'com.santander.app': 'Santander', 'com.bradesco': 'Bradesco', 'br.com.bb.android': 'Banco do Brasil', 'br.com.gabba.Caixa': 'Caixa', 'com.c6bank.app': 'C6 Bank', 'com.mercadopago.wallet': 'Mercado Pago', 'com.picpay': 'PicPay', 'br.com.uol.ps.myaccount': 'PagBank' };

export type Pronto = { aviso: Aviso; e: Entendido; dia: string; conta: Conta | null; categoria_id: string | null; descricao: string; parecido: boolean };

/**
 * O aviso pronto para virar lançamento: conta, categoria e descrição vêm do que a pessoa já lançou antes.
 * `recentes`: os lançamentos dos últimos meses, para achar repetidos. Null quando o aviso não é compra nem Pix.
 * O app e o servidor usam esta mesma regra, então o aviso entra igual nos dois.
 */
export function preparar(aviso: Aviso, contas: Conta[], recentes: Lancamento[], lembradas: Record<string, string> = {}, fuso?: string): Pronto | null {
  const e = entender(aviso);
  if (!e) return null;
  const conta = contaDoAviso({ nomeApp: BANCO_DO_APP[aviso.app] ?? aviso.nomeApp }, e, contas, lembradas), dia = diaDoAviso(aviso.quando, fuso);
  const igual = recentes.filter((l) => l.tipo === e.tipo && l.descricao.toLowerCase() === e.descricao.toLowerCase()).sort((a, b) => b.lancado_em.localeCompare(a.lancado_em))[0];
  const parecido = recentes.some((l) => Math.abs(l.valor) === e.valor && l.tipo === e.tipo && Math.abs(diasEntre(l.lancado_em, dia)) <= 1 && (!conta || l.conta_id === conta.id));
  return { aviso, e, dia, conta, categoria_id: igual?.categoria_id ?? null, descricao: igual?.descricao ?? e.descricao, parecido };
}
/** Pode entrar sem a pessoa conferir: a conta é certa e não há outro igual perto do mesmo dia. */
export const semDuvida = (p: Pronto) => !!p.conta && !p.parecido;
