import { useState } from 'react';
import { Link } from 'react-router';
import { CORES } from '../../dominio/categorias-sugeridas.ts';
import { reais } from '../../dominio/lancamento.ts';
import { noLado, type Lado } from '../../dominio/resumo.ts';
import type { Categoria } from '../../dominio/tipos.ts';
import { Tela } from '../casca/Tela.tsx';
import { useCategorias, useDoMes, useGravar, useLista } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, novoId } from '../dados/servidor.ts';
import { Campo, Escolha, Texto } from '../ui/Campos.tsx';
import { Icone, ICONES_CATEGORIA, IconeCategoria } from '../ui/Icone.tsx';
import { Confirmar, Janela, useTelaExtra, useTelaGrande } from '../ui/Janela.tsx';
import { nomeDoIcone } from '../ui/nomes.ts';
import { Abas, Botao, BotaoIcone, Cartao, cx, Erro, MenuMais, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { Cores } from './Contas.tsx';

/** Mãe e filhas ficam na mesma janela de edição só quando é a mãe; a filha herda cor e ícone se não tiver os seus. */
function FormCategoria({ categoria, tipo, pai, aoFechar }: { categoria?: Categoria; tipo: Lado; pai?: Categoria; aoFechar: () => void }) {
  const { espaco } = useSessao(), { categorias } = useCategorias(), gravar = useGravar(), maes = categorias.filter((c) => c.tipo === tipo && !c.pai_id && !c.arquivada && c.id !== categoria?.id);
  const [c, setC] = useState<Categoria>(() => categoria ?? { id: novoId(), espaco_id: espaco.id, nome: '', tipo, pai_id: pai?.id ?? null, cor: pai ? null : CORES[maes.length % CORES.length]!, icone: pai ? null : 'category', arquivada: false });
  const [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), por = (m: Partial<Categoria>) => setC((a) => ({ ...a, ...m }));
  const mae = maes.find((m) => m.id === c.pai_id), temFilhas = categorias.some((x) => x.pai_id === c.id), nome = c.nome.trim();
  const repetida = categorias.some((x) => x.id !== c.id && x.tipo === c.tipo && x.pai_id === c.pai_id && x.nome.toLowerCase() === nome.toLowerCase()), falha = !nome ? 'Dê um nome à categoria.' : repetida ? 'Já existe uma categoria com este nome.' : null;
  const enviar = async () => {
    setTentou(true);
    if (falha) return;
    setOcupado(true);
    try { const linha = { ...c, nome }; await gravar([categoria ? atualizar('categorias', linha) : criar('categorias', linha)], categoria ? 'Categoria salva' : 'Categoria criada'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={categoria ? 'Editar categoria' : pai ? `Nova subcategoria de ${pai.nome}` : 'Nova categoria'} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></>}>
      <div className="flex items-end gap-3"><Selo nome={nome || '?'} cor={c.cor ?? mae?.cor ?? CORES[2]} icone={c.icone ?? mae?.icone ?? 'category'} className="size-12" /><Texto className="flex-1" rotulo="Nome" value={c.nome} maxLength={60} autoComplete="off" data-foco onChange={(e) => por({ nome: e.target.value })} erro={tentou ? falha : null} placeholder="Ex.: Mercado" /></div>
      {!temFilhas && <Escolha rotulo="Dentro de" valor={c.pai_id} mudar={(id) => por(id ? { pai_id: id } : { pai_id: null, cor: c.cor ?? mae?.cor ?? CORES[0], icone: c.icone ?? mae?.icone ?? 'category' })} opcoes={maes.map((m) => ({ id: m.id, nome: m.nome, cor: m.cor, icone: m.icone }))} semNada="Nenhuma, é principal" vazio="Nenhuma, é principal" />}
      <Campo rotulo="Cor" dica={c.pai_id && !c.cor ? `Usa a cor de ${mae?.nome ?? 'sua categoria principal'}.` : undefined}>{() => <Cores valor={c.cor} mudar={(cor) => por({ cor })} />}</Campo>
      <Campo rotulo="Ícone">{() => (
        <div role="radiogroup" aria-label="Ícone" className="grid max-h-52 grid-cols-7 gap-1 overflow-y-auto rounded-2xl bg-manso p-2 sm:grid-cols-9">
          {ICONES_CATEGORIA.map((i) => <button key={i} type="button" role="radio" aria-checked={c.icone === i} aria-label={nomeDoIcone(i)} title={nomeDoIcone(i)} onClick={() => por({ icone: i })} className="grid aspect-square place-items-center rounded-xl text-fraco hover:bg-papel aria-checked:bg-azul-botao aria-checked:text-white"><IconeCategoria nome={i} className="size-5.5" /></button>)}
        </div>
      )}</Campo>
      <Erro erro={erro} />
    </Janela>
  );
}

export function Categorias() {
  const { categorias, isPending, error } = useCategorias(), doMes = useDoMes(), gravar = useGravar(), orcamentos = useLista('orcamentos'), [lado, setLado] = useState<Lado>('despesa'), [arquivadas, setArquivadas] = useState(false), [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [janela, setJanela] = useState<{ tipo: 'form'; categoria?: Categoria; pai?: Categoria } | { tipo: 'arquivar'; categoria: Categoria } | null>(null), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false);
  // Colunas independentes: abrir uma categoria não empurra as das outras colunas.
  const extra = useTelaExtra(), grande = useTelaGrande(), colunas = extra ? 3 : grande ? 2 : 1;
  const doLado = categorias.filter((c) => c.tipo === lado), filhasDe = (id: string) => doLado.filter((f) => f.pai_id === id && (arquivadas || !f.arquivada)), guardadas = doLado.filter((c) => c.arquivada).length;
  const maes = doLado.filter((c) => !c.pai_id && (arquivadas ? c.arquivada || doLado.some((f) => f.pai_id === c.id && f.arquivada) : !c.arquivada));
  const gasto = (ids: string[]) => (doMes.data ?? []).reduce((t, l) => t + (l.categoria_id && ids.includes(l.categoria_id) ? noLado(l, lado) : 0), 0);
  const alternar = (id: string) => setAbertas((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const arquivar = async (c: Categoria, v: boolean) => {
    setOcupado(true);
    const filhas = categorias.filter((f) => f.pai_id === c.id && f.arquivada !== v);
    try { await gravar([atualizar('categorias', { ...c, arquivada: v }), ...filhas.map((f) => atualizar('categorias', { ...f, arquivada: v }))], v ? `${c.nome} em arquivadas` : `${c.nome} voltou`); setJanela(null); } catch (e) { setErro(e); }
    setOcupado(false);
  };
  const opcoes = (c: Categoria) => [
    { nome: 'Editar', icone: 'edit' as const, acao: () => setJanela({ tipo: 'form', categoria: c }) },
    !c.pai_id && !c.arquivada && { nome: 'Nova subcategoria', icone: 'add' as const, acao: () => setJanela({ tipo: 'form', pai: c }) },
    c.arquivada ? { nome: 'Desarquivar', icone: 'unarchive' as const, acao: () => { void arquivar(c, false); } } : { nome: 'Arquivar', icone: 'archive' as const, perigo: true, acao: () => setJanela({ tipo: 'arquivar', categoria: c }) },
  ];
  return (
    <Tela titulo="Categorias" novo={() => setJanela({ tipo: 'form' })} rotuloNovo="Nova categoria" acoes={[(guardadas > 0 || arquivadas) && { nome: arquivadas ? 'Ver categorias ativas' : `Ver arquivadas (${guardadas})`, icone: 'archive', acao: () => setArquivadas(!arquivadas) }]}>
      <Cartao semMargem className="px-2 pt-1"><Abas valor={lado} mudar={setLado} itens={[{ id: 'despesa', nome: 'Despesas', cor: 'despesa' }, { id: 'receita', nome: 'Receitas', cor: 'receita' }]} /></Cartao>
      <Erro erro={error ?? erro} />
      {isPending ? <Cartao><Ossos linhas={6} /></Cartao> : !maes.length ? <Cartao><Vazio icone="sell" titulo={arquivadas ? 'Nenhuma categoria arquivada' : 'Nenhuma categoria ainda'} acao={!arquivadas && <Botao icone="add" onClick={() => setJanela({ tipo: 'form' })}>Criar categoria</Botao>}>{!arquivadas && 'Elas dizem para onde vai o dinheiro. Sem categoria, os gráficos ficam vazios.'}</Vazio></Cartao> : (
        <div className="flex items-start gap-4">{Array.from({ length: colunas }, (_, n) => <ul key={n} className="flex min-w-0 flex-1 flex-col gap-3 md:gap-4">
          {maes.filter((_, i) => i % colunas === n).map((m) => {
            const filhas = filhasDe(m.id), aberta = abertas.has(m.id) || arquivadas, total = gasto([m.id, ...categorias.filter((f) => f.pai_id === m.id).map((f) => f.id)]);
            return (
              <li key={m.id}><Cartao semMargem className={cx(m.arquivada && 'opacity-75')}>
                <div className="flex min-h-18 items-center gap-3 pr-2 pl-4">
                  <Selo nome={m.nome} cor={m.cor} icone={m.icone} className="size-10" />
                  <div className="min-w-0 flex-1"><h2 className="truncate font-medium">{m.nome}</h2><p className="text-[13.5px] text-fraco">{doMes.data ? (total ? <><Valor v={total} /> {lado === 'despesa' ? 'gastos no mês' : 'recebidos no mês'}</> : 'Nada neste mês') : ' '}</p></div>
                  {filhas.length > 0 && !arquivadas && <BotaoIcone nome="keyboard_arrow_down" rotulo={aberta ? 'Esconder subcategorias' : `Ver ${filhas.length} ${filhas.length === 1 ? 'subcategoria' : 'subcategorias'}`} aria-expanded={aberta} onClick={() => alternar(m.id)} tamanho={cx('size-6 text-fraco transition-transform', aberta && 'rotate-180')} />}
                  <MenuMais rotulo={`Opções de ${m.nome}`} itens={opcoes(m)} />
                </div>
                {aberta && filhas.length > 0 && <ul className="mx-4 border-t border-linha/70 py-1">{filhas.map((f) => { const t = gasto([f.id]); return (
                  <li key={f.id} className="flex min-h-12 items-center gap-3"><Selo nome={f.nome} cor={f.cor ?? m.cor} icone={f.icone ?? m.icone} className="size-8" /><span className="min-w-0 flex-1 truncate">{f.nome}</span>{t > 0 && <Link to={`/lancamentos?categoria=${f.id}`} aria-label={`Ver lançamentos de ${f.nome}, ${reais(t)}`} className="rounded-full px-2 py-1 text-fraco hover:bg-manso"><Valor v={t} /></Link>}<span className="-mr-3"><MenuMais rotulo={`Opções de ${f.nome}`} itens={opcoes(f)} /></span></li>
                ); })}</ul>}
              </Cartao></li>
            );
          })}
        </ul>)}</div>
      )}
      {!isPending && maes.length > 0 && !arquivadas && maes.some((m) => filhasDe(m.id).length) && <button type="button" onClick={() => setAbertas(abertas.size ? new Set() : new Set(maes.map((m) => m.id)))} className="flex min-h-11 items-center gap-2 self-center rounded-full px-4 font-medium text-azul-forte hover:bg-papel"><Icone nome="expand_content" />{abertas.size ? 'Esconder subcategorias' : 'Mostrar todas as subcategorias'}</button>}
      {janela?.tipo === 'form' && <FormCategoria categoria={janela.categoria} pai={janela.pai} tipo={lado} aoFechar={() => setJanela(null)} />}
      {janela?.tipo === 'arquivar' && <Confirmar titulo={`Arquivar ${janela.categoria.nome}?`} acao="Arquivar" perigo={false} ocupado={ocupado} aoFechar={() => setJanela(null)} aoConfirmar={() => arquivar(janela.categoria, true)}>Ela some das listas de escolha{categorias.some((f) => f.pai_id === janela.categoria.id) && ', junto com as subcategorias'}. Os lançamentos antigos continuam com ela.{orcamentos.lista.some((o) => o.categoria_ids.includes(janela.categoria.id)) && ' Há um orçamento que usa esta categoria e ele continua valendo.'}</Confirmar>}
    </Tela>
  );
}
