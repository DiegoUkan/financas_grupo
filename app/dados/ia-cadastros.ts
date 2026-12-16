// Ferramentas da IA para tudo que não é lançamento: categorias, contas e cartões, faturas, orçamentos, metas e a leitura dos cadastros.
// As regras são as mesmas das telas, para o resultado ser igual ao que a pessoa faria à mão.
import { BANDEIRAS, bancoPeloNome } from '../../dominio/bancos.ts';
import { resumoDaFatura } from '../../dominio/cartao.ts';
import { CORES } from '../../dominio/categorias-sugeridas.ts';
import { montarParcelamento, montarReajuste, mudarDeFatura, mudarRegra } from '../../dominio/fatura.ts';
import { dividir, montarTransferencia, novoLancamento, reais } from '../../dominio/lancamento.ts';
import { diaCurto, fimDoMes, inicioDoMes, nomeDoMes, somarMeses } from '../../dominio/mes.ts';
import { moverConta } from '../../dominio/mover.ts';
import { saldoDaConta } from '../../dominio/saldo.ts';
import { TIPOS_CONTA, type Categoria, type Conta, type Deposito, type Fatura, type Meta, type Operacao, type Orcamento, type TipoConta } from '../../dominio/tipos.ts';
import { plano } from '../../dominio/visao.ts';
import { COR, ICONE } from '../ui/nomes.ts';
import { CHEIOS } from '../ui/simbolos.ts';
import {
  achar, alvos, categoria, centavosComSinal, centavosDe, conta, dia, ehCartao, escolha, espacoParaCriar, Falha, funcao, linhaDoPlano, lista, mesDe, modo, nomeCategoria, nomeConta, nomeEspaco,
  nomes, numero, pode, propor, referencia, rotulo, seriesDe, sim, situacao, texto, textoDe, type Acesso, type Args, type Resultado,
} from './ia-base.ts';
import { atualizar, criar, excluir, novoId } from './servidor.ts';

const TIPOS_CADASTRO = ['categorias', 'contas', 'cartoes', 'orcamentos', 'metas', 'fixas', 'espacos', 'icones'] as const;
const NOME_TIPO: Record<TipoConta, string> = { corrente: 'Conta corrente', poupanca: 'Poupança', dinheiro: 'Dinheiro', investimento: 'Investimento', beneficio: 'Vale ou benefício', cartao: 'Cartão de crédito', outro: 'Outra' };
const ICONES = Object.keys(CHEIOS);
const NOMES_COR = Object.values(COR).join(', ').toLowerCase();

export const CADASTROS = [
  funcao('consultar_cadastros', 'Lê os cadastros com todos os detalhes: categorias e subcategorias (cor, ícone, onde aparecem), contas, cartões (limite, fechamento, vencimento, conta que paga), orçamentos, metas, contas fixas e parcelamentos (com a referência # da próxima ocorrência), espaços, e os ícones e cores que existem.', {
    tipos: { type: 'array', items: escolha(TIPOS_CADASTRO), description: 'O que ler. Pode pedir vários' }, arquivadas: sim('Inclui os arquivados e os que já acabaram'),
  }, ['tipos']),
  funcao('gerenciar_categorias', 'Cria, altera, arquiva, desarquiva, exclui ou junta categorias e subcategorias. São da família toda: mudar vale para todos.', {
    acao: escolha(['criar', 'alterar', 'arquivar', 'desarquivar', 'excluir', 'juntar']),
    categoria: texto('A categoria existente (todas as ações menos criar). Subcategoria de nome repetido: "Mãe › Filha"'),
    nome: texto('Ao criar, ou o nome novo ao alterar'), nomes: lista('Para criar várias de uma vez, com o mesmo tipo e a mesma mãe'),
    tipo: escolha(['despesa', 'receita'], 'Ao criar. Sem isso, o da mãe, ou despesa'),
    dentro_de: texto('A categoria mãe, para ser subcategoria. Ao alterar, "nenhuma" a torna principal'),
    cor: texto(`#RRGGBB ou: ${NOMES_COR}. Subcategoria sem cor usa a da mãe`),
    icone: texto('Nome do ícone (em português ou o código, como local_gas_station). A lista está em consultar_cadastros tipos ["icones"]'),
    aparece_em: lista('Espaços em que ela aparece para escolher. Lista vazia: todos'),
    juntar_com: texto('Na ação juntar: a categoria que fica com os lançamentos, fixas, orçamentos e subcategorias'),
  }, ['acao']),
  funcao('gerenciar_contas', 'Cria, altera, arquiva, desarquiva, exclui, reajusta o saldo ou move para outro espaço uma conta ou um cartão de crédito.', {
    acao: escolha(['criar', 'alterar', 'arquivar', 'desarquivar', 'excluir', 'reajustar_saldo', 'mover_espaco']),
    conta: texto('A conta ou o cartão existente (todas as ações menos criar)'), nome: texto('Ao criar, ou o nome novo ao alterar'),
    tipo: escolha(TIPOS_CONTA, 'Ao criar. cartao é cartão de crédito'), espaco: texto('Ao criar ou mover: o espaço. Sem isso, o primeiro marcado da pessoa'),
    saldo_inicial: numero('Em reais, pode ser negativo. Muda o saldo de todos os meses'), no_total: sim('Soma no saldo total'), principal: sim('Já vem escolhida ao lançar'), cor: texto(`#RRGGBB ou: ${NOMES_COR}`),
    saldo_real: numero('Em reajustar_saldo: o saldo que o banco mostra agora'), como: escolha(['ajuste', 'saldo_inicial'], 'Em reajustar_saldo. ajuste (padrão): uma linha hoje, que não é receita nem despesa. saldo_inicial: muda todos os meses'),
    limite: numero('Cartão: limite em reais'), dia_vencimento: { type: 'integer', description: 'Cartão: dia do vencimento' }, fechamento: escolha(['dias_antes', 'dia_fixo'], 'Cartão: regra do fechamento'),
    fechamento_valor: { type: 'integer', description: 'Cartão: quantos dias antes do vencimento fecha, ou o dia fixo' }, conta_pagamento: texto('Cartão: conta que paga a fatura'),
    bandeira: escolha(BANDEIRAS.map((b) => b.id)), final_cartao: texto('Cartão: 4 últimos números'), vencimento_util: sim('Cartão: vencimento em fim de semana ou feriado passa para o próximo dia útil'),
  }, ['acao']),
  funcao('gerenciar_fatura', 'Mexe na fatura de um cartão: reajustar o valor, parcelar, passar compras para a fatura seguinte, mudar as datas só desta fatura ou reabrir (desfazer o pagamento). Para pagar, use pagar_fatura.', {
    acao: escolha(['reajustar', 'parcelar', 'mover_compras', 'mudar_datas', 'reabrir']), cartao: texto('Nome do cartão'), mes: texto('Mês do vencimento da fatura, AAAA-MM. Sem isso, o mês atual'),
    valor_real: numero('reajustar: o valor certo da fatura, em reais'), categoria: texto('reajustar e parcelar: categoria da linha criada'),
    vezes: { type: 'integer', description: 'parcelar: de 1 a 48' }, parcela: numero('parcelar: valor de cada parcela com juros, se o banco informou'), entrada: numero('parcelar: entrada paga agora'), conta_entrada: texto('parcelar: conta de onde sai a entrada'), data_entrada: texto('parcelar: AAAA-MM-DD'),
    primeira: escolha(['proxima', 'atual'], 'parcelar: em qual fatura cai a primeira parcela'), refs: lista('mover_compras: as compras desta fatura (#) que passam para a seguinte'), todas: sim('mover_compras: a fatura inteira'),
    fecha_em: texto('mudar_datas: AAAA-MM-DD'), vence_em: texto('mudar_datas: AAAA-MM-DD, no mesmo mês'),
  }, ['acao', 'cartao']),
  funcao('gerenciar_orcamentos', 'Cria, altera ou exclui um limite de gasto por mês.', {
    acao: escolha(['criar', 'alterar', 'excluir']), orcamento: texto('O orçamento existente, pelo nome (alterar e excluir)'), categorias: lista('Categorias de despesa. A principal já inclui as subcategorias'), valor: numero('Limite por mês, em reais'), nome: texto('Opcional'),
    espaco: texto('Ao criar: o espaço. "conjunto" soma os espaços marcados num valor só. Ao alterar ou excluir: escolhe entre orçamentos de mesmo nome'), base: escolha(['caixa', 'compra'], 'caixa (padrão): compra no cartão conta no mês da fatura. compra: no mês da compra'),
    a_partir_de: texto('AAAA-MM. Sem isso, o mês aberto no app. Os meses anteriores continuam como estavam'), todos_os_meses: sim('Excluir: apaga também dos meses anteriores'),
  }, ['acao']),
  funcao('gerenciar_metas', 'Cria, altera ou exclui uma meta de economia, ou guarda e retira dinheiro dela.', {
    acao: escolha(['criar', 'alterar', 'excluir', 'guardar', 'retirar']), meta: texto('A meta existente (todas as ações menos criar)'), nome: texto('Ao criar, ou o nome novo'), valor: numero('Objetivo, em reais'), valor_inicial: numero('Quanto já tinha antes de criar a meta'),
    prazo: texto('AAAA-MM-DD. Vazio tira o prazo'), conta: texto('Conta onde o dinheiro da meta fica. "nenhuma" desliga'), espaco: texto('Ao criar. "conjunto" para ser da família'), cor: texto(`#RRGGBB ou: ${NOMES_COR}`), icone: texto('Nome do ícone'),
    quantia: numero('guardar e retirar: em reais'), data: texto('guardar e retirar: AAAA-MM-DD. Sem isso, hoje'), outra_conta: texto('guardar: de onde sai o dinheiro. retirar: para onde vai. Com isso, vira uma transferência com a conta da meta'), observacao: texto('Opcional'),
  }, ['acao']),
];

// Cores e ícones aceitam o nome em português, como na tela.
function corDe(v: unknown): string {
  const t = String(v ?? '').trim(), p = plano(t).replace(/-/g, ' ');
  if (/^#[0-9a-f]{6}$/i.test(t)) return t.toLowerCase();
  const achada = Object.entries(COR).find(([, n]) => plano(n) === p) ?? (p ? Object.entries(COR).find(([, n]) => plano(n).startsWith(p)) : undefined);
  if (achada) return achada[0];
  throw new Falha(`A cor "${t}" não existe. Use #RRGGBB ou: ${NOMES_COR}.`);
}
function iconeDe(v: unknown): string {
  const t = String(v ?? '').trim(), p = plano(t);
  const achado = ICONES.find((i) => i === t) ?? ICONES.find((i) => plano(ICONE[i] ?? '') === p) ?? ICONES.find((i) => i === p.replace(/\s+/g, '_')) ?? (p ? ICONES.find((i) => plano(ICONE[i] ?? '').startsWith(p)) : undefined);
  if (achado) return achado;
  throw new Falha(`O ícone "${t}" não existe. Opções: ${ICONES.map((i) => `${i} (${ICONE[i] ?? i})`).join(', ')}.`);
}
const espacosLista = (a: Acesso, v: unknown) => (nomes(v).some((n) => /^tod/i.test(plano(n))) ? [] : nomes(v).map((n) => achar(a.todos, (e) => nomeEspaco(a, e.id), n, 'O espaço').id));
const donoDoEspaco = (a: Acesso, id: string) => a.todos.find((e) => e.id === id)?.dono ?? a.ctx.pessoaId;
const nenhuma = (v: unknown) => /^(nenhum|nenhuma|sem|principal|null|)$/.test(plano(String(v ?? '')));
const semMudanca = () => new Falha('Nenhuma mudança informada.');
/** Sem um espaço em que possa mexer, a pessoa só consegue olhar. */
function mexivel<T extends { espaco_id: string; nome: string }>(a: Acesso, x: T): T {
  if (!pode(a, x.espaco_id)) throw new Falha(`${x.nome} está no espaço ${nomeEspaco(a, x.espaco_id)}, que a pessoa só pode ver.`);
  return x;
}

export async function executarCadastro(nome: string, x: Args, a: Acesso, total: boolean, h: string): Promise<Resultado | null> {
  switch (nome) {
    case 'consultar_cadastros': return consultar(a, x, h);
    case 'gerenciar_categorias': return categorias(a, x, total);
    case 'gerenciar_contas': return contas(a, x, total, h);
    case 'gerenciar_fatura': return fatura(a, x, total, h);
    case 'gerenciar_orcamentos': return orcamentos(a, x, total);
    case 'gerenciar_metas': return metas(a, x, total, h);
    default: return null;
  }
}

// ——— Leitura

async function consultar(a: Acesso, x: Args, h: string): Promise<Resultado> {
  const tipos = nomes(x['tipos']).filter((t) => (TIPOS_CADASTRO as readonly string[]).includes(t)), todos = x['arquivadas'] === true, ativo = (v: { arquivada: boolean }) => todos || !v.arquivada, saida: Record<string, unknown> = {};
  if (!tipos.length) throw new Falha(`Diga o que ler: ${TIPOS_CADASTRO.join(', ')}.`);
  const onde = (id: string) => (a.todos.length > 1 ? { espaco: id === a.familia ? 'conjunto' : nomeEspaco(a, id) } : {}), soVer = (id: string) => (pode(a, id) ? {} : { so_ver: true });
  const espacos = (ids: string[]) => (ids.length ? { aparece_so_em: ids.map((e) => nomeEspaco(a, e)) } : {});
  for (const t of tipos) {
    if (t === 'categorias') saida[t] = a.categorias.filter((c) => !c.pai_id && ativo(c)).map((m) => ({
      nome: m.nome, tipo: m.tipo, cor: COR[m.cor ?? ''] ?? m.cor, icone: m.icone, ...(m.arquivada ? { arquivada: true } : {}), ...espacos(m.espacos),
      subcategorias: a.categorias.filter((f) => f.pai_id === m.id && ativo(f)).map((f) => ({ nome: f.nome, ...(f.cor ? { cor: COR[f.cor] ?? f.cor } : {}), ...(f.icone ? { icone: f.icone } : {}), ...(f.arquivada ? { arquivada: true } : {}), ...espacos(f.espacos) })),
    }));
    if (t === 'contas') saida[t] = a.contas.filter((c) => c.tipo !== 'cartao' && ativo(c)).map((c) => ({ nome: rotulo(a, c), tipo: NOME_TIPO[c.tipo], saldo_inicial: reais(c.saldo_inicial), soma_no_total: c.no_total, ...(c.principal ? { padrao: true } : {}), cor: COR[c.cor ?? ''] ?? c.cor, ...(c.arquivada ? { arquivada: true } : {}), ...onde(c.espaco_id), ...soVer(c.espaco_id) }));
    if (t === 'cartoes') saida[t] = a.contas.filter((c) => c.tipo === 'cartao' && ativo(c)).map((c) => ({
      nome: rotulo(a, c), limite: reais(c.limite ?? 0), vence_dia: c.dia_vencimento, fecha: c.fechamento_regra === 'dia_fixo' ? `todo dia ${c.fechamento_valor}` : `${c.fechamento_valor} dias antes do vencimento`, vencimento_em_dia_util: c.vencimento_util,
      paga_com: c.conta_pagamento_id ? nomeConta(a, c.conta_pagamento_id) : null, bandeira: c.bandeira, final: c.final_cartao, ...(c.arquivada ? { arquivado: true } : {}), ...onde(c.espaco_id), ...soVer(c.espaco_id),
    }));
    if (t === 'orcamentos') saida[t] = a.orcamentos.filter((o) => todos || !o.mes_fim || o.mes_fim >= a.mes).map((o) => ({
      nome: o.nome, categorias: o.categoria_ids.map((id) => nomeCategoria(a, id)), limite_por_mes: reais(o.valor), conta_compra_no_cartao: o.base === 'compra' ? 'no mês da compra' : 'no mês da fatura', desde: o.mes_inicio, ...(o.mes_fim ? { ate: o.mes_fim } : {}),
      ...(o.espacos.length ? { conjunto_de: o.espacos.map((e) => nomeEspaco(a, e)) } : onde(o.espaco_id)), ...soVer(o.espaco_id),
    }));
    if (t === 'metas') saida[t] = a.metas.map((m) => ({ nome: m.nome, objetivo: reais(m.valor_alvo), ja_tinha: reais(m.valor_inicial), guardado: reais(a.depositos.filter((d) => d.meta_id === m.id).reduce((s, d) => s + d.valor, m.valor_inicial)), prazo: m.prazo, conta: m.conta_id ? nomeConta(a, m.conta_id) : null, ...(m.concluida_em ? { alcancada_em: m.concluida_em } : {}), cor: COR[m.cor ?? ''] ?? m.cor, icone: m.icone, ...onde(m.espaco_id), ...soVer(m.espaco_id) }));
    if (t === 'fixas') {
      // A próxima ocorrência de cada uma, para a IA poder mudar "esta e as próximas" pela referência.
      const ss = await seriesDe(a), ids = a.todos.map((e) => e.id), ls = await a.s.lancamentos(ids, { de: inicioDoMes(somarMeses(h.slice(0, 7), -1)), ate: fimDoMes(somarMeses(h.slice(0, 7), 4)) });
      const proxima = (id: string) => { const delas = ls.filter((l) => l.serie_id === id && l.valor !== 0).sort((p, q) => p.vence_em.localeCompare(q.vence_em)), l = delas.find((y) => y.vence_em >= h && (!y.efetivado_em || ehCartao(a, y.conta_id))) ?? delas.at(-1); return l ? { proxima: { ref: referencia(a, l), vence_em: l.vence_em, situacao: situacao(a, l), ...(l.parcela && l.parcelas ? { parcela: `${l.parcela}/${l.parcelas}` } : {}) } } : {}; };
      const base = (s: (typeof ss)[number]) => ({ descricao: s.descricao, tipo: s.lancamento_tipo, valor: reais(Math.abs(s.valor)), conta: nomeConta(a, s.conta_id), ...(s.conta_destino_id ? { para: nomeConta(a, s.conta_destino_id) } : {}), ...(s.categoria_id ? { categoria: nomeCategoria(a, s.categoria_id) } : {}), ...onde(s.espaco_id), ...proxima(s.id) });
      saida['fixas'] = ss.filter((s) => s.tipo === 'fixa' && (todos || s.ativa)).map((s) => ({ ...base(s), frequencia: s.frequencia, desde: s.inicia_em, ...(s.termina_em ? { ate: s.termina_em } : {}), ...(s.ativa ? {} : { encerrada: true }) }));
      saida['parcelamentos'] = ss.filter((s) => s.tipo === 'parcelada').map((s) => ({ ...base(s), parcelas: s.parcelas })).filter((s) => todos || 'proxima' in s);
    }
    if (t === 'espacos') saida[t] = a.todos.map((e) => ({ nome: nomeEspaco(a, e.id), acesso: e.nivel === 'dono' ? 'dono' : e.nivel === 'mexer' ? 'pode mexer' : 'só ver', marcado_na_tela: a.vendo.some((v) => v.id === e.id) }));
    if (t === 'icones') { saida[t] = ICONES.map((i) => `${i} (${ICONE[i] ?? i})`); saida['cores'] = Object.entries(COR).map(([hex, n]) => `${n.toLowerCase()} ${hex}`); }
  }
  return { texto: JSON.stringify(saida) };
}

// ——— Categorias

const descreverCategoria = (a: Acesso, c: Categoria) => [
  c.tipo === 'despesa' ? 'Despesa' : 'Receita', c.pai_id ? `dentro de ${nomeCategoria(a, c.pai_id)}` : 'principal', c.cor && `cor ${(COR[c.cor] ?? c.cor).toLowerCase()}`, c.icone && `ícone ${(ICONE[c.icone] ?? c.icone).toLowerCase()}`,
  c.espacos.length ? `só em ${c.espacos.map((e) => nomeEspaco(a, e)).join(', ')}` : null, c.arquivada && 'arquivada',
].filter(Boolean).join(', ');
const repetida = (a: Acesso, c: Pick<Categoria, 'id' | 'tipo' | 'pai_id' | 'nome'>) => a.categorias.some((x) => x.id !== c.id && x.tipo === c.tipo && x.pai_id === c.pai_id && plano(x.nome) === plano(c.nome));

async function categorias(a: Acesso, x: Args, total: boolean): Promise<Resultado> {
  const acao = String(x['acao'] ?? '');
  if (acao === 'criar') {
    const pedidos = nomes(x['nomes']).length ? nomes(x['nomes']) : nomes(x['nome']), tipoPedido = x['tipo'] === 'receita' || x['tipo'] === 'despesa' ? x['tipo'] : undefined;
    if (!pedidos.length) throw new Falha('Falta o nome da categoria.');
    if (pedidos.length > 30) throw new Falha('No máximo 30 categorias por vez.');
    const mae = x['dentro_de'] && !nenhuma(x['dentro_de']) ? categoria(a, x['dentro_de'], tipoPedido) : null, tipo = tipoPedido ?? mae?.tipo ?? 'despesa';
    if (mae?.pai_id) throw new Falha(`${mae.nome} já é subcategoria. A mãe precisa ser uma categoria principal.`);
    const maes = a.categorias.filter((c) => c.tipo === tipo && !c.pai_id && !c.arquivada).length, novas: Categoria[] = [];
    for (const [i, p] of pedidos.entries()) {
      const c: Categoria = { id: novoId(), espaco_id: a.familia, nome: textoDe(p, 60), tipo, pai_id: mae?.id ?? null, cor: x['cor'] ? corDe(x['cor']) : mae ? null : CORES[(maes + i) % CORES.length]!, icone: x['icone'] ? iconeDe(x['icone']) : mae ? null : 'category', arquivada: false, espacos: x['aparece_em'] !== undefined ? espacosLista(a, x['aparece_em']) : (mae?.espacos ?? []), conferir: false };
      if (!c.nome) throw new Falha('Falta o nome da categoria.');
      if (repetida(a, c) || novas.some((n) => plano(n.nome) === plano(c.nome))) throw new Falha(`Já existe a categoria ${c.nome}${mae ? ` dentro de ${mae.nome}` : ''}.`);
      novas.push(c);
    }
    return propor({ modo: 'direto', verbo: 'Criar', aviso: novas.length === 1 ? 'Categoria criada' : `${novas.length} categorias criadas`, linhas: novas.map((c) => ({ titulo: c.nome, detalhe: descreverCategoria(a, c) })), ops: novas.map((c) => criar('categorias', c)) });
  }
  if (!x['categoria']) throw new Falha('Diga qual categoria, no campo categoria.');
  const c = categoria(a, x['categoria'], undefined, true), filhas = a.categorias.filter((f) => f.pai_id === c.id), mae = c.pai_id ? a.categorias.find((m) => m.id === c.pai_id) : undefined;
  if (acao === 'alterar') {
    const d: Categoria = { ...c, conferir: false };
    if (x['tipo'] && x['tipo'] !== c.tipo) throw new Falha('O tipo de uma categoria não muda. Crie outra do tipo certo.');
    if (x['nome'] !== undefined) { d.nome = textoDe(x['nome'], 60); if (!d.nome) throw new Falha('O nome não pode ficar vazio.'); }
    if (x['dentro_de'] !== undefined) {
      if (nenhuma(x['dentro_de'])) Object.assign(d, { pai_id: null, cor: d.cor ?? mae?.cor ?? CORES[0], icone: d.icone ?? mae?.icone ?? 'category' });
      else {
        const nova = categoria(a, x['dentro_de'], c.tipo);
        if (nova.id === c.id || nova.pai_id) throw new Falha(`${nova.nome} não pode ser mãe: escolha uma categoria principal diferente desta.`);
        if (filhas.length) throw new Falha(`${c.nome} tem subcategorias e não pode ficar dentro de outra. Para unir as duas, use juntar.`);
        d.pai_id = nova.id;
      }
    }
    if (x['cor'] !== undefined) d.cor = x['cor'] ? corDe(x['cor']) : d.pai_id ? null : d.cor;
    if (x['icone'] !== undefined) d.icone = x['icone'] ? iconeDe(x['icone']) : d.pai_id ? null : d.icone;
    if (x['aparece_em'] !== undefined) d.espacos = espacosLista(a, x['aparece_em']);
    if (repetida(a, d)) throw new Falha(`Já existe a categoria ${d.nome}${d.pai_id ? ` dentro de ${nomeCategoria(a, d.pai_id)}` : ''}.`);
    const antes = descreverCategoria(a, c), agora = descreverCategoria(a, d);
    if (d.nome === c.nome && antes === agora && d.espacos.join() === c.espacos.join()) throw semMudanca();
    return propor({ modo: modo(total), verbo: 'Alterar', pergunta: `Alterar a categoria ${c.nome}?`, aviso: 'Categoria salva', linhas: [{ titulo: d.nome, detalhe: agora, antes: [d.nome !== c.nome && c.nome, antes !== agora && antes].filter(Boolean).join(', ') || undefined }], ops: [atualizar('categorias', d)] });
  }
  if (acao === 'arquivar' || acao === 'desarquivar') {
    const v = acao === 'arquivar';
    if (c.arquivada === v) throw new Falha(`${c.nome} já está ${v ? 'arquivada' : 'ativa'}.`);
    const ops = [c, ...filhas.filter((f) => f.arquivada !== v)].map((y) => atualizar('categorias', { ...y, arquivada: v }));
    return propor({ modo: v ? modo(total) : 'direto', verbo: v ? 'Arquivar' : 'Desarquivar', pergunta: `Arquivar ${c.nome}${filhas.length ? ' e as subcategorias' : ''}?`, aviso: v ? `${c.nome} em arquivadas` : `${c.nome} voltou`, linhas: [{ titulo: c.nome, detalhe: v ? 'Some das listas de escolha. Os lançamentos antigos continuam com ela.' : 'Volta para as listas de escolha.' }], ops });
  }
  const [ls, ss] = await Promise.all([a.s.ligados('categoria_id', c.id), seriesDe(a)]), usa = ss.filter((s) => s.categoria_id === c.id || s.categoria_destino_id === c.id), os = a.orcamentos.filter((o) => o.categoria_ids.includes(c.id));
  if (acao === 'excluir') {
    if (filhas.length) throw new Falha(`${c.nome} tem ${filhas.length} subcategorias. Mova ou exclua as subcategorias antes, ou use juntar.`);
    if (ls.length || usa.length || os.length) throw new Falha(`${c.nome} é usada em ${[ls.length && `${ls.length} lançamentos`, usa.length && `${usa.length} contas fixas ou parcelamentos`, os.length && `${os.length} orçamentos`].filter(Boolean).join(', ')}. Para tirar sem perder nada, use juntar (passa tudo para outra categoria) ou arquivar.`);
    return propor({ modo: modo(total), verbo: 'Excluir', pergunta: `Excluir a categoria ${c.nome}?`, aviso: `${c.nome} excluída`, linhas: [{ titulo: nomeCategoria(a, c.id), detalhe: 'Nenhum lançamento usa esta categoria.' }], ops: [excluir('categorias', c.id)] });
  }
  if (acao === 'juntar') {
    if (!x['juntar_com']) throw new Falha('Falta juntar_com: a categoria que fica com tudo.');
    const d = categoria(a, x['juntar_com'], c.tipo);
    if (d.id === c.id || d.pai_id === c.id) throw new Falha(`Escolha uma categoria diferente de ${c.nome} e das subcategorias dela.`);
    if (filhas.length && d.pai_id) throw new Falha(`${c.nome} tem subcategorias, então só junta com uma categoria principal.`);
    if ([...ls, ...usa, ...os].some((y) => !pode(a, y.espaco_id))) throw new Falha('Há lançamentos desta categoria num espaço que a pessoa só pode ver. Quem é dono do espaço precisa juntar.');
    const troca = (id: string | null | undefined) => (id === c.id ? d.id : (id ?? null)), espacos = !c.espacos.length || !d.espacos.length ? [] : [...new Set([...d.espacos, ...c.espacos])];
    // A categoria que some vai por último: se parar no meio, juntar de novo termina.
    const ops: Operacao[] = [
      ...ls.map((l) => atualizar('lancamentos', { ...l, categoria_id: d.id })), ...usa.map((s) => atualizar('series', { ...s, categoria_id: troca(s.categoria_id), categoria_destino_id: troca(s.categoria_destino_id) })),
      ...os.map((o) => atualizar('orcamentos', { ...o, categoria_ids: [...new Set(o.categoria_ids.map((id) => troca(id)!))] })), ...filhas.map((f) => atualizar('categorias', { ...f, pai_id: d.id })),
      atualizar('categorias', { ...d, espacos, conferir: false }), excluir('categorias', c.id),
    ];
    return propor({ modo: modo(total), verbo: 'Juntar', pergunta: `Juntar ${c.nome} com ${d.nome}?`, aviso: `${c.nome} agora faz parte de ${d.nome}`, linhas: [{ titulo: `${nomeCategoria(a, c.id)} para ${nomeCategoria(a, d.id)}`, detalhe: `${ls.length} lançamentos, ${usa.length} fixas e ${os.length} orçamentos passam para ${d.nome}${filhas.length ? `, com ${filhas.length} subcategorias` : ''}. Depois ${c.nome} deixa de existir.` }], ops });
  }
  throw new Falha('Ação desconhecida. Use criar, alterar, arquivar, desarquivar, excluir ou juntar.');
}

// ——— Contas e cartões

const REGRA = ['dia_vencimento', 'fechamento_regra', 'fechamento_valor', 'vencimento_util'] as const;
const descreverConta = (a: Acesso, c: Conta) => (c.tipo === 'cartao'
  ? [`limite ${reais(c.limite ?? 0)}`, `vence dia ${c.dia_vencimento}`, c.fechamento_regra === 'dia_fixo' ? `fecha todo dia ${c.fechamento_valor}` : `fecha ${c.fechamento_valor} dias antes`, c.vencimento_util && 'só em dia útil', `paga com ${c.conta_pagamento_id ? nomeConta(a, c.conta_pagamento_id) : 'nenhuma conta'}`, c.bandeira && BANDEIRAS.find((b) => b.id === c.bandeira)?.nome, c.final_cartao && `final ${c.final_cartao}`]
  : [NOME_TIPO[c.tipo], `saldo inicial ${reais(c.saldo_inicial)}`, !c.no_total && 'fora do total', c.principal && 'padrão']
).concat(a.todos.length > 1 ? [`em ${nomeEspaco(a, c.espaco_id)}`] : [], c.arquivada ? ['arquivada'] : []).filter(Boolean).join(', ');

/** Os campos que vieram no pedido, conferidos como no formulário. */
function preencher(a: Acesso, c: Conta, x: Args): Conta {
  const d = { ...c }, cartao = c.tipo === 'cartao', diaDe = (v: unknown, max: number, oque: string) => { const n = Math.trunc(Number(v)); if (!(n >= 1 && n <= max)) throw new Falha(`${oque}: use de 1 a ${max}.`); return n; };
  if (x['nome'] !== undefined) { d.nome = textoDe(x['nome'], 80); if (!d.nome) throw new Falha('O nome não pode ficar vazio.'); }
  if (x['tipo'] !== undefined && x['tipo'] !== c.tipo) {
    if (cartao || x['tipo'] === 'cartao' || !(TIPOS_CONTA as readonly string[]).includes(String(x['tipo']))) throw new Falha('Conta não vira cartão nem cartão vira conta. Crie outro e arquive este.');
    d.tipo = x['tipo'] as TipoConta;
  }
  if (x['saldo_inicial'] !== undefined) d.saldo_inicial = centavosComSinal(x['saldo_inicial']);
  if (typeof x['no_total'] === 'boolean') d.no_total = x['no_total'];
  if (typeof x['principal'] === 'boolean') d.principal = x['principal'];
  if (x['cor']) d.cor = corDe(x['cor']);
  const doCartao = ['limite', 'dia_vencimento', 'fechamento', 'fechamento_valor', 'conta_pagamento', 'bandeira', 'final_cartao', 'vencimento_util'].filter((k) => x[k] !== undefined);
  if (doCartao.length && !cartao) throw new Falha(`${doCartao.join(', ')} só valem para cartão de crédito.`);
  if (x['limite'] !== undefined) d.limite = centavosDe(x['limite'], true);
  if (x['dia_vencimento'] !== undefined) d.dia_vencimento = diaDe(x['dia_vencimento'], 31, 'Dia do vencimento');
  if (x['fechamento'] === 'dias_antes' || x['fechamento'] === 'dia_fixo') d.fechamento_regra = x['fechamento'];
  if (x['fechamento_valor'] !== undefined) d.fechamento_valor = diaDe(x['fechamento_valor'], d.fechamento_regra === 'dia_fixo' ? 31 : 25, d.fechamento_regra === 'dia_fixo' ? 'Dia do fechamento' : 'Dias antes do vencimento');
  if (x['conta_pagamento'] !== undefined) {
    const p = nenhuma(x['conta_pagamento']) ? null : conta(a, x['conta_pagamento'], true);
    if (p?.tipo === 'cartao') throw new Falha('A fatura é paga por uma conta, não por outro cartão.');
    d.conta_pagamento_id = p?.id ?? null;
  }
  if (x['bandeira'] !== undefined) d.bandeira = x['bandeira'] ? achar(BANDEIRAS, (b) => b.nome, String(x['bandeira']).replace(/^american express$/i, 'amex').length > 4 ? x['bandeira'] : BANDEIRAS.find((b) => b.id === x['bandeira'])?.nome ?? x['bandeira'], 'A bandeira').id : null;
  if (x['final_cartao'] !== undefined) { const f = String(x['final_cartao'] ?? '').replace(/\D/g, ''); if (f && f.length !== 4) throw new Falha('O final do cartão são 4 números.'); d.final_cartao = f || null; }
  if (typeof x['vencimento_util'] === 'boolean') d.vencimento_util = x['vencimento_util'];
  return d;
}
/** Só uma conta é a padrão em cada espaço. */
const tirarPadrao = (a: Acesso, c: Conta) => (c.principal ? a.contas.filter((k) => k.espaco_id === c.espaco_id && k.principal && k.id !== c.id).map((k) => atualizar('contas', { ...k, principal: false })) : []);

async function contas(a: Acesso, x: Args, total: boolean, h: string): Promise<Resultado> {
  const acao = String(x['acao'] ?? '');
  if (acao === 'criar') {
    const tipo: TipoConta = (TIPOS_CONTA as readonly string[]).includes(String(x['tipo'])) ? (x['tipo'] as TipoConta) : /cart|cr[eé]dito/i.test(String(x['tipo'] ?? '')) ? 'cartao' : 'corrente', cartao = tipo === 'cartao';
    const espaco_id = espacoParaCriar(a, x['espaco'], false), nome = textoDe(x['nome'], 80), doEspaco = a.contas.filter((k) => k.espaco_id === espaco_id);
    if (!nome) throw new Falha(`Falta o nome ${cartao ? 'do cartão' : 'da conta'}.`);
    if (doEspaco.some((k) => !k.arquivada && plano(k.nome) === plano(nome) && (k.tipo === 'cartao') === cartao)) throw new Falha(`Já existe ${cartao ? 'um cartão' : 'uma conta'} ${nome} em ${nomeEspaco(a, espaco_id)}.`);
    const base: Conta = {
      id: novoId(), espaco_id, dono_id: a.ctx.pessoaId, compartilhado: true, nome, tipo, saldo_inicial: 0, no_total: true, arquivada: false, cor: bancoPeloNome(nome)?.cor ?? '#1e88e5', icone: null, ordem: doEspaco.length, principal: false,
      limite: cartao ? 0 : null, dia_vencimento: cartao ? 10 : null, fechamento_regra: cartao ? 'dias_antes' : null, fechamento_valor: cartao ? 7 : null, conta_pagamento_id: cartao ? (doEspaco.find((k) => k.tipo !== 'cartao' && !k.arquivada)?.id ?? null) : null, final_cartao: null, bandeira: null, vencimento_util: false,
    };
    const c = preencher(a, base, { ...x, tipo: undefined });
    return propor({ modo: 'direto', verbo: 'Criar', aviso: cartao ? 'Cartão criado' : 'Conta criada', linhas: [{ titulo: c.nome, detalhe: descreverConta(a, c), valor: cartao ? (c.limite ?? 0) : c.saldo_inicial }], ops: [criar('contas', c), ...tirarPadrao(a, c)] });
  }
  if (!x['conta']) throw new Falha('Diga qual conta ou cartão, no campo conta.');
  const c = mexivel(a, conta(a, x['conta'], false, true)), oque = c.tipo === 'cartao' ? 'o cartão' : 'a conta';
  if (acao === 'alterar') {
    const d = preencher(a, c, x), ops: Operacao[] = [];
    if (JSON.stringify(d) === JSON.stringify(c)) throw semMudanca();
    // No cartão, a nova regra das datas vale daqui para a frente, como na tela.
    if (d.tipo === 'cartao' && REGRA.some((k) => d[k] !== c[k])) {
      const r = mudarRegra(c, d, await a.s.ligados('conta_id', c.id), a.faturas.filter((f) => f.conta_id === c.id), h, novoId);
      ops.push(...r.lancamentos.map((l) => atualizar('lancamentos', l)), ...r.faturas.map((f) => criar('faturas', f)));
    }
    ops.push(atualizar('contas', d), ...(c.principal ? [] : tirarPadrao(a, d)));
    const antes = descreverConta(a, c), agora = descreverConta(a, d);
    return propor({ modo: modo(total), verbo: 'Alterar', pergunta: `Alterar ${oque} ${c.nome}?`, aviso: 'Alteração salva', linhas: [{ titulo: d.nome, detalhe: agora, antes: [d.nome !== c.nome && c.nome, antes !== agora && antes].filter(Boolean).join(', ') || undefined }], ops });
  }
  if (acao === 'arquivar' || acao === 'desarquivar') {
    const v = acao === 'arquivar';
    if (c.arquivada === v) throw new Falha(`${c.nome} já está ${v ? 'arquivada' : 'ativa'}.`);
    return propor({ modo: v ? modo(total) : 'direto', verbo: v ? 'Arquivar' : 'Desarquivar', pergunta: `Arquivar ${oque} ${c.nome}?`, aviso: v ? `${c.nome} em arquivadas` : `${c.nome} voltou`, linhas: [{ titulo: c.nome, detalhe: v ? 'Some das telas e guarda o histórico. Dá para voltar quando quiser.' : 'Volta para as telas.' }], ops: [atualizar('contas', { ...c, arquivada: v, principal: v ? false : c.principal })] });
  }
  if (acao === 'excluir') {
    if (await a.s.contaTemLancamentos(c.id)) throw new Falha(`${c.nome} tem lançamentos e não pode ser excluída. Use arquivar: some das telas e guarda o histórico.`);
    if ((await seriesDe(a)).some((s) => s.ativa && (s.conta_id === c.id || s.conta_destino_id === c.id))) throw new Falha(`${c.nome} tem contas fixas ligadas. Exclua as fixas antes, ou use arquivar.`);
    return propor({ modo: modo(total), verbo: 'Excluir', pergunta: `Excluir ${oque} ${c.nome}?`, aviso: `${c.nome} excluída`, linhas: [{ titulo: c.nome, detalhe: 'Não há nenhum lançamento aqui.' }], ops: [excluir('contas', c.id), ...a.contas.filter((k) => k.conta_pagamento_id === c.id).map((k) => atualizar('contas', { ...k, conta_pagamento_id: null }))] });
  }
  if (acao === 'reajustar_saldo') {
    if (c.tipo === 'cartao') throw new Falha('No cartão, use gerenciar_fatura com a ação reajustar.');
    if (x['saldo_real'] === undefined) throw new Falha('Falta saldo_real: quanto o banco mostra agora.');
    const certo = centavosComSinal(x['saldo_real']), atual = saldoDaConta(c, await a.s.somas([c.espaco_id], h.slice(0, 7)), a.contas).atual, dif = certo - atual;
    if (!dif) return { texto: `O saldo de ${c.nome} já é ${reais(atual)}. Nada a ajustar.` };
    if (x['como'] === 'saldo_inicial') return propor({ modo: modo(total), verbo: 'Ajustar', pergunta: `Mudar o saldo inicial de ${c.nome}?`, aviso: 'Saldo ajustado', linhas: [{ titulo: c.nome, detalhe: `Saldo inicial de ${reais(c.saldo_inicial)} para ${reais(c.saldo_inicial + dif)}. O saldo de todos os meses muda junto.`, valor: dif }], ops: [atualizar('contas', { ...c, saldo_inicial: c.saldo_inicial + dif })] });
    const l = novoLancamento(c, { ...a.ctx, origem: 'ia' }, { tipo: 'ajuste', descricao: 'Ajuste de saldo', valor: dif, lancado_em: h, vence_em: h, efetivado_em: h });
    return propor({ modo: 'direto', verbo: 'Ajustar', aviso: 'Saldo ajustado', linhas: [{ titulo: `Ajuste de saldo em ${c.nome}`, detalhe: `De ${reais(atual)} para ${reais(certo)}`, valor: dif }], ops: [criar('lancamentos', l)] });
  }
  if (acao === 'mover_espaco') {
    const para = espacoParaCriar(a, x['espaco'], false), daqui = c.espaco_id;
    if (para === daqui) throw new Falha(`${c.nome} já está em ${nomeEspaco(a, para)}.`);
    // As categorias da família servem aos dois lados: só as antigas, guardadas no espaço, precisam de par lá.
    const [doEspaco, cats, series, faturas, metas, lancamentos, la, catsLa] = await Promise.all([a.s.listar('contas', [daqui]), a.s.listar('categorias', [a.familia, daqui]), a.s.listar('series', [daqui]), a.s.listar('faturas', [daqui]), a.s.listar('metas', [daqui]), a.s.ligados('conta_id', c.id), a.s.listar('contas', [para]), a.s.listar('categorias', [a.familia, para])]);
    const noTotal = typeof x['no_total'] === 'boolean' ? x['no_total'] : c.no_total || !la.some((k) => !k.arquivada), m = moverConta(c, { id: para, contas: la, categorias: catsLa }, { contas: doEspaco, categorias: cats, series, faturas, metas, lancamentos }, novoId, noTotal);
    return propor({ modo: modo(total), verbo: 'Mover', pergunta: `Mover ${oque} ${c.nome} para ${nomeEspaco(a, para)}?`, aviso: `${c.nome} agora está em ${nomeEspaco(a, para)}`, linhas: [{ titulo: c.nome, detalhe: `De ${nomeEspaco(a, daqui)} para ${nomeEspaco(a, para)}, com ${m.lancamentos} lançamentos${m.repeticoes ? ` e ${m.repeticoes} repetições` : ''}${m.categorias.length ? `. ${m.categorias.length} categorias serão criadas lá` : ''}. Quem está só em ${nomeEspaco(a, daqui)} deixa de ver.` }], ops: m.ops });
  }
  throw new Falha('Ação desconhecida. Use criar, alterar, arquivar, desarquivar, excluir, reajustar_saldo ou mover_espaco.');
}

// ——— Faturas

/** Para ajustes e parcelamentos, usa a categoria que a pessoa já tem para isso. */
const categoriaPara = (a: Acesso, pedido: unknown, padrao: RegExp) => (pedido ? categoria(a, pedido, 'despesa').id : (a.categorias.find((c) => c.tipo === 'despesa' && !c.arquivada && padrao.test(c.nome))?.id ?? null));

async function fatura(a: Acesso, x: Args, total: boolean, h: string): Promise<Resultado> {
  const cartoes = a.contas.filter((k) => k.tipo === 'cartao' && !k.arquivada), pedido = String(x['cartao'] ?? '').replace(/\(?cart[aã]o\)?/i, '').trim() || x['cartao'];
  const c = mexivel(a, achar(cartoes, (k) => (cartoes.filter((y) => y.nome === k.nome).length > 1 ? rotulo(a, k) : k.nome), pedido, 'O cartão'));
  const mes = mesDe(x['mes'], h.slice(0, 7)), doMes = await a.s.lancamentos([c.espaco_id], { de: inicioDoMes(mes), ate: fimDoMes(mes) }), f = resumoDaFatura(c, mes, doMes, h, a.faturas), ctx = { ...a.ctx, origem: 'ia' as const };
  const nomeF = `fatura de ${nomeDoMes(mes, false).toLowerCase()} do ${c.nome}`, acao = String(x['acao'] ?? '');
  if (acao === 'reajustar') {
    if (x['valor_real'] === undefined) throw new Falha('Falta valor_real: o valor certo da fatura.');
    const certo = centavosDe(x['valor_real'], true);
    if (certo === f.total) return { texto: `A ${nomeF} já é ${reais(f.total)}. Nada a ajustar.` };
    const l = montarReajuste(c, f, f.total, certo, ctx, h, categoriaPara(a, x['categoria'], /^ajustes?$/i));
    return propor({ modo: 'direto', verbo: 'Reajustar', aviso: 'Fatura reajustada', linhas: [{ titulo: `Ajuste da ${nomeF}`, detalhe: `De ${reais(f.total)} para ${reais(certo)}`, valor: l.valor }], ops: [criar('lancamentos', l)] });
  }
  if (acao === 'parcelar') {
    const falta = Math.max(0, f.falta), vezes = Math.trunc(Number(x['vezes']));
    if (!falta) throw new Falha(`A ${nomeF} não tem valor em aberto.`);
    if (!(vezes >= 1 && vezes <= 48)) throw new Falha('Informe vezes, de 1 a 48.');
    const entrada = x['entrada'] ? centavosDe(x['entrada'], true) : 0, parcela = x['parcela'] ? centavosDe(x['parcela']) : dividir(Math.max(1, falta - entrada), vezes)[0]!, primeira = x['primeira'] === 'atual' ? 'atual' : 'proxima';
    const paga = entrada ? (x['conta_entrada'] ? conta(a, x['conta_entrada'], true) : a.contas.find((k) => k.id === c.conta_pagamento_id)) : undefined;
    if (entrada && (!paga || paga.tipo === 'cartao')) throw new Falha('Informe conta_entrada: de onde sai a entrada.');
    const { serie, lancamentos } = montarParcelamento(c, paga ?? c, f, falta, { entrada, dia: dia(x['data_entrada'], h), vezes, parcela, primeira }, ctx, h, categoriaPara(a, x['categoria'], /^cart(ão|ões)( de cr[ée]dito)?$/i));
    return propor({ modo: modo(total), verbo: 'Parcelar', pergunta: `Parcelar a ${nomeF} em ${vezes}x?`, aviso: `Fatura parcelada em ${vezes}x`, linhas: [{ titulo: `Parcelar a ${nomeF}`, detalhe: `${entrada ? `Entrada de ${reais(entrada)} e ` : ''}${vezes}x de ${reais(parcela)}, a primeira na fatura ${primeira === 'atual' ? 'atual' : 'seguinte'}`, valor: -falta }], ops: [criar('series', serie), ...lancamentos.map((l) => criar('lancamentos', l))] });
  }
  if (acao === 'mover_compras') {
    const compras = doMes.filter((l) => l.conta_id === c.id && l.tipo !== 'pagamento_fatura'), vao = x['todas'] === true ? compras : alvos(a, x['refs']), fora = vao.filter((l) => !compras.some((y) => y.id === l.id));
    if (fora.length) throw new Falha(`${fora.map((l) => l.descricao).join(', ')} não ${fora.length === 1 ? 'é compra' : 'são compras'} da ${nomeF}.`);
    if (!vao.length) throw new Falha(`A ${nomeF} não tem compras.`);
    const seguinte = nomeDoMes(somarMeses(mes, 1), false).toLowerCase();
    return propor({ modo: modo(total), verbo: 'Mover', pergunta: `Passar ${vao.length === 1 ? 'esta compra' : `estas ${vao.length} compras`} para a fatura de ${seguinte}?`, aviso: `${vao.length === 1 ? '1 compra' : `${vao.length} compras`} na fatura de ${seguinte}`, linhas: vao.map((l) => linhaDoPlano(a, l)), ops: mudarDeFatura(vao, c, a.faturas).map((l) => atualizar('lancamentos', l)) });
  }
  if (acao === 'mudar_datas') {
    const fecha = dia(x['fecha_em'], f.fecha_em), vence = dia(x['vence_em'], f.vence_em), atual = a.faturas.find((y) => y.conta_id === c.id && y.mes === mes);
    if (fecha >= vence) throw new Falha('O fechamento precisa ser antes do vencimento.');
    if (vence.slice(0, 7) !== mes) throw new Falha(`O vencimento precisa continuar em ${nomeDoMes(mes).toLowerCase()}.`);
    const linha: Fatura = { id: atual?.id ?? novoId(), espaco_id: c.espaco_id, dono_id: c.dono_id, compartilhado: c.compartilhado, conta_id: c.id, mes, fecha_em: fecha, vence_em: vence };
    // As compras desta fatura acompanham o novo vencimento.
    const mudam = (await a.s.ligados('conta_id', c.id)).filter((l) => l.mes_caixa === mes && l.vence_em !== vence);
    return propor({ modo: modo(total), verbo: 'Alterar', pergunta: `Mudar as datas da ${nomeF}?`, aviso: 'Datas da fatura salvas', linhas: [{ titulo: `Fatura de ${nomeDoMes(mes, false).toLowerCase()}`, detalhe: `Fecha em ${diaCurto(fecha)} e vence em ${diaCurto(vence)}. Só esta fatura; a regra do cartão continua igual.`, antes: `fechava em ${diaCurto(f.fecha_em)} e vencia em ${diaCurto(f.vence_em)}` }], ops: [atual ? atualizar('faturas', linha) : criar('faturas', linha), ...mudam.map((l) => atualizar('lancamentos', { ...l, vence_em: vence, caixa_em: vence }))] });
  }
  if (acao === 'reabrir') {
    const pagos = doMes.filter((l) => l.conta_id === c.id && l.tipo === 'pagamento_fatura'), tudo = new Map<string, (typeof pagos)[number]>();
    if (!pagos.length) throw new Falha(`A ${nomeF} não tem pagamento registrado.`);
    for (const p of pagos) for (const y of p.grupo_id ? await a.s.ligados('grupo_id', p.grupo_id) : [p]) tudo.set(y.id, y);
    const travado = [...tudo.values()].find((l) => !pode(a, l.espaco_id));
    if (travado) throw new Falha(`O pagamento saiu de uma conta do espaço ${nomeEspaco(a, travado.espaco_id)}, que a pessoa só pode ver.`);
    return propor({ modo: modo(total), verbo: 'Excluir', pergunta: `Desfazer ${pagos.length === 1 ? 'o pagamento' : `os ${pagos.length} pagamentos`} da ${nomeF}?`, aviso: 'Pagamento desfeito, fatura reaberta', linhas: pagos.map((p) => ({ titulo: p.descricao, detalhe: `Pago em ${diaCurto(p.lancado_em)}`, valor: -p.valor })), ops: [...tudo.keys()].map((id) => excluir('lancamentos', id)) });
  }
  throw new Falha('Ação desconhecida. Use reajustar, parcelar, mover_compras, mudar_datas ou reabrir. Para pagar, use pagar_fatura.');
}

// ——— Orçamentos

const ondeOrcamento = (a: Acesso, o: Orcamento) => (o.espacos.length ? `conjunto de ${o.espacos.map((e) => nomeEspaco(a, e)).join(', ')}` : nomeEspaco(a, o.espaco_id));
const descreverOrcamento = (a: Acesso, o: Orcamento) => [o.categoria_ids.map((id) => nomeCategoria(a, id)).join(', '), o.base === 'compra' ? 'pela data da compra' : null, a.todos.length > 1 ? ondeOrcamento(a, o) : null].filter(Boolean).join(', ');

async function orcamentos(a: Acesso, x: Args, total: boolean): Promise<Resultado> {
  const acao = String(x['acao'] ?? ''), mes = mesDe(x['a_partir_de'], a.mes), base = x['base'] === 'compra' ? 'compra' : x['base'] === 'caixa' ? 'caixa' : undefined;
  const cats = () => { const cs = nomes(x['categorias']).map((n) => categoria(a, n, 'despesa')); if (!cs.length) throw new Falha('Informe pelo menos uma categoria.'); return cs; };
  if (acao === 'criar') {
    const cs = cats(), valor = centavosDe(x['valor']), onde = espacoParaCriar(a, x['espaco']), conjunto = onde === a.familia && !a.todos.some((e) => e.id === a.familia);
    if (conjunto && a.vendo.length < 2) throw new Falha('Para um orçamento conjunto, marque na tela os espaços que ele vai somar.');
    const o: Orcamento = { id: novoId(), espaco_id: onde, dono_id: a.ctx.pessoaId, compartilhado: true, nome: textoDe(x['nome'] || cs.map((c) => c.nome).join(', '), 60), categoria_ids: cs.map((c) => c.id), valor, base: base ?? 'caixa', mes_inicio: mes, mes_fim: null, espacos: conjunto ? a.vendo.map((e) => e.id) : [] };
    return propor({ modo: 'direto', verbo: 'Criar', aviso: 'Orçamento criado', linhas: [{ titulo: o.nome, detalhe: `Por mês desde ${nomeDoMes(mes).toLowerCase()}, ${descreverOrcamento(a, o)}`, valor }], ops: [criar('orcamentos', o)] });
  }
  // Os que valem no mês pedido. A versão que só começa depois, criada ao mudar daqui para a frente, fica de fora enquanto a atual vale.
  const vale = (o: Orcamento) => o.mes_inicio <= mes && (!o.mes_fim || o.mes_fim >= mes), mesmo = (o: Orcamento, y: Orcamento) => y !== o && plano(y.nome) === plano(o.nome) && y.espaco_id === o.espaco_id;
  const vivos = a.orcamentos.filter((o) => (!o.mes_fim || o.mes_fim >= mes) && (vale(o) || !a.orcamentos.some((y) => mesmo(o, y) && vale(y))));
  const conjunto = /^conjunt/i.test(String(x['espaco'] ?? '')), onde = x['espaco'] && !conjunto ? achar(a.todos, (e) => nomeEspaco(a, e.id), x['espaco'], 'O espaço').id : null;
  const doEspaco = conjunto ? vivos.filter((o) => o.espacos.length > 0) : onde ? vivos.filter((o) => o.espaco_id === onde && !o.espacos.length) : vivos;
  if (!x['orcamento']) throw new Falha('Diga qual orçamento, no campo orcamento.');
  const o = achar(doEspaco.length ? doEspaco : vivos, (y) => (vivos.filter((z) => plano(z.nome) === plano(y.nome)).length > 1 ? `${y.nome} (${ondeOrcamento(a, y)})` : y.nome), x['orcamento'], 'O orçamento');
  if (!pode(a, o.espaco_id)) throw new Falha(`O orçamento ${o.nome} está num espaço que a pessoa só pode ver.`);
  const desde = nomeDoMes(mes).toLowerCase(), antigo = o.mes_inicio < mes;
  if (acao === 'alterar') {
    const d: Orcamento = { ...o, ...(x['categorias'] !== undefined ? { categoria_ids: cats().map((c) => c.id) } : {}), ...(x['valor'] !== undefined ? { valor: centavosDe(x['valor']) } : {}), ...(x['nome'] ? { nome: textoDe(x['nome'], 60) } : {}), ...(base ? { base } : {}) };
    if (JSON.stringify(d) === JSON.stringify(o)) throw semMudanca();
    // Mudar daqui para a frente encerra o antigo no mês anterior, para o histórico não mudar.
    const ops = antigo ? [atualizar('orcamentos', { ...o, mes_fim: somarMeses(mes, -1) }), criar('orcamentos', { ...d, id: novoId(), mes_inicio: mes })] : [atualizar('orcamentos', d)];
    return propor({ modo: modo(total), verbo: 'Alterar', pergunta: `Alterar o orçamento ${o.nome}?`, aviso: 'Orçamento salvo', linhas: [{ titulo: d.nome, detalhe: `${descreverOrcamento(a, d)}${antigo ? `, de ${desde} em diante` : ''}`, valor: d.valor, antes: [o.valor !== d.valor && reais(o.valor), descreverOrcamento(a, o) !== descreverOrcamento(a, d) && descreverOrcamento(a, o)].filter(Boolean).join(', ') || undefined }], ops });
  }
  if (acao === 'excluir') {
    const parcial = antigo && x['todos_os_meses'] !== true;
    return propor({ modo: modo(total), verbo: 'Excluir', pergunta: `Excluir o orçamento ${o.nome}?`, aviso: 'Orçamento excluído', linhas: [{ titulo: o.nome, detalhe: parcial ? `De ${desde} em diante. Os meses anteriores continuam com ele.` : 'Em todos os meses. Nenhum lançamento é apagado.', valor: o.valor }], ops: [parcial ? atualizar('orcamentos', { ...o, mes_fim: somarMeses(mes, -1) }) : excluir('orcamentos', o.id)] });
  }
  throw new Falha('Ação desconhecida. Use criar, alterar ou excluir.');
}

// ——— Metas

async function metas(a: Acesso, x: Args, total: boolean, h: string): Promise<Resultado> {
  const acao = String(x['acao'] ?? '');
  /** No conjunto, o dinheiro pode ficar em qualquer conta da família; numa meta do espaço, só nas contas dele. */
  const contaDaMeta = (espaco_id: string) => { if (nenhuma(x['conta'])) return null; const c = conta(a, x['conta'], true); if (c.tipo === 'cartao') throw new Falha('O dinheiro da meta fica numa conta, não num cartão.'); if (espaco_id !== a.familia && c.espaco_id !== espaco_id) throw new Falha(`${c.nome} é de outro espaço. A conta da meta precisa ser do mesmo espaço.`); return c.id; };
  const prazo = () => (x['prazo'] ? dia(x['prazo'], h) : null), descrever = (m: Meta) => [`objetivo ${reais(m.valor_alvo)}`, m.valor_inicial && `começa com ${reais(m.valor_inicial)}`, m.prazo ? `até ${diaCurto(m.prazo)}` : 'sem prazo', m.conta_id && `na conta ${nomeConta(a, m.conta_id)}`, a.todos.length > 1 && (m.espaco_id === a.familia ? 'conjunta' : `em ${nomeEspaco(a, m.espaco_id)}`)].filter(Boolean).join(', ');
  if (acao === 'criar') {
    const espaco_id = espacoParaCriar(a, x['espaco']);
    const m: Meta = { id: novoId(), espaco_id, dono_id: a.ctx.pessoaId, compartilhado: true, nome: textoDe(x['nome'], 80), valor_alvo: centavosDe(x['valor']), valor_inicial: x['valor_inicial'] ? centavosDe(x['valor_inicial'], true) : 0, prazo: prazo(), conta_id: x['conta'] ? contaDaMeta(espaco_id) : null, concluida_em: null, cor: x['cor'] ? corDe(x['cor']) : CORES[(a.metas.length * 3 + 2) % CORES.length]!, icone: x['icone'] ? iconeDe(x['icone']) : 'savings' };
    if (!m.nome) throw new Falha('Falta o nome da meta.');
    return propor({ modo: 'direto', verbo: 'Criar', aviso: 'Meta criada', linhas: [{ titulo: m.nome, detalhe: descrever(m), valor: m.valor_alvo }], ops: [criar('metas', m)] });
  }
  if (!x['meta']) throw new Falha('Diga qual meta, no campo meta.');
  const m = mexivel(a, achar(a.metas, (y) => y.nome, x['meta'], 'A meta')), deps = a.depositos.filter((d) => d.meta_id === m.id), guardado = deps.reduce((t, d) => t + d.valor, m.valor_inicial);
  if (acao === 'alterar') {
    const d: Meta = { ...m, ...(x['nome'] ? { nome: textoDe(x['nome'], 80) } : {}), ...(x['valor'] !== undefined ? { valor_alvo: centavosDe(x['valor']) } : {}), ...(x['valor_inicial'] !== undefined ? { valor_inicial: centavosDe(x['valor_inicial'], true) } : {}), ...(x['prazo'] !== undefined ? { prazo: prazo() } : {}), ...(x['conta'] !== undefined ? { conta_id: contaDaMeta(m.espaco_id) } : {}), ...(x['cor'] ? { cor: corDe(x['cor']) } : {}), ...(x['icone'] ? { icone: iconeDe(x['icone']) } : {}) };
    if (JSON.stringify(d) === JSON.stringify(m)) throw semMudanca();
    const agora = deps.reduce((t, y) => t + y.valor, d.valor_inicial), bateu = agora >= d.valor_alvo, final = bateu === !!m.concluida_em ? d : { ...d, concluida_em: bateu ? h : null };
    return propor({ modo: modo(total), verbo: 'Alterar', pergunta: `Alterar a meta ${m.nome}?`, aviso: 'Meta salva', linhas: [{ titulo: final.nome, detalhe: descrever(final), valor: final.valor_alvo, antes: descrever(m) !== descrever(final) || m.nome !== final.nome ? `${m.nome}: ${descrever(m)}` : undefined }], ops: [atualizar('metas', final)] });
  }
  if (acao === 'excluir') return propor({ modo: modo(total), verbo: 'Excluir', pergunta: `Excluir a meta ${m.nome}?`, aviso: 'Meta excluída', linhas: [{ titulo: m.nome, detalhe: `A meta e o histórico dela (${deps.length} anotações) somem. O dinheiro nas contas continua como está.`, valor: guardado }], ops: [...deps.map((d) => excluir('metas_depositos', d.id)), excluir('metas', m.id)] });
  if (acao === 'guardar' || acao === 'retirar') {
    const guardar = acao === 'guardar', valor = centavosDe(x['quantia'] ?? x['valor']), data = dia(x['data'], h), destino = m.conta_id ? a.contas.find((k) => k.id === m.conta_id) : undefined, outra = x['outra_conta'] ? conta(a, x['outra_conta'], true) : undefined;
    if (!guardar && valor > guardado) throw new Falha(`A meta tem ${reais(guardado)}.`);
    if (outra && !destino) throw new Falha('Esta meta não tem conta ligada, então guardar só anota o valor. Para transferir, ligue antes uma conta à meta (alterar com conta).');
    if (outra && (outra.tipo === 'cartao' || outra.id === destino?.id)) throw new Falha(`Escolha uma conta diferente de ${destino?.nome ?? 'um cartão'}.`);
    // A parte é de quem é dono da conta de onde o dinheiro saiu; sem conta, de quem anotou.
    const de = outra ?? destino, v = guardar ? valor : -valor;
    const d: Deposito = { id: novoId(), espaco_id: m.espaco_id, dono_id: de ? donoDoEspaco(a, de.espaco_id) : a.ctx.pessoaId, compartilhado: m.compartilhado, meta_id: m.id, valor: v, feito_em: data, observacao: textoDe(x['observacao'], 200) || null };
    const ops: Operacao[] = [criar('metas_depositos', d)];
    if (destino && outra) { const [sai, entra] = guardar ? [outra, destino] : [destino, outra]; ops.push(...montarTransferencia({ descricao: `Meta: ${m.nome}`, valor, lancado_em: data, vence_em: data, efetivado_em: data }, sai, entra, { ...a.ctx, origem: 'ia' }).map((l) => criar('lancamentos', l))); }
    const bateu = guardado + v >= m.valor_alvo;
    if (bateu !== !!m.concluida_em) ops.push(atualizar('metas', { ...m, concluida_em: bateu ? data : null }));
    return propor({ modo: 'direto', verbo: guardar ? 'Guardar' : 'Retirar', aviso: bateu && !m.concluida_em ? `Meta alcançada: ${m.nome}!` : guardar ? `${reais(valor)} guardados` : `${reais(valor)} retirados`, linhas: [{ titulo: m.nome, detalhe: `${guardar ? 'Guardado' : 'Retirado'} em ${diaCurto(data)}${outra ? `, ${guardar ? 'saindo de' : 'indo para'} ${outra.nome}` : ''}. Fica com ${reais(guardado + v)} de ${reais(m.valor_alvo)}`, valor: v }], ops });
  }
  throw new Falha('Ação desconhecida. Use criar, alterar, excluir, guardar ou retirar.');
}
