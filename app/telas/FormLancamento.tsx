import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { faturaDaCompra } from '../../dominio/cartao.ts';
import { dividir, MAX_PARCELAS, montarLancamento, montarParcelas, montarTransferencia, reais, type Rascunho } from '../../dominio/lancamento.ts';
import { diaCurto, hoje, mesCurto, nomeDoMes, somarDias } from '../../dominio/mes.ts';
import { editarProximos, gerarFixas, proximosDaSerie } from '../../dominio/series.ts';
import { FREQUENCIAS, type Conta, type Frequencia, type Lancamento, type Operacao, type Serie } from '../../dominio/tipos.ts';
import { nomeDaConta, useCategorias, useContas, useContexto, useGravar, useLista } from '../dados/consultas.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, excluir, novoId } from '../dados/servidor.ts';
import { Area, Campo, Chave, Data, Dinheiro, Escolha, Texto, type Opcao } from '../ui/Campos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Abas, Botao, BotaoIcone, cx, Erro, Fichas, MenuMais, Valor } from '../ui/pecas.tsx';

type Tipo = 'despesa' | 'receita' | 'transferencia';
type Repete = 'unica' | 'fixa' | 'parcelada';
type Alcance = 'este' | 'proximos' | 'todos';
export const NOMES_FREQUENCIA: Record<Frequencia, string> = { semanal: 'Toda semana', quinzenal: 'A cada 2 semanas', mensal: 'Todo mês', bimestral: 'A cada 2 meses', trimestral: 'A cada 3 meses', semestral: 'A cada 6 meses', anual: 'Todo ano' };
const TITULOS: Record<Tipo, string> = { despesa: 'despesa', receita: 'receita', transferencia: 'transferência' };

export const opcoesDeConta = (contas: Conta[]): Opcao[] => contas.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, icone: c.icone, detalhe: c.tipo === 'cartao' ? 'Cartão de crédito' : undefined, busca: c.tipo === 'cartao' ? 'cartao credito' : '' }));

/** Usa o que já foi lançado para sugerir descrição, categoria e conta. */
function useSugestoes(texto: string, tipo: Tipo) {
  const cache = useQueryClient(), { espaco } = useSessao();
  const historico = useMemo(() => {
    const m = new Map<string, Lancamento>();
    const listas = cache.getQueryCache().findAll({ queryKey: ['l', espaco.id, 'periodo'] }).flatMap((q) => (q.state.data as Lancamento[] | undefined) ?? []);
    for (const l of listas) { const k = `${l.tipo}|${l.descricao.toLowerCase()}`, a = m.get(k); if (!a || a.caixa_em < l.caixa_em) m.set(k, l); }
    return [...m.values()];
  }, [cache, espaco.id]);
  const t = texto.trim().toLowerCase();
  return t.length < 2 ? [] : historico.filter((l) => l.tipo === tipo && l.descricao.toLowerCase().includes(t) && l.descricao.toLowerCase() !== t).slice(0, 4);
}

type Aberto = { tipo?: Tipo; lancamento?: Lancamento; copia?: boolean; conta_id?: string; aviso?: { id: string; feito: () => void }; aoFechar: () => void };
export function FormLancamento(p: Aberto) {
  const l = p.lancamento;
  if (l && (l.tipo === 'pagamento_fatura' || l.tipo === 'ajuste')) return <Detalhe lancamento={l} aoFechar={p.aoFechar} />;
  return <Formulario {...p} />;
}

function Formulario({ tipo: tipoInicial = 'despesa', lancamento, copia, conta_id, aviso, aoFechar }: Aberto) {
  const { contas, cartoes, porId } = useContas(), cats = useCategorias(), { mes, abrir } = useSessao(), series = useLista('series'), ctx = useContexto(), gravar = useGravar(), s = useServidor();
  const editando = lancamento && !copia ? lancamento : undefined, h = hoje(), padrao = aviso && lancamento ? lancamento.lancado_em : h.slice(0, 7) === mes ? h : `${mes}-01`;
  const [tipo, setTipo] = useState<Tipo>((lancamento?.tipo as Tipo | undefined) ?? tipoInicial);
  const [valor, setValor] = useState(Math.abs(lancamento?.valor ?? 0)), [descricao, setDescricao] = useState(lancamento?.descricao ?? ''), [categoria, setCategoria] = useState(lancamento?.categoria_id ?? null);
  const [contaId, setConta] = useState<string | null>(() => lancamento?.conta_id ?? conta_id ?? localStorage.getItem('ultima-conta') ?? contas[0]?.id ?? null), [destinoId, setDestino] = useState<string | null>(null);
  const [vence, setVence] = useState(editando ? lancamento!.vence_em : padrao), [lancado, setLancado] = useState(editando ? lancamento!.lancado_em : padrao), [pago, setPago] = useState(editando ? !!lancamento!.efetivado_em : padrao <= h), [pagoEm, setPagoEm] = useState(editando?.efetivado_em ?? null);
  const [repete, setRepete] = useState<Repete>('unica'), [frequencia, setFrequencia] = useState<Frequencia>('mensal'), [fim, setFim] = useState(''), [vezes, setVezes] = useState(2), [primeira, setPrimeira] = useState(1), [porParcela, setPorParcela] = useState(false);
  const [obs, setObs] = useState(lancamento?.observacoes ?? ''), [mais, setMais] = useState(!!lancamento?.observacoes), [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), [perguntar, setPerguntar] = useState<'salvar' | 'excluir' | null>(null), [focoDescricao, setFocoDescricao] = useState(false);

  const conta = contaId ? porId.get(contaId) : undefined, cartao = conta?.tipo === 'cartao', transferencia = tipo === 'transferencia', sugestoes = useSugestoes(descricao, tipo);
  const serie = series.lista.find((x) => x.id === editando?.serie_id), parcelavel = repete === 'parcelada' && !transferencia;
  const fatura = cartao && lancado ? (editando && editando.conta_id === contaId && editando.lancado_em === lancado ? { mes: editando.mes_caixa, vence_em: editando.vence_em } : faturaDaCompra(conta, lancado, ctx.faturas)) : null;
  const valores = parcelavel ? (porParcela ? Array<number>(vezes - primeira + 1).fill(valor) : dividir(valor, vezes).slice(primeira - 1)) : [];
  const verbo = tipo === 'receita' ? 'Já recebi' : transferencia ? 'Já transferi' : 'Já paguei';

  // Na edição de transferência, a outra ponta é buscada pelo grupo.
  const [pontas, setPontas] = useState<Lancamento[] | null>(null);
  if (editando?.grupo_tipo === 'transferencia' && editando.grupo_id && !pontas) {
    setPontas([]);
    s.ligados('grupo_id', editando.grupo_id).then((ls) => { setPontas(ls); setConta(ls.find((l) => l.valor < 0)?.conta_id ?? null); setDestino(ls.find((l) => l.valor > 0)?.conta_id ?? null); }, setErro);
  }

  const erros = {
    valor: valor > 0 ? null : 'Informe o valor.', descricao: descricao.trim() || transferencia ? null : 'Informe uma descrição.', conta: conta ? null : transferencia ? 'Escolha de onde sai.' : 'Escolha a conta ou o cartão.',
    destino: !transferencia || (destinoId && destinoId !== contaId) ? null : destinoId ? 'Escolha uma conta diferente da origem.' : 'Escolha para onde vai.', data: (cartao ? lancado : vence) ? null : 'Informe a data.',
  };
  const invalido = Object.values(erros).some(Boolean), mostrar = (k: keyof typeof erros) => (tentou ? erros[k] : null);
  const rascunho = (): Rascunho => {
    const efetivado_em = pago ? (pagoEm ?? (vence <= h ? vence : h)) : null;
    return { tipo: tipo as 'despesa', descricao, valor, categoria_id: categoria, lancado_em: cartao || mais ? lancado : (editando ? lancado : vence), vence_em: vence, efetivado_em, observacoes: obs, etiquetas: lancamento?.etiquetas ?? [] };
  };

  async function executar(f: () => Promise<void>, fechar = true) {
    setOcupado(true); setErro(null);
    try { await f(); if (fechar) aoFechar(); } catch (e) { setErro(e); setPerguntar(null); }
    setOcupado(false);
  }
  const novaSerie = (extra: Partial<Serie>): Serie => ({
    id: novoId(), espaco_id: conta!.espaco_id, compartilhado: conta!.compartilhado, dono_id: conta!.compartilhado ? ctx.pessoaId : conta!.dono_id, tipo: 'fixa', frequencia, lancamento_tipo: tipo, descricao: descricao.trim() || 'Transferência', valor: tipo === 'receita' ? valor : -valor,
    conta_id: conta!.id, conta_destino_id: transferencia ? destinoId : null, categoria_id: transferencia ? null : categoria, inicia_em: cartao ? lancado : vence, termina_em: fim || null, parcela_inicial: 1, parcelas: null, gerada_ate: null, ativa: true, ...extra,
  });
  function operacoesDeCriacao(): Operacao[] {
    const r = rascunho(), destino = destinoId ? porId.get(destinoId) : undefined;
    if (repete === 'fixa') {
      const ate = [mes, h.slice(0, 7), r.vence_em.slice(0, 7)].sort().at(-1)!, nova = novaSerie({}), linhas = gerarFixas(nova, [conta!, ...(destino ? [destino] : [])], ate, ctx);
      // O "já paguei" vale para a primeira ocorrência.
      const inicio = linhas[0]?.lancado_em;
      return [criar('series', { ...nova, gerada_ate: ate }), ...linhas.map((l) => criar('lancamentos', l.lancado_em === inicio && r.efetivado_em && !cartao ? { ...l, efetivado_em: r.efetivado_em, caixa_em: r.efetivado_em, mes_caixa: r.efetivado_em.slice(0, 7) } : l))];
    }
    if (parcelavel) {
      const nova = novaSerie({ tipo: 'parcelada', frequencia: 'mensal', parcelas: vezes, parcela_inicial: primeira, valor: tipo === 'receita' ? valores[0]! : -valores[0]! });
      return [criar('series', nova), ...montarParcelas(r, valores, primeira, conta!, ctx, nova.id).map((l) => criar('lancamentos', l))];
    }
    const linhas = transferencia ? montarTransferencia(r, conta!, destino!, ctx) : [montarLancamento(r, conta!, ctx)];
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
      const [a, b] = montarTransferencia(r, conta!, porId.get(destinoId!)!, ctx, { grupo_id: editando.grupo_id, serie_id: editando.serie_id, origem: editando.origem });
      const [sai, entra] = [pontas?.find((l) => l.valor < 0), pontas?.find((l) => l.valor > 0)];
      if (!sai || !entra) throw new Error('A outra conta desta transferência não é visível para você.');
      await gravar([atualizar('lancamentos', { ...a, id: sai.id, criado_por: sai.criado_por }), atualizar('lancamentos', { ...b, id: entra.id, criado_por: entra.criado_por })], 'Transferência salva');
      return;
    }
    const novo = montarLancamento(r, conta!, ctx, editando), ops = [atualizar('lancamentos', novo)];
    if (alcance === 'proximos') {
      const e = editarProximos(novo, proximosDaSerie(editando, await s.ligados('serie_id', editando.serie_id!), cartao), serie, conta!, ctx);
      ops.push(...e.linhas.map((l) => atualizar('lancamentos', l)), ...(e.serie ? [atualizar('series', e.serie)] : []));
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
      if (outro) { setValor(0); setDescricao(''); setCategoria(null); setObs(''); setTentou(false); setRepete('unica'); (document.querySelector('[data-foco]') as HTMLElement | null)?.focus(); }
    }, !outro);
  };
  const usar = (l: Lancamento) => { setDescricao(l.descricao); setCategoria(l.categoria_id); if (porId.get(l.conta_id) && !porId.get(l.conta_id)!.arquivada) setConta(l.conta_id); if (!valor) setValor(Math.abs(l.valor)); setFocoDescricao(false); };

  if (perguntar) return <Alcances acao={perguntar} parcelada={!!editando!.parcelas} ocupado={ocupado} aoFechar={() => setPerguntar(null)} aoEscolher={(a) => executar(() => (perguntar === 'salvar' ? salvar(a) : apagar(a)))} />;
  const titulo = editando ? `Editar ${TITULOS[tipo]}${editando.parcelas ? ` ${editando.parcela}/${editando.parcelas}` : ''}` : `Nova ${TITULOS[tipo]}`;
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} aoEnviar={() => enviar()}
      cabecalho={!editando?.grupo_id && <Abas className="shrink-0 px-3 md:px-4" valor={tipo} mudar={(t) => { setTipo(t); setCategoria(null); if (t === 'transferencia' && cartao) setConta(contas[0]?.id ?? null); }} itens={[{ id: 'despesa', nome: 'Despesa', cor: 'despesa' }, { id: 'receita', nome: 'Receita', cor: 'receita' }, ...(editando ? [] : [{ id: 'transferencia' as const, nome: 'Transferência' }])]} />}
      rodape={<>
        {editando && <><BotaoIcone nome="delete" rotulo="Excluir" className="text-vermelho" onClick={() => (editando.serie_id ? setPerguntar('excluir') : executar(() => apagar()))} /><MenuMais itens={[{ nome: 'Duplicar', icone: 'content_copy', acao: () => abrir({ janela: 'lancamento', lancamento: editando, copia: true }) }]} /><span className="flex-1" /></>}
        {!editando && !aviso && <Botao variante="texto" onClick={() => enviar(true)} disabled={ocupado} className="max-sm:px-3">Salvar e lançar outra</Botao>}
        <Botao type="submit" ocupado={ocupado}>Salvar</Botao>
      </>}>
      <Dinheiro rotulo={parcelavel && porParcela ? 'Valor de cada parcela' : parcelavel ? 'Valor total' : 'Valor'} valor={valor} mudar={setValor} erro={mostrar('valor')} grande foco={!editando} tinta={{ despesa: 'text-vermelho', receita: 'text-verde', transferencia: 'text-azul-forte' }[tipo]} />
      <div className="flex flex-col gap-2">
        <Texto rotulo={transferencia ? 'Descrição (opcional)' : 'Descrição'} value={descricao} maxLength={200} autoComplete="off" enterKeyHint="next" onChange={(e) => setDescricao(e.target.value)} onFocus={() => setFocoDescricao(true)} onBlur={() => setTimeout(() => setFocoDescricao(false), 150)} erro={mostrar('descricao')} placeholder={{ despesa: 'Ex.: mercado', receita: 'Ex.: salário', transferencia: 'Transferência' }[tipo]} />
        {focoDescricao && sugestoes.length > 0 && <div className="flex flex-wrap gap-1.5" aria-label="Sugestões">{sugestoes.map((l) => <button key={l.id} type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => usar(l)} className="flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-linha px-3 text-sm hover:bg-manso"><Icone nome="history" className="size-4 text-fraco" /><span className="truncate">{l.descricao}</span><span className="text-fraco">{cats.visual(l.categoria_id).nome}</span></button>)}</div>}
      </div>
      <div className={cx('grid gap-4', 'sm:grid-cols-2')}>
        {transferencia ? <>
          <Escolha rotulo="Sai de" valor={contaId} mudar={setConta} opcoes={opcoesDeConta(contas)} erro={mostrar('conta')} />
          <Escolha rotulo="Vai para" valor={destinoId} mudar={setDestino} opcoes={opcoesDeConta(contas.filter((c) => c.id !== contaId))} erro={mostrar('destino')} />
        </> : <>
          <Escolha rotulo="Categoria" valor={categoria} mudar={setCategoria} opcoes={cats.opcoes(tipo as 'despesa')} semNada="Sem categoria" vazio="Sem categoria" />
          <Escolha rotulo={tipo === 'receita' ? 'Entra em' : 'Conta ou cartão'} valor={contaId} mudar={setConta} opcoes={opcoesDeConta(tipo === 'receita' ? contas : [...contas, ...cartoes])} erro={mostrar('conta')} />
        </>}
      </div>
      {cartao ? <Data rotulo="Data da compra" valor={lancado} mudar={setLancado} atalhos erro={mostrar('data')} dica={fatura && <span className="flex items-center gap-1.5"><Icone nome="credit_card" className="size-4.5" />Entra na fatura de {nomeDoMes(fatura.mes, false).toLowerCase()}, que vence em {diaCurto(fatura.vence_em)}.</span>} />
        : <>
          <Data rotulo={pago ? 'Data' : 'Vencimento'} valor={vence} mudar={(d) => { setVence(d); if (!editando) { setLancado(d); setPago(d <= h && d !== ''); } }} atalhos erro={mostrar('data')} />
          <Chave rotulo={verbo} dica={pago ? undefined : 'Fica nos próximos vencimentos até você confirmar.'} ligado={pago} mudar={(v) => { setPago(v); setPagoEm(null); }} />
        </>}
      {!editando && (
        <Campo rotulo="Repetição">{() => <div className="flex flex-col gap-3">
          <Fichas rotulo="Repetição" valor={transferencia && repete === 'parcelada' ? 'unica' : repete} mudar={setRepete} itens={[{ id: 'unica', nome: 'Uma vez' }, { id: 'fixa', nome: 'Fixa' }, ...(transferencia ? [] : [{ id: 'parcelada' as const, nome: 'Parcelada' }])]} />
          {repete === 'fixa' && <div className="grid gap-4 sm:grid-cols-2">
            <Escolha rotulo="Frequência" valor={frequencia} mudar={(f) => f && setFrequencia(f as Frequencia)} simples opcoes={FREQUENCIAS.map((f) => ({ id: f, nome: NOMES_FREQUENCIA[f] }))} />
            <Data rotulo="Até quando (opcional)" valor={fim} mudar={setFim} min={vence} />
          </div>}
          {parcelavel && <>
            <div className="grid grid-cols-2 gap-4"><Contador rotulo="Parcelas" valor={vezes} min={2} max={MAX_PARCELAS} mudar={(v) => { setVezes(v); setPrimeira(Math.min(primeira, v)); }} /><Contador rotulo="Começar na" valor={primeira} min={1} max={vezes} mudar={setPrimeira} /></div>
            <Chave rotulo="O valor digitado é de cada parcela" ligado={porParcela} mudar={setPorParcela} />
            {valor > 0 && <p className="rounded-2xl bg-manso px-4 py-2.5 text-sm"><b>{valores.length}x de {reais(valores[0]!)}</b>{valores[0] !== valores.at(-1) && ` (as últimas de ${reais(valores.at(-1)!)})`}, a primeira em {mesCurto(fatura?.mes ?? vence.slice(0, 7)).toLowerCase()}. Total de {reais(valores.reduce((a, b) => a + b, 0))}.</p>}
          </>}
        </div>}</Campo>
      )}
      {mais ? <div className="flex flex-col gap-4">
        {!cartao && <div className="grid gap-4 sm:grid-cols-2"><Data rotulo="Data do lançamento" valor={lancado} mudar={setLancado} />{pago && <Data rotulo={tipo === 'receita' ? 'Recebido em' : 'Pago em'} valor={pagoEm ?? (vence <= h ? vence : h)} mudar={setPagoEm} />}</div>}
        <Area rotulo="Observações" value={obs} maxLength={2000} onChange={(e) => setObs(e.target.value)} />
      </div> : <Botao variante="texto" className="self-start" icone="keyboard_arrow_down" onClick={() => setMais(true)}>Mais detalhes</Botao>}
      {conta && <p className="flex items-center gap-1.5 text-[13.5px] text-fraco"><Icone nome={conta.compartilhado ? 'group' : 'lock'} className="size-4.5" />{conta.compartilhado ? 'Todos do espaço veem este lançamento.' : 'Só você vê este lançamento.'}</p>}
      <Erro erro={erro} />
    </Janela>
  );
}

function Contador({ rotulo, valor, min, max, mudar }: { rotulo: string; valor: number; min: number; max: number; mudar: (v: number) => void }) {
  const certo = (v: number) => mudar(Math.min(max, Math.max(min, v || min)));
  return (
    <Campo rotulo={rotulo}>{(id) => (
      <span className="flex items-center rounded-2xl border border-linha bg-manso focus-within:border-azul">
        <button type="button" aria-label={`Diminuir ${rotulo.toLowerCase()}`} disabled={valor <= min} onClick={() => certo(valor - 1)} className="toque grid size-11 place-items-center rounded-2xl disabled:opacity-35"><Icone nome="remove" /></button>
        <input id={id} inputMode="numeric" value={valor} onChange={(e) => certo(Number(e.target.value.replace(/\D/g, '')))} className="num w-0 min-w-0 flex-1 bg-transparent text-center text-base font-semibold outline-none" />
        <button type="button" aria-label={`Aumentar ${rotulo.toLowerCase()}`} disabled={valor >= max} onClick={() => certo(valor + 1)} className="toque grid size-11 place-items-center rounded-2xl disabled:opacity-35"><Icone nome="add" /></button>
      </span>
    )}</Campo>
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
function Detalhe({ lancamento: l, aoFechar }: { lancamento: Lancamento; aoFechar: () => void }) {
  const { porId } = useContas(), gravar = useGravar(), s = useServidor(), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), fatura = l.tipo === 'pagamento_fatura';
  const apagar = async () => {
    setOcupado(true);
    try { const ls = l.grupo_id ? await s.ligados('grupo_id', l.grupo_id) : [l]; await gravar(ls.map((x) => excluir('lancamentos', x.id)), fatura ? 'Pagamento desfeito, fatura reaberta' : 'Ajuste excluído'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={fatura ? 'Pagamento de fatura' : 'Ajuste de saldo'} aoFechar={aoFechar} rodape={<><Botao variante="texto" onClick={aoFechar}>Fechar</Botao><Botao variante="perigo" icone="undo" ocupado={ocupado} onClick={apagar}>{fatura ? 'Desfazer pagamento' : 'Excluir ajuste'}</Botao></>}>
      <Valor v={l.valor} tinta="auto" className="text-[34px] font-semibold" />
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 [&>dt]:text-fraco"><dt>Descrição</dt><dd>{l.descricao}</dd><dt>Conta</dt><dd>{nomeDaConta(porId.get(l.conta_id))}</dd><dt>Data</dt><dd>{diaCurto(l.efetivado_em ?? l.vence_em)}</dd></dl>
      <Erro erro={erro} />
    </Janela>
  );
}
