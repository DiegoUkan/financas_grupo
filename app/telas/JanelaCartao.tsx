import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { resumoDaFatura, type ResumoFatura } from '../../dominio/cartao.ts';
import { montarParcelamento, montarReajuste, mudarDeFatura, valoresDasParcelas } from '../../dominio/fatura.ts';
import { dividir, reais } from '../../dominio/lancamento.ts';
import { diaCurto, hoje, mesCurto, nomeDoMes, somarMeses } from '../../dominio/mes.ts';
import { ranking } from '../../dominio/resumo.ts';
import type { Conta, Lancamento } from '../../dominio/tipos.ts';
import { useCategorias, useContas, useContexto, useDoMes, useFixasDoCartao, useGravar, usePeriodo } from '../dados/consultas.ts';
import { useSessao, type AcaoCartao } from '../dados/contexto.tsx';
import { atualizar, criar } from '../dados/servidor.ts';
import { Contador, Data, Dinheiro, Escolha, Setas } from '../ui/Campos.tsx';
import { Evolucao, porcento, Ranking, Rosca } from '../ui/graficos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { SITUACAO } from '../ui/nomes.ts';
import { Botao, cx, Erro, Fichas, MenuMais, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { DatasDaFatura, FormCartao } from './Cartoes.tsx';
import { Conciliar } from './Conciliar.tsx';
import { RemoverConta } from './Contas.tsx';
import { opcoesDeConta } from './FormLancamento.tsx';
import { aparencia } from './Lancamentos.tsx';
import { MoverConta } from './MoverConta.tsx';

type Props = { cartao: Conta; mes: string; aoFechar: () => void };
type ComDados = Props & { f: ResumoFatura; ls: Lancamento[] };
export function JanelaCartao({ acao, ...p }: Props & { acao: AcaoCartao }) {
  switch (acao) {
    case 'editar': return <FormCartao cartao={p.cartao} aoFechar={p.aoFechar} />;
    case 'datas': return <DatasDaFatura {...p} />;
    case 'conferir': return <Conciliar conta={p.cartao} aoFechar={p.aoFechar} />;
    case 'espaco': return <MoverConta conta={p.cartao} aoFechar={p.aoFechar} />;
    case 'remover': return <RemoverConta conta={p.cartao} aoFechar={p.aoFechar} />;
    case 'categorias': return <PorCategoria {...p} />;
    case 'historico': case 'evolucao': return <Faturas {...p} aba={acao} />;
    default: return <ComFatura {...p}>{(d) => (acao === 'reajustar' ? <Reajustar {...d} /> : acao === 'parcelar' ? <Parcelar {...d} /> : <Mover {...d} />)}</ComFatura>;
  }
}

/** Espera a fatura carregar antes de abrir o formulário, para o valor já vir preenchido. */
function ComFatura({ children, ...p }: Props & { children: (d: ComDados) => ReactNode }) {
  const doMes = useDoMes(p.mes), { faturas } = useContexto();
  if (!doMes.data) return <Janela titulo={p.cartao.nome} aoFechar={p.aoFechar}>{doMes.error ? <Erro erro={doMes.error} tentar={() => { void doMes.refetch(); }} /> : <Ossos />}</Janela>;
  return children({ ...p, f: resumoDaFatura(p.cartao, p.mes, doMes.data, hoje(), faturas), ls: doMes.data.filter((l) => l.conta_id === p.cartao.id) });
}
const Cabeca = ({ cartao, f }: { cartao: Conta; f: ResumoFatura }) => <div className="flex items-center gap-3"><Selo quadrado nome={cartao.nome} cor={cartao.cor} icone={cartao.icone} bandeira={cartao.bandeira} className="size-11" /><div className="min-w-0 flex-1"><p className="truncate font-medium">{cartao.nome}</p><p className="text-[13.5px] text-fraco">Fatura de {nomeDoMes(f.mes).toLowerCase()}, vence em {diaCurto(f.vence_em)}</p></div><Valor v={f.total} className="text-lg font-semibold" /></div>;
/** Para ajustes e parcelamento, usa a categoria que a pessoa já tem para isso. */
const usarCategoria = (cats: ReturnType<typeof useCategorias>, nomes: RegExp) => cats.categorias.find((c) => c.tipo === 'despesa' && !c.arquivada && nomes.test(c.nome))?.id ?? null;

function Reajustar({ cartao, f, aoFechar }: ComDados) {
  const cats = useCategorias(), ctx = useContexto(), gravar = useGravar(), [valor, setValor] = useState(Math.max(0, f.total)), [categoria, setCategoria] = useState(() => usarCategoria(cats, /^ajustes?$/i)), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), dif = valor - f.total;
  const enviar = async () => {
    if (!dif) { aoFechar(); return; }
    setOcupado(true);
    try { await gravar([criar('lancamentos', montarReajuste(cartao, f, f.total, valor, ctx, hoje(), categoria))], 'Fatura reajustada'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo="Reajustar fatura" aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Reajustar</Botao></>}>
      <Cabeca cartao={cartao} f={f} />
      <Dinheiro rotulo="Qual o valor real da fatura?" valor={valor} mudar={setValor} grande foco dica={dif ? <>Entra na fatura uma linha “Ajuste da fatura” de <b className="text-texto">{reais(Math.abs(dif))}</b>, {dif > 0 ? 'a mais' : 'a menos'}.</> : 'O valor já está igual ao do app.'} />
      {dif !== 0 && <Escolha rotulo="Categoria" valor={categoria} mudar={setCategoria} opcoes={cats.opcoes('despesa')} semNada="Sem categoria" vazio="Sem categoria" />}
      <Erro erro={erro} />
    </Janela>
  );
}

function Parcelar({ cartao, f, aoFechar }: ComDados) {
  const cats = useCategorias(), { contas } = useContas(), ctx = useContexto(), gravar = useGravar(), falta = Math.max(0, f.falta);
  const [entrada, setEntrada] = useState(0), [vezes, setVezes] = useState(2), [digitada, setDigitada] = useState<number | null>(null), [primeira, setPrimeira] = useState<'proxima' | 'atual'>('proxima'), [dia, setDia] = useState(hoje()), [contaId, setConta] = useState(cartao.conta_pagamento_id ?? contas[0]?.id ?? null), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false);
  const resto = Math.max(0, falta - entrada), parcela = digitada ?? dividir(resto, vezes)[0]!, soma = valoresDasParcelas(resto, { vezes, parcela }).reduce((t, v) => t + v, 0);
  const enviar = async () => {
    const conta = contas.find((c) => c.id === contaId);
    if (entrada > 0 && !conta) { setErro(new Error('Escolha a conta de onde sai a entrada.')); return; }
    setOcupado(true); setErro(null);
    try {
      const { serie, lancamentos } = montarParcelamento(cartao, conta ?? cartao, f, falta, { entrada, dia, vezes, parcela, primeira }, ctx, hoje(), usarCategoria(cats, /^cart(ão|ões)( de cr[ée]dito)?$/i));
      await gravar([criar('series', serie), ...lancamentos.map((l) => criar('lancamentos', l))], `Fatura parcelada em ${vezes}x`); aoFechar();
    } catch (e) { setErro(e); setOcupado(false); }
  };
  if (!falta) return <Janela titulo="Parcelar fatura" aoFechar={aoFechar}><Cabeca cartao={cartao} f={f} /><Vazio icone="check" titulo="Não há nada para parcelar">A fatura de {nomeDoMes(f.mes).toLowerCase()} não tem valor em aberto.</Vazio></Janela>;
  return (
    <Janela titulo="Parcelar fatura" aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Parcelar</Botao></>}>
      <Cabeca cartao={cartao} f={f} />
      <div className="grid grid-cols-2 items-start gap-4"><Dinheiro rotulo="Entrada" valor={entrada} mudar={(v) => setEntrada(Math.min(v, falta))} /><Contador rotulo="Parcelas" valor={vezes} min={1} max={48} mudar={setVezes} /></div>
      <Dinheiro rotulo="Valor de cada parcela" valor={parcela} mudar={setDigitada} dica={soma > resto ? `${vezes}x somam ${reais(soma)}: ${reais(soma - resto)} de juros.` : soma < resto ? `Faltam ${reais(resto - soma)} para cobrir o que sobrou.` : `${vezes}x somam ${reais(soma)}, sem juros. Digite o valor que o banco informou, se for outro.`} />
      <Fichas rotulo="Primeira parcela" valor={primeira} mudar={setPrimeira} itens={[{ id: 'proxima', nome: 'Na próxima fatura' }, { id: 'atual', nome: 'Nesta fatura' }]} />
      {entrada > 0 && <div className="grid gap-4 sm:grid-cols-2"><Escolha rotulo="Entrada sai da conta" valor={contaId} mudar={setConta} opcoes={opcoesDeConta(contas)} /><Data rotulo="Paga em" valor={dia} mudar={setDia} /></div>}
      <p className="text-sm text-pretty text-fraco">Esta fatura fica quitada e as parcelas entram nas próximas. Para desfazer, abra uma das parcelas e exclua todas.</p>
      <Erro erro={erro} />
    </Janela>
  );
}

function Mover({ cartao, mes, f, ls, aoFechar }: ComDados) {
  const compras = ls.filter((l) => l.tipo !== 'pagamento_fatura').sort((a, b) => b.lancado_em.localeCompare(a.lancado_em)), cats = useCategorias(), { faturas = [] } = useContexto(), gravar = useGravar(), [marcadas, setMarcadas] = useState<Set<string>>(new Set()), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false);
  const vao = compras.filter((l) => marcadas.has(l.id)), todas = vao.length === compras.length, para = nomeDoMes(somarMeses(mes, 1), false).toLowerCase();
  const alternar = (id: string) => setMarcadas((m) => { const n = new Set(m); if (!n.delete(id)) n.add(id); return n; });
  const enviar = async () => {
    if (!vao.length) { setErro(new Error('Marque pelo menos uma compra.')); return; }
    setOcupado(true);
    try { await gravar(mudarDeFatura(vao, cartao, faturas).map((l) => atualizar('lancamentos', l)), `${vao.length === 1 ? '1 compra' : `${vao.length} compras`} na fatura de ${para}`); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo="Mover para o próximo vencimento" aoFechar={aoFechar} aoEnviar={enviar} rodape={<><p className="mr-auto text-sm text-fraco" aria-live="polite">{vao.length} {vao.length === 1 ? 'marcada' : 'marcadas'}, <Valor v={-vao.reduce((t, l) => t + l.valor, 0)} /></p><Botao type="submit" ocupado={ocupado} disabled={!compras.length}>Mover para {para}</Botao></>}>
      <Cabeca cartao={cartao} f={f} />
      {!compras.length ? <Vazio titulo="Nenhuma compra nesta fatura" /> : <>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-manso px-3 font-medium"><input type="checkbox" checked={todas} ref={(c) => { if (c) c.indeterminate = vao.length > 0 && !todas; }} onChange={() => setMarcadas(new Set(todas ? [] : compras.map((l) => l.id)))} className="size-5 accent-azul-botao" />A fatura inteira ({compras.length})</label>
        <ul className="px-3">{compras.map((l) => { const v = aparencia(l, cats); return <li key={l.id} className="border-b border-linha/70 last:border-0"><label className="flex min-h-13 cursor-pointer items-center gap-3"><input type="checkbox" checked={marcadas.has(l.id)} onChange={() => alternar(l.id)} className="size-5 shrink-0 accent-azul-botao" /><Selo nome={v.nome} cor={v.cor} icone={v.icone} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate">{l.descricao}{l.parcela && l.parcelas ? ` ${l.parcela}/${l.parcelas}` : ''}</span><span className="text-[13px] text-fraco">{diaCurto(l.lancado_em)}</span></span><Valor v={l.valor} tinta="auto" /></label></li>; })}</ul>
      </>}
      <Erro erro={erro} />
    </Janela>
  );
}

const TINTA = { verde: 'text-verde', vermelho: 'text-vermelho', azul: 'text-azul-forte', ambar: 'text-ambar', neutro: 'text-fraco' };
/** As doze faturas do ano, em lista ou em gráfico. */
function Faturas({ cartao, mes, aba: inicial, aoFechar }: Props & { aba: 'historico' | 'evolucao' }) {
  const [ano, setAno] = useState(Number(mes.slice(0, 4))), [aba, setAba] = useState(inicial), [modo, setModo] = useState<'mes' | 'soma'>('mes'), q = usePeriodo(`${ano}-01-01`, `${ano}-12-31`), { faturas } = useContexto(), { abrir, mudarMes } = useSessao(), ir = useNavigate(), h = hoje(), fixas = useFixasDoCartao(`${ano}-12`);
  const fs = Array.from({ length: 12 }, (_, i) => resumoDaFatura(cartao, `${ano}-${String(i + 1).padStart(2, '0')}`, [...(q.data ?? []), ...fixas], h, faturas)), total = fs.reduce((t, f) => t + f.total, 0), com = fs.filter((f) => f.total > 0), maior = com.reduce<ResumoFatura | null>((m, f) => (!m || f.total > m.total ? f : m), null);
  const acumulado = fs.map((_, i) => fs.slice(0, i + 1).reduce((t, f) => t + f.total, 0));
  return (
    <Janela larga titulo={`Faturas de ${cartao.nome}`} aoFechar={aoFechar}>
      <div className="flex flex-col gap-3 sm:flex-row"><Setas className="sm:flex-1" rotulo="Ano" voltar={() => setAno(ano - 1)} avancar={() => setAno(ano + 1)}>{ano}<span className="ml-2 font-normal text-fraco"><Valor v={total} /></span></Setas><Fichas className="sm:w-64" rotulo="Ver como" valor={aba} mudar={setAba} itens={[{ id: 'historico', nome: 'Lista' }, { id: 'evolucao', nome: 'Evolução' }]} /></div>
      {q.error ? <Erro erro={q.error} tentar={() => { void q.refetch(); }} /> : q.isPending ? <Ossos linhas={8} /> : !com.length ? <Vazio icone="receipt_long" titulo={`Nenhuma fatura em ${ano}`} /> : aba === 'evolucao' ? <>
        <Fichas className="self-center" rotulo="Valores" valor={modo} mudar={setModo} itens={[{ id: 'mes', nome: 'Mês a mês' }, { id: 'soma', nome: 'Acumulado no ano' }]} />
        <Evolucao titulo={`Faturas de ${cartao.nome} em ${ano}`} cor="#7e57c2" valores={modo === 'mes' ? fs.map((f) => Math.max(0, f.total)) : acumulado} rotulos={fs.map((f) => ({ curto: mesCurto(f.mes), longo: nomeDoMes(f.mes) }))} marco={h.startsWith(String(ano)) ? Number(h.slice(5, 7)) - 1 : undefined} altura={240} />
        <dl className="grid grid-cols-3 rounded-2xl bg-manso py-3 text-center [&_dt]:text-[13px] [&_dt]:text-fraco"><div><dt>Total do ano</dt><dd><Valor v={total} className="font-semibold" /></dd></div><div><dt>Média por fatura</dt><dd><Valor v={Math.round(total / com.length)} className="font-semibold" /></dd></div><div><dt>Maior, {mesCurto(maior!.mes).toLowerCase()}</dt><dd><Valor v={maior!.total} className="font-semibold" /></dd></div></dl>
      </> : <ul>{fs.filter((f) => f.situacao !== 'vazia').map((f) => {
        const s = SITUACAO[f.situacao], ver = () => { mudarMes(f.mes); ir(`/lancamentos?conta=${cartao.id}`); aoFechar(); };
        return (
          <li key={f.mes} className="flex items-center gap-1 border-b border-linha/70 last:border-0">
            <button type="button" onClick={ver} className="-ml-2 flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 text-left hover:bg-manso"><Icone nome={s.icone} className={cx('size-5.5', TINTA[s.tom])} /><span className="min-w-0 flex-1"><span className="block">{nomeDoMes(f.mes, false)}</span><span className="block text-[13px] text-fraco">{s.nome}, {h > f.vence_em ? 'venceu' : 'vence'} {diaCurto(f.vence_em)}{f.pago > 0 && f.falta > 0 && `, falta ${reais(f.falta)}`}</span></span><Valor v={f.total} className="font-medium" /></button>
            <MenuMais rotulo={`Opções da fatura de ${nomeDoMes(f.mes)}`} itens={[f.falta > 0 && { nome: 'Registrar pagamento', icone: 'check_circle', acao: () => abrir({ janela: 'fatura', cartao, mes: f.mes }) }, { nome: 'Ver compras', icone: 'receipt_long', acao: ver }, { nome: 'Gráfico por categorias', icone: 'donut_small', acao: () => abrir({ janela: 'cartao', acao: 'categorias', cartao, mes: f.mes }) }, { nome: 'Reajustar fatura', icone: 'tune', acao: () => abrir({ janela: 'cartao', acao: 'reajustar', cartao, mes: f.mes }) }, { nome: 'Datas desta fatura', icone: 'calendar_month', acao: () => abrir({ janela: 'cartao', acao: 'datas', cartao, mes: f.mes }) }]} />
          </li>
        );
      })}</ul>}
    </Janela>
  );
}

function PorCategoria({ cartao, mes: inicial, aoFechar }: Props) {
  const [mes, setMes] = useState(inicial), [modo, setModo] = useState<'rosca' | 'barras'>('rosca'), doMes = useDoMes(mes), cats = useCategorias(), fatias = ranking((doMes.data ?? []).filter((l) => l.conta_id === cartao.id), cats.categorias, 'despesa'), total = fatias.reduce((t, f) => t + f.total, 0);
  const primeiras = fatias.slice(0, 7), outras = fatias.slice(7).reduce((t, f) => t + f.total, 0);
  return (
    <Janela titulo={`${cartao.nome} por categorias`} aoFechar={aoFechar}>
      <Setas rotulo="Fatura" voltar={() => setMes(somarMeses(mes, -1))} avancar={() => setMes(somarMeses(mes, 1))}>{nomeDoMes(mes)}</Setas>
      {doMes.error ? <Erro erro={doMes.error} /> : doMes.isPending ? <Ossos linhas={5} /> : !fatias.length ? <Vazio icone="donut_small" titulo={`Nenhuma compra em ${nomeDoMes(mes).toLowerCase()}`} /> : <>
        <Fichas className="self-center" rotulo="Ver como" valor={modo} mudar={setModo} itens={[{ id: 'rosca', nome: 'Pizza', icone: 'donut_small' }, { id: 'barras', nome: 'Barras', icone: 'bar_chart' }]} />
        {modo === 'rosca' ? <Rosca titulo="Compras por categoria" partes={[...primeiras, ...(outras ? [{ id: 'outras', nome: 'Outras', total: outras, cor: '#8a94a6' }] : [])]} /> : <Ranking fatias={fatias} total={total} maximo={10} alto />}
        <ul>{fatias.map((f) => <li key={f.id} className="flex min-h-12 items-center gap-3 border-b border-linha/70 last:border-0"><Selo nome={f.nome} cor={f.cor} icone={f.icone} className="size-8" /><span className="min-w-0 flex-1 truncate">{f.nome}</span><span className="num text-[13px] text-fraco">{porcento(f.parte)}</span><Valor v={f.total} className="w-28 text-right" /></li>)}</ul>
      </>}
    </Janela>
  );
}
