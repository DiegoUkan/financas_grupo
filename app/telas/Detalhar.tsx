// Na edição de um lançamento: a pessoa conta mais detalhes ao assistente, falando ou escrevendo, e ele muda o
// lançamento na hora, com Desfazer. É uma conversa como a do assistente, só que sobre este lançamento: ela fica nas
// conversas anteriores, e a resposta (ou a pergunta) chega como aviso se a pessoa sair da tela.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Lancamento } from '../../dominio/tipos.ts';
import { useOnline } from '../casca/Casca.tsx';
import { pedirLicenca, useConversaNaTela } from '../dados/avisos-ia.tsx';
import { ouvirAlvo, useConversa } from '../dados/conversa.ts';
import { useVoz } from '../dados/voz.ts';
import { Estrela, Icone } from '../ui/Icone.tsx';
import { cx, Erro } from '../ui/pecas.tsx';
import { Acao, DaIa, Ondas, Pensando } from './PecasConversa.tsx';

/** `ditar`: veio do aviso com "Ditar detalhes" e já começa ouvindo. `aoMudar`: a IA mudou o lançamento (null: excluiu). */
export function Detalhar({ lancamento, ditar, aoMudar }: { lancamento: Lancamento; ditar?: boolean; aoMudar: (l: Lancamento | null) => void }) {
  const conversa = useConversa(), online = useOnline(), [texto, setTexto] = useState(''), campo = useRef<HTMLInputElement>(null);
  const sessao = conversa.sessaoDo(lancamento.id), pensando = conversa.ocupada(sessao?.id), livre = conversa.pronta && online && !pensando;
  const mandar = (t: string) => { if (!t.trim() || !livre) return; setTexto(''); void pedirLicenca(); void conversa.enviarSobre(lancamento, t); };
  const voz = useVoz(mandar), { comecar } = voz;
  useConversaNaTela(sessao?.id);
  useEffect(() => ouvirAlvo(lancamento.id, aoMudar), [lancamento.id, aoMudar]);
  useEffect(() => { if (voz.erro) toast.error(voz.erro); }, [voz.erro]);
  const comecou = useRef(false);
  useEffect(() => { if (ditar && voz.disponivel && livre && !comecou.current) { comecou.current = true; comecar(); } }, [ditar, voz.disponivel, livre, comecar]);
  if (!conversa.config.data?.modelo) return null;

  // Só a última troca: o que a pessoa contou e o que voltou. O resto fica nas conversas anteriores do assistente.
  const itens = sessao?.itens ?? [], de = itens.findLastIndex((i) => i.de === 'eu'), pedido = itens[de], resposta = de < 0 ? [] : itens.slice(de + 1);
  const escrever = (t: string) => { setTexto(t); requestAnimationFrame(() => campo.current?.focus()); };
  const redondo = 'grid size-10 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-35';
  return (
    <section aria-label="Contar mais detalhes ao assistente" className="flex flex-col gap-2.5">
      <div className={cx('flex min-h-12 items-center gap-2 rounded-2xl border pr-1 pl-3.5 transition-colors focus-within:border-azul focus-within:bg-papel md:min-h-11', voz.ouvindo ? 'border-azul bg-papel' : 'border-linha bg-manso')}>
        {voz.ouvindo ? <>
          <Ondas nivel={voz.nivel} />
          <p role="status" className={cx('min-w-0 flex-1 py-2 text-base text-pretty', !voz.parcial && 'text-fraco')}>{voz.parcial || 'Ouvindo… conte o que faltou'}</p>
          <button type="button" aria-label="Cancelar" onClick={voz.cancelar} className={cx(redondo, 'toque text-fraco')}><Icone nome="close" /></button>
          <button type="button" aria-label="Parar e enviar" onClick={voz.parar} className={cx(redondo, 'bg-azul-botao text-white')}><Icone nome="arrow_upward" /></button>
        </> : <>
          <Estrela className="size-5" />
          {/* Fora do formulário: digitar aqui não conta como mexer no lançamento, e o Enter manda ao assistente em vez de salvar. */}
          <input ref={campo} value={texto} onChange={(e) => setTexto(e.target.value)} onInput={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); mandar(texto); } }}
            enterKeyHint="send" maxLength={1000} autoComplete="off" aria-label="Contar mais detalhes ao assistente" placeholder={online ? 'Conte mais detalhes ao assistente' : 'Sem internet agora'} className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-fraco" />
          {texto.trim() || !voz.disponivel
            ? <button type="button" aria-label="Enviar ao assistente" disabled={!texto.trim() || !livre} onClick={() => mandar(texto)} className={cx(redondo, 'bg-azul-botao text-white')}><Icone nome="arrow_upward" /></button>
            : <button type="button" aria-label="Falar com o assistente" disabled={!livre} onClick={comecar} className={cx(redondo, 'bg-azul-leve text-azul-forte')}><Icone nome="mic" /></button>}
        </>}
      </div>
      {(pensando || resposta.length > 0) && (
        <ol className="flex flex-col gap-2" aria-live="polite">
          {pedido && 'texto' in pedido && <li className="self-end text-right text-[13.5px] text-pretty text-fraco">Você: {pedido.texto}</li>}
          {resposta.map((i, n) => (
            <li key={i.id} className="flex flex-col">
              {i.de === 'ia' ? <DaIa texto={i.texto} quando={i.quando} ativa={n === resposta.length - 1 && !pensando} livre={livre} mandar={mandar} escrever={escrever} />
                : i.de === 'acao' ? <Acao item={i} conversa={conversa} />
                : i.de === 'erro' ? <Erro erro={new Error(i.texto)} /> : null}
            </li>
          ))}
          {pensando && <Pensando />}
        </ol>
      )}
    </section>
  );
}
