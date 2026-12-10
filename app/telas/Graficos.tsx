import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { resumoDaFatura } from '../../dominio/cartao.ts';
import { reais } from '../../dominio/lancamento.ts';
import { diaNoMes, fimDoMes, hoje, inicioDoMes, mesCurto, nomeDoDia, nomeDoMes, somarMeses } from '../../dominio/mes.ts';
import { saldoPorDia } from '../../dominio/relatorio.ts';
import { noLado, porDia, porRecorrencia, ranking, SEM_CATEGORIA, totalDo, variacao, type Lado } from '../../dominio/resumo.ts';
import type { Lancamento } from '../../dominio/tipos.ts';
import { Tela } from '../casca/Tela.tsx';
import { useCategorias, useContas, useDoMes, useLista, usePeriodo, useSomas } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { Escolha } from '../ui/Campos.tsx';
import { curto, Evolucao, Fluxo, porcento, Ranking, Rosca, type Parte } from '../ui/graficos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Abas, Cartao, clarear, cx, Erro, Fichas, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';

type Aba = Lado | 'outros';

/** Rosca com a lista ao lado no computador e embaixo no celular. Cada linha leva aos lançamentos. */
function RoscaComLista({ titulo, partes, para }: { titulo: string; partes: Parte[]; para: (id: string) => string }) {
  const total = partes.reduce((t, p) => t + p.total, 0);
  return (
    <Cartao titulo={titulo}>
      {!total ? <Vazio icone="donut_small" titulo="Nada neste mês" /> : (
        <div className="@container"><div className="flex flex-col gap-4 @md:flex-row @md:items-center">
          <Rosca partes={partes} titulo={titulo} className="max-w-52 @md:w-1/2" />
          <ul className="min-w-0 flex-1 rounded-2xl bg-manso px-2 py-1">{partes.filter((p) => p.total > 0).map((p) => <li key={p.id} className="border-b border-linha/70 last:border-0"><Link to={para(p.id)} className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 hover:bg-papel"><i className="size-2.5 shrink-0 rounded-full" style={{ background: p.cor }} /><span className="min-w-0 flex-1 truncate">{p.nome}</span><Valor v={p.total} /><Icone nome="chevron_right" className="size-4.5 text-fraco" /></Link></li>)}</ul>
        </div></div>
      )}
    </Cartao>
  );
}

const diasDoMes = (mes: string) => Array.from({ length: Number(fimDoMes(mes).slice(8)) }, (_, i) => ({ curto: String(i + 1), longo: nomeDoDia(diaNoMes(mes, i + 1)) }));
const acumular = (v: number[]) => { let t = 0; return v.map((x) => (t += x)); };

function PorLado({ lado, ls }: { lado: Lado; ls: Lancamento[] }) {
  const { mes } = useSessao(), cats = useCategorias(), { porId } = useContas(), [p, setP] = useSearchParams(), escolhida = p.get('categoria'), [todas, verTodas] = useState(false), [modo, setModo] = useState<'dia' | 'soma' | 'meses'>('dia'), h = hoje();
  const doze = usePeriodo(inicioDoMes(somarMeses(mes, -11)), fimDoMes(mes), 'caixa_em', modo === 'meses');
  const escolher = (id: string | null) => setP((a) => { const n = new URLSearchParams(a); if (id) n.set('categoria', id); else n.delete('categoria'); return n; }, { replace: true });
  const fatias = useMemo(() => ranking(ls, cats.categorias, lado), [ls, cats.categorias, lado]), total = totalDo(ls, lado);
  const alvo = escolhida ? cats.porId.get(escolhida) : undefined, visual = escolhida === SEM_CATEGORIA ? cats.visual(null) : alvo ? cats.visual(alvo.id) : null, cor = visual?.cor ?? (lado === 'despesa' ? 'var(--vermelho-vivo)' : 'var(--verde-vivo)');
  const daCategoria = (l: Lancamento) => !escolhida || (escolhida === SEM_CATEGORIA ? !l.categoria_id : l.categoria_id === escolhida || cats.porId.get(l.categoria_id ?? '')?.pai_id === escolhida);
  const meus = ls.filter(daCategoria), dias = porDia(meus, lado, mes), meses = Array.from({ length: 12 }, (_, i) => somarMeses(mes, i - 11)), soma = totalDo(meus, lado);
  const valores = modo === 'dia' ? dias : modo === 'soma' ? acumular(dias) : meses.map((m) => totalDo((doze.data ?? []).filter((l) => l.mes_caixa === m && daCategoria(l)), lado));
  const rotulos = modo === 'meses' ? meses.map((m) => ({ curto: mesCurto(m), longo: nomeDoMes(m) })) : diasDoMes(mes), filhas = escolhida && !alvo?.pai_id ? ranking(ls, cats.categorias, lado, escolhida) : [];
  const rec = porRecorrencia(ls, lado), palavra = lado === 'despesa' ? 'Despesas' : 'Receitas', contas = new Map<string, number>();
  for (const l of ls) { const v = noLado(l, lado); if (v) contas.set(l.conta_id, (contas.get(l.conta_id) ?? 0) + v); }
  const pago = totalDo(ls.filter((l) => l.efetivado_em), lado);
  if (!fatias.length) return <Cartao><Vazio icone="donut_small" titulo={`Nenhuma ${lado} em ${nomeDoMes(mes, false).toLowerCase()}`}>Os gráficos aparecem assim que houver lançamentos.</Vazio></Cartao>;
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-2">
      <Cartao titulo="Ranking de categorias" sub={escolhida ? undefined : 'Toque em uma para ver os detalhes'}>
        <div className="@container flex flex-1 flex-col"><div className="flex flex-1 flex-col gap-4 @xl:flex-row">
          <div className="flex min-h-64 flex-1 flex-col"><Ranking fatias={fatias} total={total} maximo={todas ? 30 : 6} aoEscolher={(f) => escolher(f.id)} alto /></div>
          <ul className="w-full min-w-0 self-start rounded-2xl bg-manso px-2 py-1 @xl:w-60">
            {fatias.slice(0, todas ? 30 : 6).map((f) => <li key={f.id} className="border-b border-dashed border-linha last:border-0"><button type="button" aria-pressed={escolhida === f.id} onClick={() => escolher(escolhida === f.id ? null : f.id)} className="flex min-h-13 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-papel aria-pressed:bg-papel"><Selo nome={f.nome} cor={f.cor} icone={f.icone} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate leading-tight">{f.nome}</span><Valor v={f.total} className="text-[13.5px] text-fraco" /></span><span className="num text-[13.5px] text-fraco">{porcento(f.parte)}</span></button></li>)}
          </ul>
        </div>
        {fatias.length > 6 && <button type="button" onClick={() => verTodas(!todas)} className="mt-2 min-h-10 self-center rounded-full px-4 font-semibold text-azul-forte hover:bg-azul-leve">{todas ? 'Mostrar só as maiores' : `Mostrar todas as ${fatias.length}`}</button>}</div>
      </Cartao>

      <Cartao titulo={visual?.nome ?? `Todas as ${palavra.toLowerCase()}`} sub={<><Valor v={modo === 'meses' ? valores.reduce((t, v) => t + v, 0) : soma} />{modo === 'meses' ? ' em 12 meses' : ` em ${nomeDoMes(mes, false).toLowerCase()}, ${porcento(soma / total)} do total`}</>}>
        <div className="flex flex-col gap-4">
          <Escolha rotulo="Categoria" valor={escolhida} mudar={escolher} opcoes={cats.opcoes(lado)} semNada="Todas" vazio="Todas" />
          <Fichas rotulo="Como ver" valor={modo} mudar={setModo} itens={[{ id: 'dia', nome: 'Por dia' }, { id: 'soma', nome: 'Acumulado' }, { id: 'meses', nome: '12 meses' }]} />
          {modo === 'meses' && !doze.data ? <Ossos linhas={3} /> : <Evolucao valores={valores} rotulos={rotulos} cor={cor} titulo={`${visual?.nome ?? palavra}, evolução`} marco={modo !== 'meses' && mes === h.slice(0, 7) ? Number(h.slice(8)) - 1 : undefined} altura={filhas.length > 1 ? 200 : 250} />}
          {filhas.length > 1 && <div><h3 className="mb-1 text-[13.5px] font-medium text-fraco">Subcategorias</h3><ul>{filhas.map((f) => <li key={f.id}><button type="button" onClick={() => escolher(f.id)} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 text-left hover:bg-manso"><Selo nome={f.nome} cor={visual?.cor} icone={f.icone} className="size-7.5" /><span className="w-32 truncate">{f.nome}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-linha"><i className="block h-full rounded-full" style={{ width: `${f.parte * 100}%`, background: cor }} /></span><Valor v={f.total} className="w-24 text-right" /></button></li>)}</ul></div>}
          {escolhida && <Link to={`/lancamentos?categoria=${escolhida}`} className="flex min-h-10 items-center gap-2 self-start rounded-full px-3 font-semibold text-azul-forte hover:bg-azul-leve"><Icone nome="receipt_long" />Ver lançamentos</Link>}
        </div>
      </Cartao>

      <RoscaComLista titulo={`${palavra} por recorrência`} para={(id) => `/lancamentos?tipo=${lado}&recorrencia=${id}`} partes={[{ id: 'fixa', nome: 'Fixas', total: rec.fixa, cor: '#1e88e5' }, { id: 'parcelada', nome: 'Parceladas', total: rec.parcelada, cor: '#ffb300' }, { id: 'variavel', nome: 'Variáveis', total: rec.variavel, cor: '#e04b3a' }]} />
      <RoscaComLista titulo={`${palavra} por conta`} para={(id) => `/lancamentos?tipo=${lado}&conta=${id}`} partes={[...contas].sort((a, b) => b[1] - a[1]).map(([id, v], i) => { const c = porId.get(id); return { id, nome: c ? (c.tipo === 'cartao' ? `${c.nome} (cartão)` : c.nome) : 'Conta particular', total: v, cor: c?.cor ? (c.tipo === 'cartao' ? clarear(c.cor) : c.cor) : ['#546e7a', '#8e24aa'][i % 2]! }; })} />
      <RoscaComLista titulo={lado === 'despesa' ? 'Pagas e a pagar' : 'Recebidas e a receber'} para={(id) => `/lancamentos?tipo=${lado}&situacao=${id}`} partes={[{ id: 'pagos', nome: lado === 'despesa' ? 'Pagas' : 'Recebidas', total: pago, cor: '#17a05d' }, { id: 'pendentes', nome: lado === 'despesa' ? 'A pagar' : 'A receber', total: total - pago, cor: '#8a94a6' }]} />
      <Comparar lado={lado} ls={ls} />
    </div>
  );
}

/** Onde mudou em relação ao mês passado. É a pergunta que as pessoas mais fazem. */
function Comparar({ lado, ls }: { lado: Lado; ls: Lancamento[] }) {
  const { mes } = useSessao(), cats = useCategorias(), antes = useDoMes(somarMeses(mes, -1)), nomeAntes = nomeDoMes(somarMeses(mes, -1), false).toLowerCase();
  const a = new Map(ranking(antes.data ?? [], cats.categorias, lado).map((f) => [f.id, f])), b = new Map(ranking(ls, cats.categorias, lado).map((f) => [f.id, f]));
  const mudou = [...new Set([...a.keys(), ...b.keys()])].map((id) => ({ f: (b.get(id) ?? a.get(id))!, de: a.get(id)?.total ?? 0, para: b.get(id)?.total ?? 0 })).map((x) => ({ ...x, dif: x.para - x.de })).filter((x) => x.dif).sort((x, y) => Math.abs(y.dif) - Math.abs(x.dif)).slice(0, 6);
  return (
    <Cartao titulo={`O que mudou desde ${nomeAntes}`}>
      {!antes.data ? <Ossos linhas={4} /> : !mudou.length ? <Vazio icone="trending_up" titulo="Nada mudou" /> : (
        <ul>{mudou.map(({ f, de, dif }) => { const ruim = lado === 'despesa' ? dif > 0 : dif < 0, v = variacao(de + dif, de); return (
          <li key={f.id} className="flex min-h-13 items-center gap-3 border-b border-linha/70 last:border-0"><Selo nome={f.nome} cor={f.cor} icone={f.icone} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate leading-tight">{f.nome}</span><span className="text-[13.5px] text-fraco">antes {reais(de)}</span></span><span className={cx('flex items-center gap-1 font-medium', ruim ? 'text-vermelho' : 'text-verde')}><Icone nome={dif > 0 ? 'arrow_upward' : 'arrow_downward'} className="size-4" /><Valor v={Math.abs(dif)} /></span><span className="num w-14 text-right text-[13.5px] text-fraco">{v === null ? 'nova' : porcento(Math.abs(v)).replace(/,\d/, '')}</span></li>
        ); })}</ul>
      )}
    </Cartao>
  );
}

function Outros({ ls }: { ls: Lancamento[] }) {
  const { mes } = useSessao(), { todas, cartoes } = useContas(), somas = useSomas(), faturas = useLista('faturas'), h = hoje(), [quantos, setQuantos] = useState<'6' | '12'>('12'), n = Number(quantos);
  const longo = usePeriodo(inicioDoMes(somarMeses(mes, 1 - n)), fimDoMes(mes)), meses = Array.from({ length: n }, (_, i) => somarMeses(mes, i + 1 - n));
  const tudo = meses.map((m) => { const x = (longo.data ?? []).filter((l) => l.mes_caixa === m); return { mes: m, curto: mesCurto(m), longo: nomeDoMes(m), receita: totalDo(x, 'receita'), despesa: totalDo(x, 'despesa') }; });
  const primeiro = tudo.findIndex((m) => m.receita || m.despesa), fluxo = tudo.slice(Math.max(0, Math.min(primeiro, n - 3)));
  const com = fluxo.filter((m) => m.receita || m.despesa), media = (k: 'receita' | 'despesa') => (com.length ? com.reduce((t, m) => t + m[k], 0) / com.length : 0), sobra = fluxo.map((m) => m.receita - m.despesa), entrou = media('receita');
  const saldos = somas.data ? saldoPorDia(todas, somas.data, ls, cartoes.map((c) => resumoDaFatura(c, mes, ls, h, faturas.lista)), mes, h) : null, menor = saldos ? Math.min(...saldos) : 0, diaMenor = saldos ? saldos.indexOf(menor) + 1 : 0;
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-2">
      <Cartao titulo="Saldo dia a dia" sub={mes === h.slice(0, 7) ? 'O ponto marca hoje. Depois dele é previsão.' : nomeDoMes(mes)} className="lg:col-span-2">
        {!saldos ? <Ossos linhas={3} /> : <><Evolucao valores={saldos} rotulos={diasDoMes(mes)} cor="#1e88e5" titulo="Saldo ao fim de cada dia" marco={mes === h.slice(0, 7) ? Number(h.slice(8)) - 1 : undefined} altura={260} /><p className="pt-3 text-center text-[13.5px] text-fraco">Menor saldo do mês: <b className={cx('num', menor < 0 ? 'text-vermelho' : 'text-texto')}>{reais(menor)}</b>, no dia {diaMenor}.</p></>}
      </Cartao>
      <Cartao titulo="Fluxo de caixa" acoes={<Fichas rotulo="Período" valor={quantos} mudar={setQuantos} itens={[{ id: '6', nome: '6 meses' }, { id: '12', nome: '12 meses' }]} className="mr-2" />}>{longo.data ? <Fluxo meses={fluxo} atual={mes} altura={240} /> : <Ossos linhas={4} />}</Cartao>
      <Cartao titulo="Quanto sobrou por mês" sub="Entradas menos saídas">{longo.data ? <Evolucao valores={sobra} rotulos={fluxo.map((m) => ({ curto: m.curto, longo: m.longo }))} cor="#17a05d" titulo="Sobra por mês" altura={270} /> : <Ossos linhas={4} />}</Cartao>
      <Cartao titulo="Médias por mês" sub={`Nos ${com.length || n} meses com lançamentos`} className="lg:col-span-2">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">{([['Entra', entrou, 'entrada'], ['Sai', media('despesa'), 'saida'], ['Sobra', entrou - media('despesa'), 'auto']] as const).map(([nome, v, tinta]) => <div key={nome} className="rounded-2xl bg-manso px-4 py-3"><dt className="text-[13.5px] text-fraco">{nome}</dt><dd><Valor v={Math.round(v)} tinta={tinta} className="text-lg font-semibold" /></dd></div>)}<div className="rounded-2xl bg-manso px-4 py-3"><dt className="text-[13.5px] text-fraco">Do que entra, sobra</dt><dd className="num text-lg font-semibold">{entrou ? porcento((entrou - media('despesa')) / entrou) : curto(0)}</dd></div></dl>
      </Cartao>
    </div>
  );
}

export function Graficos() {
  const doMes = useDoMes(), cats = useCategorias(), [p, setP] = useSearchParams(), aba: Aba = p.get('aba') === 'outros' ? 'outros' : p.get('lado') === 'receita' ? 'receita' : 'despesa';
  const mudar = (a: Aba) => setP(a === 'outros' ? { aba: 'outros' } : { lado: a }, { replace: true });
  return (
    <Tela titulo="Gráficos">
      <Cartao semMargem className="px-2 pt-1"><Abas valor={aba} mudar={mudar} itens={[{ id: 'despesa', nome: 'Despesas', cor: 'despesa' }, { id: 'receita', nome: 'Receitas', cor: 'receita' }, { id: 'outros', nome: 'Outros' }]} /></Cartao>
      {doMes.error ? <Erro erro={doMes.error} tentar={doMes.refetch} /> : doMes.isPending || cats.isPending ? <div className="grid gap-3 md:gap-4 lg:grid-cols-2"><Cartao><Ossos linhas={5} /></Cartao><Cartao><Ossos linhas={5} /></Cartao></div> : aba === 'outros' ? <Outros ls={doMes.data} /> : <PorLado key={aba} lado={aba} ls={doMes.data} />}
    </Tela>
  );
}
