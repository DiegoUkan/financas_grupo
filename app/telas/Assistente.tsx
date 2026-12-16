import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { nomeDoDia } from '../../dominio/mes.ts';
import { Tela } from '../casca/Tela.tsx';
import { useOnline } from '../casca/Casca.tsx';
import { pedirLicenca, useConversaNaTela } from '../dados/avisos-ia.tsx';
import { useSessao } from '../dados/contexto.tsx';
import { useConversa, type Sessao } from '../dados/conversa.ts';
import { useVoz } from '../dados/voz.ts';
import { Estrela, Icone, type NomeIcone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, BotaoIcone, cx, Erro, Menu, Vazio } from '../ui/pecas.tsx';
import { Acao, DaIa, Formatado, hora, Ondas, Pensando, type Conversa } from './PecasConversa.tsx';

const ATALHOS: { icone: NomeIcone; tom: string; texto: string; envia?: boolean }[] = [
  { icone: 'donut_small', tom: 'bg-ambar-leve text-ambar', texto: 'Quanto gastei este mês?', envia: true }, { icone: 'query_stats', tom: 'bg-verde-leve text-verde', texto: 'Crie um relatório por categoria', envia: true },
  { icone: 'remove', tom: 'bg-vermelho-leve text-vermelho', texto: 'Gastei ' }, { icone: 'credit_card', tom: 'bg-azul-leve text-azul-forte', texto: 'Qual é o total das minhas faturas?', envia: true },
];
const EXEMPLOS = ['Quais despesas ainda vencem este mês?', 'Crie a categoria Pets com a subcategoria Ração', 'Passei 500 reais do Nubank para a Carteira'];

const diaDe = (q: number) => { const d = new Date(q); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** O primeiro pedido da pessoa dá nome à conversa. A de um lançamento leva o nome dele na frente. */
const tituloDe = (x: Sessao) => { const p = x.itens.find((i) => i.de === 'eu'), t = p && 'texto' in p ? p.texto : 'Conversa'; return x.alvo ? `${x.alvo.descricao}: ${t}` : t; };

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

export function Assistente() {
  const { pessoa } = useSessao(), ir = useNavigate(), conversa = useConversa(), { itens, pensando, config, antigas, renovar, carregando } = conversa, online = useOnline(), [p, setP] = useSearchParams(), [texto, setTexto] = useState(() => (p.get('pedir') === 'relatorio' ? 'Crie um relatório de ' : p.get('pedir') ?? '')), campo = useRef<HTMLTextAreaElement>(null), fim = useRef<HTMLDivElement>(null), [historico, setHistorico] = useState(false);
  const pronta = !!config.data?.modelo, vazia = !itens.length, livre = !pensando && pronta && online;
  // O primeiro pedido também pede licença para avisar a resposta quando a pessoa sair da conversa.
  const mandar = (t = texto) => { if (!t.trim() || !livre) return; setTexto(''); void pedirLicenca(); void conversa.enviar(t); };
  const voz = useVoz((t) => mandar(t));
  useConversaNaTela(carregando ? undefined : conversa.id);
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
          {pensando && <Pensando />}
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
