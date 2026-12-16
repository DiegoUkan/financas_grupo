import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { datasDaFatura, faturaDaCompra } from '../../dominio/cartao.ts';
import { dividir, MAX_PARCELAS, montarLancamento, montarParcelas, montarTransferencia, partesDoValor, reais, type Rascunho } from '../../dominio/lancamento.ts';
import { mudarDeFatura } from '../../dominio/fatura.ts';
import { diaCurto, hoje, mesCurto, mesesEntre, nomeDoMes, somarDias, somarMeses } from '../../dominio/mes.ts';
import { editarProximos, gerarFixas, proximosDaSerie } from '../../dominio/series.ts';
import { FREQUENCIAS, type Conta, type Frequencia, type Lancamento, type Operacao, type Serie } from '../../dominio/tipos.ts';
import { nomeDaConta, useCategorias, useContas, useContexto, useGravar, useLista } from '../dados/consultas.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, excluir, novoId } from '../dados/servidor.ts';
import { Area, Campo, CampoValorOuTaxa, Chave, Contador, Data, Dinheiro, emReais, Escolha, Setas, Texto, type Opcao, type ValorOuTaxa } from '../ui/Campos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Abas, Botao, BotaoIcone, cx, Erro, Fichas, MenuMais, Valor } from '../ui/pecas.tsx';

type Tipo = 'despesa' | 'receita' | 'transferencia';
type Repete = 'unica' | 'fixa' | 'parcelada';
type Alcance = 'este' | 'proximos' | 'todos';
export const NOMES_FREQUENCIA: Record<Frequencia, string> = { semanal: 'Toda semana', quinzenal: 'A cada 2 semanas', mensal: 'Todo mês', bimestral: 'A cada 2 meses', trimestral: 'A cada 3 meses', semestral: 'A cada 6 meses', anual: 'Todo ano' };
const TITULOS: Record<Tipo, string> = { despesa: 'despesa', receita: 'receita', transferencia: 'transferência' };
// Contar detalhes ao assistente: só carrega ao editar, e só aparece com a IA ligada.
const Detalhar = lazy(async () => ({ default: (await import('./Detalhar.tsx')).Detalhar }));

export const opcoesDeConta = (contas: Conta[]): Opcao[] => contas.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, icone: c.icone, bandeira: c.bandeira, quadrado: c.tipo === 'cartao', detalhe: c.tipo === 'cartao' ? 'Cartão de crédito' : undefined, busca: c.tipo === 'cartao' ? 'cartao credito' : '' }));

/** O último lançamento de cada descrição, entre os que já foram abertos. */
export function useHistorico(): Lancamento[] {
  const cache = useQueryClient(), { vendo } = useSessao();
  return useMemo(() => {
    const m = new Map<string, Lancamento>(), meus = new Set(vendo.map((e) => e.id));
    const listas = cache.getQueryCache().findAll({ predicate: (q) => q.queryKey[0] === 'l' && q.queryKey[2] === 'periodo' }).flatMap((q) => (q.state.data as Lancamento[] | undefined) ?? []);
    for (const l of listas) { if (!meus.has(l.espaco_id)) continue; const k = `${l.tipo}|${l.descricao.toLowerCase()}`, a = m.get(k); if (!a || a.caixa_em < l.caixa_em) m.set(k, l); }
    return [...m.values()];
  }, [cache, vendo]);
}
/** Usa o que já foi lançado para sugerir descrição, categoria e conta. */
function useSugestoes(texto: string, tipo: Tipo) {
  const historico = useHistorico();
  const t = texto.trim().toLowerCase();
  return t.length < 2 ? [] : historico.filter((l) => l.tipo === tipo && l.descricao.toLowerCase().includes(t) && l.descricao.toLowerCase() !== t).slice(0, 4);
}

type Aberto = { tipo?: Tipo; lancamento?: Lancamento; copia?: boolean; conta_id?: string; destino_id?: string; valor?: number; estorno?: boolean; aviso?: { id: string; feito: () => void }; ditar?: boolean; aoFechar: () => void };
export function FormLancamento(p: Aberto) {
  const { podeMexer } = useSessao(), { aoFechar } = p, [l, setL] = useState(p.lancamento);
  // O assistente mudou o lançamento enquanto ele estava aberto: os campos mostram como ficou. Excluído, a janela fecha.
  const aoMudar = useCallback((novo: Lancamento | null) => { if (novo) setL(novo); else aoFechar(); }, [aoFechar]);
  // Num espaço de só ver, o lançamento abre para conferir, sem editar.
  if (l && !p.copia && !podeMexer(l.espaco_id)) return <Detalhe lancamento={l} aoFechar={p.aoFechar} soVer />;
  if (l && (l.tipo === 'pagamento_fatura' || l.tipo === 'ajuste')) return <Detalhe lancamento={l} aoFechar={p.aoFechar} />;
  return <Formulario {...p} lancamento={l} aoMudar={aoMudar} />;
}

function Formulario({ tipo: tipoInicial = 'despesa', lancamento, copia, conta_id, destino_id, valor: valorInicial = 0, estorno: estornoInicial = false, aviso, ditar, aoMudar, aoFechar }: Aberto & { aoMudar: (l: Lancamento | null) => void }) {
  const { paraLancar, porId } = useContas(), cats = useCategorias(), { mes, abrir, ondeCriar, espacos, nomeDe, corDe, donoDe } = useSessao(), series = useLista('series'), ctx = useContexto(), gravar = useGravar(), s = useServidor();
  // Só aparecem as contas dos espaços marcados em que a pessoa pode mexer.
  const contas = paraLancar.filter((c) => c.tipo !== 'cartao'), cartoes = paraLancar.filter((c) => c.tipo === 'cartao'), ultima = localStorage.getItem('ultima-conta');
  const inicial = contas.find((c) => c.principal && c.espaco_id === ondeCriar?.id) ?? contas.find((c) => c.principal) ?? paraLancar.find((c) => c.id === ultima) ?? contas[0];
  const editando = lancamento && !copia ? lancamento : undefined, h = hoje(), padrao = aviso && lancamento ? lancamento.lancado_em : h.slice(0, 7) === mes ? h : `${mes}-01`;
  const [tipo, setTipo] = useState<Tipo>((lancamento?.tipo as Tipo | undefined) ?? tipoInicial);
  const partes = lancamento ? partesDoValor(lancamento) : null;
  // IOF costuma ser uma porcentagem da compra; juros, um valor. Quem já tem fica em reais, como foi gravado.
  const [iofDigitado, setIof] = useState<ValorOuTaxa>({ modo: partes?.iof ? 'reais' : 'porcento', n: partes?.iof ?? 0 }), [jurosDigitado, setJuros] = useState<ValorOuTaxa>({ modo: 'reais', n: partes?.juros ?? 0 });
  const [valor, setValor] = useState(partes?.valor ?? valorInicial), [descricao, setDescricao] = useState(lancamento?.descricao ?? ''), [categoria, setCategoria] = useState(lancamento?.categoria_id ?? (estornoInicial ? cats.categorias.find((c) => c.tipo === 'despesa' && !c.arquivada && /^estornos?$/i.test(c.nome))?.id : null) ?? null);
  const [contaId, setConta] = useState<string | null>(() => lancamento?.conta_id ?? conta_id ?? inicial?.id ?? null), [destinoId, setDestino] = useState<string | null>(destino_id ?? null);
  const [catSaida, setCatSaida] = useState<string | null>(null), [catEntrada, setCatEntrada] = useState<string | null>(null);
  const [estorno, setEstorno] = useState(lancamento ? lancamento.tipo === 'despesa' && lancamento.valor > 0 : estornoInicial), [faturaMes, setFaturaMes] = useState<string | null>(null), devolve = estorno && tipo === 'despesa';
  const [vence, setVence] = useState(editando ? lancamento!.vence_em : padrao), [lancado, setLancado] = useState(editando ? lancamento!.lancado_em : padrao), [pago, setPago] = useState(editando ? !!lancamento!.efetivado_em : padrao <= h), [pagoEm, setPagoEm] = useState(editando?.efetivado_em ?? null);
  const [repete, setRepete] = useState<Repete>('unica'), [frequencia, setFrequencia] = useState<Frequencia>('mensal'), [fim, setFim] = useState(''), [vezes, setVezes] = useState(2), [primeira, setPrimeira] = useState(1), [porParcela, setPorParcela] = useState(false);
  const [obs, setObs] = useState(lancamento?.observacoes ?? ''), [mais, setMais] = useState(!!(lancamento?.observacoes || partes?.iof || partes?.juros)), [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), [perguntar, setPerguntar] = useState<'salvar' | 'excluir' | null>(null), [focoDescricao, setFocoDescricao] = useState(false);
  // O assistente mudou o lançamento aberto: os campos que ele mexeu passam a mostrar o que gravou; o que a pessoa já tinha mudado nos outros fica.
  const [base, setBase] = useState(lancamento);
  if (editando && base && lancamento !== base) {
    const l = editando, mudou = (k: keyof Lancamento) => l[k] !== base[k];
    setBase(lancamento);
    if (mudou('tipo')) setTipo(l.tipo as Tipo);
    if (mudou('valor') || mudou('iof') || mudou('juros')) {
      const p = partesDoValor(l);
      setValor(p.valor); setEstorno(l.tipo === 'despesa' && l.valor > 0); setIof({ modo: 'reais', n: p.iof ?? 0 }); setJuros({ modo: 'reais', n: p.juros ?? 0 });
      if (p.iof || p.juros) setMais(true);
    }
    if (mudou('descricao')) setDescricao(l.descricao);
    if (mudou('categoria_id')) setCategoria(l.categoria_id);
    if (mudou('conta_id')) { setConta(l.conta_id); setFaturaMes(null); }
    if (mudou('vence_em')) setVence(l.vence_em);
    if (mudou('lancado_em')) setLancado(l.lancado_em);
    if (mudou('efetivado_em')) { setPago(!!l.efetivado_em); setPagoEm(l.efetivado_em); }
    if (mudou('observacoes')) { setObs(l.observacoes ?? ''); if (l.observacoes) setMais(true); }
  }

  const conta = contaId ? porId.get(contaId) : undefined, cartao = conta?.tipo === 'cartao', transferencia = tipo === 'transferencia', sugestoes = useSugestoes(descricao, tipo);
  const destino = destinoId ? porId.get(destinoId) : undefined, entreEspacos = transferencia && !!conta && !!destino && conta.espaco_id !== destino.espaco_id;
  const serie = series.lista.find((x) => x.id === editando?.serie_id), parcelavel = repete === 'parcelada' && !transferencia;
  const fatura = cartao && lancado ? (faturaMes && repete !== 'fixa' ? datasDaFatura(conta, faturaMes, ctx.faturas) : editando && editando.conta_id === contaId && editando.lancado_em === lancado ? { mes: editando.mes_caixa, vence_em: editando.vence_em } : faturaDaCompra(conta, lancado, ctx.faturas)) : null;
  const valores = parcelavel ? (porParcela ? Array<number>(vezes - primeira + 1).fill(valor) : dividir(valor, vezes).slice(primeira - 1)) : [];
  // IOF e juros: só em despesa (não no estorno). Valem para a compra toda; parcelada, cada parcela leva a parte dela.
  const comAcrescimos = tipo === 'despesa' && !devolve, tinha = editando?.iof != null || editando?.juros != null;
  const daCompra = parcelavel && porParcela ? valor * vezes : valor, iof = comAcrescimos ? emReais(iofDigitado, daCompra) : 0, juros = comAcrescimos ? emReais(jurosDigitado, daCompra) : 0;
  const extras = { iof: dividir(iof, vezes).slice(primeira - 1), juros: dividir(juros, vezes).slice(primeira - 1) }, parcelasComTudo = valores.map((v, i) => v + extras.iof[i]! + extras.juros[i]!);
  const verbo = tipo === 'receita' ? 'Já recebi' : transferencia ? 'Já transferi' : 'Já paguei';

  // Na edição de transferência, a outra ponta é buscada pelo grupo.
  const [pontas, setPontas] = useState<Lancamento[] | null>(null);
  if (editando?.grupo_tipo === 'transferencia' && editando.grupo_id && !pontas) {
    setPontas([]);
    s.ligados('grupo_id', editando.grupo_id).then((ls) => {
      const sai = ls.find((l) => l.valor < 0), entra = ls.find((l) => l.valor > 0);
      setPontas(ls); setConta(sai?.conta_id ?? null); setDestino(entra?.conta_id ?? null); setCatSaida(sai?.categoria_id ?? null); setCatEntrada(entra?.categoria_id ?? null);
    }, setErro);
  }

  const erros = {
    valor: valor > 0 ? null : 'Informe o valor.', descricao: descricao.trim() || transferencia ? null : 'Informe uma descrição.', conta: conta ? null : transferencia ? 'Escolha de onde sai.' : 'Escolha a conta ou o cartão.',
    destino: !transferencia || (destinoId && destinoId !== contaId) ? null : destinoId ? 'Escolha uma conta diferente da origem.' : 'Escolha para onde vai.', data: (cartao ? lancado : vence) ? null : 'Informe a data.',
  };
  const invalido = Object.values(erros).some(Boolean), mostrar = (k: keyof typeof erros) => (tentou ? erros[k] : null);
  const rascunho = (): Rascunho => {
    const efetivado_em = pago ? (pagoEm ?? (vence <= h ? vence : h)) : null;
    // Sem IOF nem juros, os campos não vão: assim grava mesmo num banco que ainda não tem as colunas. Tirar os que existiam grava 0.
    return { tipo: tipo as 'despesa', descricao, valor, categoria_id: categoria, lancado_em: cartao || mais ? lancado : (editando ? lancado : vence), vence_em: vence, efetivado_em, observacoes: obs, etiquetas: lancamento?.etiquetas ?? [], ...(cartao ? { fatura_mes: faturaMes } : {}), ...(devolve ? { estorno: true } : {}), ...(iof || juros || tinha ? { iof, juros } : {}) };
  };

  async function executar(f: () => Promise<void>, fechar = true) {
    setOcupado(true); setErro(null);
    try { await f(); if (fechar) aoFechar(); } catch (e) { setErro(e); setPerguntar(null); }
    setOcupado(false);
  }
  const novaSerie = (extra: Partial<Serie>): Serie => ({
    id: novoId(), espaco_id: conta!.espaco_id, compartilhado: true, dono_id: ctx.pessoaId, tipo: 'fixa', frequencia, lancamento_tipo: tipo, descricao: descricao.trim() || 'Transferência', valor: tipo === 'receita' || devolve ? valor : -(valor + iof + juros),
    conta_id: conta!.id, conta_destino_id: transferencia ? destinoId : null, categoria_id: transferencia ? (entreEspacos ? catSaida : null) : categoria, categoria_destino_id: entreEspacos ? catEntrada : null, inicia_em: cartao ? lancado : vence, termina_em: fim || null, parcela_inicial: 1, parcelas: null, gerada_ate: null, ativa: true, ...extra,
  });
  /** Na transferência entre espaços, cada lado leva a categoria dele. */
  const deTransferencia = () => ({ ...rascunho(), categoria_saida: catSaida, categoria_entrada: catEntrada });
  function operacoesDeCriacao(): Operacao[] {
    const r = rascunho();
    if (repete === 'fixa') {
      const ate = [mes, h.slice(0, 7), r.vence_em.slice(0, 7)].sort().at(-1)!, nova = novaSerie({}), linhas = gerarFixas(nova, [conta!, ...(destino ? [destino] : [])], ate, ctx);
      // O "já paguei" vale para a primeira ocorrência.
      const inicio = linhas[0]?.lancado_em;
      // A série guarda o total; as ocorrências criadas agora também guardam quanto dele é IOF e juros.
      const comExtras = (l: Lancamento) => (iof || juros ? { ...l, iof, juros } : l);
      return [criar('series', { ...nova, gerada_ate: ate }), ...linhas.map((l) => criar('lancamentos', comExtras(l.lancado_em === inicio && r.efetivado_em && !cartao ? { ...l, efetivado_em: r.efetivado_em, caixa_em: r.efetivado_em, mes_caixa: r.efetivado_em.slice(0, 7) } : l)))];
    }
    if (parcelavel) {
      const nova = novaSerie({ tipo: 'parcelada', frequencia: 'mensal', parcelas: vezes, parcela_inicial: primeira, valor: tipo === 'receita' ? valores[0]! : -parcelasComTudo[0]! });
      return [criar('series', nova), ...montarParcelas(r, valores, primeira, conta!, ctx, nova.id, iof || juros ? extras : undefined).map((l) => criar('lancamentos', l))];
    }
    const linhas = transferencia ? montarTransferencia(deTransferencia(), conta!, destino!, ctx) : [montarLancamento(r, conta!, ctx)];
    return linhas.map((l) => criar('lancamentos', l));
  }
  const avisoCriado = () => (repete === 'fixa' ? 'Conta fixa criada' : parcelavel ? `${valores.length} parcelas criadas` : { despesa: 'Despesa lançada', receita: 'Receita lançada', transferencia: 'Transferência lançada' }[tipo]);

  async function salvar(alcance: Alcance = 'este') {
    if (!editando) {
      const ops = operacoesDeCriacao();
      if (aviso) { const o = ops.find((x) => x.acao === 'criar' && x.tabela === 'lancamentos') as { linha: Lancamento }; Object.assign(o.linha, { origem: 'notificacao', origem_chave: aviso.id }); }
      await gravar(ops, avisoCriado()); aviso?.feito(); if (contaId) localStorage.setItem('ultima-conta', contaId); return; }
    const r = rascunho();
    if (transferencia) {
      const [a, b] = montarTransferencia({ ...r, categoria_saida: catSaida, categoria_entrada: catEntrada }, conta!, destino!, ctx, { grupo_id: editando.grupo_id, serie_id: editando.serie_id, origem: editando.origem });
      const [sai, entra] = [pontas?.find((l) => l.valor < 0), pontas?.find((l) => l.valor > 0)];
      if (!sai || !entra) throw new Error('A outra conta desta transferência não é visível para você.');
      await gravar([atualizar('lancamentos', { ...a, id: sai.id, criado_por: sai.criado_por }), atualizar('lancamentos', { ...b, id: entra.id, criado_por: entra.criado_por })], 'Transferência salva');
      return;
    }
    const novo = montarLancamento(r, conta!, ctx, editando), ops = [atualizar('lancamentos', novo)];
    if (alcance === 'proximos') {
      const e = editarProximos(novo, proximosDaSerie(editando, await s.ligados('serie_id', editando.serie_id!), cartao), serie, conta!, ctx);
      const passo = cartao ? mesesEntre(editando.mes_caixa, novo.mes_caixa) : 0, linhas = passo ? mudarDeFatura(e.linhas, conta!, ctx.faturas ?? [], passo) : e.linhas;
      ops.push(...linhas.map((l) => atualizar('lancamentos', l)), ...(e.serie ? [atualizar('series', e.serie)] : []));
    }
    await gravar(ops, alcance === 'proximos' ? `${ops.length - (serie ? 1 : 0)} lançamentos alterados` : 'Alteração salva');
  }
  async function apagar(alcance: Alcance = 'este') {
    const l = editando!, irmas = l.serie_id && alcance !== 'este' ? await s.ligados('serie_id', l.serie_id) : [];
    const alvo = alcance === 'todos' ? irmas : [l, ...(l.grupo_tipo === 'transferencia' ? (pontas ?? []).filter((x) => x.id !== l.id) : []), ...(alcance === 'proximos' ? proximosDaSerie(l, irmas, porId.get(l.conta_id)?.tipo === 'cartao') : [])];
    const ops = alvo.map((x) => excluir('lancamentos', x.id));
    if (serie && alcance !== 'este') ops.push(atualizar('series', { ...serie, ativa: false, termina_em: alcance === 'todos' ? serie.inicia_em : somarDias(l.vence_em, -1) }));
    await gravar(ops, alvo.length > 2 || (alvo.length > 1 && !l.grupo_id) ? `${alvo.length} lançamentos excluídos` : 'Excluído');
  }

  const enviar = (outro = false) => {
    setTentou(true);
    if (invalido) return;
    if (editando?.serie_id && !transferencia) { setPerguntar('salvar'); return; }
    void executar(async () => {
      await salvar();
      if (outro) { setValor(0); setDescricao(''); setCategoria(null); setObs(''); setIof({ modo: 'porcento', n: 0 }); setJuros({ modo: 'reais', n: 0 }); setTentou(false); setRepete('unica'); setEstorno(false); setFaturaMes(null); (document.querySelector('[data-foco]') as HTMLElement | null)?.focus(); }
    }, !outro);
  };
  const usar = (l: Lancamento) => { setDescricao(l.descricao); setCategoria(l.categoria_id); if (porId.get(l.conta_id) && !porId.get(l.conta_id)!.arquivada) setConta(l.conta_id); if (!valor) setValor(partesDoValor(l).valor); setFocoDescricao(false); };

  if (perguntar) return <Alcances acao={perguntar} parcelada={!!editando!.parcelas} ocupado={ocupado} aoFechar={() => setPerguntar(null)} aoEscolher={(a) => executar(() => (perguntar === 'salvar' ? salvar(a) : apagar(a)))} />;
  const titulo = devolve ? (editando ? 'Editar estorno' : 'Novo estorno') : editando ? `Editar ${TITULOS[tipo]}${editando.parcela && editando.parcelas ? ` ${editando.parcela}/${editando.parcelas}` : ''}` : `Nova ${TITULOS[tipo]}`;
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} aoEnviar={() => enviar()}
      cabecalho={!editando?.grupo_id && !devolve && <Abas className="shrink-0 px-3 md:px-4" valor={tipo} mudar={(t) => { setTipo(t); setCategoria(null); if (t === 'transferencia' && cartao) setConta(contas[0]?.id ?? null); }} itens={[{ id: 'despesa', nome: 'Despesa', cor: 'despesa' }, { id: 'receita', nome: 'Receita', cor: 'receita' }, ...(editando ? [] : [{ id: 'transferencia' as const, nome: 'Transferência' }])]} />}
      rodape={<>
        {editando && <><BotaoIcone nome="delete" rotulo="Excluir" className="text-vermelho" onClick={() => (editando.serie_id ? setPerguntar('excluir') : executar(() => apagar()))} /><MenuMais itens={[{ nome: 'Duplicar', icone: 'content_copy', acao: () => abrir({ janela: 'lancamento', lancamento: editando, copia: true }) }]} /><span className="flex-1" /></>}
        {!editando && !aviso && <Botao variante="texto" onClick={() => enviar(true)} disabled={ocupado} className="max-sm:px-3">Salvar e lançar outra</Botao>}
        <Botao type="submit" ocupado={ocupado}>Salvar</Botao>
      </>}>
      {editando && <Suspense fallback={null}><Detalhar lancamento={editando} ditar={ditar} aoMudar={aoMudar} /></Suspense>}
      <Dinheiro rotulo={parcelavel && porParcela ? 'Valor de cada parcela' : parcelavel ? 'Valor total' : 'Valor'} valor={valor} mudar={setValor} erro={mostrar('valor')} grande foco={!editando} tinta={devolve ? 'text-verde' : { despesa: 'text-vermelho', receita: 'text-verde', transferencia: 'text-azul-forte' }[tipo]} dica={devolve ? 'Devolução de uma compra: abate o total das despesas e da fatura.' : iof + juros > 0 && valor > 0 && <>Com {[iof && 'IOF', juros && 'juros'].filter(Boolean).join(' e ')}, o total {parcelavel ? 'da compra ' : ''}fica <b className="font-semibold text-texto">{reais(daCompra + iof + juros)}</b>.</>} />
      <div className="flex flex-col gap-2">
        <Texto rotulo={transferencia ? 'Descrição (opcional)' : 'Descrição'} value={descricao} maxLength={200} autoComplete="off" enterKeyHint="next" onChange={(e) => setDescricao(e.target.value)} onFocus={() => setFocoDescricao(true)} onBlur={() => setTimeout(() => setFocoDescricao(false), 150)} erro={mostrar('descricao')} placeholder={{ despesa: 'Ex.: mercado', receita: 'Ex.: salário', transferencia: 'Transferência' }[tipo]} />
        {focoDescricao && sugestoes.length > 0 && <div className="flex flex-wrap gap-1.5" aria-label="Sugestões">{sugestoes.map((l) => <button key={l.id} type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => usar(l)} className="flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-linha px-3 text-sm hover:bg-manso"><Icone nome="history" className="size-4 text-fraco" /><span className="truncate">{l.descricao}</span><span className="text-fraco">{cats.visual(l.categoria_id).nome}</span></button>)}</div>}
      </div>
      <div className={cx('grid gap-4', 'sm:grid-cols-2')}>
        {transferencia ? <>
          <Escolha rotulo="Sai de" valor={contaId} mudar={setConta} opcoes={opcoesDeConta(contas)} erro={mostrar('conta')} />
          <Escolha rotulo="Vai para" valor={destinoId} mudar={setDestino} opcoes={opcoesDeConta(contas.filter((c) => c.id !== contaId))} erro={mostrar('destino')} />
          {entreEspacos && <>
            <Escolha rotulo={`Categoria em ${nomeDe(conta!.espaco_id)}`} valor={catSaida} mudar={setCatSaida} opcoes={cats.opcoes('despesa', [conta!.espaco_id])} semNada="Sem categoria" vazio="Sem categoria" />
            <Escolha rotulo={`Categoria em ${nomeDe(destino!.espaco_id)}`} valor={catEntrada} mudar={setCatEntrada} opcoes={cats.opcoes('receita', [destino!.espaco_id])} semNada="Sem categoria" vazio="Sem categoria" />
            <p className="text-[13.5px] text-pretty text-fraco sm:col-span-2">Vendo um espaço sozinho, a categoria conta como despesa ou receita. Com os dois marcados, é só dinheiro mudando de lugar.</p>
          </>}
        </> : <>
          <Escolha rotulo="Categoria" valor={categoria} mudar={setCategoria} opcoes={cats.opcoes(tipo as 'despesa', conta ? [conta.espaco_id] : undefined)} semNada="Sem categoria" vazio="Sem categoria" />
          <Escolha rotulo={tipo === 'receita' ? 'Entra em' : 'Conta ou cartão'} valor={contaId} mudar={setConta} opcoes={opcoesDeConta(tipo === 'receita' ? contas : [...contas, ...cartoes])} erro={mostrar('conta')} />
        </>}
      </div>
      {cartao ? <>
          <Data rotulo={devolve ? 'Data do estorno' : 'Data da compra'} valor={lancado} mudar={setLancado} atalhos erro={mostrar('data')} />
          {fatura && repete === 'fixa' ? <p className="text-[13.5px] text-fraco">A data de cada compra decide a fatura. A primeira entra na de {nomeDoMes(fatura.mes, false).toLowerCase()}.</p> : fatura && <Campo rotulo="Entra na fatura de" dica={<>Vence em {diaCurto(fatura.vence_em)}.{faturaMes && <> Escolhida por você. <button type="button" onClick={() => setFaturaMes(null)} className="min-h-8 font-semibold text-azul-forte underline">Voltar à automática</button></>}</>}>{() => <Setas rotulo="Fatura" voltar={() => setFaturaMes(somarMeses(fatura.mes, -1))} avancar={() => setFaturaMes(somarMeses(fatura.mes, 1))}>{nomeDoMes(fatura.mes)}</Setas>}</Campo>}
        </>
        : <>
          <Data rotulo={pago ? 'Data' : 'Vencimento'} valor={vence} mudar={(d) => { setVence(d); if (!editando) { setLancado(d); setPago(d <= h && d !== ''); } }} atalhos erro={mostrar('data')} />
          <Chave rotulo={verbo} dica={pago ? undefined : 'Fica nos próximos vencimentos até você confirmar.'} ligado={pago} mudar={(v) => { setPago(v); setPagoEm(null); }} />
        </>}
      {!editando && !devolve && (
        <Campo rotulo="Repetição">{() => <div className="flex flex-col gap-3">
          <Fichas rotulo="Repetição" valor={transferencia && repete === 'parcelada' ? 'unica' : repete} mudar={setRepete} itens={[{ id: 'unica', nome: 'Uma vez' }, { id: 'fixa', nome: 'Fixa' }, ...(transferencia ? [] : [{ id: 'parcelada' as const, nome: 'Parcelada' }])]} />
          {repete === 'fixa' && <div className="grid gap-4 sm:grid-cols-2">
            <Escolha rotulo="Frequência" valor={frequencia} mudar={(f) => f && setFrequencia(f as Frequencia)} simples opcoes={FREQUENCIAS.map((f) => ({ id: f, nome: NOMES_FREQUENCIA[f] }))} />
            <Data rotulo="Até quando (opcional)" valor={fim} mudar={setFim} min={vence} />
          </div>}
          {parcelavel && <>
            <div className="grid grid-cols-2 gap-4"><Contador rotulo="Parcelas" valor={vezes} min={2} max={MAX_PARCELAS} mudar={(v) => { setVezes(v); setPrimeira(Math.min(primeira, v)); }} /><Contador rotulo="Começar na" valor={primeira} min={1} max={vezes} mudar={setPrimeira} /></div>
            <Chave rotulo="O valor digitado é de cada parcela" ligado={porParcela} mudar={setPorParcela} />
            {valor > 0 && <p className="rounded-2xl bg-manso px-4 py-2.5 text-sm"><b>{parcelasComTudo.length}x de {reais(parcelasComTudo[0]!)}</b>{parcelasComTudo[0] !== parcelasComTudo.at(-1) && ` (as últimas de ${reais(parcelasComTudo.at(-1)!)})`}, a primeira em {mesCurto(fatura?.mes ?? vence.slice(0, 7)).toLowerCase()}. Total de {reais(parcelasComTudo.reduce((a, b) => a + b, 0))}{iof + juros > 0 && `, com ${[iof && 'IOF', juros && 'juros'].filter(Boolean).join(' e ')}`}.</p>}
          </>}
        </div>}</Campo>
      )}
      {mais ? <section aria-labelledby="mais-configuracoes" className="flex flex-col gap-4">
        <h3 id="mais-configuracoes" className="flex items-center gap-3 text-[13.5px] font-semibold text-fraco">Mais configurações<span className="h-px flex-1 bg-linha" /></h3>
        {!cartao && <div className="grid gap-4 sm:grid-cols-2"><Data rotulo="Data do lançamento" valor={lancado} mudar={setLancado} />{pago && <Data rotulo={tipo === 'receita' ? 'Recebido em' : 'Pago em'} valor={pagoEm ?? (vence <= h ? vence : h)} mudar={setPagoEm} />}</div>}
        {comAcrescimos && <div className="grid gap-4 sm:grid-cols-2">
          <CampoValorOuTaxa rotulo="IOF" valor={iofDigitado} mudar={setIof} base={daCompra} dica={iofDigitado.n ? undefined : 'Compra em outra moeda ou no exterior.'} />
          <CampoValorOuTaxa rotulo="Juros" valor={jurosDigitado} mudar={setJuros} base={daCompra} dica={jurosDigitado.n ? undefined : 'Atraso ou parcelamento com juros.'} />
        </div>}
        {tipo === 'despesa' && !editando?.parcelas && repete === 'unica' && <Chave rotulo="É um estorno" dica="O dinheiro de uma compra voltou. O valor abate as despesas." ligado={estorno} mudar={setEstorno} />}
        <Area rotulo="Observações" value={obs} maxLength={2000} onChange={(e) => setObs(e.target.value)} />
      </section> : <Botao variante="texto" className="self-start" icone="keyboard_arrow_down" onClick={() => setMais(true)}>Mais configurações</Botao>}
      {conta && espacos.length > 1 && <p className="flex items-center gap-1.5 text-[13.5px] text-fraco"><i className="size-2.5 rounded-full" style={{ background: corDe(donoDe(conta.espaco_id)) }} />Fica no espaço {nomeDe(conta.espaco_id)}{entreEspacos && ` e em ${nomeDe(destino!.espaco_id)}`}.</p>}
      <Erro erro={erro} />
    </Janela>
  );
}

function Alcances({ acao, parcelada, ocupado, aoFechar, aoEscolher }: { acao: 'salvar' | 'excluir'; parcelada: boolean; ocupado: boolean; aoFechar: () => void; aoEscolher: (a: Alcance) => void }) {
  const excluir = acao === 'excluir', opcoes: [Alcance, string, string][] = [
    ['este', parcelada ? 'Só esta parcela' : 'Só este', 'Os outros continuam como estão.'],
    ['proximos', parcelada ? 'Esta e as próximas' : 'Este e os próximos', excluir ? 'Para de repetir. O que já foi pago fica no histórico.' : 'O que já foi pago não muda.'],
    ...(excluir && parcelada ? [['todos', 'Todas as parcelas', 'Apaga a compra inteira, inclusive o que já foi pago.'] as [Alcance, string, string]] : []),
  ];
  return (
    <Janela titulo={excluir ? 'O que você quer excluir?' : 'O que você quer alterar?'} aoFechar={aoFechar}>
      <div className="flex flex-col gap-2">{opcoes.map(([id, nome, texto], i) => (
        <button key={id} type="button" disabled={ocupado} data-foco={i === 0 || undefined} onClick={() => aoEscolher(id)} className="flex min-h-16 items-center gap-3 rounded-2xl border border-linha px-4 text-left transition-colors hover:border-azul hover:bg-manso disabled:opacity-50"><span className="flex-1"><span className={cx('block font-semibold', excluir && id === 'todos' && 'text-vermelho')}>{nome}</span><span className="block text-sm text-fraco">{texto}</span></span><Icone nome="chevron_right" className="text-fraco" /></button>
      ))}</div>
    </Janela>
  );
}

/** Pagamento de fatura e ajuste de saldo: dá para conferir e desfazer, não editar campo a campo. */
function Detalhe({ lancamento: l, aoFechar, soVer }: { lancamento: Lancamento; aoFechar: () => void; soVer?: boolean }) {
  const { porId } = useContas(), cats = useCategorias(), { nomeDe } = useSessao(), gravar = useGravar(), s = useServidor(), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), fatura = l.tipo === 'pagamento_fatura';
  const apagar = async () => {
    setOcupado(true);
    try { const ls = l.grupo_id ? await s.ligados('grupo_id', l.grupo_id) : [l]; await gravar(ls.map((x) => excluir('lancamentos', x.id)), fatura ? 'Pagamento desfeito, fatura reaberta' : 'Ajuste excluído'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={soVer ? 'Lançamento' : fatura ? 'Pagamento de fatura' : 'Ajuste de saldo'} aoFechar={aoFechar} rodape={<><Botao variante="texto" onClick={aoFechar}>Fechar</Botao>{!soVer && <Botao variante="perigo" icone="undo" ocupado={ocupado} onClick={apagar}>{fatura ? 'Desfazer pagamento' : 'Excluir ajuste'}</Botao>}</>}>
      <Valor v={l.valor} tinta="auto" className="text-[34px] font-semibold" />
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 [&>dt]:text-fraco"><dt>Descrição</dt><dd>{l.descricao}</dd><dt>Conta</dt><dd>{nomeDaConta(porId.get(l.conta_id))}</dd><dt>Data</dt><dd>{diaCurto(l.efetivado_em ?? l.vence_em)}</dd>{l.categoria_id && <><dt>Categoria</dt><dd>{cats.visual(l.categoria_id).nome}</dd></>}{soVer && <><dt>Espaço</dt><dd>{nomeDe(l.espaco_id)}</dd></>}</dl>
      {soVer && <p className="flex items-center gap-2 text-[13.5px] text-fraco"><Icone nome="visibility" className="size-4.5" />Este espaço foi dividido com você só para ver.</p>}
      <Erro erro={erro} />
    </Janela>
  );
}
