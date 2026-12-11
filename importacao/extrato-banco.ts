// Lê o extrato baixado do banco (OFX ou CSV) e compara com o que está no app.
import { centavos, dataIso } from '../dominio/lancamento.ts';
import { diasEntre } from '../dominio/mes.ts';
import type { Lancamento } from '../dominio/tipos.ts';
import { corrigirAcentos, lerCsv } from './minhas-financas.ts';

export type LinhaBanco = { dia: string; valor: number; descricao: string };

function data(t: string): string {
  const s = t.trim().slice(0, 10), m = /^(\d{2})[/.-](\d{2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (m) return dataIso(`${m[1]}/${m[2]}/${m[3]!.length === 2 ? `20${m[3]}` : m[3]}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return dataIso(s.split('-').reverse().join('/'));
  throw new Error(`Data inválida: "${t}"`);
}
/** '-1234.5', '1.234,56 D' e '(10,00)' também aparecem em extrato de banco. */
function dinheiro(t: string): number {
  const s = t.replace(/R\$|\s/g, '').replace(/^"|"$/g, ''), negativo = /^\(|D$|-$/i.test(s), limpo = s.replace(/[()DC]|-$/gi, ''), v = centavos(/^[+-]?\d{1,3}(,\d{3})+\.\d{2}$/.test(limpo) ? limpo.replaceAll(',', '') : limpo.replace(/(\.\d{2})0+$/, '$1'));
  return negativo ? -Math.abs(v) : v;
}
function lerOfx(texto: string): LinhaBanco[] {
  return [...texto.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi)].map(([, bloco]) => {
    const campo = (n: string) => new RegExp(`<${n}>([^<\\r\\n]*)`, 'i').exec(bloco!)?.[1]?.trim() ?? '', d = campo('DTPOSTED');
    return { dia: dataIso(`${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}`), valor: dinheiro(campo('TRNAMT')), descricao: (campo('MEMO') || campo('NAME') || 'Sem descrição').replaceAll('&amp;', '&') };
  });
}
const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
function lerPlanilha(texto: string): LinhaBanco[] {
  const separador = [';', '\t', ','].map((s) => ({ s, n: texto.split(s).length })).sort((a, b) => b.n - a.n)[0]!.s, linhas = lerCsv(texto, separador);
  const achar = (l: string[], r: RegExp, fora?: RegExp) => l.findIndex((c) => r.test(plano(c)) && !fora?.test(plano(c)));
  const topo = linhas.findIndex((l) => achar(l, /^(data|date)/) >= 0 && (achar(l, /valor|value|amount|quantia/) >= 0 || achar(l, /credito|entrada/) >= 0));
  if (topo < 0) throw new Error('Não achei as colunas de data e valor neste arquivo. Baixe o extrato em OFX ou CSV.');
  const c = linhas[topo]!, cData = achar(c, /^(data|date)/), cValor = achar(c, /valor|value|amount|quantia/), entra = achar(c, /credito|entrada/), sai = achar(c, /debito|saida/), cTexto = achar(c, /descri|title|historico|lancamento|memo|estabelecimento|detalhe/, /^(data|date|valor)/);
  return linhas.slice(topo + 1).flatMap((l) => {
    if (!/^\d/.test((l[cData] ?? '').trim())) return []; // linha de saldo ou rodapé
    const valor = cValor >= 0 ? dinheiro(l[cValor] || '0') : Math.abs(dinheiro(l[entra] || '0')) - Math.abs(dinheiro(l[sai] || '0'));
    return valor ? [{ dia: data(l[cData]!), valor, descricao: (l[cTexto] ?? '').replace(/\s+/g, ' ').trim() || 'Sem descrição' }] : [];
  });
}
/** No cartão, muitos bancos mandam a compra como número positivo. Aqui ela sai negativa, como no app. */
export function lerExtratoBanco(original: string, cartao = false): LinhaBanco[] {
  const texto = corrigirAcentos(original.replace(/^\uFEFF/, '')), ls = /<STMTTRN>/i.test(texto) ? lerOfx(texto) : lerPlanilha(texto);
  if (!ls.length) throw new Error('Nenhum movimento encontrado neste arquivo.');
  return cartao && ls.filter((l) => l.valor > 0).length > ls.length / 2 ? ls.map((l) => ({ ...l, valor: -l.valor })) : ls;
}

/** Casa pelo valor exato e pelo dia mais próximo, com até três dias de diferença. */
export function conciliar(banco: LinhaBanco[], app: Lancamento[], cartao = false, folga = 3): { batem: Map<string, LinhaBanco>; soNoBanco: LinhaBanco[]; soNoApp: Lancamento[] } {
  const diaDe = (l: Lancamento) => (cartao && l.tipo !== 'pagamento_fatura' ? l.lancado_em : (l.efetivado_em ?? l.vence_em)), batem = new Map<string, LinhaBanco>(), usadas = new Set<LinhaBanco>();
  const pares = app.flatMap((l) => banco.filter((b) => b.valor === l.valor).map((b) => ({ l, b, d: Math.abs(diasEntre(b.dia, diaDe(l))) }))).filter((p) => p.d <= folga).sort((a, b) => a.d - b.d);
  for (const { l, b } of pares) if (!batem.has(l.id) && !usadas.has(b)) { batem.set(l.id, b); usadas.add(b); }
  return { batem, soNoBanco: banco.filter((b) => !usadas.has(b)), soNoApp: app.filter((l) => !batem.has(l.id)) };
}
