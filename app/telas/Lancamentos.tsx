import { useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ponta, saldosDoExtrato, tituloDoDia, transferencias, type Transferencia } from '../../dominio/extrato.ts';
import { diaCurto, hoje, nomeDoMes } from '../../dominio/mes.ts';
import { recorrenciaDe } from '../../dominio/resumo.ts';
import { saldoDaConta, saldoGeral } from '../../dominio/saldo.ts';
import type { Conta, Lancamento } from '../../dominio/tipos.ts';
import { Tela } from '../casca/Tela.tsx';
import { CorDoDono } from '../casca/Visao.tsx';
import { nomeDaConta, useAlternarPago, useCategorias, useContas, useDoMes, usePendentes, useSomas } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { Icone, type NomeIcone } from '../ui/Icone.tsx';
import { Botao, cx, Erro, Menu, MenuMais, Ossos, Selo, Valor, Vazio, type ItemMenu } from '../ui/pecas.tsx';
import { Efetivar } from './Efetivar.tsx';
import { useMenus } from './menus.tsx';

export const aparencia = (l: Lancamento, cats: ReturnType<typeof useCategorias>) =>
  l.tipo === 'transferencia' ? { nome: 'Transferência', mae: null, cor: '#1e88e5', icone: 'payments' } : l.tipo === 'pagamento_fatura' ? { nome: 'Pagamento de fatura', mae: null, cor: '#546e7a', icone: 'local_atm' } : l.tipo === 'ajuste' ? { nome: 'Ajuste de saldo', mae: null, cor: '#546e7a', icone: 'build' } : cats.visual(l.categoria_id);

/** Uma linha serve para os dois tamanhos: no computador vira colunas, no celular empilha. A barra amarela diz que falta efetivar. */
export function Linha({ l, cats, conta, neutra, mostrarDia }: { l: Lancamento; cats: ReturnType<typeof useCategorias>; conta: string; /** Transferência que não muda o total. */ neutra?: boolean; mostrarDia?: boolean }) {
  const { abrir } = useSessao(), alternar = useAlternarPago(), v = aparencia(l, cats), cartao = l.efetivado_em && l.caixa_em !== l.efetivado_em && l.tipo !== 'pagamento_fatura', pendente = !l.efetivado_em, atrasado = pendente && l.vence_em < hoje() && l.valor < 0;
  const editar = () => abrir({ janela: 'lancamento', lancamento: l }), trocavel = !cartao && l.tipo !== 'pagamento_fatura' && l.tipo !== 'ajuste';
  const detalhe = [l.tipo === 'transferencia' || (v.nome === 'Sem categoria' && l.tipo !== 'despesa' && l.tipo !== 'receita') ? null : v.nome, conta].filter(Boolean).join(', ');
  return (
    <li className="group relative flex items-center gap-1 border-b border-linha/70 last:border-0">
      {pendente && <i aria-hidden="true" className="absolute inset-y-2.5 left-0 w-1 rounded-full bg-amarelo" />}
      <button type="button" onClick={editar} className="grid min-h-16 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl py-2 pr-2 pl-3 text-left transition-colors hover:bg-manso md:min-h-13 md:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_8.5rem]">
        <Selo nome={v.nome} cor={v.cor} icone={v.icone} />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5"><span className="line-clamp-2 md:line-clamp-1">{l.descricao}</span>{l.parcela && l.parcelas && <span className="num shrink-0 text-[13px] text-fraco">{l.parcela}/{l.parcelas}</span>}{recorrenciaDe(l) === 'fixa' && <Icone nome="repeat" className="size-4 text-fraco" />}<CorDoDono espacoId={l.espaco_id} /></span>
          {atrasado && <span className="block text-[13px] text-vermelho">Venceu {diaCurto(l.vence_em)}</span>}
          <span className="block truncate text-[13px] text-fraco md:hidden">{mostrarDia && `${diaCurto(l.vence_em)}, `}{detalhe}</span>
          {cartao && <span className="text-[13px] text-fraco max-md:hidden">Compra em {diaCurto(l.lancado_em)}</span>}
        </span>
        <span className="truncate text-fraco max-md:hidden">{v.mae ? `${v.mae} › ${v.nome}` : v.nome}</span>
        <span className="truncate text-fraco max-md:hidden">{conta}</span>
        <span className={cx('text-right', pendente && 'max-md:mb-9')}>{neutra && <span className="sr-only">Transferência de </span>}<Valor v={neutra ? Math.abs(l.valor) : l.valor} tinta={neutra ? 'neutra' : 'auto'} className="font-medium" /></span>
      </button>
      <span className="flex justify-end max-md:absolute max-md:right-2 max-md:bottom-2 md:w-22">
        {pendente && trocavel && <Efetivar l={l} rotulo={`Efetivar ${l.descricao}`} className="relative min-h-8 rounded-full bg-azul-leve px-4 text-[13px] font-semibold text-azul-forte transition-[filter] after:absolute after:-inset-1.5 hover:brightness-95 aria-expanded:brightness-95 md:px-3.5">Efetivar</Efetivar>}
        {cartao && <Icone nome="credit_card" className="mr-2 size-5 text-fraco/60 max-md:hidden" />}
      </span>
      <MenuMais className="max-md:hidden" rotulo={`Opções de ${l.descricao}`} itens={[{ nome: 'Editar', icone: 'edit', acao: editar }, (l.tipo === 'despesa' || l.tipo === 'receita') && { nome: 'Duplicar', icone: 'content_copy', acao: () => abrir({ janela: 'lancamento', lancamento: l, copia: true }) }, trocavel && !pendente && { nome: 'Voltar para pendente', icone: 'undo', acao: () => { void alternar(l); } }]} />
    </li>
  );
}

function Fatura({ ls, cartao, cats }: { ls: Lancamento[]; cartao: Conta; cats: ReturnType<typeof useCategorias> }) {
  const [aberta, abrir] = useState(false), id = useId();
  return (
    <li className="border-b border-linha/70 last:border-0">
      <button type="button" aria-expanded={aberta} aria-controls={id} onClick={() => abrir(!aberta)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl pr-2 pl-3 text-left hover:bg-manso md:min-h-13 md:pr-[8.75rem]">
        <Selo nome={cartao.nome} cor={cartao.cor} icone={cartao.icone} bandeira={cartao.bandeira} quadrado />
        <span className="min-w-0 flex-1"><span className="flex items-center gap-1"><span className="truncate">Fatura {cartao.nome}</span><Icone nome="keyboard_arrow_down" className={cx('size-5 shrink-0 text-fraco transition-transform', aberta && 'rotate-180')} /></span><span className="block text-[13px] text-fraco">{ls.length === 1 ? '1 compra' : `${ls.length} compras`}</span></span>
        <Valor v={ls.reduce((t, l) => t + l.valor, 0)} tinta="auto" className="font-medium" />
      </button>
      {aberta && <ul id={id} className="mb-2 ml-5 border-l-2 border-linha pl-2 md:ml-6 md:pl-3">{[...ls].sort((a, b) => b.lancado_em.localeCompare(a.lancado_em)).map((l) => <Linha key={l.id} l={l} cats={cats} conta={diaCurto(l.lancado_em)} />)}</ul>}
    </li>
  );
}

const TIPOS = { despesa: 'Despesas', receita: 'Receitas', transferencia: 'Transferências' }, SITUACOES = { pendentes: 'Pendentes', pagos: 'Pagos e recebidos' }, RECORRENCIAS = { fixa: 'Fixas', parcelada: 'Parceladas', variavel: 'Variáveis' };

export function Lancamentos() {
  const [p, setP] = useSearchParams(), { mes, abrir } = useSessao(), { contas, cartoes, todas, porId } = useContas(), cats = useCategorias(), doMes = useDoMes(), pendentes = usePendentes(), somas = useSomas();
  const f = { tipo: p.get('tipo'), conta: p.get('conta'), categoria: p.get('categoria'), situacao: p.get('situacao'), recorrencia: p.get('recorrencia') }, ativos = Object.values(f).filter(Boolean).length;
  const mudar = (k: keyof typeof f, v: string | null) => setP((a) => { const n = new URLSearchParams(a); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const fonte = f.situacao === 'pendentes' ? pendentes : doMes;

  const menu = useMenus(), aberta = f.conta ? porId.get(f.conta) : undefined, noTotal = useMemo(() => new Set([...contas, ...cartoes].filter((c) => c.no_total).map((c) => c.id)), [contas, cartoes]);
  const { grupos, pares, entrou, saiu, quantos } = useMemo(() => {
    const ls = fonte.data ?? [], pares = transferencias(ls);
    const mostra = ls.filter((l) => {
      if (f.conta && l.conta_id !== f.conta) return false;
      // Sem filtro de conta, a transferência aparece uma vez só, e o pagamento da fatura pelo lado da conta.
      if (!f.conta && (l.tipo === 'pagamento_fatura' ? l.valor > 0 : l.grupo_tipo === 'transferencia' && ponta(pares.get(l.grupo_id!)!, null, (c) => noTotal.has(c)).l !== l)) return false;
      if (f.tipo && l.tipo !== f.tipo) return false;
      if (f.situacao === 'pagos' && !l.efetivado_em) return false;
      if (f.recorrencia && recorrenciaDe(l) !== f.recorrencia) return false;
      return !f.categoria || l.categoria_id === f.categoria || cats.porId.get(l.categoria_id ?? '')?.pai_id === f.categoria;
    });
    const grupos = new Map<string, Lancamento[]>();
    for (const l of mostra) { const g = grupos.get(l.caixa_em); if (g) g.push(l); else grupos.set(l.caixa_em, [l]); }
    const conta = (l: Lancamento) => l.tipo === 'despesa' || l.tipo === 'receita' || !!f.conta;
    return { grupos: [...grupos], pares, entrou: mostra.filter((l) => l.valor > 0 && conta(l)).reduce((t, l) => t + l.valor, 0), saiu: mostra.filter((l) => l.valor < 0 && conta(l)).reduce((t, l) => t + l.valor, 0), quantos: mostra.length };
  }, [fonte.data, f.conta, f.tipo, f.situacao, f.recorrencia, f.categoria, cats.porId, noTotal]);

  // O saldo de cada dia só faz sentido com todos os movimentos à vista: a lista inteira, ou uma conta inteira.
  const saldo = !somas.data || f.tipo || f.categoria || f.situacao || f.recorrencia || aberta?.tipo === 'cartao' || (f.conta && !aberta) ? null : aberta ? saldoDaConta(aberta, somas.data, todas) : saldoGeral([...contas, ...cartoes], somas.data);
  const saldos = useMemo(() => (saldo ? saldosDoExtrato(saldo.inicial, (doMes.data ?? []).filter((l) => (f.conta ? l.conta_id === f.conta : noTotal.has(l.conta_id)))) : null), [saldo?.inicial, doMes.data, f.conta, noTotal]);
  const daConta = (l: Lancamento) => {
    const nome = nomeDaConta(porId.get(l.conta_id)), t: Transferencia | undefined = l.grupo_tipo === 'transferencia' ? pares.get(l.grupo_id!) : undefined;
    if (!t) return { conta: nome };
    const outra = l === t.sai ? t.entra : t.sai, nomeOutra = nomeDaConta(outra && porId.get(outra.conta_id));
    if (f.conta) return { conta: l.valor < 0 ? `Foi para ${nomeOutra}` : `Veio de ${nomeOutra}` };
    return { conta: l.valor < 0 ? `${nome} → ${nomeOutra}` : `${nomeOutra} → ${nome}`, neutra: ponta(t, null, (c) => noTotal.has(c)).neutra };
  };

  // Sem filtros, as compras de cada cartão viram uma linha só, que abre ao tocar.
  const juntar = ativos === 0 || (ativos === 1 && f.tipo === 'despesa');
  const faturas = (ls: Lancamento[]): (Lancamento | Lancamento[])[] => {
    if (!juntar) return ls;
    const por = new Map<string, Lancamento[]>(), saida: (Lancamento | Lancamento[])[] = [];
    for (const l of ls) {
      if (porId.get(l.conta_id)?.tipo !== 'cartao') { saida.push(l); continue; }
      const g = por.get(l.conta_id);
      if (g) g.push(l); else { const novo = [l]; por.set(l.conta_id, novo); saida.push(novo); }
    }
    return saida;
  };
  const opcoes = (k: keyof typeof f, nomes: Record<string, string>): ItemMenu[] => [{ nome: 'Todos', acao: () => mudar(k, null), marcado: !f[k] }, 'linha', ...Object.entries(nomes).map(([id, nome]) => ({ nome, acao: () => mudar(k, id), marcado: f[k] === id }))];
  const mae = cats.categorias.filter((c) => !c.pai_id && !c.arquivada && (!f.tipo || c.tipo === f.tipo));
  const filtros: { k: keyof typeof f; nome: string; icone: NomeIcone; atual?: string; itens: ItemMenu[] }[] = [
    { k: 'tipo', nome: 'Tipo', icone: 'swap_horiz', atual: TIPOS[f.tipo as keyof typeof TIPOS], itens: opcoes('tipo', TIPOS) },
    { k: 'situacao', nome: 'Situação', icone: 'schedule', atual: SITUACOES[f.situacao as keyof typeof SITUACOES], itens: opcoes('situacao', SITUACOES) },
    { k: 'conta', nome: 'Conta', icone: 'account_balance', atual: f.conta ? nomeDaConta(porId.get(f.conta)) : undefined, itens: opcoes('conta', Object.fromEntries([...contas, ...cartoes].map((c) => [c.id, c.tipo === 'cartao' ? `${c.nome} (cartão)` : c.nome]))) },
    { k: 'categoria', nome: 'Categoria', icone: 'sell', atual: f.categoria ? cats.visual(f.categoria).nome : undefined, itens: opcoes('categoria', Object.fromEntries(mae.map((c) => [c.id, c.nome]))) },
    { k: 'recorrencia', nome: 'Recorrência', icone: 'repeat', atual: RECORRENCIAS[f.recorrencia as keyof typeof RECORRENCIAS], itens: opcoes('recorrencia', RECORRENCIAS) },
  ];
  const soma = (nome: string, v: number) => <div className="flex flex-1 flex-col items-center md:flex-row md:justify-center md:gap-2"><dt className="text-[12.5px] text-fraco md:text-sm">{nome}</dt><dd><Valor v={v} tinta="auto" className="font-semibold" /></dd></div>;
  const somasDoMes = <dl className="flex gap-x-6 rounded-cartao bg-papel px-2 py-3 text-texto max-md:gap-x-0">{soma('Entradas', entrou)}{soma('Saídas', saiu)}{soma('Resultado', entrou + saiu)}</dl>;
  const doTopo = (nome: string, v: number) => <div className="shrink-0 text-right"><dt className="text-[12.5px] text-fraco">{nome}</dt><dd><Valor v={v} tinta={v < 0 ? 'saida' : 'neutra'} className="font-medium" /></dd></div>;
  const resumo = aberta && saldo ? (
    <div className="rounded-cartao bg-papel text-texto md:flex md:items-center md:gap-6">
      <div className="flex items-center gap-2.5 border-b border-linha/70 px-4 py-2.5 md:border-0 md:p-0"><Selo nome={aberta.nome} cor={aberta.cor} icone={aberta.icone} bandeira={aberta.bandeira} quadrado={aberta.tipo === 'cartao'} className="size-8" /><h2 className="min-w-0 flex-1 truncate md:max-w-44 md:font-medium">{aberta.nome}</h2><dl className="flex gap-4">{doTopo('Saldo inicial', saldo.inicial)}{doTopo('Saldo atual', saldo.atual)}</dl></div>
      {somasDoMes}
    </div>
  ) : somasDoMes;
  return (
    <Tela titulo="Lançamentos" topo={resumo} acoes={aberta ? menu(aberta).filter((i) => !i || i === 'linha' || i.nome !== 'Extrato') : [{ nome: 'Nova despesa', icone: 'remove', acao: () => abrir({ janela: 'lancamento', tipo: 'despesa' }) }, { nome: 'Nova receita', icone: 'add', acao: () => abrir({ janela: 'lancamento', tipo: 'receita' }) }, { nome: 'Nova transferência', icone: 'swap_horiz', acao: () => abrir({ janela: 'lancamento', tipo: 'transferencia' }) }]}>
      <div role="toolbar" aria-label="Filtros" className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
        {filtros.map((x) => (
          <span key={x.k} className={cx('flex shrink-0 items-center rounded-full border', x.atual ? 'border-azul bg-azul-leve text-azul-forte' : 'border-linha bg-papel')}>
            <Menu lado="start" itens={x.itens}><button type="button" className="flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium"><Icone nome={x.icone} className="size-4.5" />{x.atual ?? x.nome}{!x.atual && <Icone nome="keyboard_arrow_down" className="size-4.5 text-fraco" />}</button></Menu>
            {x.atual && <button type="button" aria-label={`Tirar filtro ${x.nome}`} onClick={() => mudar(x.k, null)} className="grid size-10 place-items-center rounded-full"><Icone nome="close" className="size-4.5" /></button>}
          </span>
        ))}
        {ativos > 1 && <Botao variante="texto" className="shrink-0 text-sm" onClick={() => setP({}, { replace: true })}>Limpar</Botao>}
      </div>
      {f.situacao === 'pendentes' && <p className="flex items-center gap-2 px-1 text-sm text-fraco"><Icone nome="info" className="size-4.5" />Inclui contas atrasadas de meses anteriores.</p>}
      {fonte.error ? <Erro erro={fonte.error} tentar={fonte.refetch} /> : (
        <section aria-label="Lista de lançamentos" className="rounded-cartao border border-linha/70 bg-papel px-3 py-2 shadow-cartao md:px-4">
          {fonte.isPending ? <div className="p-2"><Ossos linhas={7} /></div> : !quantos ? (ativos
            ? <Vazio icone="filter_alt" titulo="Nada com esses filtros" acao={<Botao variante="suave" onClick={() => setP({}, { replace: true })}>Limpar filtros</Botao>}>Troque o mês ou tire um dos filtros.</Vazio>
            : <Vazio titulo={`Nenhum lançamento em ${nomeDoMes(mes).toLowerCase()}`} acao={<Botao icone="add" onClick={() => abrir({ janela: 'lancamento' })}>Lançar</Botao>}>O que você lançar neste mês aparece aqui, separado por dia.</Vazio>)
            : grupos.map(([dia, ls]) => {
              const total = ls.filter((l) => l.tipo === 'despesa' || l.tipo === 'receita' || f.conta).reduce((t, l) => t + l.valor, 0), fim = saldos?.get(dia), eHoje = dia === hoje();
              return (
                <section key={dia} className="py-1">
                  <h2 className={cx('flex min-h-9 items-center justify-between rounded-full bg-manso px-4 text-[13.5px] font-medium', eHoje ? 'text-azul-forte' : 'text-fraco')}><span>{tituloDoDia(dia, mes)}</span>{fim === undefined && ls.length > 1 && total !== 0 && <Valor v={total} tinta="auto" className="font-normal" />}</h2>
                  <div className="relative">
                    {/* A linha do tempo que liga os ícones do dia até o saldo. */}
                    {(fim !== undefined || ls.length > 1) && <i aria-hidden="true" className={cx('absolute top-8 left-[29.5px] w-px bg-linha', fim === undefined ? 'bottom-8' : 'bottom-5')} />}
                    <ul className="relative [&>li]:border-0">{faturas(ls).map((x) => (Array.isArray(x) ? <Fatura key={x[0]!.conta_id} ls={x} cartao={porId.get(x[0]!.conta_id)!} cats={cats} /> : <Linha key={x.id} l={x} cats={cats} {...daConta(x)} />))}</ul>
                    {fim !== undefined && <p className="relative flex min-h-10 items-center gap-3 pr-2 pl-3 md:pr-[8.75rem]"><span className="grid w-9 place-items-center"><i aria-hidden="true" className="size-2.5 rounded-full bg-azul" /></span><span className="flex-1 text-fraco">Saldo</span><Valor v={fim} tinta={fim < 0 ? 'saida' : 'neutra'} className="font-medium" /></p>}
                  </div>
                </section>
              );
            })}
        </section>
      )}
      {quantos > 0 && <div className="sticky bottom-4 z-10 mx-auto min-w-[28rem] rounded-full border border-linha bg-papel shadow-lg max-md:hidden [&_dl]:rounded-full [&_dl]:px-5 [&_dl]:py-2.5">{resumo}</div>}
    </Tela>
  );
}
