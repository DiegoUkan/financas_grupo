// Lê as exportações do Minhas Finanças.
//
// O "Extrato geral" não tem cabeçalho nem diz se a linha é entrada ou saída. Quando há também o
// relatório de "Despesas" do mesmo mês, dá para deduzir: o que está nos dois é despesa.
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
  cartao?: string;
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

export function lerCsv(texto: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (aspas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i++; }
      else aspas = false;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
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

function lerExtrato(texto: string): Importado[] {
  return lerCsv(corrigirAcentos(texto.replace(/^\uFEFF/, ''))).map((l, n) => {
    if (l.length !== 11) throw new Error(`Extrato, linha ${n + 1}: esperava 11 colunas, veio ${l.length}`);
    try {
      const [origem, destino] = l[7]!.split('➞').map((s) => s.trim());
      const valor = centavos(l[1]!);
      return {
        tipo: destino ? 'transferencia' : 'indefinido', confirmar: !destino,
        ...separarParcela(limpo(l[0]) ?? 'Sem descrição'),
        valor: destino ? -valor : valor, conta: origem || 'Sem conta', conta_destino: destino,
        categoria: limpo(l[5]), subcategoria: limpo(l[6]), recorrencia: /^fixa\b/i.test(l[5] ?? '') ? 'fixa' : undefined,
        lancado_em: dataIso(l[2]!), vence_em: dataIso(l[3]!), efetivado_em: l[4] ? dataIso(l[4]) : null,
        observacoes: limpo(l[10]), etiquetas: [],
      };
    } catch (e) { throw new Error(`Extrato, linha ${n + 1}: ${(e as Error).message}`); }
  });
}

/** Junta os dois arquivos sem duplicar. O relatório de despesas manda, porque tem mais detalhes. */
export function combinar(extrato: string | null, despesas: string | null): Importado[] {
  const saidas = despesas ? lerDespesas(despesas) : [];
  const livres = new Set(saidas);
  const meses = new Set(saidas.map((d) => d.vence_em.slice(0, 7)));
  const final: Importado[] = [];

  const mesmo = (d: Importado, e: Importado) => d.descricao === e.descricao && d.conta === e.conta && d.vence_em === e.vence_em
    && d.parcela === e.parcela && d.efetivado_em === e.efetivado_em;

  const linhas = extrato ? lerExtrato(extrato) : [];
  const pendentes: Importado[] = [];
  // Primeiro os pares exatos, para a busca por compra dividida não consumir linha de outra compra.
  for (const e of linhas) {
    if (e.tipo === 'transferencia') { final.push(e); continue; }
    const par = [...livres].find((d) => mesmo(d, e) && Math.abs(d.valor) === Math.abs(e.valor));
    if (par) { livres.delete(par); final.push(par); } else pendentes.push(e);
  }
  for (const e of pendentes) {
    const partes = [...livres].filter((d) => mesmo(d, e) && d.lancado_em === e.lancado_em);
    if (partes.length > 1 && partes.reduce((s, d) => s + d.valor, 0) === -e.valor) {
      partes.forEach((p) => livres.delete(p));
      final.push({ ...e, tipo: 'despesa', confirmar: false, valor: -e.valor, categoria: undefined, subcategoria: undefined, divisao: partes });
    } else if (meses.has(e.vence_em.slice(0, 7))) {
      final.push({ ...e, tipo: 'receita' }); // mês coberto pelas despesas e a linha não está lá
    } else final.push(e);
  }
  return [...final, ...livres].sort((a, b) => a.vence_em.localeCompare(b.vence_em));
}
