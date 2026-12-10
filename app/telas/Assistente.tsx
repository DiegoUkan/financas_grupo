import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { nomeDoDia } from '../../dominio/mes.ts';
import { Tela } from '../casca/Tela.tsx';
import { useOnline } from '../casca/Casca.tsx';
import { useSessao } from '../dados/contexto.tsx';
import { useConversa, type Item } from '../dados/conversa.ts';
import { Estrela, Icone, type NomeIcone } from '../ui/Icone.tsx';
import { Botao, cx, Erro, Menu, Valor } from '../ui/pecas.tsx';

const ATALHOS: { icone: NomeIcone; tom: string; texto: string; envia?: boolean }[] = [
  { icone: 'donut_small', tom: 'bg-ambar-leve text-ambar', texto: 'Quanto gastei este mês?', envia: true }, { icone: 'query_stats', tom: 'bg-verde-leve text-verde', texto: 'Crie um relatório por categoria', envia: true },
  { icone: 'remove', tom: 'bg-vermelho-leve text-vermelho', texto: 'Gastei ' }, { icone: 'credit_card', tom: 'bg-azul-leve text-azul-forte', texto: 'Qual é o total das minhas faturas?', envia: true },
];
const EXEMPLOS = ['Quais despesas ainda vencem este mês?', 'Marque como pagas as despesas que venceram', 'Passei 500 reais do Nubank para a Carteira'];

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
const diaDe = (q: number) => { const d = new Date(q); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function Acao({ item, conversa }: { item: Extract<Item, { de: 'acao' }>; conversa: ReturnType<typeof useConversa> }) {
  const { plano, estado, id } = item, [tudo, mostrarTudo] = useState(false), [ocupado, setOcupado] = useState(false), aberta = estado === 'aguardando' && plano.modo === 'confirmar', viva = aberta && conversa.esperando(id), linhas = tudo ? plano.linhas : plano.linhas.slice(0, 4), n = plano.linhas.length;
  const titulo = aberta ? `${plano.verbo} ${n === 1 ? 'este lançamento' : `estes ${n} lançamentos`}?` : estado === 'desfeito' ? 'Desfeito' : estado === 'recusado' ? 'Não foi feito' : estado === 'vencido' ? 'Pedido encerrado' : estado === 'aguardando' ? 'Salvando' : plano.aviso;
  return (
    <section aria-label={titulo} className={cx('max-w-[92%] self-start overflow-hidden rounded-3xl border bg-papel shadow-cartao md:min-w-100', aberta ? 'border-azul' : 'border-linha/70', estado !== 'feito' && !aberta && estado !== 'aguardando' && 'opacity-70')}>
      <header className="flex items-center gap-2 px-4 pt-3"><Icone nome={estado === 'feito' ? 'check_circle' : aberta ? 'info' : estado === 'aguardando' ? 'sync' : 'undo'} className={cx('size-5.5', estado === 'feito' ? 'text-verde' : 'text-azul-forte', estado === 'aguardando' && !aberta && 'animate-spin')} /><h3 className="font-semibold">{titulo}</h3></header>
      <ul className="px-4 py-1">{linhas.map((l, i) => <li key={i} className="flex items-center gap-3 border-b border-linha/70 py-2.5 last:border-0"><div className="min-w-0 flex-1"><span className={cx('block truncate', (estado === 'desfeito' || (estado === 'feito' && plano.verbo === 'Excluir')) && 'line-through')}>{l.titulo}</span><span className="block text-[13.5px] text-fraco">{l.detalhe}</span>{l.antes && <span className="block text-[13px] text-fraco">Antes: {l.antes}</span>}</div><Valor v={l.valor} tinta="auto" className="font-medium" /></li>)}</ul>
      {n > 4 && <button type="button" onClick={() => mostrarTudo(!tudo)} className="min-h-10 w-full font-semibold text-azul-forte hover:bg-manso">{tudo ? 'Mostrar menos' : `Ver mais ${n - 4}`}</button>}
      {aberta && <div className="flex justify-end gap-2 border-t border-linha px-3 py-2.5">{viva ? <><Botao variante="texto" onClick={() => conversa.responder(id, false)}>Cancelar</Botao><Botao variante={plano.verbo === 'Excluir' ? 'perigo' : 'primario'} onClick={() => conversa.responder(id, true)}>{plano.verbo}</Botao></> : <p className="px-1 py-1 text-sm text-fraco">Este pedido ficou para trás quando o app foi fechado. Peça de novo.</p>}</div>}
      {estado === 'feito' && conversa.podeDesfazer(id) && <div className="flex justify-end px-3 pb-2"><Botao variante="texto" icone="undo" ocupado={ocupado} className="px-3 text-sm" onClick={() => { setOcupado(true); conversa.desfazer(id).catch((e: Error) => toast.error(e.message)).finally(() => setOcupado(false)); }}>Desfazer</Botao></div>}
    </section>
  );
}

export function Assistente() {
  const { pessoa } = useSessao(), ir = useNavigate(), conversa = useConversa(), { itens, pensando, config } = conversa, online = useOnline(), [p, setP] = useSearchParams(), [texto, setTexto] = useState(() => (p.get('pedir') === 'relatorio' ? 'Crie um relatório de ' : p.get('pedir') ?? '')), campo = useRef<HTMLTextAreaElement>(null), fim = useRef<HTMLDivElement>(null);
  const pronta = !!config.data?.modelo, vazia = !itens.length;
  useEffect(() => { if (p.get('pedir')) { setP({}, { replace: true }); campo.current?.focus(); } }, [p, setP]);
  useEffect(() => { if (itens.length) fim.current?.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }, [itens.length, pensando]);
  useEffect(() => { const c = campo.current; if (c) { c.style.height = '0'; c.style.height = `${Math.min(c.scrollHeight, 160)}px`; } }, [texto]);
  const mandar = (t = texto) => { if (!t.trim() || pensando || !pronta || !online) return; setTexto(''); void conversa.enviar(t); };
  const escrever = (t: string) => { setTexto(t); requestAnimationFrame(() => { campo.current?.focus(); campo.current?.setSelectionRange(t.length, t.length); }); };
  const usar = (a: (typeof ATALHOS)[number]) => (a.envia ? mandar(a.texto) : escrever(a.texto));
  const aviso = !online ? 'Sem internet. O assistente volta quando a conexão voltar.' : config.error ? (config.error as Error).message : config.data && !pronta ? (config.data.podeMudar ? 'Falta ligar o assistente a uma IA.' : 'Quem criou o espaço ainda não ligou o assistente a uma IA.') : null;
  return (
    <Tela titulo="Assistente" semMes semNovo larga={false} acoes={[!vazia && { nome: 'Nova conversa', icone: 'add', acao: conversa.limpar }, { nome: 'Configurar a IA', icone: 'settings', acao: () => { void ir('/ajustes#ia'); } }]}>
      <div className="flex min-h-[calc(100dvh-13rem)] flex-col gap-4 pb-2 md:min-h-[calc(100dvh-11rem)]">
        {vazia && (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
            <div className="flex flex-col items-center gap-2 text-center"><Estrela className="size-13" /><h2 className="text-2xl font-semibold">Olá, {pessoa.nome.split(' ')[0]}!</h2><p className="max-w-92 text-pretty text-fraco"><Icone nome="lightbulb" className="mr-1.5 inline size-5 align-[-4px] text-azul" />Conte um gasto ou faça uma pergunta. Quanto mais detalhes de período, conta e categoria, melhor.</p></div>
            <ul className="grid w-full grid-cols-2 gap-2.5 md:gap-3">{ATALHOS.map((a) => <li key={a.texto}><button type="button" disabled={a.envia && (!pronta || !online)} onClick={() => usar(a)} className="flex h-full min-h-18 w-full items-center gap-2.5 rounded-[22px] border border-linha/70 bg-papel px-3 text-left leading-tight shadow-cartao transition-colors hover:border-azul disabled:opacity-60"><span className={cx('grid size-9 shrink-0 place-items-center rounded-full', a.tom)}><Icone nome={a.icone} /></span><span className="flex-1 text-pretty">{a.envia ? a.texto : 'Nova despesa'}</span><Icone nome="chevron_right" className="size-5 text-fraco max-sm:hidden" /></button></li>)}</ul>
            <ul className="flex flex-col items-center gap-2 max-md:hidden">{EXEMPLOS.map((e) => <li key={e}><button type="button" onClick={() => escrever(e)} className="min-h-9 rounded-full px-4 text-fraco hover:bg-papel hover:text-texto">{e}</button></li>)}</ul>
          </div>
        )}
        {!vazia && <ol className="flex flex-1 flex-col justify-end gap-3" aria-live="polite">
          {itens.map((i, n) => {
            const dia = diaDe(i.quando), novoDia = n === 0 || diaDe(itens[n - 1]!.quando) !== dia;
            return (
              <li key={i.id} className="flex flex-col gap-3">
                {novoDia && <p className="pt-2 text-center text-[13px] text-fraco">{nomeDoDia(dia)}</p>}
                {i.de === 'acao' ? <Acao item={i} conversa={conversa} /> : i.de === 'link' ? <Link to={i.para} className="flex min-h-12 items-center gap-2.5 self-start rounded-full bg-azul-botao px-5 font-semibold text-white hover:brightness-110"><Icone nome="query_stats" />{i.nome}</Link> : i.de === 'erro' ? <div className="max-w-[92%] self-start"><Erro erro={new Error(i.texto)} /></div> : (
                  <div className={cx('max-w-[85%] rounded-3xl px-4 py-2.5', i.de === 'eu' ? 'self-end rounded-br-lg bg-azul-leve' : 'self-start rounded-bl-lg border border-linha/70 bg-papel')}><Formatado texto={i.texto} /><time className="mt-0.5 block text-right text-[12px] text-fraco">{hora(i.quando)}</time></div>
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
          <form onSubmit={(e) => { e.preventDefault(); mandar(); }} className="flex items-end gap-1 rounded-[28px] border border-linha bg-papel p-1.5 shadow-lg focus-within:border-azul">
            <Menu lado="start" itens={[...ATALHOS.map((a) => ({ nome: a.envia ? a.texto : 'Nova despesa', icone: a.icone, acao: () => usar(a) })), ...(vazia ? [] : ['linha' as const, { nome: 'Nova conversa', icone: 'add' as const, acao: conversa.limpar }])]}><button type="button" aria-label="Sugestões" className="toque grid size-11 shrink-0 place-items-center rounded-full text-azul-forte"><Icone nome="add" className="size-6" /></button></Menu>
            <textarea ref={campo} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Mensagem para o assistente" placeholder="Como posso ajudar você hoje?" enterKeyHint="send" maxLength={4000} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); mandar(); } }} className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base outline-none" />
            <button type="submit" aria-label="Enviar" disabled={!texto.trim() || pensando || !pronta || !online} className="grid size-11 shrink-0 place-items-center rounded-full bg-azul-botao text-white transition-opacity disabled:opacity-35"><Icone nome="arrow_upward" className="size-6" /></button>
          </form>
        </div>
      </div>
    </Tela>
  );
}
