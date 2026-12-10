import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { reais } from '../../dominio/lancamento.ts';
import { diasEntre, fimDoMes, hoje, inicioDoMes, nomeDoMes, somarMeses } from '../../dominio/mes.ts';
import { gastoDoOrcamento, orcamentosDoMes } from '../../dominio/resumo.ts';
import type { Orcamento } from '../../dominio/tipos.ts';
import { Pilula, Tela } from '../casca/Tela.tsx';
import { useCategorias, useDoMes, useGravar, useLista, usePeriodo } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, excluir, novoId } from '../dados/servidor.ts';
import { Dinheiro, Escolha, Texto } from '../ui/Campos.tsx';
import { porcento, Progresso } from '../ui/graficos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Confirmar, Janela } from '../ui/Janela.tsx';
import { Botao, Cartao, cx, Erro, Fichas, MenuMais, Ossos, Selo, Valor, Vazio, type ItemMenu } from '../ui/pecas.tsx';
import { QuemVe } from './Contas.tsx';

type Alcance = 'mes' | 'frente';

/** Mudar o valor daqui para frente encerra o antigo no mês passado, para o histórico não mudar. */
function trocarDaquiPraFrente(antigo: Orcamento, novo: Orcamento, mes: string) {
  if (antigo.mes_inicio >= mes) return [atualizar('orcamentos', novo)];
  return [atualizar('orcamentos', { ...antigo, mes_fim: somarMeses(mes, -1) }), criar('orcamentos', { ...novo, id: novoId(), mes_inicio: mes })];
}

function FormOrcamento({ orcamento, aoFechar }: { orcamento?: Orcamento; aoFechar: () => void }) {
  const { espaco, pessoa, mes } = useSessao(), cats = useCategorias(), gravar = useGravar(), tres = usePeriodo(inicioDoMes(somarMeses(mes, -3)), fimDoMes(somarMeses(mes, -1)));
  const [o, setO] = useState<Orcamento>(() => orcamento ?? { id: novoId(), espaco_id: espaco.id, dono_id: pessoa.id, compartilhado: true, nome: '', categoria_ids: [], valor: 0, base: 'caixa', mes_inicio: mes, mes_fim: null });
  const [nomeManual, setNomeManual] = useState(!!orcamento), [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), por = (m: Partial<Orcamento>) => setO((a) => ({ ...a, ...m }));
  const mudarCategorias = (ids: string[]) => por({ categoria_ids: ids, ...(nomeManual ? {} : { nome: ids.map((i) => cats.porId.get(i)?.nome).join(', ').slice(0, 60) }) });
  const media = o.categoria_ids.length && tres.data ? Math.round([1, 2, 3].reduce((t, n) => t + gastoDoOrcamento(o, tres.data, cats.categorias, somarMeses(mes, -n)).previsto, 0) / 3) : 0;
  const erros = { cat: o.categoria_ids.length ? null : 'Escolha pelo menos uma categoria.', valor: o.valor > 0 ? null : 'Informe quanto pretende gastar.', nome: o.nome.trim() ? null : 'Dê um nome ao orçamento.' };
  const enviar = async () => {
    setTentou(true);
    if (Object.values(erros).some(Boolean)) return;
    setOcupado(true);
    const novo = { ...o, nome: o.nome.trim() };
    try { await gravar(orcamento ? trocarDaquiPraFrente(orcamento, novo, mes) : [criar('orcamentos', novo)], orcamento ? 'Orçamento salvo' : 'Orçamento criado'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={orcamento ? 'Editar orçamento' : 'Novo orçamento'} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></>}>
      <div className="flex flex-col gap-2">
        <Escolha rotulo="Categorias" valor={null} mudar={(id) => id && !o.categoria_ids.includes(id) && mudarCategorias([...o.categoria_ids, id])} opcoes={cats.opcoes('despesa').filter((c) => !o.categoria_ids.includes(c.id))} vazio={o.categoria_ids.length ? 'Adicionar outra' : 'Escolher categoria'} erro={tentou ? erros.cat : null} dica={o.categoria_ids.length ? undefined : 'Uma categoria principal já inclui as subcategorias dela.'} />
        {o.categoria_ids.length > 0 && <ul className="flex flex-wrap gap-2">{o.categoria_ids.map((id) => { const v = cats.visual(id); return <li key={id}><button type="button" aria-label={`Tirar ${v.nome}`} onClick={() => mudarCategorias(o.categoria_ids.filter((x) => x !== id))} className="flex min-h-10 items-center gap-2 rounded-full border border-linha pr-2.5 pl-1.5 hover:bg-manso"><Selo nome={v.nome} cor={v.cor} icone={v.icone} className="size-7" />{v.nome}<Icone nome="close" className="size-4.5 text-fraco" /></button></li>; })}</ul>}
      </div>
      <div>
        <Dinheiro rotulo="Quanto pretende gastar por mês" valor={o.valor} mudar={(v) => por({ valor: v })} grande erro={tentou ? erros.valor : null} />
        {media > 0 && <p className="mt-2 flex flex-wrap items-center gap-x-2 text-fraco">Média dos últimos 3 meses: <b className="num text-texto">{reais(media)}</b><button type="button" onClick={() => por({ valor: Math.ceil(media / 1000) * 1000 })} className="min-h-9 rounded-full px-2.5 font-semibold text-azul-forte hover:bg-azul-leve">Usar {reais(Math.ceil(media / 1000) * 1000)}</button></p>}
      </div>
      <Texto rotulo="Nome" value={o.nome} maxLength={60} autoComplete="off" onChange={(e) => { setNomeManual(true); por({ nome: e.target.value }); }} erro={tentou ? erros.nome : null} />
      <div className="flex flex-col gap-1.5"><span className="text-[13.5px] font-medium text-fraco">Compras no cartão contam no mês</span><Fichas rotulo="Compras no cartão contam no mês" valor={o.base} mudar={(base) => por({ base })} itens={[{ id: 'caixa', nome: 'Da fatura' }, { id: 'compra', nome: 'Da compra' }]} /></div>
      <QuemVe oque="este orçamento" compartilhado={o.compartilhado} mudar={(v) => por({ compartilhado: v })} pode={!orcamento || orcamento.dono_id === pessoa.id} />
      {orcamento && orcamento.mes_inicio < mes && <p className="flex gap-2 rounded-2xl bg-azul-leve px-4 py-3 text-sm"><Icone nome="info" className="size-5 text-azul-forte" /><span>Vale de {nomeDoMes(mes)} em diante. Os meses anteriores continuam com {reais(orcamento.valor)}.</span></p>}
      <Erro erro={erro} />
    </Janela>
  );
}

function ExcluirOrcamento({ orcamento, aoFechar }: { orcamento: Orcamento; aoFechar: () => void }) {
  const { mes } = useSessao(), gravar = useGravar(), [alcance, setAlcance] = useState<Alcance>('frente'), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), antigo = orcamento.mes_inicio < mes;
  const confirmar = async () => {
    setOcupado(true);
    try { await gravar([antigo && alcance === 'frente' ? atualizar('orcamentos', { ...orcamento, mes_fim: somarMeses(mes, -1) }) : excluir('orcamentos', orcamento.id)], 'Orçamento excluído'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Confirmar titulo={`Excluir ${orcamento.nome}?`} acao="Excluir" ocupado={ocupado} aoConfirmar={confirmar} aoFechar={aoFechar}>
      {antigo ? <Fichas rotulo="O que excluir" className="mb-3" valor={alcance} mudar={setAlcance} itens={[{ id: 'frente', nome: `De ${nomeDoMes(mes, false).toLowerCase()} em diante` }, { id: 'mes', nome: 'Todos os meses' }]} /> : null}
      Nenhum lançamento é apagado.<Erro erro={erro} />
    </Confirmar>
  );
}

export function Orcamentos() {
  const { mes } = useSessao(), lista = useLista('orcamentos'), cats = useCategorias(), doMes = useDoMes(), ir = useNavigate(), [p, setP] = useSearchParams(), h = hoje();
  // Compras do mês que caem em faturas seguintes só entram em orçamentos por data da compra.
  const porCompra = usePeriodo(inicioDoMes(mes), fimDoMes(mes), 'lancado_em', lista.lista.some((o) => o.base === 'compra'));
  const [janela, setJanela] = useState<{ tipo: 'form' | 'excluir'; orcamento?: Orcamento } | null>(() => (p.get('novo') ? { tipo: 'form' } : null)), fechar = () => { setJanela(null); if (p.get('novo')) setP({}, { replace: true }); };
  const ativos = orcamentosDoMes(lista.lista, mes).map((o) => ({ o, ...gastoDoOrcamento(o, (o.base === 'compra' ? porCompra.data : doMes.data) ?? [], cats.categorias, mes), v: cats.visual(o.categoria_ids[0] ?? null) })).sort((a, b) => b.pago / b.o.valor - a.pago / a.o.valor);
  const t = ativos.reduce((s, a) => ({ valor: s.valor + a.o.valor, pago: s.pago + a.pago, previsto: s.previsto + a.previsto }), { valor: 0, pago: 0, previsto: 0 });
  const atual = mes === h.slice(0, 7), fim = fimDoMes(mes), marco = atual ? Number(h.slice(8)) / Number(fim.slice(8)) : undefined, dias = atual ? diasEntre(h, fim) + 1 : 0;
  const opcoes = (o: Orcamento): ItemMenu[] => [{ nome: 'Editar', icone: 'edit', acao: () => setJanela({ tipo: 'form', orcamento: o }) }, { nome: 'Ver lançamentos', icone: 'receipt_long', acao: () => ir(`/lancamentos?categoria=${o.categoria_ids[0]}`) }, 'linha', { nome: 'Excluir', icone: 'delete', perigo: true, acao: () => setJanela({ tipo: 'excluir', orcamento: o }) }];
  const resumo = <dl className="flex rounded-cartao bg-papel py-3 text-texto md:gap-x-8 md:px-6">{([['Orçado', t.valor], ['Gasto', t.pago], ['Resta', t.valor - t.pago]] as const).map(([n, v]) => <div key={n} className="flex flex-1 flex-col items-center md:flex-row md:gap-2"><dt className="text-[13px] text-fraco md:text-sm">{n}</dt><dd><Valor v={v} tinta={n === 'Resta' ? 'auto' : 'neutra'} className="font-semibold" /></dd></div>)}</dl>;
  const recado = (pago: number, previsto: number, valor: number) => pago > valor ? `Passou ${reais(pago - valor)}` : previsto > valor ? `Vai passar ${reais(previsto - valor)} com o que está previsto` : dias > 0 ? `Dá para gastar ${reais(Math.floor((valor - previsto) / dias))} por dia` : `Sobraram ${reais(valor - pago)}`;
  return (
    <Tela titulo="Orçamentos" topo={ativos.length > 0 && resumo} novo={() => setJanela({ tipo: 'form' })} rotuloNovo="Novo orçamento">
      <Erro erro={lista.error ?? doMes.error} />
      {lista.isPending || doMes.isPending ? <Cartao><Ossos linhas={5} /></Cartao> : !ativos.length ? <Cartao><Vazio icone="percent" titulo={`Nenhum orçamento em ${nomeDoMes(mes, false).toLowerCase()}`} acao={<Botao icone="add" onClick={() => setJanela({ tipo: 'form' })}>Criar orçamento</Botao>}>Escolha uma categoria e quanto pretende gastar nela por mês. O app avisa quando estiver perto do limite.</Vazio></Cartao> : <>
        <ul className="grid grid-cols-1 gap-3 md:hidden">
          {ativos.map(({ o, v, pago, previsto }) => (
            <li key={o.id}><Cartao semMargem><div className="flex items-start gap-3 pt-3.5 pr-2 pl-4"><Selo nome={o.nome} cor={v.cor} icone={v.icone} className="size-10" /><div className="min-w-0 flex-1"><h2 className="truncate font-medium">{o.nome}</h2><p className="text-[13.5px] text-fraco"><Valor v={pago} className="text-texto" /> de <Valor v={o.valor} /></p></div><MenuMais itens={opcoes(o)} rotulo={`Opções de ${o.nome}`} /></div>
              <div className="flex items-center gap-3 px-4 pt-2.5"><Progresso rotulo={`${o.nome}: usado`} parte={pago / o.valor} previsto={previsto / o.valor} cor={v.cor} marco={marco} className="h-3!" /><span className={cx('num w-11 text-right text-sm font-medium', pago > o.valor && 'text-vermelho')}>{porcento(pago / o.valor).replace(/,\d/, '')}</span></div>
              <p className={cx('px-4 pt-2 pb-3.5 text-[13.5px]', previsto > o.valor ? 'text-vermelho' : 'text-fraco')}>{recado(pago, previsto, o.valor)}</p></Cartao></li>
          ))}
        </ul>
        <Cartao semMargem className="px-5 pt-2 pb-2 max-md:hidden">
          <table className="w-full"><thead><tr className="text-left text-[13.5px] text-fraco [&>th]:h-12 [&>th]:border-b [&>th]:border-linha [&>th]:font-normal"><th>Descrição</th><th className="text-right">Orçamento</th><th className="text-right">Gasto</th><th className="text-right">Resta</th><th className="w-[30%] pl-8">Uso</th><th className="text-right max-lg:hidden">Previsto no fim</th><th className="w-10"><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>{ativos.map(({ o, v, pago, previsto }) => (
              <tr key={o.id} className="[&>td]:h-16 [&>td]:border-b [&>td]:border-linha/70 last:[&>td]:border-0 hover:bg-manso/60">
                <td><button type="button" onClick={() => setJanela({ tipo: 'form', orcamento: o })} className="flex items-center gap-3 text-left"><Selo nome={o.nome} cor={v.cor} icone={v.icone} /><span><span className="block">{o.nome}</span>{!o.compartilhado && <span className="flex items-center gap-1 text-[13px] text-fraco"><Icone nome="lock" className="size-3.5" />Só você vê</span>}</span></button></td>
                <td className="text-right"><Valor v={o.valor} /></td><td className="text-right"><Valor v={pago} /></td><td className="text-right"><Valor v={o.valor - pago} tinta="auto" className="font-medium" /></td>
                <td className="pl-8"><div className="flex items-center gap-3"><Progresso rotulo={`${o.nome}: usado`} parte={pago / o.valor} previsto={previsto / o.valor} cor={v.cor} marco={marco} className="h-3!" /><span className="num w-11 text-right text-sm">{porcento(pago / o.valor).replace(/,\d/, '')}</span></div></td>
                <td className="text-right max-lg:hidden"><Valor v={o.valor - previsto} tinta="auto" /></td><td><MenuMais itens={opcoes(o)} rotulo={`Opções de ${o.nome}`} /></td>
              </tr>
            ))}</tbody></table>
        </Cartao>
        <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[13.5px] text-fraco"><span className="flex items-center gap-2"><i className="h-2 w-5 rounded-full bg-fraco" />Já pago</span><span className="flex items-center gap-2"><i className="h-2 w-5 rounded-full bg-fraco/35" />Ainda vai sair</span>{atual && <span className="flex items-center gap-2"><i className="h-4 w-0.5 rounded-full bg-fraco/60" />Dia de hoje no mês</span>}</p>
        <Pilula>{resumo}</Pilula>
      </>}
      {janela?.tipo === 'form' && <FormOrcamento orcamento={janela.orcamento} aoFechar={fechar} />}
      {janela?.tipo === 'excluir' && <ExcluirOrcamento orcamento={janela.orcamento!} aoFechar={fechar} />}
    </Tela>
  );
}
