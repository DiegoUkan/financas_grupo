import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { diaCurto, nomeDoMes } from '../../dominio/mes.ts';
import { TIPOS_CONTA, type Importacao, type Lancamento, type TipoConta } from '../../dominio/tipos.ts';
import { combinar } from '../../importacao/minhas-financas.ts';
import { acharConta, conferir, emLotes, juntarArquivos, marcar, montar, parcelasQueFaltam, semContas, tipoProvavel, type Destino, type Item } from '../../importacao/preparar.ts';
import { Tela } from '../casca/Tela.tsx';
import { useContas, useContexto, useGravar, useLista } from '../dados/consultas.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, excluir, novoId, POR_GRAVACAO } from '../dados/servidor.ts';
import { Chave, Dinheiro, Escolha } from '../ui/Campos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Confirmar } from '../ui/Janela.tsx';
import { Abas, Botao, Cartao, cx, Erro, Etiqueta, Fichas, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { NOMES_CONTA } from './Contas.tsx';
import { EscolherEspaco } from '../casca/Visao.tsx';

type Passo = 'arquivos' | 'contas' | 'conferir' | 'gravando' | 'pronto';
const PASSOS = ['Arquivos', 'Contas', 'Conferir'], NAO = 'nao-importar';

function Trilha({ passo }: { passo: Passo }) {
  const atual = passo === 'arquivos' ? 0 : passo === 'contas' ? 1 : 2;
  return (
    <ol className="flex items-center justify-center gap-2 py-1">{PASSOS.map((p, i) => <li key={p} aria-current={i === atual ? 'step' : undefined} className={cx('flex items-center gap-2 text-sm font-medium', i > atual && 'text-fraco')}>{i > 0 && <i className={cx('h-0.5 w-6 rounded-full sm:w-12', i <= atual ? 'bg-azul' : 'bg-linha')} />}<span className={cx('grid size-7 place-items-center rounded-full text-[13px]', i < atual ? 'bg-azul text-white' : i === atual ? 'bg-azul-botao text-white' : 'bg-linha text-fraco')}>{i < atual ? <Icone nome="check" className="size-4.5" /> : i + 1}</span>{p}</li>)}</ol>
  );
}

export function Importar() {
  const { ondeCriar, espacos, podeMexer, donoDe, nomeDe, pessoa, familia } = useSessao(), s = useServidor(), cache = useQueryClient(), { tudo } = useContas(), categorias = useLista('categorias'), series = useLista('series'), feitas = useLista('importacoes'), ctx = useContexto(), gravar = useGravar(), entrada = useRef<HTMLInputElement>(null);
  const [passo, setPasso] = useState<Passo>('arquivos'), [nomes, setNomes] = useState<string[]>([]), [doArquivo, setDoArquivo] = useState<Item[]>([]), [naoVai, setNaoVai] = useState<Set<string>>(new Set()), [noutro, setNoutro] = useState<Record<string, string>>({}), itens = useMemo(() => semContas(doArquivo, naoVai), [doArquivo, naoVai]), [existentes, setExistentes] = useState<Lancamento[]>([]), [destinos, setDestinos] = useState<Record<string, Destino>>({}), [tipos, setTipos] = useState<Record<string, 'receita' | 'despesa'>>({}), [fora, setFora] = useState<Set<string>>(new Set());
  // O espaço escolhido no primeiro passo recebe tudo: contas novas, lançamentos e fixas.
  const [alvo, setAlvo] = useState(ondeCriar?.id ?? ''), todas = tudo.filter((c) => c.espaco_id === alvo), contas = todas.filter((c) => !c.arquivada && c.tipo !== 'cartao');
  const [completar, setCompletar] = useState(true), [repetirFixas, setRepetirFixas] = useState(true), [aba, setAba] = useState<'duvidas' | 'todos'>('duvidas'), [erro, setErro] = useState<unknown>(null), [sobre, setSobre] = useState(false), [feito, setFeito] = useState(0), [resultado, setResultado] = useState<{ criados: number; repetidos: number; id: string } | null>(null), [desfazer, setDesfazer] = useState<Importacao | null>(null), [ocupado, setOcupado] = useState(false);

  async function ler(arquivos: File[]) {
    setErro(null);
    try {
      const csv = arquivos.filter((a) => /\.csv$/i.test(a.name));
      if (!csv.length) throw new Error('Escolha arquivos CSV exportados do Minhas Finanças.');
      const { extrato, despesas, tipadas } = juntarArquivos(await Promise.all(csv.map((a) => a.text())), csv.map((a) => a.name)), lidos = marcar(combinar(extrato, despesas, tipadas).filter((i) => i.valor !== 0));
      if (!lidos.length) throw new Error('Nenhum lançamento encontrado nesses arquivos.');
      // Procura pelas duas datas: a mesma fatura pode ter sido lançada em outro dia, fora do período deste arquivo.
      const buscar = (por: 'lancado_em' | 'caixa_em', datas: string[]) => { datas.sort(); return s.lancamentos([alvo], { de: datas[0]!, ate: datas.at(-1)!, por }); };
      const ls = [...new Map((await Promise.all([buscar('lancado_em', lidos.map((i) => i.lancado_em)), buscar('caixa_em', lidos.map((i) => i.efetivado_em ?? i.vence_em))])).flat().map((l) => [l.id, l])).values()];
      // A conta da pessoa que está em outro espaço não deve ser criada de novo aqui. A de outra pessoa, com o mesmo nome, é outra conta.
      const deFora = tudo.filter((c) => c.espaco_id !== alvo && donoDe(c.espaco_id) === pessoa.id).map((c) => ({ c, espaco: nomeDe(c.espaco_id) }));
      const contasDoArquivo = [...new Set(lidos.flatMap((i) => [i.conta, ...(i.conta_destino ? [i.conta_destino] : [])]))];
      setNomes(csv.map((a) => a.name)); setDoArquivo(lidos); setExistentes(ls); setTipos({}); setFora(new Set());
      setDestinos(Object.fromEntries(contasDoArquivo.map((n) => { const c = acharConta(n, contas); return [n, c ? { id: c.id } : { nova: tipoProvavel(n), saldoHoje: null }]; })));
      const achadas = Object.fromEntries(contasDoArquivo.flatMap((n) => { const x = !acharConta(n, contas) && acharConta(n, deFora.map((d) => d.c)); return x ? [[n, deFora.find((d) => d.c === x)!.espaco]] : []; }));
      setNoutro(achadas); setNaoVai(new Set(Object.keys(achadas)));
      setPasso('contas');
    } catch (e) { setErro(e); }
  }
  const soltar = (e: DragEvent) => { e.preventDefault(); setSobre(false); void ler([...e.dataTransfer.files]); };

  const situacao = useMemo(() => conferir(itens, existentes, (n) => { const d = destinos[n]; return d && 'id' in d ? d.id : null; }, todas), [itens, existentes, destinos, todas]);
  // Repetido nunca entra. Parecido e compra de fatura que já está aqui só entram se a pessoa marcar.
  const entra = (i: Item) => situacao.get(i.chave) !== 'repetido' && (situacao.has(i.chave) ? fora.has(`+${i.chave}`) : !fora.has(i.chave));
  const alternar = (i: Item) => setFora((f) => { const n = new Set(f), k = situacao.has(i.chave) ? `+${i.chave}` : i.chave; if (!n.delete(k)) n.add(k); return n; });
  const tipoDe = (i: Item) => tipos[i.chave] ?? (i.tipo === 'indefinido' ? null : i.tipo), vao = itens.filter(entra), duvidas = itens.filter((i) => situacao.get(i.chave) !== 'repetido' && (i.confirmar || situacao.get(i.chave) === 'parecido')), semTipo = vao.filter((i) => tipoDe(i) === null).length, repetidos = itens.filter((i) => situacao.get(i.chave) === 'repetido').length, naFatura = itens.filter((i) => situacao.get(i.chave) === 'fatura'), semTransferencias = Object.keys(destinos).length > 1 && !itens.some((i) => i.tipo === 'transferencia');
  // Estorno é despesa com valor positivo: mantém o sinal e abate o total.
  const vencimentos = doArquivo.map((i) => i.vence_em).sort();
  const valorDe = (i: Item) => (tipoDe(i) === 'despesa' && i.tipo !== 'despesa' ? -Math.abs(i.valor) : tipoDe(i) === 'despesa' || tipoDe(i) === 'pagamento_fatura' ? i.valor : Math.abs(i.valor));
  const soma = (t: string) => Math.abs(vao.filter((i) => tipoDe(i) === t).reduce((x, i) => x + valorDe(i), 0));
  const pronto = (i: Item): Item => { const t = tipoDe(i); return !t || t === i.tipo ? i : { ...i, tipo: t, valor: t === 'despesa' ? -Math.abs(i.valor) : Math.abs(i.valor) }; };
  // As parcelas futuras usam a mesma impressão que teriam se viessem em outro arquivo: importar depois não duplica.
  const chaves = new Set([...existentes.map((l) => l.origem_chave), ...itens.map((i) => i.chave)]), extras = !completar ? [] : marcar(parcelasQueFaltam(itens.filter((i) => entra(i) || situacao.get(i.chave) === 'fatura').map(pronto), itens)).filter((i) => !chaves.has(i.chave));

  async function importar() {
    if (semTipo) { setAba('duvidas'); setErro(new Error(`Diga se ${semTipo === 1 ? 'o lançamento marcado é receita ou despesa' : `os ${semTipo} lançamentos marcados são receita ou despesa`}.`)); return; }
    setErro(null); setPasso('gravando'); setFeito(0);
    const importacaoId = novoId();
    try {
      const p = montar([...vao.map(pronto), ...extras], { arquivo: doArquivo.map(pronto), espacoId: alvo, familia, outrosEspacos: espacos.filter((e) => e.id !== alvo && podeMexer(e.id)).map((e) => e.id), ctx, importacaoId, existentes, contas: todas, categorias: categorias.lista, series: series.tudo, destinos, repetirFixas });
      const registro: Importacao = { id: importacaoId, espaco_id: alvo, dono_id: ctx.pessoaId, arquivo: nomes.join(', ').slice(0, 200), criados: 0, repetidos, situacao: 'em_andamento' }, base = [criar('importacoes', registro), ...p.contas.map((c) => criar('contas', c)), ...p.categorias.map((c) => criar('categorias', c)), ...p.series.map((x) => criar('series', x))];
      for (let i = 0; i < base.length; i += POR_GRAVACAO) await gravar(base.slice(i, i + POR_GRAVACAO));
      const lotes = emLotes(p.grupos, POR_GRAVACAO), total = p.grupos.flat().length;
      let n = 0;
      for (const l of lotes) { await gravar(l.map((x) => criar('lancamentos', x))); n += l.length; setFeito(n / total); }
      await gravar([atualizar('importacoes', { ...registro, criados: total, situacao: 'concluida' })]);
      setResultado({ criados: total, repetidos, id: importacaoId }); setPasso('pronto');
    } catch (e) { setErro(new Error(`${(e as Error).message} O que já entrou ficou salvo. Importar de novo continua de onde parou, sem repetir.`)); setPasso('arquivos'); await cache.invalidateQueries(); }
  }
  async function voltarAtras(i: Importacao) {
    setOcupado(true);
    try {
      const ls = await s.ligados('importacao_id', i.id), ops = ls.map((l) => excluir('lancamentos', l.id)), usadas = new Set(ls.map((l) => l.serie_id).filter(Boolean));
      for (let k = 0; k < ops.length; k += POR_GRAVACAO) await gravar(ops.slice(k, k + POR_GRAVACAO));
      const orfas = [];
      for (const x of series.lista) if (usadas.has(x.id) && !(await s.ligados('serie_id', x.id)).length) orfas.push(excluir('series', x.id));
      await gravar([atualizar('importacoes', { ...i, situacao: 'desfeita' }), ...orfas.slice(0, POR_GRAVACAO - 1)]);
      toast.success(`${ls.length} lançamentos excluídos`); setDesfazer(null); setResultado(null); if (passo === 'pronto') setPasso('arquivos');
    } catch (e) { toast.error((e as Error).message); }
    setOcupado(false);
  }

  const Linha = ({ i }: { i: Item }) => {
    const st = situacao.get(i.chave), t = tipoDe(i), ligado = entra(i);
    return (
      <li className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-linha/70 py-2.5 last:border-0', !ligado && 'opacity-60')}>
        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3"><input type="checkbox" checked={ligado} disabled={st === 'repetido'} onChange={() => alternar(i)} className="size-5 shrink-0 accent-azul-botao" /><span className="min-w-0"><span className="block truncate">{i.descricao}{i.parcelas && <span className="text-[13px] text-fraco"> {i.parcela}/{i.parcelas}</span>}</span><span className="block truncate text-[13.5px] text-fraco">{[i.categoria, i.conta_destino ? `${i.conta} para ${i.conta_destino}` : i.conta, diaCurto(i.vence_em)].filter(Boolean).join(', ')}</span></span></label>
        <span className="flex items-center gap-2">{st === 'repetido' && <Etiqueta>Já importado</Etiqueta>}{st === 'parecido' && <Etiqueta tom="ambar">Parece repetido</Etiqueta>}{st === 'fatura' && <Etiqueta>Já está na fatura</Etiqueta>}{i.tipo === 'pagamento_fatura' && <Etiqueta>Fatura</Etiqueta>}{i.divisao && <Etiqueta>Dividida em {i.divisao.length}</Etiqueta>}<Valor v={valorDe(i)} tinta={t === 'receita' ? 'entrada' : 'neutra'} className="font-medium" /></span>
        {i.confirmar && ligado && <Fichas rotulo={`${i.descricao} é`} className="w-full sm:w-56" valor={(t ?? '') as 'receita'} mudar={(v) => setTipos((x) => ({ ...x, [i.chave]: v }))} itens={[{ id: 'receita', nome: 'Receita' }, { id: 'despesa', nome: 'Despesa' }]} />}
      </li>
    );
  };
  const mostrar = aba === 'duvidas' && duvidas.length ? duvidas : itens;

  return (
    <Tela titulo="Importar" semMes semNovo larga={false}>
      {passo !== 'pronto' && passo !== 'gravando' && <Trilha passo={passo} />}
      <Erro erro={erro} />
      {passo === 'arquivos' && <>
        <Cartao>
          <div className="mb-4"><EscolherEspaco oque="o que vier do arquivo" valor={alvo} mudar={setAlvo} /></div>
          <button type="button" onClick={() => entrada.current?.click()} onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={soltar} className={cx('flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-6 py-10 text-center transition-colors', sobre ? 'border-azul bg-azul-leve' : 'border-linha hover:border-azul hover:bg-manso')}>
            <span className="grid size-14 place-items-center rounded-full bg-azul-leve text-azul-forte"><Icone nome="upload" className="size-7" /></span><strong className="text-lg font-semibold">Escolher arquivos CSV</strong><span className="text-pretty text-fraco max-md:hidden">ou solte aqui. Pode enviar vários meses de uma vez.</span><span className="text-fraco md:hidden">Pode enviar vários meses de uma vez.</span>
          </button>
          <input ref={entrada} type="file" accept=".csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain" multiple hidden onChange={(e) => { void ler([...(e.target.files ?? [])]); e.target.value = ''; }} />
          <h2 className="mt-6 font-semibold">Como exportar do Minhas Finanças</h2>
          <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-pretty text-fraco"><li>Escolha o período que quer trazer.</li><li>Exporte em CSV as <b className="text-texto">Despesas</b>, as <b className="text-texto">Receitas</b> e as <b className="text-texto">Transferências</b>.</li><li>Envie os três arquivos juntos. Se exportar mês a mês, envie todos de uma vez.</li><li>No lugar das receitas e transferências, pode ser o <b className="text-texto">Extrato geral</b> do mesmo período.</li></ol>
          <p className="mt-4 flex gap-2 rounded-2xl bg-manso px-4 py-3 text-sm text-pretty text-fraco"><Icone nome="lock" className="size-5" /><span>Os arquivos são lidos neste aparelho. Nada é gravado antes de você conferir.</span></p>
        </Cartao>
        <Cartao titulo="Importações anteriores">{feitas.isPending ? <Ossos linhas={2} /> : !feitas.lista.length ? <p className="pb-1 text-fraco">Nenhuma ainda.</p> : <ul>{feitas.lista.map((i) => <li key={i.id} className="flex min-h-15 items-center gap-3 border-b border-linha/70 last:border-0"><Icone nome="history" className="size-5.5 text-fraco" /><span className="min-w-0 flex-1"><span className="block truncate">{i.arquivo}</span><span className="text-[13.5px] text-fraco">{i.situacao === 'desfeita' ? 'Desfeita' : i.situacao === 'em_andamento' ? 'Parou no meio' : `${i.criados} lançamentos`}</span></span>{i.situacao !== 'desfeita' && <Botao variante="texto" className="px-3 text-sm" onClick={() => setDesfazer(i)}>Desfazer</Botao>}</li>)}</ul>}</Cartao>
      </>}

      {passo === 'contas' && <>
        <Cartao titulo="Para onde vai cada conta" sub={`${nomes.length === 1 ? nomes[0] : `${nomes.length} arquivos`}: ${doArquivo.length === 1 ? '1 lançamento' : `${doArquivo.length} lançamentos`} com vencimento de ${diaCurto(vencimentos[0]!, '')} a ${diaCurto(vencimentos.at(-1)!, '')}`}>
          <ul className="flex flex-col">{Object.entries(destinos).map(([nome, d]) => {
            const nao = naoVai.has(nome), nova = !nao && 'nova' in d, n = doArquivo.filter((i) => i.conta === nome || i.conta_destino === nome).length;
            return (
              <li key={nome} className="flex flex-col gap-3 border-b border-linha/70 py-4 last:border-0">
                <div className="flex items-center gap-3"><Selo nome={nome} cor={contas.find((c) => 'id' in d && c.id === d.id)?.cor ?? acharConta(nome, contas)?.cor ?? '#546e7a'} /><div><h3 className="font-medium">{nome}</h3><p className="text-[13.5px] text-fraco">{n === 1 ? '1 lançamento' : `${n} lançamentos`}</p></div></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Escolha rotulo="Usar" valor={nao ? NAO : 'id' in d ? d.id : null} mudar={(id) => { setNaoVai((x) => { const y = new Set(x); if (id === NAO) y.add(nome); else y.delete(nome); return y; }); if (id !== NAO) setDestinos((x) => ({ ...x, [nome]: id ? { id } : { nova: tipoProvavel(nome), saldoHoje: null } })); }} opcoes={[...contas.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, icone: c.icone })), { id: NAO, nome: 'Não importar', cor: '#8a94a6' }]} semNada="Criar conta nova" vazio="Criar conta nova" />
                  {nova && <Escolha simples rotulo="Tipo" valor={d.nova} mudar={(t) => setDestinos((x) => ({ ...x, [nome]: { ...d, nova: t as TipoConta } }))} opcoes={TIPOS_CONTA.filter((t) => t !== 'cartao').map((t) => ({ id: t, nome: NOMES_CONTA[t] }))} />}
                </div>
                {nao && noutro[nome] && <p className="flex gap-2 text-sm text-pretty text-fraco"><Icone nome="info" className="size-5 shrink-0" /><span>Esta conta está no espaço {noutro[nome]}. Para importar o que é dela, volte, escolha esse espaço e envie o mesmo arquivo.</span></p>}
                {nova && <Dinheiro rotulo="Quanto há nela hoje" valor={d.saldoHoje ?? 0} mudar={(v) => setDestinos((x) => ({ ...x, [nome]: { ...d, saldoHoje: v } }))} negativo dica={d.saldoHoje === null ? 'Sem preencher, o saldo será só a soma do que for importado.' : 'O saldo de hoje vai ficar igual a este valor.'} />}
              </li>
            );
          })}</ul>
        </Cartao>
        <div className="flex justify-between gap-2"><Botao variante="texto" onClick={() => setPasso('arquivos')}>Voltar</Botao><Botao disabled={!itens.length} onClick={() => { setPasso('conferir'); setAba('duvidas'); scrollTo(0, 0); }}>Continuar</Botao></div>
      </>}

      {passo === 'conferir' && <>
        <Cartao>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4 [&_dt]:text-[13.5px] [&_dt]:text-fraco [&_dd]:text-lg [&_dd]:font-semibold"><div><dt>Vão entrar</dt><dd>{vao.length}</dd></div><div><dt>Receitas</dt><dd><Valor v={soma('receita')} tinta="entrada" /></dd></div><div><dt>Despesas</dt><dd><Valor v={soma('despesa') + soma('pagamento_fatura')} tinta="saida" /></dd></div><div><dt>Já estavam aqui</dt><dd>{repetidos}</dd></div></dl>
          <div className="mt-4 flex flex-col gap-4 border-t border-linha pt-4">
            {itens.some((i) => i.parcelas) && <Chave rotulo="Criar as parcelas que ainda faltam" dica={extras.length ? `Mais ${extras.length} ${extras.length === 1 ? 'parcela' : 'parcelas'} nos próximos meses.` : 'O arquivo só traz as parcelas do mês exportado.'} ligado={completar} mudar={setCompletar} />}
            {itens.some((i) => i.recorrencia === 'fixa') && <Chave rotulo="Continuar repetindo as contas fixas" dica="As receitas e despesas fixas do arquivo passam a aparecer todo mês." ligado={repetirFixas} mudar={setRepetirFixas} />}
            {naFatura.length > 0 && <p className="flex gap-2 text-sm text-pretty text-fraco"><Icone nome="credit_card" className="size-5" /><span>{naFatura.length === 1 ? '1 compra do cartão ficou de fora' : `${naFatura.length} compras do cartão ficaram de fora`}, porque a fatura de {[...new Set(naFatura.map((i) => i.vence_em.slice(0, 7)))].map((m) => nomeDoMes(m).toLowerCase()).join(', ')} já está aqui como uma despesa só. Para ter compra por compra, exclua essa fatura em Lançamentos e importe de novo.</span></p>}
            {semTransferencias && <p className="flex gap-2 rounded-2xl bg-manso px-4 py-3 text-sm text-pretty"><Icone nome="warning" className="size-5 shrink-0" /><span>{nomes.length === 1 ? 'Este arquivo não traz' : 'Estes arquivos não trazem'} transferências entre contas. Se você passou dinheiro de uma conta para outra, o saldo de cada uma só vai bater depois de importar também as <b>Transferências</b> do mesmo período.</span></p>}
            {itens.some((i) => i.tipo === 'pagamento_fatura') && <p className="flex gap-2 text-sm text-pretty text-fraco"><Icone nome="credit_card" className="size-5" /><span>O arquivo não traz as compras do cartão. Por isso a fatura paga entra como uma despesa só.</span></p>}
          </div>
        </Cartao>
        <Cartao semMargem className="px-5 pt-1 pb-2">
          {duvidas.length > 0 ? <Abas valor={aba} mudar={setAba} itens={[{ id: 'duvidas', nome: `Conferir (${duvidas.length})` }, { id: 'todos', nome: `Todos (${itens.length})` }]} /> : <h2 className="pt-3 text-[17px] font-medium">Lançamentos</h2>}
          {aba === 'duvidas' && duvidas.length > 0 && <p className="pt-3 text-pretty text-fraco">O extrato não diz o que é entrada ou saída. Estes não estavam no arquivo de despesas, então parecem receitas. Confirme.</p>}
          {mostrar.length ? <ul className="pt-1">{mostrar.slice(0, 400).map((i) => <Linha key={i.chave} i={i} />)}</ul> : <Vazio titulo="Nada para mostrar" />}
          {mostrar.length > 400 && <p className="py-3 text-center text-fraco">Mostrando 400 de {mostrar.length}. Todos os marcados vão entrar.</p>}
        </Cartao>
        <div className="sticky bottom-0 z-10 flex justify-between gap-2 bg-linear-to-t from-fundo via-fundo to-transparent pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"><Botao variante="texto" onClick={() => setPasso('contas')}>Voltar</Botao><Botao disabled={!vao.length} onClick={importar}>Importar {vao.length === 1 ? '1 lançamento' : `${vao.length} lançamentos`}</Botao></div>
      </>}

      {passo === 'gravando' && <Cartao><div role="status" className="flex flex-col items-center gap-4 py-12 text-center"><Icone nome="sync" className="size-10 animate-spin text-azul [animation-direction:reverse]" /><strong className="text-lg font-semibold">Importando</strong><div className="h-2.5 w-64 max-w-full overflow-hidden rounded-full bg-linha"><i className="block h-full rounded-full bg-azul transition-[width]" style={{ width: `${Math.max(4, feito * 100)}%` }} /></div><p className="text-fraco">Deixe esta tela aberta até terminar.</p></div></Cartao>}
      {passo === 'pronto' && resultado && <Cartao><div className="flex flex-col items-center gap-3 py-10 text-center"><span className="grid size-16 place-items-center rounded-full bg-verde-leve text-verde"><Icone nome="done_all" className="size-8" /></span><h2 className="text-xl font-semibold">{resultado.criados} lançamentos importados</h2><p className="max-w-96 text-pretty text-fraco">{resultado.repetidos > 0 && `${resultado.repetidos} já estavam aqui e não foram repetidos. `}Confira o saldo das contas. Se algum estiver diferente do banco, use "Ajustar saldo".</p><div className="mt-3 flex flex-wrap justify-center gap-2"><Link to="/contas" className="flex min-h-11 items-center rounded-full bg-azul-botao px-5 font-semibold text-white hover:brightness-110">Ver contas</Link><Botao variante="texto" onClick={() => { const i = feitas.lista.find((x) => x.id === resultado.id); if (i) setDesfazer(i); }}>Desfazer importação</Botao></div></div></Cartao>}
      {desfazer && <Confirmar titulo="Desfazer esta importação?" acao="Desfazer importação" ocupado={ocupado} aoFechar={() => setDesfazer(null)} aoConfirmar={() => voltarAtras(desfazer)}>Todos os lançamentos que vieram dela são excluídos, inclusive os que você editou depois. As contas e categorias criadas continuam. Não dá para voltar.</Confirmar>}
    </Tela>
  );
}
