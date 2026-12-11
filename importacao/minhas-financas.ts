// Lê as exportações do Minhas Finanças.
//
// O "Extrato geral" não tem cabeçalho nem diz se a linha é entrada ou saída. Quando há também o
// relatório de "Despesas" do mesmo mês, dá para deduzir: o que está nos dois é despesa.
//
// Há um segundo modelo sem cabeçalho, com 12 colunas, em três arquivos: despesas, receitas e transferências.
// O de despesas traz as compras do cartão uma a uma, e não a fatura paga. Nele, o valor vem sem os encargos.
import { centavos, dataIso } from '../dominio/lancamento.ts';
import type { TipoLancamento } from '../dominio/tipos.ts';

export type Importado = {
  tipo: TipoLancamento | 'indefinido';
  /** true quando o tipo foi deduzido e a pessoa precisa confirmar antes de gravar. */
  confirmar: boolean;
  descricao: string;
  valor: number; // centavos, com sinal (indefinido fica positivo)
  conta: string;
  conta_destino?: string;
  cartao?: string; // em 'pagamento_fatura', o cartão pago; em 'despesa', o cartão em que a compra foi feita
  categoria?: string;
  subcategoria?: string;
  lancado_em: string;
  vence_em: string;
  efetivado_em: string | null;
  parcela?: number;
  parcelas?: number;
  recorrencia?: 'fixa' | 'parcelada';
  observacoes?: string;
  etiquetas: string[];
  divisao?: Importado[]; // compra repartida em várias categorias
};

export function lerCsv(texto: string, separador = ','): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (aspas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i++; }
      else aspas = false;
    } else if (c === '"') aspas = true;
    else if (c === separador) { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some(Boolean));
}

// Bytes 0x80–0x9F quando o arquivo foi lido como Windows-1252.
const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

/** Desfaz "DescriÃ§Ã£o" → "Descrição". Se o texto já estiver certo, devolve igual. */
export function corrigirAcentos(texto: string): string {
  if (!/[ÃÂâ]/.test(texto)) return texto;
  const bytes: number[] = [];
  for (const c of texto) {
    const n = c.codePointAt(0)!;
    const w = CP1252.indexOf(c);
    if (n < 256) bytes.push(n); else if (w >= 0) bytes.push(0x80 + w); else return texto;
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); } catch { return texto; }
}

const limpo = (s: string | undefined) => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t && t !== '-' ? t : undefined; };

function separarParcela(descricao: string) {
  const m = /^(.*\S)\s+(\d{1,3})\/(\d{1,3})$/.exec(descricao);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > Number(m[3])) return { descricao };
  return { descricao: m[1]!, parcela: Number(m[2]), parcelas: Number(m[3]) };
}

export function lerDespesas(texto: string): Importado[] {
  const [cab, ...linhas] = lerCsv(corrigirAcentos(texto.replace(/^\uFEFF/, '')));
  const onde = (nome: string) => { const i = cab?.indexOf(nome) ?? -1; if (i < 0) throw new Error(`O arquivo de despesas não tem a coluna "${nome}"`); return i; };
  const c = {
    descricao: onde('Descrição'), valor: onde('Valor'), encargos: onde('Encargos'), lancamento: onde('Lançamento'), vencimento: onde('Vencimento'),
    efetivacao: onde('Efetivação'), recorrencia: onde('Recorrência'), categoria: onde('Categoria'), subcategoria: onde('Subcategoria'),
    cartao: onde('Cartão'), conta: onde('Conta'), observacoes: onde('Observações'), tags: onde('Tags'),
  };
  return linhas.map((l, n) => {
    try {
      const cartao = limpo(l[c.cartao]);
      const efetivacao = limpo(l[c.efetivacao]);
      const rec = l[c.recorrencia] ?? '';
      return {
        tipo: cartao ? 'pagamento_fatura' : 'despesa', confirmar: false,
        ...separarParcela(limpo(l[c.descricao]) ?? 'Sem descrição'),
        valor: -(centavos(l[c.valor]!) + centavos(l[c.encargos] || '0')),
        conta: limpo(l[c.conta]) ?? 'Sem conta', cartao,
        categoria: limpo(l[c.categoria]), subcategoria: limpo(l[c.subcategoria]),
        lancado_em: dataIso(l[c.lancamento]!), vence_em: dataIso(l[c.vencimento]!),
        efetivado_em: efetivacao ? dataIso(efetivacao) : null,
        recorrencia: rec.startsWith('Fixa') ? 'fixa' : rec.startsWith('Parcelada') ? 'parcelada' : undefined,
        observacoes: limpo(l[c.observacoes]),
        etiquetas: (l[c.tags] ?? '').split(/[;,]/).map((t) => t.trim()).filter(Boolean),
      };
    } catch (e) { throw new Error(`Despesas, linha ${n + 2}: ${(e as Error).message}`); }
  });
}

/** Arquivos sem cabeçalho que já se sabe o que são, pelo nome ou por terem compras de cartão ou conta de destino. */
export type Tipadas = { despesa?: string | null; receita?: string | null; transferencia?: string | null };

/** Linhas sem cabeçalho. As 11 primeiras colunas são iguais nos dois modelos; a 12ª é o nome original, que não é usado. */
function lerLinhas(texto: string, tipo: 'indefinido' | keyof Tipadas = 'indefinido'): Importado[] {
  const onde = { indefinido: 'Extrato', despesa: 'Despesas', receita: 'Receitas', transferencia: 'Transferências' }[tipo];
  return lerCsv(corrigirAcentos(texto.replace(/^\uFEFF/, ''))).map((l, n) => {
    if (l.length !== 11 && l.length !== 12) throw new Error(`${onde}, linha ${n + 1}: esperava 11 ou 12 colunas, veio ${l.length}`);
    try {
      // O destino vem junto da origem (11 colunas) ou na coluna seguinte (12 colunas).
      const [origem, junto] = l[7]!.split('➞').map((s) => s.trim()), destino = junto || (l.length === 12 ? limpo(l[8]) : undefined);
      if (tipo === 'transferencia' && !destino) throw new Error('falta a conta de destino');
      const valor = centavos(l[1]!), cartao = l.length === 12 ? limpo(l[9]) : undefined;
      return {
        tipo: destino ? 'transferencia' : tipo, confirmar: !destino && tipo === 'indefinido',
        ...separarParcela(limpo(l[0]) ?? 'Sem descrição'),
        // Nas despesas, valor negativo no arquivo é estorno: entra positivo e abate a despesa.
        valor: destino || tipo === 'despesa' ? -valor : valor, conta: origem || 'Sem conta', conta_destino: destino, cartao,
        categoria: limpo(l[5]), subcategoria: limpo(l[6]), recorrencia: /^fixa\b/i.test(l[5] ?? '') ? 'fixa' : undefined,
        lancado_em: dataIso(l[2]!), vence_em: dataIso(l[3]!), efetivado_em: l[4] ? dataIso(l[4]) : null,
        observacoes: limpo(l[10]), etiquetas: cartao ? [cartao] : [],
      };
    } catch (e) { throw new Error(`${onde}, linha ${n + 1}: ${(e as Error).message}`); }
  });
}

/** Junta os arquivos sem duplicar. O relatório de despesas com cabeçalho manda, porque tem mais detalhes. */
export function combinar(extrato: string | null, despesas: string | null, tipadas: Tipadas = {}): Importado[] {
  const certas = (['despesa', 'receita', 'transferencia'] as const).flatMap((t) => (tipadas[t] ? lerLinhas(tipadas[t], t) : []));
  // Com as compras do cartão uma a uma, a fatura paga seria a mesma despesa de novo.
  const fatura = (conta: string, cartao: string, vence_em: string) => `${conta}|${cartao}|${vence_em.slice(0, 7)}`;
  const detalhadas = new Set(certas.filter((i) => i.cartao).map((i) => fatura(i.conta, i.cartao!, i.vence_em)));
  const saidas = (despesas ? lerDespesas(despesas) : []).filter((d) => !d.cartao || !detalhadas.has(fatura(d.conta, d.cartao, d.vence_em)));
  const livres = new Set(saidas);
  const meses = new Set([...saidas, ...certas.filter((i) => i.tipo === 'despesa')].map((d) => d.vence_em.slice(0, 7)));
  const final: Importado[] = [];

  const mesmo = (d: Importado, e: Importado) => d.descricao === e.descricao && d.conta === e.conta && d.conta_destino === e.conta_destino && d.vence_em === e.vence_em
    && d.parcela === e.parcela && d.efetivado_em === e.efetivado_em;

  // O que o extrato repete de um arquivo que já diz o tipo não entra de novo.
  const semPar = new Set(certas);
  const doExtrato = (extrato ? lerLinhas(extrato) : []).filter((e) => {
    if (e.tipo !== 'transferencia' && detalhadas.has(fatura(e.conta, e.descricao, e.vence_em))) return false;
    const par = [...semPar].find((c) => mesmo(c, e) && Math.abs(c.valor) === Math.abs(e.valor));
    return !par || !semPar.delete(par);
  });
  const linhas = [...certas, ...doExtrato];
  const pendentes: Importado[] = [];
  // Primeiro os pares exatos, para a busca por compra dividida não consumir linha de outra compra.
  for (const e of linhas) {
    if (e.tipo === 'transferencia') { final.push(e); continue; }
    const par = [...livres].find((d) => mesmo(d, e) && Math.abs(d.valor) === Math.abs(e.valor));
    if (par) { livres.delete(par); final.push(par); } else pendentes.push(e);
  }
  for (const e of pendentes) {
    const partes = [...livres].filter((d) => mesmo(d, e) && d.lancado_em === e.lancado_em);
    if (partes.length > 1 && partes.reduce((s, d) => s + d.valor, 0) === -Math.abs(e.valor)) {
      partes.forEach((p) => livres.delete(p));
      final.push({ ...e, tipo: 'despesa', confirmar: false, valor: -Math.abs(e.valor), categoria: undefined, subcategoria: undefined, divisao: partes });
    } else if (e.tipo === 'indefinido' && meses.has(e.vence_em.slice(0, 7))) {
      final.push({ ...e, tipo: 'receita' }); // mês coberto pelas despesas e a linha não está lá
    } else final.push(e);
  }
  return [...final, ...livres].sort((a, b) => a.vence_em.localeCompare(b.vence_em));
}
