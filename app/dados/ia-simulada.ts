// IA de mentira da demonstração: entende poucas frases, só para mostrar o assistente sem chave nenhuma.
import type { MensagemIa } from './ferramentas.ts';

const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const CATEGORIAS: [RegExp, string][] = [[/mercado|feira|padaria/, 'Mercado'], [/almoco|lanche|restaurante|pizza|jantar/, 'Restaurante e lanche'], [/gasolina|posto|combustivel/, 'Combustível'], [/farmacia|remedio/, 'Saúde'], [/cinema|passeio/, 'Lazer']];
let n = 0;
const chamar = (nome: string, dados: object): MensagemIa => ({ role: 'assistant', content: null, tool_calls: [{ id: `demo${++n}`, type: 'function', function: { name: nome, arguments: JSON.stringify(dados) } }] });
const dizer = (content: string): MensagemIa => ({ role: 'assistant', content });
/** "lance um café para mim" vira "café". */
const descricaoDe = (p: string) => p.trim().replace(/^(lance|lança|anota|anote|registra|registre)\s+(um|uma|o|a)?\s*/i, '').replace(/\s+(pra|para) mim$/i, '').trim() || 'gasto';
const valorDe = (p: string) => Number((/(\d[\d.]*(?:,\d{1,2})?)/.exec(p)?.[1] ?? '').replace(/\./g, '').replace(',', '.'));

export function iaSimulada(mensagens: MensagemIa[], hoje: string): MensagemIa {
  const i = mensagens.findLastIndex((m) => m.role === 'user'), pedido = mensagens[i]?.content ?? '', p = plano(pedido), depois = mensagens.slice(i + 1), ultima = depois.findLast((m) => m.role === 'tool'), mes = hoje.slice(0, 7), de = `${mes}-01`, ate = `${mes}-31`.replace(/(02)-31$/, '$1-28').replace(/(04|06|09|11)-31$/, '$1-30');
  const chamou = depois.flatMap((m) => m.tool_calls ?? []).map((c) => c.function.name), valor = valorDe(p);
  const cat = /categoria ([\p{L}]+)/u.exec(pedido), sub = /subcategoria ([\p{L}]+)/u.exec(pedido);
  // Na edição de um lançamento, o que a pessoa conta vai direto para ele: valor, categoria ou observação.
  const sistema = mensagens.find((m) => m.role === 'system')?.content ?? '', sobre = sistema.includes('Esta conversa é sobre um lançamento só');
  if (sobre && !ultima) {
    const c = CATEGORIAS.find(([r]) => r.test(p)), obs = /Observações: (.*)\.\nA pessoa/.exec(sistema)?.[1];
    return chamar('alterar_lancamentos', { refs: ['#1'], mudancas: valor > 0 ? { valor } : c ? { categoria: c[1] } : { observacoes: [obs, pedido.trim()].filter(Boolean).join('. ') } });
  }
  if (ultima) {
    const t = ultima.content ?? '';
    if (t.startsWith('Erro:')) return dizer(`Não consegui. ${t.slice(6)}`);
    if (sobre) {
      const m = (JSON.parse(depois.findLast((x) => x.tool_calls)?.tool_calls?.[0]?.function.arguments ?? '{}') as { mudancas?: Record<string, unknown> }).mudancas ?? {};
      return dizer(m['valor'] ? 'Pronto, mudei o valor.' : m['categoria'] ? `Pronto, agora está em ${String(m['categoria'])}.` : 'Anotei nas observações. Quer mudar a categoria também?\n[opções: Mercado | Restaurante e lanche | Deixar como está]');
    }
    if (t.startsWith('Feito:') && cat && sub && chamou.length === 1) return chamar('gerenciar_categorias', { acao: 'criar', nome: sub[1], dentro_de: cat[1] });
    if (t.startsWith('Feito:')) return dizer('Pronto. Se algo saiu errado, dá para desfazer logo acima.');
    if (t.includes('recusou')) return dizer('Tudo bem, não mudei nada.');
    if (chamou.at(-1) === 'abrir_relatorio') return dizer('Seu relatório está pronto, é só abrir.');
    // Pedido sem valor: pergunta valor e conta, com o que a pessoa mais usa naquilo.
    if (chamou.at(-1) === 'consultar_habitos') {
      const hb = JSON.parse(t) as { valores?: { valor: string }[]; contas?: { nome: string }[]; contas_mais_usadas?: { nome: string }[] }, o = descricaoDe(pedido);
      const valores = hb.valores?.length ? hb.valores.slice(0, 3).map((v) => v.valor) : ['R$ 5,00', 'R$ 10,00'], contas = (hb.contas?.length ? hb.contas : hb.contas_mais_usadas ?? []).slice(0, 3).map((c) => c.nome);
      return dizer(`Quanto foi o **${o}**?\n[opções: ${[...valores, 'Outro'].join(' | ')}]\nEm qual conta?\n[opções: ${(contas.length ? contas : ['Nubank']).join(' | ')}]`);
    }
    const j = JSON.parse(t) as { saidas?: string; quantidade?: number; saldo_atual?: string; previsto_no_fim_do_mes?: string; cartoes?: { nome: string; falta_pagar: string; vence_em: string }[]; lancamentos?: { ref: string; descricao: string; valor: string; data: string; situacao: string }[] };
    if (/exclu|apag/.test(p) && j.lancamentos?.length) return chamar('excluir_lancamentos', { refs: [j.lancamentos[0]!.ref] });
    if (/efetiv|marc|paguei/.test(p) && j.lancamentos?.length) return chamar('alterar_lancamentos', { refs: j.lancamentos.filter((l) => l.situacao === 'pendente' && l.data <= hoje).map((l) => l.ref).slice(0, 10), mudancas: { pago: true } });
    if (j.cartoes && /fatura|cart/.test(p)) return dizer(j.cartoes.map((c) => `**${c.nome}**: faltam **${c.falta_pagar}**, vence em ${c.vence_em.slice(8)}/${c.vence_em.slice(5, 7)}.`).join('\n'));
    if (j.saldo_atual) return dizer(`Seu saldo atual é **${j.saldo_atual}**. Até o fim do mês, a previsão é **${j.previsto_no_fim_do_mes}**.`);
    if (/venc/.test(p)) return dizer(j.lancamentos?.length ? `Ainda vencem neste mês:\n${j.lancamentos.map((l) => `- **${l.descricao}**, ${l.valor.replace('-', '')}, dia ${l.data.slice(8)}`).join('\n')}` : 'Nada a vencer neste mês.');
    return dizer(`Você gastou **${j.saidas}** em ${j.quantidade} lançamentos neste mês.`);
  }
  // Resposta às perguntas de valor e conta ("R$ 7,50 e Nubank"): lança com a descrição do pedido anterior.
  const perguntou = mensagens.slice(0, i).findLast((m) => m.role === 'assistant' && m.content)?.content ?? '', doHabito = /^Quanto foi o \*\*(.+?)\*\*\?/.exec(perguntou)?.[1];
  if (doHabito && valor > 0) return chamar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: doHabito.charAt(0).toUpperCase() + doHabito.slice(1), valor, conta: pedido.split(/ e /).at(-1)!.trim() }] });
  if (/^(lance|lanca|anota|anote|registra|registre)\b/.test(p) && !(valor > 0)) return chamar('consultar_habitos', { descricao: descricaoDe(pedido) });
  if (/relatorio|grafico/.test(p)) return chamar('abrir_relatorio', { de: `${mes.slice(0, 4)}-01-01`, ate, tipo: 'despesa', agrupar: 'categoria' });
  if (/venc/.test(p)) return chamar('consultar_lancamentos', { de: hoje, ate, situacao: 'pendentes', tipo: 'despesa' });
  if (/efetiv|marc/.test(p)) return chamar('consultar_lancamentos', { de, ate: hoje, situacao: 'pendentes', tipo: 'despesa' });
  if (/exclu|apag/.test(p)) return chamar('consultar_lancamentos', { de, ate, texto: p.replace(/.*(exclu\w*|apag\w*)\s+(o |a |os |as )?/, '').trim() });
  if (/fatura|cartao|saldo|quanto tenho/.test(p)) return chamar('consultar_saldos', {});
  if (/quanto/.test(p)) { const c = CATEGORIAS.find(([r]) => r.test(p)); return chamar('consultar_lancamentos', { de, ate, tipo: 'despesa', ...(c ? { categorias: [c[1]] } : {}) }); }
  if (/cri\w* (a )?categoria/.test(p) && cat) return chamar('gerenciar_categorias', { acao: 'criar', nome: cat[1] });
  // Gasto com o carro sem dizer o quê: pergunta com botões, e a resposta curta lança com o valor do pedido anterior.
  const escolhida = /^(combustivel|manutencao)$/.exec(p.trim()), anterior = valorDe(plano(mensagens.slice(0, i).findLast((m) => m.role === 'user')?.content ?? ''));
  if (escolhida && anterior > 0) return chamar('criar_lancamentos', { itens: [{ tipo: 'despesa', descricao: 'Carro', valor: anterior, conta: 'Nubank', categoria: escolhida[1] === 'combustivel' ? 'Combustível' : 'Manutenção' }] });
  if (valor > 0 && /carro|moto|oficina/.test(p) && !CATEGORIAS.some(([r]) => r.test(p))) return dizer(`A despesa de **${valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}** com o carro foi de combustível ou manutenção?\n[opções: Combustível | Manutenção | Outro]`);
  if (valor > 0) {
    const receita = /recebi|ganhei|salario/.test(p), c = CATEGORIAS.find(([r]) => r.test(p)), descricao = /(?:no|na|com|em|de|do|da) ([\p{L} ]+?)(?: no | na | hoje| ontem| em \d|$)/u.exec(pedido.replace(/[\d.,]+( reais)?/g, '').trim())?.[1] ?? (receita ? 'Recebimento' : 'Despesa'), vezes = /(\d+)\s*(x|vezes)/.exec(p);
    return chamar('criar_lancamentos', { itens: [{ tipo: receita ? 'receita' : 'despesa', descricao: descricao.charAt(0).toUpperCase() + descricao.slice(1), valor, conta: /cartao|credito/.test(p) ? 'Nubank (cartão)' : 'Nubank', ...(c && !receita ? { categoria: c[1] } : {}), ...(vezes ? { parcelas: Number(vezes[1]) } : {}) }] });
  }
  return dizer('Esta é a demonstração e entendo poucas frases. Tente "gastei 45,90 no mercado" ou "quanto gastei este mês?". Com a sua chave de IA configurada, dá para falar do seu jeito.');
}
