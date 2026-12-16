import { use, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { datasDaFatura, faturaDaVez, resumoDaFatura, type ResumoFatura } from '../../dominio/cartao.ts';
import { reais } from '../../dominio/lancamento.ts';
import { diaCurto, diasEntre, fimDoMes, hoje, inicioDoMes, mesCurto, nomeDoMes, somarMeses } from '../../dominio/mes.ts';
import { gastoDoOrcamento, orcamentosDoMes, porRecorrencia, ranking, totalDo, variacao, type Lado } from '../../dominio/resumo.ts';
import { faturasAbertas, limiteUsado, saldoDaConta, saldoGeral, type Saldo } from '../../dominio/saldo.ts';
import type { Conta, Lancamento, Somas } from '../../dominio/tipos.ts';
import { ContextoCasca } from '../casca/Casca.tsx';
import { Tela } from '../casca/Tela.tsx';
import { useCategorias, useContas, useDoMes, useLista, usePendentes, usePeriodo, useSomas } from '../dados/consultas.ts';
import { aparelho } from '../dados/aparelho.ts';
import { useAvisos } from '../dados/avisos.ts';
import { useSessao } from '../dados/contexto.tsx';
import { Fluxo, porcento, Progresso, Ranking, Rosca } from '../ui/graficos.tsx';
import { Estrela, Icone, Marca, type NomeIcone } from '../ui/Icone.tsx';
import { SITUACAO } from '../ui/nomes.ts';
import { Botao, BotaoIcone, Cartao, cx, Erro, MenuMais, Osso, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { Efetivar } from './Efetivar.tsx';
import { useMenus } from './menus.tsx';

/** O caminho do dinheiro no mês: como começou, onde está e onde deve terminar. */
function Caminho({ saldo, deitado, mes }: { saldo: Saldo | null; deitado?: boolean; mes: string }) {
  const agora = hoje().slice(0, 7), passou = mes < agora, futuro = mes > agora;
  const passos: { v?: number; nome: string; ponto: ReactNode; forte?: boolean }[] = [
    { v: saldo?.inicial, nome: 'Inicial', ponto: <span className="grid size-6 place-items-center rounded-full bg-azul text-white"><Icone nome="check" className="size-4.5" /></span> },
    { v: saldo?.atual, nome: passou ? 'Saldo no fim do mês' : 'Saldo atual', forte: true, ponto: <span className="grid size-8 place-items-center rounded-full bg-azul-leve"><i className="size-3.5 rounded-full bg-azul" /></span> },
    { v: saldo?.previsto, nome: 'Previsto', ponto: <span className="grid size-6 place-items-center rounded-full bg-linha text-fraco"><Icone nome={passou ? 'check' : 'schedule'} className="size-4.5" /></span> },
  ];
  const numero = (p: (typeof passos)[number]) => p.v === undefined ? <Osso className={cx('my-1 h-5 w-24', deitado && 'mx-auto')} /> : <Valor v={p.v} className={cx('block leading-tight', p.forte ? (deitado ? 'text-[19px] font-semibold' : 'text-[25px] font-semibold tracking-tight') : 'text-[15px] text-fraco md:text-[17px] md:text-texto', p.v < 0 && 'text-vermelho!')} />;
  const cheia = cx('animate-[crescer_.7s_var(--ease-sai)] rounded-full bg-azul', futuro && 'opacity-35'), falta = passou ? cheia : deitado ? 'border-t-2 border-dotted border-fraco/40' : 'border-l-2 border-dotted border-fraco/40';
  if (deitado) return (
    <div className="rounded-cartao bg-papel px-2 pt-3 pb-3.5 text-texto">
      <div className="relative grid h-8 grid-cols-3 place-items-center">
        <i className={cx('absolute right-1/2 left-[calc(16.66%+1rem)] h-0.5 origin-left', cheia)} /><i className={cx('absolute right-[calc(16.66%+.8rem)] left-[calc(50%+1.1rem)] h-0.5 origin-left', falta)} />
        {passos.map((p) => <span key={p.nome} className="relative">{p.ponto}</span>)}
      </div>
      <dl className="mt-1 grid grid-cols-[1fr_1.15fr_1fr] items-end text-center">{passos.map((p) => <div key={p.nome} className="flex min-w-0 flex-col-reverse"><dt className="text-[12.5px] text-fraco">{p.nome}</dt><dd>{numero(p)}</dd></div>)}</dl>
    </div>
  );
  return (
    <dl className="relative flex flex-1 flex-col justify-between gap-5">
      <i className={cx('absolute top-5 bottom-1/2 left-[15px] w-0.5 origin-top', cheia.replace('crescer', 'descerlinha'))} /><i className={cx('absolute top-[calc(50%+1.2rem)] bottom-8 left-[15px] w-0.5 origin-top', falta.replace('crescer', 'descerlinha'))} />
      {passos.map((p) => <div key={p.nome} className="relative flex items-center gap-4"><span className="grid w-8 shrink-0 place-items-center">{p.ponto}</span><div className="flex flex-col-reverse"><dt className="text-[13.5px] text-fraco">{p.nome}</dt><dd>{numero(p)}</dd></div></div>)}
    </dl>
  );
}

function Resumo({ icone, cor, valor, nome, antes, agora, bomSubir, para, mes }: { icone: NomeIcone; cor: 'azul' | 'verde' | 'vermelho'; valor: number | undefined; nome: string; antes?: number; agora?: number; bomSubir: boolean; para: string; mes: string }) {
  const v = antes === undefined || agora === undefined ? null : variacao(agora, antes), subiu = (v ?? 0) > 0, tom = v === null || v === 0 ? 'bg-manso text-fraco' : subiu === bomSubir ? 'bg-verde-leve text-verde' : 'bg-vermelho-leve text-vermelho';
  return (
    <Link to={para} className="flex min-w-0 items-start gap-3 rounded-cartao border border-linha/70 bg-papel p-4 shadow-cartao transition-colors hover:border-azul/40 xl:p-5">
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-full text-white max-sm:size-9', { azul: 'bg-azul-botao', verde: 'bg-verde-vivo', vermelho: 'bg-vermelho-vivo' }[cor])}><Icone nome={icone} className="size-5.5" /></span>
      <span className="flex min-w-0 flex-col items-start">
        {valor === undefined ? <Osso className="my-1 h-5 w-24" /> : <Valor v={valor} className={cx('text-[17px] leading-tight font-semibold xl:text-[19px]', { azul: 'text-azul-forte', verde: 'text-verde', vermelho: 'text-vermelho' }[cor])} />}
        <span className="text-[13.5px] text-fraco">{nome}</span>
        {v !== null && <span className={cx('mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12.5px] font-medium', tom)}>{v !== 0 && <Icone nome={subiu ? 'trending_up' : 'trending_down'} className="size-4" />}{porcento(Math.min(9.99, Math.abs(v)))}<span className="max-sm:hidden">vs. {mesCurto(somarMeses(mes, -1)).toLowerCase()}</span></span>}
      </span>
    </Link>
  );
}

function AvisosDoBanco() {
  const { prontos } = useAvisos();
  if (!prontos.length) return null;
  return <Link to="/avisos" className="flex min-h-14 items-center gap-3 rounded-cartao bg-azul-leve px-4 py-2.5 text-azul-forte shadow-cartao hover:brightness-97"><Icone nome="notifications" className="size-6" /><span className="min-w-0 flex-1"><span className="block font-semibold">{prontos.length === 1 ? '1 aviso do banco para conferir' : `${prontos.length} avisos do banco para conferir`}</span><span className="block truncate text-sm">{prontos.slice(0, 3).map((p) => p.descricao).join(', ')}</span></span><Icone nome="chevron_right" className="size-6" /></Link>;
}

const AbrirTela = ({ para, rotulo }: { para: string; rotulo: string }) => { const ir = useNavigate(); return <BotaoIcone nome="open_in_new" rotulo={rotulo} className="text-fraco" onClick={() => ir(para)} />; };

function CartaoContas({ contas, todas, somas, doMes }: { contas: Conta[]; todas: Conta[]; somas: Somas | undefined; doMes: Lancamento[] | undefined }) {
  const ir = useNavigate(), menu = useMenus(), fora = (c: Conta) => !c.no_total && <span className="block text-[12.5px] text-fraco">Fora do total</span>;
  const linhas = contas.map((c) => {
    const meus = doMes?.filter((l) => l.conta_id === c.id && l.efetivado_em) ?? [];
    return { c, entrou: meus.filter((l) => l.valor > 0).reduce((t, l) => t + l.valor, 0), saiu: meus.filter((l) => l.valor < 0).reduce((t, l) => t + l.valor, 0), saldo: somas ? saldoDaConta(c, somas, todas) : null };
  });
  const soma = (f: (l: (typeof linhas)[number]) => number) => linhas.filter((l) => l.c.no_total).reduce((t, l) => t + f(l), 0);
  return (
    <Cartao titulo="Contas" acoes={<><AbrirTela para="/contas" rotulo="Abrir contas" /><MenuMais rotulo="Opções de contas" itens={[{ nome: 'Nova conta', icone: 'add', acao: () => ir('/contas?nova=1') }, { nome: 'Ver todas', icone: 'account_balance', acao: () => ir('/contas') }]} /></>}>
      {!contas.length ? <Vazio icone="account_balance" titulo="Nenhuma conta ainda" acao={<Botao icone="add" onClick={() => ir('/contas?nova=1')}>Criar conta</Botao>}>Comece pela conta em que você recebe o salário.</Vazio> : <>
        <ul className="flex flex-col md:hidden">
          {linhas.map(({ c, saldo }) => <li key={c.id} className="flex items-center border-b border-linha/70"><Link to={`/lancamentos?conta=${c.id}`} className="-ml-2 flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 active:bg-manso"><Selo nome={c.nome} cor={c.cor} icone={c.icone} /><span className="min-w-0 flex-1 truncate">{c.nome}{fora(c)}</span>{saldo ? <span className="text-right"><Valor v={saldo.atual} tinta={saldo.atual < 0 ? 'saida' : 'neutra'} className="block" /><span className="block text-[12.5px] text-fraco">Previsto <Valor v={saldo.previsto} tinta={saldo.previsto < 0 ? 'saida' : 'neutra'} /></span></span> : <Osso className="h-4 w-20" />}</Link><MenuMais rotulo={`Opções de ${c.nome}`} itens={menu(c)} className="-mr-2" /></li>)}
          <li className="mt-2.5 flex min-h-13 items-center justify-between rounded-2xl bg-manso px-4"><span>Total</span><span className="text-right"><Valor v={soma((l) => l.saldo?.atual ?? 0)} className="block font-semibold" /><span className="block text-[12.5px] text-fraco">Previsto <Valor v={soma((l) => l.saldo?.previsto ?? 0)} /></span></span></li>
        </ul>
        <table className="w-full text-left max-md:hidden">
          <thead><tr className="text-[13.5px] text-fraco [&>th]:h-10 [&>th]:border-b [&>th]:border-linha [&>th]:font-normal [&>th:first-child]:pl-3 [&>th:last-child]:pr-3"><th>Descrição</th><th className="text-right">Entradas</th><th className="text-right">Saídas</th><th className="text-right">Saldo</th><th className="text-right">Previsto</th><th className="w-11"><span className="sr-only">Opções</span></th></tr></thead>
          <tbody>
            {linhas.map(({ c, entrou, saiu, saldo }) => (
              <tr key={c.id} onClick={() => ir(`/lancamentos?conta=${c.id}`)} className="cursor-pointer hover:bg-manso [&>td]:h-13 [&>td]:border-b [&>td]:border-linha/70 [&>td:first-child]:pl-3 [&>td:last-child]:pr-3">
                <td><Link to={`/lancamentos?conta=${c.id}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-3"><Selo nome={c.nome} cor={c.cor} icone={c.icone} className="size-8" /><span className="truncate">{c.nome}{fora(c)}</span></Link></td>
                <td className="text-right"><Valor v={entrou} tinta="auto" /></td><td className="text-right"><Valor v={saiu} tinta="auto" /></td><td className="text-right font-semibold">{saldo && <Valor v={saldo.atual} tinta={saldo.atual < 0 ? 'saida' : 'neutra'} />}</td><td className="text-right">{saldo && <Valor v={saldo.previsto} tinta={saldo.previsto < 0 ? 'saida' : 'neutra'} />}</td><td onClick={(e) => e.stopPropagation()}><MenuMais rotulo={`Opções de ${c.nome}`} itens={menu(c)} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="bg-manso [&>td]:h-12 [&>td:first-child]:rounded-l-xl [&>td:first-child]:pl-3 [&>td:last-child]:rounded-r-xl [&>td:last-child]:pr-3"><td>Total</td><td className="text-right"><Valor v={soma((l) => l.entrou)} tinta="auto" /></td><td className="text-right"><Valor v={soma((l) => l.saiu)} tinta="auto" /></td><td className="text-right font-semibold"><Valor v={soma((l) => l.saldo?.atual ?? 0)} /></td><td className="text-right"><Valor v={soma((l) => l.saldo?.previsto ?? 0)} /></td><td /></tr></tfoot>
        </table>
      </>}
    </Cartao>
  );
}

/** O que diz a linha de baixo do cartão. Paga a fatura do mês, ela some e a seguinte entra no lugar, com a de antes lembrada numa linha só. */
function SobreAFatura({ f, h }: { f: ResumoFatura & { anterior?: ResumoFatura }; h: string }) {
  // Na fatura seguinte, o ano do dia fica de fora: a linha é curta e o mês já diz qual é.
  const a = f.anterior, curto = (d: string) => diaCurto(d, a ? d : h), quando = h < f.fecha_em ? `fecha ${curto(f.fecha_em)}` : `${h > f.vence_em ? 'venceu' : 'vence'} ${curto(f.vence_em)}`;
  if (!a) return <>{SITUACAO[f.situacao].nome}, {quando}</>;
  return <><Icone nome="check" className="mr-0.5 inline size-4 align-[-3px] text-verde" />{nomeDoMes(a.mes, false)} {a.situacao === 'paga' ? 'paga' : 'sem compras'}<span aria-hidden="true"> · </span><span className="sr-only">, a de {nomeDoMes(f.mes, false).toLowerCase()} </span>{quando}</>;
}

/** Fatura da vez, limite e menu de cada cartão, logo abaixo da busca. */
function CartaoCartoes({ cartoes, faturas, somas }: { cartoes: Conta[]; faturas: (ResumoFatura & { anterior?: ResumoFatura })[] | null; somas: Somas | undefined }) {
  const { abrir } = useSessao(), ir = useNavigate(), menu = useMenus(), h = hoje();
  if (!cartoes.length) return null;
  return (
    <Cartao titulo="Cartões de crédito" acoes={<><AbrirTela para="/cartoes" rotulo="Abrir cartões" /><MenuMais rotulo="Opções de cartões" itens={[{ nome: 'Novo cartão', icone: 'add', acao: () => ir('/cartoes?novo=1') }, { nome: 'Ver todos', icone: 'credit_card', acao: () => ir('/cartoes') }]} /></>}>
      <ul className={cx('grid gap-x-8', cartoes.length > 1 && 'lg:grid-cols-2')}>
        {cartoes.map((c, i) => {
          const f = faturas?.[i], usado = somas ? limiteUsado(c, somas) : 0, parcial = f && f.pago > 0 && f.falta > 0;
          return (
            <li key={c.id} className="flex flex-col gap-2 border-b border-linha/70 py-3 first:pt-1 last:border-0 last:pb-1">
              <div className="flex items-center gap-3">
                <Link to={`/lancamentos?conta=${c.id}`} className="flex min-w-0 flex-1 items-center gap-3.5"><Selo quadrado nome={c.nome} cor={c.cor} icone={c.icone} bandeira={c.bandeira} className="size-10" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.nome}</span>{f && <span className={cx('block truncate text-[13px]', f.situacao === 'atrasada' ? 'text-vermelho' : 'text-fraco')}><SobreAFatura f={f} h={h} /></span>}</span>
                  <span className="text-right">{f ? <Valor v={parcial ? f.falta : Math.max(0, f.total)} tinta={f.situacao === 'atrasada' ? 'saida' : 'neutra'} className="block text-[17px] font-semibold" /> : <Osso className="h-5 w-24" />}<span className="block text-[12.5px] whitespace-nowrap text-fraco">{parcial ? 'Falta pagar' : f?.anterior ? `Fatura de ${nomeDoMes(f.mes, false).toLowerCase()}` : 'Fatura'}</span></span></Link>
                <MenuMais rotulo={`Opções de ${c.nome}`} itens={menu(c)} className="-mr-2" />
              </div>
              {!!c.limite && <div className="flex items-center gap-3"><Progresso rotulo={`Limite usado de ${c.nome}`} parte={usado / c.limite} cor={c.cor ?? '#1e88e5'} /><span className="shrink-0 text-[12.5px] text-fraco">Livre <Valor v={c.limite - usado} tinta={usado > c.limite ? 'saida' : 'neutra'} /></span>{f && f.falta > 0 && h >= f.fecha_em && <Botao variante="suave" className="min-h-9 px-3.5 text-sm" onClick={() => abrir({ janela: 'fatura', cartao: c, mes: f.mes })}>Pagar</Botao>}</div>}
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}

const CORES_RECORRENCIA = { fixa: '#1e88e5', parcelada: '#ffb300', variavel: '#dd4b3e' };
const NOMES_RECORRENCIA = { fixa: 'Fixas', parcelada: 'Parceladas', variavel: 'Variáveis' };

export function Inicio() {
  const { mes, abrir } = useSessao(), { contas, cartoes, todas, isPending, error } = useContas(), { oculto, alternarOculto } = use(ContextoCasca), cats = useCategorias(), somas = useSomas(), antesSomas = useSomas(somarMeses(mes, -1)), doMes = useDoMes(), doMesAntes = useDoMes(somarMeses(mes, -1));
  const orcamentos = useLista('orcamentos'), { lista: confirmadas } = useLista('faturas'), pendentes = usePendentes(), ir = useNavigate(), h = hoje(), agora = h.slice(0, 7), [lado, setLado] = useState<Lado>('despesa');
  const seis = usePeriodo(inicioDoMes(somarMeses(mes, -5)), fimDoMes(mes));
  // No mês de hoje, a fatura já paga dá lugar à seguinte: para isso, as compras que vencem no mês que vem.
  const seguinte = somarMeses(mes, 1), doSeguinte = usePeriodo(inicioDoMes(seguinte), fimDoMes(seguinte), 'caixa_em', mes === agora && cartoes.length > 0);
  const saldo = somas.data && !isPending ? saldoGeral(todas, somas.data) : null, saldoAntes = antesSomas.data && !isPending ? saldoGeral(todas, antesSomas.data) : null;
  const ls = doMes.data ?? [], fatias = useMemo(() => ranking(doMes.data ?? [], cats.categorias, lado), [doMes.data, cats.categorias, lado]);
  const total = (lado: Lado, d = doMes.data) => (d ? totalDo(d, lado) : undefined);
  const faturas = cartoes.map((c) => resumoDaFatura(c, mes, ls, h, confirmadas)), totalFaturas = doMes.data && faturas.reduce((t, f) => t + Math.max(0, f.total), 0), faturasAntes = doMesAntes.data && cartoes.reduce((t, c) => t + Math.max(0, resumoDaFatura(c, somarMeses(mes, -1), doMesAntes.data!, h).total), 0);
  const daVez = doMes.data && !doSeguinte.isLoading ? cartoes.map((c) => faturaDaVez(c, mes, ls, doSeguinte.data, h, confirmadas)) : null;
  const recorrencia = porRecorrencia(ls, 'despesa'), dosOrcamentos = orcamentosDoMes(orcamentos.lista, mes);
  const fluxo = Array.from({ length: 6 }, (_, i) => somarMeses(mes, i - 5)).map((m) => { const d = (seis.data ?? []).filter((l) => l.mes_caixa === m); return { mes: m, curto: mesCurto(m), longo: nomeDoMes(m), receita: Math.max(0, totalDo(d, 'receita')), despesa: Math.max(0, totalDo(d, 'despesa')) }; });

  // Faturas sem pagar entram na lista de próximos vencimentos como uma conta só.
  const abertas = somas.data ? cartoes.filter((c) => faturasAbertas(c, somas.data!) < 0).map((c) => ({ c, falta: -faturasAbertas(c, somas.data!), vence: datasDaFatura(c, mes, confirmadas).vence_em })) : [];
  const proximos = [
    ...(pendentes.data ?? []).filter((l) => !(l.tipo === 'transferencia' && l.valor > 0)).map((l) => ({ id: l.id, vence: l.vence_em, nome: l.descricao, valor: l.valor, visual: l.tipo === 'transferencia' ? { nome: '', cor: '#1e88e5', icone: 'payments' } : cats.visual(l.categoria_id), bandeira: undefined as string | null | undefined, tocar: () => abrir({ janela: 'lancamento', lancamento: l }), l: l as Lancamento | undefined, pagar: () => {}, verbo: l.tipo === 'receita' ? 'Receber' : l.tipo === 'transferencia' ? 'Efetivar' : 'Pagar' })),
    ...abertas.map(({ c, falta, vence }) => ({ id: c.id, vence, nome: `Fatura ${c.nome}`, valor: -falta, visual: { nome: c.nome, cor: c.cor ?? '#546e7a', icone: c.icone }, bandeira: c.bandeira, tocar: () => ir('/cartoes'), l: undefined, pagar: () => abrir({ janela: 'fatura', cartao: c, mes }), verbo: 'Pagar' })),
  ].sort((a, b) => a.vence.localeCompare(b.vence));
  const atrasados = proximos.filter((p) => p.vence < h && p.valor < 0);

  const quadroRanking = (
    <Cartao className="md:min-h-72" titulo="Ranking de categorias" sub={lado === 'despesa' ? 'Despesas' : 'Receitas'} acoes={<><AbrirTela para="/graficos" rotulo="Abrir gráficos" /><MenuMais rotulo="Opções do ranking" itens={[{ nome: 'Despesas', marcado: lado === 'despesa', acao: () => setLado('despesa') }, { nome: 'Receitas', marcado: lado === 'receita', acao: () => setLado('receita') }]} /></>}>
      {doMes.isPending ? <Ossos linhas={5} /> : fatias.length ? <Ranking fatias={fatias} total={fatias.reduce((t, f) => t + f.total, 0)} aoEscolher={(f) => ir(`/graficos?lado=${lado}&categoria=${f.id}`)} /> : <Vazio icone="donut_small" titulo={lado === 'despesa' ? 'Nenhuma despesa neste mês' : 'Nenhuma receita neste mês'}>Quando você lançar, as maiores categorias aparecem aqui.</Vazio>}
    </Cartao>
  );
  const quadroProximos = (proximos.length > 0 || pendentes.isPending) && (
    <Cartao titulo="Próximos vencimentos" sub={atrasados.length ? undefined : `Até o fim de ${nomeDoMes(mes, false).toLowerCase()}`} acoes={<AbrirTela para="/lancamentos?situacao=pendentes" rotulo="Abrir pendentes" />}>
      {pendentes.isPending ? <Ossos /> : <>
        {atrasados.length > 0 && <p className="mb-2 flex items-center gap-2 rounded-2xl bg-vermelho-leve px-3 py-2 text-sm font-medium text-vermelho"><Icone nome="warning" />{atrasados.length === 1 ? '1 conta atrasada' : `${atrasados.length} contas atrasadas`}, {reais(-atrasados.reduce((t, p) => t + p.valor, 0))}</p>}
        <ul>{proximos.slice(0, 6).map((p) => {
          const d = diasEntre(h, p.vence);
          return (
            <li key={p.id} className="flex items-center gap-1 border-b border-linha/70 last:border-0">
              <button type="button" onClick={p.tocar} className="-ml-2 flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 text-left hover:bg-manso"><Selo nome={p.visual.nome} cor={p.visual.cor} icone={p.visual.icone} bandeira={p.bandeira} quadrado={p.bandeira !== undefined} /><span className="min-w-0 flex-1"><span className="block truncate">{p.nome}</span><span className={cx('block text-[13px]', d < 0 && p.valor < 0 ? 'text-vermelho' : 'text-fraco')}>{d < 0 ? `Venceu ${diaCurto(p.vence)}` : d === 0 ? 'Vence hoje' : d === 1 ? 'Vence amanhã' : `Vence ${diaCurto(p.vence)}`}</span></span><Valor v={p.valor} tinta="auto" /></button>
              {p.l ? <Efetivar l={p.l} rotulo={`${p.verbo} ${p.nome}`} className="toque grid size-11 shrink-0 place-items-center rounded-full text-azul-forte transition-colors md:size-9"><Icone nome="check_circle" className="size-6" /></Efetivar>
                : <BotaoIcone nome="check_circle" rotulo={p.verbo} onClick={p.pagar} tamanho="size-6" className="text-azul-forte" />}
            </li>
          );
        })}</ul>
        {proximos.length > 6 && <Link to="/lancamentos?situacao=pendentes" className="mt-2 self-center rounded-full px-4 py-2 text-sm font-semibold text-azul-forte hover:bg-azul-leve">Ver mais {proximos.length - 6}</Link>}
      </>}
    </Cartao>
  );
  const passado = mes === agora ? Number(h.slice(8)) / Number(fimDoMes(mes).slice(8)) : undefined;

  return (
    <Tela titulo="Início" acoes={[{ nome: 'Nova despesa', icone: 'remove', acao: () => abrir({ janela: 'lancamento', tipo: 'despesa' }) }, { nome: 'Nova receita', icone: 'add', acao: () => abrir({ janela: 'lancamento', tipo: 'receita' }) }, { nome: 'Nova transferência', icone: 'swap_horiz', acao: () => abrir({ janela: 'lancamento', tipo: 'transferencia' }) }, 'linha', { nome: oculto ? 'Mostrar valores' : 'Ocultar valores', icone: oculto ? 'visibility' : 'visibility_off', acao: alternarOculto }]} topo={<Caminho deitado saldo={saldo} mes={mes} />}>
      {error ? <Erro erro={error} /> : null}
      {aparelho && <AvisosDoBanco />}
      <button type="button" onClick={() => abrir({ janela: 'busca' })} className="flex min-h-13 items-center gap-3 rounded-full border border-linha/70 bg-papel pr-4 pl-3.5 text-left text-fraco shadow-cartao md:hidden"><Marca className="size-7" /><span className="flex-1">Pesquisar em Finanças</span><Icone nome="search" className="size-6 text-azul" /></button>

      <div className="grid gap-3 md:gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-3 md:gap-4">
          <div className="grid gap-3 max-md:hidden md:grid-cols-[15.5rem_minmax(0,1fr)] md:gap-4"><Cartao><Caminho saldo={saldo} mes={mes} /></Cartao>{quadroRanking}</div>
          <section aria-labelledby="visao" className="max-md:order-2">
            <h2 id="visao" className="mb-2.5 pl-1 text-[17px] font-medium">Visão geral</h2>
            <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
              <Resumo icone="account_balance" cor="azul" valor={saldo?.atual} nome="Saldo nas contas" agora={saldo?.atual} antes={saldoAntes?.atual} bomSubir mes={mes} para="/contas" />
              <Resumo icone="add" cor="verde" valor={total('receita')} nome="Total recebido" agora={total('receita')} antes={total('receita', doMesAntes.data)} bomSubir mes={mes} para="/lancamentos?tipo=receita" />
              <Resumo icone="remove" cor="vermelho" valor={total('despesa')} nome="Total gasto" agora={total('despesa')} antes={total('despesa', doMesAntes.data)} bomSubir={false} mes={mes} para="/lancamentos?tipo=despesa" />
              <Resumo icone="credit_card" cor="azul" valor={totalFaturas} nome="Total de faturas" agora={totalFaturas} antes={faturasAntes} bomSubir={false} mes={mes} para="/cartoes" />
            </div>
          </section>
          <CartaoCartoes cartoes={cartoes} faturas={daVez} somas={somas.data} />
          <CartaoContas contas={contas} todas={todas} somas={somas.data} doMes={doMes.data} />
          {quadroProximos}
          <div className="max-md:order-3 md:hidden">{quadroRanking}</div>
        </div>

        <div className="grid min-w-0 content-start gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-1">
          <button type="button" onClick={() => ir('/assistente')} className="flex min-h-13 items-center gap-3 rounded-full border border-linha/70 bg-papel px-4 text-left text-fraco shadow-cartao hover:border-azul/40 md:max-xl:col-span-2"><Estrela />Como posso ajudar você hoje?</button>
          <Cartao titulo="Orçamentos de despesas" acoes={<AbrirTela para="/orcamentos" rotulo="Abrir orçamentos" />}>
            {orcamentos.isPending || doMes.isPending ? <Ossos /> : !dosOrcamentos.length ? <Vazio icone="percent" titulo="Nenhum orçamento" acao={<Botao variante="suave" icone="add" onClick={() => ir('/orcamentos?novo=1')}>Criar orçamento</Botao>}>Defina quanto quer gastar e acompanhe aqui.</Vazio> : (
              <ul className="flex flex-col gap-4 pt-1">{dosOrcamentos.slice(0, 5).map((o) => {
                const g = gastoDoOrcamento(o, ls, cats.categorias, mes), v = cats.visual(o.categoria_ids[0] ?? null), resta = o.valor - g.previsto;
                return (
                  <li key={o.id} className="flex items-center gap-3"><Selo nome={o.nome} cor={v.cor} icone={v.icone} />
                    <div className="min-w-0 flex-1"><div className="mb-1 flex items-baseline justify-between gap-2"><span className="truncate">{o.nome}</span><Valor v={resta} tinta="auto" className="text-[13.5px]" /></div>
                      <div className="flex items-center gap-2"><Progresso rotulo={o.nome} parte={g.previsto / o.valor} cor={v.cor} marco={passado} /><span className="num w-9 text-right text-[12.5px] text-fraco">{Math.round((g.previsto / o.valor) * 100)}%</span></div></div>
                  </li>
                );
              })}{passado !== undefined && <li className="flex items-center gap-2 text-[12.5px] text-fraco"><i className="h-3.5 w-0.5 rounded-full bg-fraco/60" />A linha marca o dia de hoje no mês</li>}</ul>
            )}
          </Cartao>
          <Cartao titulo="Despesas por recorrência" acoes={<AbrirTela para="/graficos" rotulo="Abrir gráficos" />}>
            {doMes.isPending ? <Osso className="mx-auto my-3 size-48 rounded-full" /> : total('despesa') ? <>
              <Rosca titulo="Despesas por recorrência" partes={(['variavel', 'fixa', 'parcelada'] as const).map((r) => ({ id: r, nome: NOMES_RECORRENCIA[r], total: recorrencia[r], cor: CORES_RECORRENCIA[r] }))} />
              <ul className="mt-3 rounded-2xl bg-manso px-2">{(['fixa', 'parcelada', 'variavel'] as const).map((r) => <li key={r} className="border-b border-linha/70 last:border-0"><Link to={`/lancamentos?tipo=despesa&recorrencia=${r}`} className="flex min-h-11 items-center gap-2.5 px-2"><i className="size-2.5 rounded-full" style={{ background: CORES_RECORRENCIA[r] }} /><span className="flex-1">{NOMES_RECORRENCIA[r]}</span><Valor v={recorrencia[r]} /><Icone nome="chevron_right" className="size-5 text-fraco" /></Link></li>)}</ul>
            </> : <Vazio icone="repeat" titulo="Nenhuma despesa neste mês" />}
          </Cartao>
          <Cartao titulo="Fluxo de caixa" sub="Últimos 6 meses" className="md:max-xl:col-span-2" acoes={<AbrirTela para="/graficos?aba=outros" rotulo="Abrir gráficos" />}>{seis.isPending ? <Osso className="h-52 w-full" /> : <Fluxo meses={fluxo} atual={mes} />}</Cartao>
        </div>
      </div>
    </Tela>
  );
}
