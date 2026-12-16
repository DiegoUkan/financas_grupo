import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { nomeDoDia } from '../../dominio/mes.ts';
import { ehOutro, juntar, separarOpcoes } from '../../dominio/opcoes.ts';
import { Tela } from '../casca/Tela.tsx';
import { useOnline } from '../casca/Casca.tsx';
import { useSessao } from '../dados/contexto.tsx';
import { useConversa, type Item, type Sessao } from '../dados/conversa.ts';
import { useVoz } from '../dados/voz.ts';
import { Estrela, Icone, type NomeIcone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, BotaoIcone, cx, Erro, Menu, Valor, Vazio } from '../ui/pecas.tsx';

const ATALHOS: { icone: NomeIcone; tom: string; texto: string; envia?: boolean }[] = [
  { icone: 'donut_small', tom: 'bg-ambar-leve text-ambar', texto: 'Quanto gastei este mês?', envia: true }, { icone: 'query_stats', tom: 'bg-verde-leve text-verde', texto: 'Crie um relatório por categoria', envia: true },
  { icone: 'remove', tom: 'bg-vermelho-leve text-vermelho', texto: 'Gastei ' }, { icone: 'credit_card', tom: 'bg-azul-leve text-azul-forte', texto: 'Qual é o total das minhas faturas?', envia: true },
];
const EXEMPLOS = ['Quais despesas ainda vencem este mês?', 'Crie a categoria Pets com a subcategoria Ração', 'Passei 500 reais do Nubank para a Carteira'];

/** Só negrito, listas e quebras de linha. O texto da IA nunca vira HTML. */
function Formatado({ texto }: { texto: string }) {
  const linha = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <b key={i} className="font-semibold">{p.slice(2, -2)}</b> : p));
  const blocos: ReactNode[] = [];
  let lista: ReactNode[] = [];
  const fechar = () => { if (lista.length) blocos.push(<ul key={blocos.length} className="flex flex-col gap-1">{lista}</ul>); lista = []; };
  for (const [i, l] of texto.split('\n').entries()) {
    const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l);
    if (item) { lista.push(<li key={i} className="flex gap-2"><i aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-azul" /><span>{linha(item[1]!)}</span></li>); continue; }
    fechar();
    if (l.trim()) blocos.push(<p key={blocos.length}>{linha(l.replace(/^#+\s*/, ''))}</p>);
  }
  fechar();
  return <div className="flex flex-col gap-2 text-pretty">{blocos}</div>;
}
const hora = (q: number) => new Date(q).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/**
 * Mensagem da IA. Na última, cada pergunta mostra os botões dela logo abaixo: com uma pergunta, tocar já manda;
 * com várias, escolhe uma de cada e, ao completar, manda tudo junto ("R$ 1,70 e Nubank").
 */
function DaIa({ texto, quando, ativa, livre, mandar, escrever }: { texto: string; quando: number; ativa: boolean; livre: boolean; mandar: (t: string) => void; escrever: (t: string) => void }) {
  const partes = separarOpcoes(texto), grupos = partes.filter((p) => p.opcoes.length).length, [escolhas, setEscolhas] = useState<Record<number, string>>({});
  const indice = partes.map((_, n) => partes.slice(0, n + 1).filter((p) => p.opcoes.length).length - 1);
  const emOrdem = (e: Record<number, string>) => Object.keys(e).map(Number).sort((x, y) => x - y).map((k) => e[k]!);
  const tocar = (k: number, o: string) => {
    if (ehOutro(o)) { const outras = emOrdem(Object.fromEntries(Object.entries(escolhas).filter(([x]) => Number(x) !== k))); escrever(outras.length ? `${juntar(outras)}, ` : ''); return; }
    if (grupos === 1) { mandar(o); return; }
    const novas = { ...escolhas, [k]: o };
    setEscolhas(novas);
    if (Object.keys(novas).length === grupos) mandar(juntar(emOrdem(novas)));
  };
  return (
    <div className="flex max-w-[85%] flex-col gap-2 self-start rounded-3xl rounded-bl-lg border border-linha/70 bg-papel px-4 py-2.5">
      {partes.map((p, n) => (
        <Fragment key={n}>
          {p.texto && <Formatado texto={p.texto} />}
          {ativa && p.opcoes.length > 0 && (
            <div role="group" aria-label={p.texto.replace(/\*\*/g, '').split('\n').at(-1) || 'Respostas sugeridas'} className="flex flex-wrap gap-2 pb-0.5">
              {p.opcoes.map((o) => { const sua = escolhas[indice[n]!] === o; return <button key={o} type="button" aria-pressed={grupos > 1 ? sua : undefined} disabled={!livre && !ehOutro(o)} onClick={() => tocar(indice[n]!, o)} className={cx('min-h-10 rounded-full border px-4 font-medium transition-colors disabled:opacity-55', sua ? 'border-azul-botao bg-azul-botao text-white' : 'border-azul/60 bg-papel text-azul-forte hover:bg-azul-leve')}>{o}</button>; })}
            </div>
          )}
        </Fragment>
      ))}
      <time className="-mt-1.5 block text-right text-[12px] text-fraco">{hora(quando)}</time>
    </div>
  );
}
const diaDe = (q: number) => { const d = new Date(q); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** O primeiro pedido da pessoa dá nome à conversa. */
const tituloDe = (x: Sessao) => { for (const i of x.itens) if (i.de === 'eu') return i.texto; return 'Conversa'; };

type Conversa = ReturnType<typeof useConversa>;
function Acao({ item, conversa }: { item: Extract<Item, { de: 'acao' }>; conversa: Conversa }) {
  const { plano, estado, id } = item, [tudo, mostrarTudo] = useState(false), [ocupado, setOcupado] = useState(false), aberta = estado === 'aguardando' && plano.modo === 'confirmar', viva = aberta && conversa.esperando(id), linhas = tudo ? plano.linhas : plano.linhas.slice(0, 4), n = plano.linhas.length;
  const titulo = aberta ? (plano.pergunta ?? `${plano.verbo} ${n === 1 ? 'este lançamento' : `estes ${n} lançamentos`}?`) : estado === 'desfeito' ? 'Desfeito' : estado === 'recusado' ? 'Não foi feito' : estado === 'vencido' ? 'Pedido encerrado' : estado === 'aguardando' ? 'Salvando' : plano.aviso;
  return (
    <section aria-label={titulo} className={cx('max-w-[92%] self-start overflow-hidden rounded-3xl border bg-papel shadow-cartao md:min-w-100', aberta ? 'border-azul' : 'border-linha/70', estado !== 'feito' && !aberta && estado !== 'aguardando' && 'opacity-70')}>
      <header className="flex items-center gap-2 px-4 pt-3"><Icone nome={estado === 'feito' ? 'check_circle' : aberta ? 'info' : estado === 'aguardando' ? 'sync' : 'undo'} className={cx('size-5.5 shrink-0', estado === 'feito' ? 'text-verde' : 'text-azul-forte', estado === 'aguardando' && !aberta && 'animate-spin')} /><h3 className="font-semibold">{titulo}</h3></header>
      <ul className="px-4 py-1">{linhas.map((l, i) => <li key={i} className="flex items-center gap-3 border-b border-linha/70 py-2.5 last:border-0"><div className="min-w-0 flex-1"><span className={cx('block truncate', (estado === 'desfeito' || (estado === 'feito' && plano.verbo === 'Excluir')) && 'line-through')}>{l.titulo}</span><span className="block text-[13.5px] text-fraco">{l.detalhe}</span>{l.antes && <span className="block text-[13px] text-fraco">Antes: {l.antes}</span>}</div>{l.valor !== undefined && <Valor v={l.valor} tinta="auto" className="font-medium" />}</li>)}</ul>
      {n > 4 && <button type="button" onClick={() => mostrarTudo(!tudo)} className="min-h-10 w-full font-semibold text-azul-forte hover:bg-manso">{tudo ? 'Mostrar menos' : `Ver mais ${n - 4}`}</button>}
      {aberta && <div className="flex justify-end gap-2 border-t border-linha px-3 py-2.5">{viva ? <><Botao variante="texto" onClick={() => conversa.responder(id, false)}>Cancelar</Botao><Botao variante={['Excluir', 'Arquivar', 'Juntar'].includes(plano.verbo) ? 'perigo' : 'primario'} onClick={() => conversa.responder(id, true)}>{plano.verbo}</Botao></> : <p className="px-1 py-1 text-sm text-fraco">Este pedido ficou para trás quando o app foi fechado. Peça de novo.</p>}</div>}
      {estado === 'feito' && conversa.podeDesfazer(id) && <div className="flex justify-end px-3 pb-2"><Botao variante="texto" icone="undo" ocupado={ocupado} className="px-3 text-sm" onClick={() => { setOcupado(true); conversa.desfazer(id).catch((e: Error) => toast.error(e.message)).finally(() => setOcupado(false)); }}>Desfazer</Botao></div>}
    </section>
  );
}

/** As conversas que ficaram para trás. Tocar numa volta a ela; a aberta vai para a lista. */
function Historico({ conversa, aoFechar }: { conversa: Conversa; aoFechar: () => void }) {
  const [certeza, setCerteza] = useState(false), { antigas } = conversa;
  const apagar = (x: Sessao) => { conversa.apagar(x.id); toast('Conversa apagada', { action: { label: 'Desfazer', onClick: () => conversa.devolver([x]) } }); };
  const apagarTudo = () => { if (!certeza) { setCerteza(true); return; } const todas = antigas; conversa.apagarHistorico(); setCerteza(false); toast(`${todas.length === 1 ? '1 conversa apagada' : `${todas.length} conversas apagadas`}`, { action: { label: 'Desfazer', onClick: () => conversa.devolver(todas) } }); };
  return (
    <Janela titulo="Conversas anteriores" aoFechar={aoFechar} rodape={<>{antigas.length > 0 && <Botao variante={certeza ? 'perigo' : 'texto'} icone="delete" onClick={apagarTudo} className="mr-auto">{certeza ? 'Apagar todas mesmo' : 'Apagar todas'}</Botao>}<Botao variante="texto" onClick={aoFechar}>Fechar</Botao></>}>
      {!antigas.length ? <Vazio icone="history" titulo="Nenhuma conversa anterior">Depois de 30 minutos sem falar, a conversa vem para cá e o assistente começa outra.</Vazio> : (
        <ul className="-mx-2">{antigas.map((x) => {
          const n = x.itens.filter((i) => i.de === 'eu').length;
          return (
            <li key={x.id} className="flex items-center gap-1 border-b border-linha/70 last:border-0">
              <button type="button" disabled={conversa.pensando} onClick={() => { conversa.retomar(x.id); aoFechar(); }} className="flex min-h-15 min-w-0 flex-1 flex-col justify-center rounded-2xl px-2 py-2 text-left hover:bg-manso disabled:opacity-60">
                <span className="block truncate">{tituloDe(x)}</span>
                <span className="block text-[13.5px] text-fraco">{nomeDoDia(diaDe(x.inicio))} às {hora(x.inicio)}, {n === 1 ? '1 pedido' : `${n} pedidos`}</span>
              </button>
              <BotaoIcone nome="delete" rotulo={`Apagar a conversa ${tituloDe(x)}`} className="text-fraco" onClick={() => apagar(x)} />
            </li>
          );
        })}</ul>
      )}
    </Janela>
  );
}

const ONDAS = [0.5, 0.8, 1, 0.7, 0.45];
/** Ondas enquanto ouve. Com `nivel` (Android), seguem o volume da voz; sem ele (navegador), se mexem sozinhas. */
const Ondas = ({ nivel }: { nivel: number | null }) => (
  <span aria-hidden="true" className="flex h-7 shrink-0 items-center gap-[3px] pl-1">
    {ONDAS.map((f, i) => <i key={i} className={cx('w-[3px] rounded-full bg-azul', nivel === null ? 'h-6 animate-onda motion-reduce:animate-none' : 'transition-[height] duration-100')} style={nivel === null ? { animationDelay: `${i * 110}ms`, height: `${f * 24}px` } : { height: `${5 + nivel * f * 21}px` }} />)}
  </span>
);

export function Assistente() {
  const { pessoa } = useSessao(), ir = useNavigate(), conversa = useConversa(), { itens, pensando, config, antigas, renovar, carregando } = conversa, online = useOnline(), [p, setP] = useSearchParams(), [texto, setTexto] = useState(() => (p.get('pedir') === 'relatorio' ? 'Crie um relatório de ' : p.get('pedir') ?? '')), campo = useRef<HTMLTextAreaElement>(null), fim = useRef<HTMLDivElement>(null), [historico, setHistorico] = useState(false);
  const pronta = !!config.data?.modelo, vazia = !itens.length, livre = !pensando && pronta && online;
  const mandar = (t = texto) => { if (!t.trim() || !livre) return; setTexto(''); void conversa.enviar(t); };
  const voz = useVoz((t) => mandar(t));
  useEffect(() => { if (p.get('pedir')) { setP({}, { replace: true }); campo.current?.focus(); } }, [p, setP]);
  useEffect(() => { if (itens.length) fim.current?.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }, [itens.length, pensando]);
  useEffect(() => { const c = campo.current; if (c) { c.style.height = '0'; c.style.height = `${Math.min(c.scrollHeight, 160)}px`; } }, [texto, voz.ouvindo]);
  useEffect(() => { if (voz.erro) toast.error(voz.erro); }, [voz.erro]);
  // Ao abrir, ao voltar para o app e a cada minuto: a conversa parada há 30 minutos vai para o histórico.
  useEffect(() => {
    if (carregando) return;
    renovar();
    const ver = () => { if (document.visibilityState === 'visible') renovar(); }, t = setInterval(renovar, 60_000);
    document.addEventListener('visibilitychange', ver);
    return () => { document.removeEventListener('visibilitychange', ver); clearInterval(t); };
  }, [carregando, renovar]);
  const escrever = (t: string) => { setTexto(t); requestAnimationFrame(() => { campo.current?.focus(); campo.current?.setSelectionRange(t.length, t.length); }); };
  const usar = (a: (typeof ATALHOS)[number]) => (a.envia ? mandar(a.texto) : escrever(a.texto));
  const aviso = !online ? 'Sem internet. O assistente volta quando a conexão voltar.' : config.error ? (config.error as Error).message : config.data && !pronta ? (config.data.podeMudar ? 'Falta ligar o assistente a uma IA.' : 'Quem criou o espaço ainda não ligou o assistente a uma IA.') : null;
  const microfone = voz.disponivel && !texto.trim();
  return (
    <Tela titulo="Assistente" semMes semNovo larga={false} acoes={[!vazia && !pensando && { nome: 'Nova conversa', icone: 'add', acao: conversa.novaConversa }, { nome: antigas.length ? `Conversas anteriores (${antigas.length})` : 'Conversas anteriores', icone: 'history', acao: () => setHistorico(true) }, { nome: 'Configurar a IA', icone: 'settings', acao: () => { void ir('/ajustes#ia'); } }]}>
      {historico && <Historico conversa={conversa} aoFechar={() => setHistorico(false)} />}
      <div className="flex min-h-[calc(100dvh-13rem)] flex-col gap-4 pb-2 md:min-h-[calc(100dvh-11rem)]">
        {vazia && (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
            <div className="flex flex-col items-center gap-2 text-center"><Estrela className="size-13" /><h2 className="text-2xl font-semibold">Olá, {pessoa.nome.split(' ')[0]}!</h2><p className="max-w-92 text-pretty text-fraco"><Icone nome="lightbulb" className="mr-1.5 inline size-5 align-[-4px] text-azul" />Conte um gasto, faça uma pergunta ou peça uma mudança. {voz.disponivel ? 'Também dá para falar: toque no microfone.' : 'Quanto mais detalhes de período, conta e categoria, melhor.'}</p></div>
            <ul className="grid w-full grid-cols-2 gap-2.5 md:gap-3">{ATALHOS.map((a) => <li key={a.texto}><button type="button" disabled={a.envia && !livre} onClick={() => usar(a)} className="flex h-full min-h-18 w-full items-center gap-2.5 rounded-[22px] border border-linha/70 bg-papel px-3 text-left leading-tight shadow-cartao transition-colors hover:border-azul disabled:opacity-60"><span className={cx('grid size-9 shrink-0 place-items-center rounded-full', a.tom)}><Icone nome={a.icone} /></span><span className="flex-1 text-pretty">{a.envia ? a.texto : 'Nova despesa'}</span><Icone nome="chevron_right" className="size-5 text-fraco max-sm:hidden" /></button></li>)}</ul>
            <ul className="flex flex-col items-center gap-2 max-md:hidden">{EXEMPLOS.map((e) => <li key={e}><button type="button" onClick={() => escrever(e)} className="min-h-9 rounded-full px-4 text-fraco hover:bg-papel hover:text-texto">{e}</button></li>)}</ul>
            {antigas.length > 0 && <Botao variante="texto" icone="history" onClick={() => setHistorico(true)}>Conversas anteriores</Botao>}
          </div>
        )}
        {!vazia && <ol className="flex flex-1 flex-col justify-end gap-3" aria-live="polite">
          {itens.map((i, n) => {
            const dia = diaDe(i.quando), novoDia = n === 0 || diaDe(itens[n - 1]!.quando) !== dia, ultimo = n === itens.length - 1;
            return (
              <li key={i.id} className="flex flex-col gap-3">
                {novoDia && <p className="pt-2 text-center text-[13px] text-fraco">{nomeDoDia(dia)}</p>}
                {i.de === 'acao' ? <Acao item={i} conversa={conversa} /> : i.de === 'link' ? <Link to={i.para} className="flex min-h-12 items-center gap-2.5 self-start rounded-full bg-azul-botao px-5 font-semibold text-white hover:brightness-110"><Icone nome="query_stats" />{i.nome}</Link> : i.de === 'erro' ? <div className="max-w-[92%] self-start"><Erro erro={new Error(i.texto)} /></div> : i.de === 'ia' ? <DaIa texto={i.texto} quando={i.quando} ativa={ultimo && !pensando} livre={livre} mandar={(t) => mandar(t)} escrever={escrever} /> : (
                  <div className="max-w-[85%] self-end rounded-3xl rounded-br-lg bg-azul-leve px-4 py-2.5"><Formatado texto={i.texto} /><time className="mt-0.5 block text-right text-[12px] text-fraco">{hora(i.quando)}</time></div>
                )}
              </li>
            );
          })}
          {pensando && <li role="status" aria-label="O assistente está pensando" className="flex items-center gap-1.5 self-start rounded-3xl rounded-bl-lg border border-linha/70 bg-papel px-4 py-3.5">{[0, 1, 2].map((n) => <i key={n} className="size-2 animate-bounce rounded-full bg-azul" style={{ animationDelay: `${n * 130}ms` }} />)}</li>}
        </ol>}
        <div ref={fim} className="h-px scroll-mb-28" />
      </div>
      <div className="sticky bottom-0 z-10 -mx-3 bg-linear-to-t from-fundo via-fundo/95 to-transparent px-3 pt-4 pb-[calc(.75rem+env(safe-area-inset-bottom))] max-md:fixed max-md:inset-x-0 max-md:mx-0 md:-bottom-5 md:pb-5">
        <div className="mx-auto max-w-3xl">
          {aviso && <p className="mb-2 flex items-center justify-center gap-3 text-center text-sm text-fraco">{aviso}{config.data?.podeMudar && !pronta && online && <Link to="/ajustes#ia" className="rounded-full bg-azul-leve px-3 py-1.5 font-semibold text-azul-forte">Configurar</Link>}</p>}
          <form onSubmit={(e) => { e.preventDefault(); mandar(); }} className={cx('flex items-end gap-1 rounded-[28px] border bg-papel p-1.5 shadow-lg focus-within:border-azul', voz.ouvindo ? 'border-azul' : 'border-linha')}>
            {voz.ouvindo ? <>
              <button type="button" aria-label="Cancelar" onClick={voz.cancelar} className="toque grid size-11 shrink-0 place-items-center rounded-full text-fraco"><Icone nome="close" className="size-6" /></button>
              <div role="status" className="flex min-h-11 flex-1 items-center gap-3 py-1.5"><Ondas nivel={voz.nivel} /><p className={cx('flex-1 text-base text-pretty', !voz.parcial && 'text-fraco')}>{voz.parcial || 'Ouvindo… fale o que precisa'}</p></div>
              <button type="button" aria-label="Parar e enviar" onClick={voz.parar} className="grid size-11 shrink-0 place-items-center rounded-full bg-azul-botao text-white"><Icone nome="arrow_upward" className="size-6" /></button>
            </> : <>
            <Menu lado="start" itens={[...ATALHOS.map((a) => ({ nome: a.envia ? a.texto : 'Nova despesa', icone: a.icone, acao: () => usar(a) })), 'linha' as const, ...(vazia || pensando ? [] : [{ nome: 'Nova conversa', icone: 'add' as const, acao: conversa.novaConversa }]), { nome: 'Conversas anteriores', icone: 'history' as const, acao: () => setHistorico(true) }]}><button type="button" aria-label="Sugestões" className="toque grid size-11 shrink-0 place-items-center rounded-full text-azul-forte"><Icone nome="add" className="size-6" /></button></Menu>
            <textarea ref={campo} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Mensagem para o assistente" placeholder="Como posso ajudar você hoje?" enterKeyHint="send" maxLength={4000} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); mandar(); } }} className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base outline-none" />
            {microfone
              ? <button type="button" aria-label="Falar" disabled={!livre} onClick={voz.comecar} className="grid size-11 shrink-0 place-items-center rounded-full bg-azul-botao text-white transition-opacity disabled:opacity-35"><Icone nome="mic" className="size-6" /></button>
              : <button type="submit" aria-label="Enviar" disabled={!texto.trim() || !livre} className="grid size-11 shrink-0 place-items-center rounded-full bg-azul-botao text-white transition-opacity disabled:opacity-35"><Icone nome="arrow_upward" className="size-6" /></button>}
            </>}
          </form>
        </div>
      </div>
    </Tela>
  );
}
