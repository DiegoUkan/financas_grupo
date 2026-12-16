// Peças da conversa com o assistente, usadas na tela dele e na edição de um lançamento.
import { Fragment, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ehOutro, juntar, separarOpcoes } from '../../dominio/opcoes.ts';
import type { Item, useConversa } from '../dados/conversa.ts';
import { Icone } from '../ui/Icone.tsx';
import { Botao, cx, Valor } from '../ui/pecas.tsx';

/** Só negrito, listas e quebras de linha. O texto da IA nunca vira HTML. */
export function Formatado({ texto }: { texto: string }) {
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
export const hora = (q: number) => new Date(q).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/**
 * Mensagem da IA. Na última, cada pergunta mostra os botões dela logo abaixo: com uma pergunta, tocar já manda;
 * com várias, escolhe uma de cada e, ao completar, manda tudo junto ("R$ 1,70 e Nubank").
 */
export function DaIa({ texto, quando, ativa, livre, mandar, escrever }: { texto: string; quando: number; ativa: boolean; livre: boolean; mandar: (t: string) => void; escrever: (t: string) => void }) {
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
export type Conversa = ReturnType<typeof useConversa>;
export function Acao({ item, conversa }: { item: Extract<Item, { de: 'acao' }>; conversa: Conversa }) {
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

const ONDAS = [0.5, 0.8, 1, 0.7, 0.45];
/** Ondas enquanto ouve. Com `nivel` (Android), seguem o volume da voz; sem ele (navegador), se mexem sozinhas. */
export const Ondas = ({ nivel }: { nivel: number | null }) => (
  <span aria-hidden="true" className="flex h-7 shrink-0 items-center gap-[3px] pl-1">
    {ONDAS.map((f, i) => <i key={i} className={cx('w-[3px] rounded-full bg-azul', nivel === null ? 'h-6 animate-onda motion-reduce:animate-none' : 'transition-[height] duration-100')} style={nivel === null ? { animationDelay: `${i * 110}ms`, height: `${f * 24}px` } : { height: `${5 + nivel * f * 21}px` }} />)}
  </span>
);

/** Os três pontos de quem está pensando. */
export const Pensando = ({ className }: { className?: string }) => <li role="status" aria-label="O assistente está pensando" className={cx('flex items-center gap-1.5 self-start rounded-3xl rounded-bl-lg border border-linha/70 bg-papel px-4 py-3.5', className)}>{[0, 1, 2].map((n) => <i key={n} className="size-2 animate-bounce rounded-full bg-azul" style={{ animationDelay: `${n * 130}ms` }} />)}</li>;
