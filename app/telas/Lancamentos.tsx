import { useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { diaCurto, hoje, nomeDoDia, nomeDoMes } from '../../dominio/mes.ts';
import { recorrenciaDe } from '../../dominio/resumo.ts';
import type { Conta, Lancamento } from '../../dominio/tipos.ts';
import { Tela } from '../casca/Tela.tsx';
import { nomeDaConta, useAlternarPago, useCategorias, useContas, useDoMes, usePendentes } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { Icone, type NomeIcone } from '../ui/Icone.tsx';
import { Botao, BotaoIcone, cx, Erro, Menu, MenuMais, Ossos, Selo, Valor, Vazio, type ItemMenu } from '../ui/pecas.tsx';

export const aparencia = (l: Lancamento, cats: ReturnType<typeof useCategorias>) =>
  l.tipo === 'transferencia' ? { nome: 'Transferência', mae: null, cor: '#1e88e5', icone: 'payments' } : l.tipo === 'pagamento_fatura' ? { nome: 'Pagamento de fatura', mae: null, cor: '#546e7a', icone: 'local_atm' } : l.tipo === 'ajuste' ? { nome: 'Ajuste de saldo', mae: null, cor: '#546e7a', icone: 'build' } : cats.visual(l.categoria_id);

/** Uma linha serve para os dois tamanhos: no computador vira colunas, no celular empilha. */
export function Linha({ l, cats, conta, conta2, mostrarDia }: { l: Lancamento; cats: ReturnType<typeof useCategorias>; conta: string; conta2?: string; mostrarDia?: boolean }) {
  const { abrir } = useSessao(), pagar = useAlternarPago(), v = aparencia(l, cats), h = hoje(), cartao = l.efetivado_em && l.caixa_em !== l.efetivado_em && l.tipo !== 'pagamento_fatura', atrasado = !l.efetivado_em && l.vence_em < h && l.valor < 0;
  const onde = conta2 ? `${conta} → ${conta2}` : conta, editar = () => abrir({ janela: 'lancamento', lancamento: l });
  const situacao = cartao ? null : l.efetivado_em ? (l.valor > 0 && l.tipo === 'receita' ? 'Recebido' : 'Pago') : atrasado ? `Venceu ${diaCurto(l.vence_em)}` : l.vence_em === h ? 'Vence hoje' : 'Pendente';
  const detalhe = [v.nome === 'Sem categoria' && l.tipo !== 'despesa' && l.tipo !== 'receita' ? null : v.nome, onde].filter(Boolean).join(', ');
  return (
    <li className="group flex items-center gap-1 border-b border-linha/70 last:border-0">
      <button type="button" onClick={editar} className="grid min-h-15 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-manso md:min-h-13 md:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_8.5rem]">
        <Selo nome={v.nome} cor={v.cor} icone={v.icone} />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5"><span className="truncate">{l.descricao}</span>{l.parcelas && <span className="num shrink-0 text-[13px] text-fraco">{l.parcela}/{l.parcelas}</span>}{recorrenciaDe(l) === 'fixa' && <Icone nome="repeat" className="size-4 text-fraco" />}{!l.compartilhado && <Icone nome="lock" className="size-4 text-fraco" />}</span>
          <span className="block truncate text-[13px] text-fraco md:hidden">{mostrarDia && `${diaCurto(l.vence_em)}, `}{detalhe}</span>
          {cartao && <span className="text-[13px] text-fraco max-md:hidden">Compra em {diaCurto(l.lancado_em)}</span>}
        </span>
        <span className="truncate text-fraco max-md:hidden">{v.mae ? `${v.mae} › ${v.nome}` : v.nome}</span>
        <span className="truncate text-fraco max-md:hidden">{onde}</span>
        <span className="flex flex-col items-end"><Valor v={l.valor} tinta={l.valor > 0 && l.tipo === 'receita' ? 'entrada' : 'neutra'} className="font-medium" />{situacao && situacao !== 'Pago' && situacao !== 'Recebido' && <span className={cx('text-[12.5px]', atrasado ? 'text-vermelho' : 'text-fraco')}>{situacao}</span>}</span>
      </button>
      {cartao || l.tipo === 'pagamento_fatura' || l.tipo === 'ajuste' ? <span className="grid size-11 shrink-0 place-items-center text-fraco/60 md:size-9"><Icone nome={cartao ? 'credit_card' : 'check'} className="size-5" /></span>
        : <BotaoIcone nome={l.efetivado_em ? 'check_circle' : 'schedule'} rotulo={l.efetivado_em ? `${situacao}. Voltar para pendente` : l.tipo === 'receita' ? 'Marcar como recebido' : 'Marcar como pago'} aria-pressed={!!l.efetivado_em} onClick={() => pagar(l)} tamanho="size-5.5" className={l.efetivado_em ? 'text-verde' : atrasado ? 'text-vermelho' : 'text-fraco'} />}
      <MenuMais className="max-md:hidden" rotulo={`Opções de ${l.descricao}`} itens={[{ nome: 'Editar', icone: 'edit', acao: editar }, (l.tipo === 'despesa' || l.tipo === 'receita') && { nome: 'Duplicar', icone: 'content_copy', acao: () => abrir({ janela: 'lancamento', lancamento: l, copia: true }) }]} />
    </li>
  );
}

function Fatura({ ls, cartao, cats }: { ls: Lancamento[]; cartao: Conta; cats: ReturnType<typeof useCategorias> }) {
  const [aberta, abrir] = useState(false), id = useId();
  return (
    <li className="border-b border-linha/70 last:border-0">
      <button type="button" aria-expanded={aberta} aria-controls={id} onClick={() => abrir(!aberta)} className="flex min-h-15 w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-manso md:min-h-13">
        <Selo nome={cartao.nome} cor={cartao.cor} icone={cartao.icone} quadrado />
        <span className="min-w-0 flex-1"><span className="block truncate">Fatura {cartao.nome}</span><span className="block text-[13px] text-fraco">{ls.length === 1 ? '1 compra' : `${ls.length} compras`}</span></span>
        <Valor v={ls.reduce((t, l) => t + l.valor, 0)} className="font-medium" /><span className="grid size-11 place-items-center md:mr-9 md:size-9"><Icone nome="keyboard_arrow_down" className={cx('size-6 text-fraco transition-transform', aberta && 'rotate-180')} /></span>
      </button>
      {aberta && <ul id={id} className="mb-2 ml-5 border-l-2 border-linha pl-2 md:ml-6 md:pl-3">{[...ls].sort((a, b) => b.lancado_em.localeCompare(a.lancado_em)).map((l) => <Linha key={l.id} l={l} cats={cats} conta={diaCurto(l.lancado_em)} />)}</ul>}
    </li>
  );
}

const TIPOS = { despesa: 'Despesas', receita: 'Receitas', transferencia: 'Transferências' }, SITUACOES = { pendentes: 'Pendentes', pagos: 'Pagos e recebidos' }, RECORRENCIAS = { fixa: 'Fixas', parcelada: 'Parceladas', variavel: 'Variáveis' };

export function Lancamentos() {
  const [p, setP] = useSearchParams(), { mes, abrir } = useSessao(), { contas, cartoes, porId } = useContas(), cats = useCategorias(), doMes = useDoMes(), pendentes = usePendentes();
  const f = { tipo: p.get('tipo'), conta: p.get('conta'), categoria: p.get('categoria'), situacao: p.get('situacao'), recorrencia: p.get('recorrencia') }, ativos = Object.values(f).filter(Boolean).length;
  const mudar = (k: keyof typeof f, v: string | null) => setP((a) => { const n = new URLSearchParams(a); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const fonte = f.situacao === 'pendentes' ? pendentes : doMes;

  const { grupos, pares, entrou, saiu, quantos } = useMemo(() => {
    const ls = fonte.data ?? [], pares = new Map<string, Lancamento>();
    for (const l of ls) if (l.grupo_tipo === 'transferencia' && l.valor > 0) pares.set(l.grupo_id!, l);
    const mostra = ls.filter((l) => {
      if (f.conta && l.conta_id !== f.conta) return false;
      // Sem filtro de conta, a transferência aparece uma vez só, e o pagamento da fatura pelo lado da conta.
      if (!f.conta && l.valor > 0 && ((l.grupo_tipo === 'transferencia' && ls.some((x) => x.grupo_id === l.grupo_id && x.valor < 0)) || l.tipo === 'pagamento_fatura')) return false;
      if (f.tipo && l.tipo !== f.tipo) return false;
      if (f.situacao === 'pagos' && !l.efetivado_em) return false;
      if (f.recorrencia && recorrenciaDe(l) !== f.recorrencia) return false;
      return !f.categoria || l.categoria_id === f.categoria || cats.porId.get(l.categoria_id ?? '')?.pai_id === f.categoria;
    });
    const grupos = new Map<string, Lancamento[]>();
    for (const l of mostra) { const g = grupos.get(l.caixa_em); if (g) g.push(l); else grupos.set(l.caixa_em, [l]); }
    const conta = (l: Lancamento) => l.tipo === 'despesa' || l.tipo === 'receita' || !!f.conta;
    return { grupos: [...grupos], pares, entrou: mostra.filter((l) => l.valor > 0 && conta(l)).reduce((t, l) => t + l.valor, 0), saiu: mostra.filter((l) => l.valor < 0 && conta(l)).reduce((t, l) => t + l.valor, 0), quantos: mostra.length };
  }, [fonte.data, f.conta, f.tipo, f.situacao, f.recorrencia, f.categoria, cats.porId]);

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
  const soma = (nome: string, v: number, tinta: 'entrada' | 'saida' | 'auto') => <div className="flex flex-1 flex-col items-center md:flex-row md:justify-center md:gap-2"><dt className="text-[12.5px] text-fraco md:text-sm">{nome}</dt><dd><Valor v={v} tinta={tinta} className="font-semibold" /></dd></div>;
  const resumo = <dl className="flex gap-x-6 rounded-cartao bg-papel px-2 py-3 text-texto max-md:gap-x-0">{soma('Entradas', entrou, 'entrada')}{soma('Saídas', saiu, 'saida')}{soma('Resultado', entrou + saiu, 'auto')}</dl>;
  return (
    <Tela titulo="Lançamentos" topo={resumo} acoes={[{ nome: 'Nova despesa', icone: 'remove', acao: () => abrir({ janela: 'lancamento', tipo: 'despesa' }) }, { nome: 'Nova receita', icone: 'add', acao: () => abrir({ janela: 'lancamento', tipo: 'receita' }) }, { nome: 'Nova transferência', icone: 'swap_horiz', acao: () => abrir({ janela: 'lancamento', tipo: 'transferencia' }) }]}>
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
              const total = ls.filter((l) => l.tipo === 'despesa' || l.tipo === 'receita' || f.conta).reduce((t, l) => t + l.valor, 0);
              return (
                <section key={dia} className="py-1.5">
                  <h2 className="flex items-center justify-between px-2 py-1.5 text-[13.5px] font-medium text-fraco"><span>{nomeDoDia(dia)}</span>{ls.length > 1 && total !== 0 && <Valor v={total} className="font-normal" />}</h2>
                  <ul>{faturas(ls).map((x) => { if (Array.isArray(x)) return <Fatura key={x[0]!.conta_id} ls={x} cartao={porId.get(x[0]!.conta_id)!} cats={cats} />; const l = x, par = l.grupo_tipo === 'transferencia' ? pares.get(l.grupo_id!) : undefined; return <Linha key={l.id} l={l} cats={cats} conta={nomeDaConta(porId.get(l.conta_id))} conta2={par && par.id !== l.id ? nomeDaConta(porId.get(par.conta_id)) : undefined} />; })}</ul>
                </section>
              );
            })}
        </section>
      )}
      {quantos > 0 && <div className="sticky bottom-4 z-10 mx-auto min-w-[28rem] rounded-full border border-linha bg-papel shadow-lg max-md:hidden [&_dl]:rounded-full [&_dl]:px-5 [&_dl]:py-2.5">{resumo}</div>}
    </Tela>
  );
}
