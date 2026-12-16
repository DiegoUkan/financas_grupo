// Respostas prontas nas perguntas da IA. Cada linha "[opções: A | B | C]" vira botões da pergunta que vem antes dela.

export type Pergunta = { texto: string; opcoes: string[] };

const LINHA = /^(.*?)\s*\[\s*op[çc](?:õ|o)es\s*:\s*([^\]]+)\]\s*$/i;

/** Divide a mensagem em partes; a última pode não ter opções (o texto depois das perguntas). */
export function separarOpcoes(texto: string): Pergunta[] {
  const partes: Pergunta[] = [];
  let atual: string[] = [];
  for (const l of texto.split('\n')) {
    const m = LINHA.exec(l);
    if (!m) { atual.push(l); continue; }
    if (m[1]!.trim()) atual.push(m[1]!);
    const opcoes = m[2]!.split('|').map((o) => o.replace(/\*\*/g, '').trim()).filter(Boolean).slice(0, 5);
    partes.push({ texto: atual.join('\n').trim(), opcoes });
    atual = [];
  }
  const resto = atual.join('\n').trim();
  if (resto || !partes.length) partes.push({ texto: resto, opcoes: [] });
  return partes;
}

/** "Outro" abre a caixa de texto em vez de mandar. */
export const ehOutro = (o: string) => /^outr[oa]s?\b|^nenhum/i.test(o);

/** As escolhas de várias perguntas numa resposta só: "R$ 1,70 e Nubank", "A, B e C". */
export const juntar = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);
