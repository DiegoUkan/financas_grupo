import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { diaCurto, mesCurto, mesesEntre, somarMeses } from '../../dominio/mes.ts';
import { agrupar, escreverFiltro, filtrar, filtroDoMes, lerFiltro, NOMES_PERIODO, paraCsv, periodo, PERIODOS, type Filtro } from '../../dominio/relatorio.ts';
import { SEM_CATEGORIA } from '../../dominio/resumo.ts';
import { Tela } from '../casca/Tela.tsx';
import { nativo } from '../dados/aparelho.ts';
import { useCategorias, useContas, usePeriodo } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { imprimir, salvarArquivo } from '../dados/sistema.ts';
import { Data, Escolha, Texto, type Opcao } from '../ui/Campos.tsx';
import { Fluxo, porcento } from '../ui/graficos.tsx';
import { Estrela, Icone } from '../ui/Icone.tsx';
import { Janela, useTelaLarga } from '../ui/Janela.tsx';
import { Botao, Cartao, cx, Erro, Fichas, Menu, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { Linha } from './Lancamentos.tsx';

type Salvo = { nome: string; busca: string };
const CHAVE = 'relatorios-salvos';
const lerSalvos = (): Salvo[] => { try { return JSON.parse(localStorage.getItem(CHAVE) ?? '[]') as Salvo[]; } catch { return []; } };

/** Escolher vários: cada item escolhido vira uma ficha que sai com um toque. */
function Varios({ rotulo, valores, mudar, opcoes, todos }: { rotulo: string; valores: string[]; mudar: (v: string[]) => void; opcoes: Opcao[]; todos: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Escolha rotulo={rotulo} valor={null} mudar={(id) => id && mudar([...valores, id])} opcoes={opcoes.filter((o) => !valores.includes(o.id))} vazio={valores.length ? 'Adicionar outra' : todos} />
      {valores.length > 0 && <ul className="flex flex-wrap gap-1.5">{valores.map((id) => { const o = opcoes.find((x) => x.id === id); return <li key={id}><button type="button" onClick={() => mudar(valores.filter((v) => v !== id))} aria-label={`Tirar ${o?.nome ?? 'filtro'}`} className="flex min-h-9 items-center gap-1.5 rounded-full bg-azul-leve pr-2 pl-3 text-sm font-medium text-azul-forte">{o?.nome ?? 'Não encontrada'}<Icone nome="close" className="size-4" /></button></li>; })}</ul>}
    </div>
  );
}

function Filtros({ f, mudar, etiquetas }: { f: Filtro; mudar: (m: Partial<Filtro>) => void; etiquetas: string[] }) {
  const { mes } = useSessao(), cats = useCategorias(), { todas } = useContas();
  const categorias = [...(f.tipo === 'receita' ? [] : cats.opcoes('despesa')), ...(f.tipo === 'despesa' ? [] : cats.opcoes('receita')), { id: SEM_CATEGORIA, nome: 'Sem categoria', cor: '#8a94a6' }];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap gap-1.5">{PERIODOS.map((p) => { const x = periodo(p, mes), ativo = x.de === f.de && x.ate === f.ate; return <button key={p} type="button" aria-pressed={ativo} onClick={() => mudar(x)} className="min-h-9 rounded-full border border-linha px-3 text-sm font-medium text-fraco hover:bg-manso aria-pressed:border-azul aria-pressed:bg-azul-leve aria-pressed:text-azul-forte">{NOMES_PERIODO[p]}</button>; })}</div>
        <div className="grid grid-cols-2 gap-3"><Data rotulo="De" valor={f.de} mudar={(de) => de && mudar({ de })} /><Data rotulo="Até" valor={f.ate} mudar={(ate) => ate && mudar({ ate })} /></div>
        <Fichas rotulo="Data usada" valor={f.por} mudar={(por) => mudar({ por })} itens={[{ id: 'caixa_em', nome: 'Pagamento' }, { id: 'lancado_em', nome: 'Compra' }]} />
      </div>
      <Fichas rotulo="Tipo" valor={f.tipo} mudar={(tipo) => mudar({ tipo, categorias: [] })} itens={[{ id: 'despesa', nome: 'Despesas' }, { id: 'receita', nome: 'Receitas' }, { id: 'todos', nome: 'Tudo' }]} />
      <Escolha simples rotulo="Agrupar por" valor={f.agrupar} mudar={(v) => mudar({ agrupar: (v ?? 'nada') as Filtro['agrupar'] })} opcoes={[{ id: 'categoria', nome: 'Categoria' }, { id: 'subcategoria', nome: 'Subcategoria' }, { id: 'conta', nome: 'Conta ou cartão' }, { id: 'mes', nome: 'Mês' }, { id: 'nada', nome: 'Não agrupar' }]} />
      <Varios rotulo="Categorias" todos="Todas" valores={f.categorias} mudar={(categorias) => mudar({ categorias })} opcoes={categorias} />
      <Varios rotulo="Contas e cartões" todos="Todos" valores={f.contas} mudar={(contas) => mudar({ contas })} opcoes={todas.map((c) => ({ id: c.id, nome: c.tipo === 'cartao' ? `${c.nome} (cartão)` : c.nome, cor: c.cor, icone: c.icone }))} />
      {(etiquetas.length > 0 || f.etiquetas.length > 0) && <Varios rotulo="Etiquetas" todos="Todas" valores={f.etiquetas} mudar={(v) => mudar({ etiquetas: v })} opcoes={etiquetas.map((e) => ({ id: e, nome: e }))} />}
      <div className="flex flex-col gap-1.5"><span className="text-[13.5px] font-medium text-fraco">Situação</span><Fichas rotulo="Situação" valor={f.situacao} mudar={(situacao) => mudar({ situacao })} itens={[{ id: 'todas', nome: 'Todas' }, { id: 'pagas', nome: 'Pagas' }, { id: 'pendentes', nome: 'Pendentes' }]} /></div>
      <Escolha simples rotulo="Recorrência" valor={f.recorrencia} mudar={(v) => mudar({ recorrencia: (v ?? 'todas') as Filtro['recorrencia'] })} opcoes={[{ id: 'todas', nome: 'Todas' }, { id: 'fixa', nome: 'Fixas' }, { id: 'parcelada', nome: 'Parceladas' }, { id: 'variavel', nome: 'Variáveis' }]} />
      <Texto rotulo="Descrição contém" icone="search" value={f.texto} maxLength={80} onChange={(e) => mudar({ texto: e.target.value })} />
    </div>
  );
}

export function Relatorios() {
  const { mes } = useSessao(), [p, setP] = useSearchParams(), larga = useTelaLarga(), ir = useNavigate(), f = useMemo(() => lerFiltro(p, mes), [p, mes]), cats = useCategorias(), { todas, porId } = useContas();
  const dados = usePeriodo(f.de, f.ate, f.por), [filtros, abrirFiltros] = useState(false), [abertos, setAbertos] = useState<Set<string>>(new Set()), [salvos, setSalvos] = useState(lerSalvos), [nome, setNome] = useState<string | null>(null);
  const mudar = (m: Partial<Filtro>) => setP(escreverFiltro({ ...f, ...m }, mes), { replace: true });
  const ls = useMemo(() => filtrar(dados.data ?? [], f, cats.categorias), [dados.data, f, cats.categorias]), grupos = useMemo(() => agrupar(ls, f, cats.categorias, todas), [ls, f, cats.categorias, todas]), etiquetas = useMemo(() => [...new Set((dados.data ?? []).flatMap((l) => l.etiquetas))].sort(), [dados.data]);
  const t = grupos.reduce((s, g) => ({ entradas: s.entradas + g.entradas, saidas: s.saidas + g.saidas }), { entradas: 0, saidas: 0 }), maior = Math.max(...grupos.map((g) => Math.max(g.entradas, g.saidas)), 1), quantosMeses = mesesEntre(f.de.slice(0, 7), f.ate.slice(0, 7)) + 1;
  const baixar = () => { salvarArquivo(`financas-${f.de}-a-${f.ate}.csv`, paraCsv(ls, cats.categorias, todas)).then((ok) => { if (ok) toast.success(nativo ? 'Planilha salva' : 'Planilha baixada'); }, (e: Error) => toast.error(e.message)); };
  const guardar = (lista: Salvo[]) => { localStorage.setItem(CHAVE, JSON.stringify(lista)); setSalvos(lista); };
  const ativos = [f.categorias.length, f.contas.length, f.etiquetas.length, f.situacao !== 'todas', f.recorrencia !== 'todas', f.texto].filter(Boolean).length, alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const resumo = <dl className="flex rounded-cartao bg-papel py-3 text-texto">{([...(f.tipo !== 'despesa' ? [['Entradas', t.entradas, 'entrada'] as const] : []), ...(f.tipo !== 'receita' ? [['Saídas', t.saidas, 'saida'] as const] : []), ...(f.tipo === 'todos' ? [['Resultado', t.entradas - t.saidas, 'auto'] as const] : [[quantosMeses > 1 ? 'Média por mês' : 'Lançamentos', quantosMeses > 1 ? Math.round((f.tipo === 'receita' ? t.entradas : t.saidas) / quantosMeses) : ls.length, 'neutra'] as const])]).map(([n, v, tinta]) => <div key={n} className="flex flex-1 flex-col items-center"><dt className="text-[13px] text-fraco">{n}</dt><dd className="text-lg font-semibold">{n === 'Lançamentos' ? v : <Valor v={v} tinta={tinta} />}</dd></div>)}</dl>;
  const serie = Array.from({ length: quantosMeses }, (_, i) => somarMeses(f.de.slice(0, 7), i)).map((m) => { const g = grupos.find((x) => x.id === m); return { mes: m, curto: mesCurto(m), longo: g?.nome ?? m, receita: g?.entradas ?? 0, despesa: g?.saidas ?? 0 }; });
  return (
    <Tela titulo="Relatórios" semMes semNovo topo={resumo} acoes={[{ nome: 'Salvar relatório', icone: 'stacks', acao: () => setNome('') }, { nome: 'Baixar planilha', icone: 'download', acao: baixar }, { nome: 'Imprimir ou salvar em PDF', icone: 'open_in_new', acao: () => imprimir('Relatório do Finanças') }, 'linha', { nome: 'Limpar filtros', icone: 'close', acao: () => setP({}, { replace: true }) }]}>
      <div className="flex gap-2 print:hidden">
        <Botao variante={ativos ? 'suave' : 'neutro'} icone="filter_alt" onClick={() => abrirFiltros(true)} className="lg:hidden">Filtros{ativos > 0 && ` (${ativos})`}</Botao>
        {salvos.length > 0 && <Menu lado="start" itens={[...salvos.map((s) => ({ nome: s.nome, icone: 'query_stats' as const, acao: () => setP(new URLSearchParams(s.busca)), marcado: s.busca === p.toString() })), 'linha', ...salvos.map((s) => ({ nome: `Excluir "${s.nome}"`, icone: 'delete' as const, perigo: true, acao: () => guardar(salvos.filter((x) => x !== s)) }))]}><Botao variante="neutro" icone="stacks">Salvos</Botao></Menu>}
        <span className="flex-1" />
        <button type="button" onClick={() => ir('/assistente?pedir=relatorio')} className="flex min-h-11 items-center gap-2 rounded-full border border-linha bg-papel px-4 font-semibold hover:bg-manso md:min-h-10"><Estrela />Pedir ao assistente</button>
      </div>
      <div className="grid items-start gap-3 md:gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <Cartao titulo="Filtros" className="max-lg:hidden print:hidden lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto"><Filtros f={f} mudar={mudar} etiquetas={etiquetas} /></Cartao>
        <div className="flex min-w-0 flex-col gap-3 md:gap-4">
          <Cartao semMargem className="max-md:hidden print:flex"><p className="px-5 pt-3 text-center text-[13.5px] text-fraco">De {diaCurto(f.de)} a {diaCurto(f.ate)}, pela data {f.por === 'caixa_em' ? 'do pagamento' : 'da compra'}</p>{resumo}</Cartao>
          <p className="px-1 text-center text-[13.5px] text-fraco md:hidden">De {diaCurto(f.de)} a {diaCurto(f.ate)}</p>
          <Erro erro={dados.error} tentar={dados.refetch} />
          {dados.isPending ? <Cartao><Ossos linhas={6} /></Cartao> : !ls.length ? <Cartao><Vazio icone="query_stats" titulo="Nada com esses filtros" acao={ativos > 0 && <Botao variante="suave" onClick={() => mudar({ categorias: [], contas: [], etiquetas: [], situacao: 'todas', recorrencia: 'todas', texto: '' })}>Tirar filtros</Botao>}>Tente um período maior.</Vazio></Cartao> : <>
            {f.agrupar === 'mes' && quantosMeses > 1 && <Cartao titulo="Mês a mês"><Fluxo meses={serie} altura={240} /></Cartao>}
            <Cartao semMargem className="px-3 py-2">
              <ul>{grupos.map((g) => {
                const v = f.tipo === 'receita' ? g.entradas : f.tipo === 'despesa' ? g.saidas : g.entradas - g.saidas, aberto = abertos.has(g.id) || f.agrupar === 'nada', base = f.tipo === 'receita' ? t.entradas : t.saidas;
                return (
                  <li key={g.id} className="border-b border-linha/70 last:border-0">
                    {f.agrupar !== 'nada' && <button type="button" aria-expanded={aberto} onClick={() => alternar(g.id)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-manso">
                      {f.agrupar !== 'mes' && <Selo nome={g.nome} cor={g.cor} icone={g.icone} quadrado={porId.get(g.id)?.tipo === 'cartao'} />}
                      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><span className="truncate">{g.nome}</span>{g.mae && <span className="truncate text-[13px] text-fraco">{g.mae}</span>}<span className="text-[13px] text-fraco max-sm:hidden">{g.linhas.length === 1 ? '1 lançamento' : `${g.linhas.length} lançamentos`}</span></span>
                        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-linha"><i className="block h-full rounded-full" style={{ width: `${(Math.max(g.entradas, g.saidas, 0) / maior) * 100}%`, background: g.cor }} /></span></span>
                      <span className="w-27 shrink-0 text-right"><Valor v={v} tinta={f.tipo === 'todos' ? 'auto' : 'neutra'} className="block font-medium" />{f.tipo !== 'todos' && base > 0 && <span className="num text-[13px] text-fraco">{porcento(v / base)}</span>}</span>
                      <Icone nome="keyboard_arrow_down" className={cx('size-5.5 text-fraco transition-transform print:hidden', aberto && 'rotate-180')} />
                    </button>}
                    {aberto && <ul className={cx(f.agrupar !== 'nada' && 'mb-2 ml-3 border-l-2 border-linha pl-2')}>{g.linhas.slice(0, 300).map((l) => <Linha key={l.id} l={l} cats={cats} conta={porId.get(l.conta_id)?.nome ?? 'Conta particular'} mostrarDia />)}{g.linhas.length > 300 && <li className="py-3 text-center text-fraco">Mostrando 300 de {g.linhas.length}. Baixe a planilha para ver todos.</li>}</ul>}
                  </li>
                );
              })}</ul>
            </Cartao>
            <div className="flex items-center justify-between px-2 text-[13.5px] text-fraco print:hidden"><span>{ls.length === 1 ? '1 lançamento' : `${ls.length} lançamentos`}</span><button type="button" onClick={() => mudar({ ordem: f.ordem === 'data' ? 'valor' : 'data' })} className="min-h-9 rounded-full px-3 font-medium text-azul-forte hover:bg-azul-leve">{f.ordem === 'data' ? 'Ordenar por valor' : 'Ordenar por data'}</button></div>
          </>}
        </div>
      </div>
      {filtros && !larga && <Janela titulo="Filtros" aoFechar={() => abrirFiltros(false)} aoEnviar={() => abrirFiltros(false)} rodape={<><Botao variante="texto" onClick={() => setP(escreverFiltro(filtroDoMes(mes), mes), { replace: true })}>Limpar</Botao><Botao type="submit">Ver {ls.length === 1 ? '1 lançamento' : `${ls.length} lançamentos`}</Botao></>}><Filtros f={f} mudar={mudar} etiquetas={etiquetas} /></Janela>}
      {nome !== null && <Janela titulo="Salvar relatório" aoFechar={() => setNome(null)} aoEnviar={() => { if (!nome.trim()) return; guardar([...salvos.filter((s) => s.nome !== nome.trim()), { nome: nome.trim(), busca: p.toString() }]); toast.success('Relatório salvo'); setNome(null); }} rodape={<><Botao variante="texto" onClick={() => setNome(null)}>Cancelar</Botao><Botao type="submit">Salvar</Botao></>}><Texto rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} data-foco placeholder="Ex.: mercado no ano" dica="Guarda os filtros neste aparelho." /></Janela>}
    </Tela>
  );
}
