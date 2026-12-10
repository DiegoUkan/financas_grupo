// No computador é uma janela no centro; no celular, uma folha que sobe e fecha arrastando para baixo.
import { animate, motion, useDragControls, useMotionValue } from 'motion/react';
import { Dialog } from 'radix-ui';
import { useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { Icone } from './Icone.tsx';
import { Botao, cx } from './pecas.tsx';
import { useVoltar } from './voltar.ts';

const midia = (busca: string) => { const m = matchMedia(busca), ouvir = (f: () => void) => { m.addEventListener('change', f); return () => m.removeEventListener('change', f); }; return () => useSyncExternalStore(ouvir, () => m.matches); };
export const useTelaGrande = midia('(min-width: 48rem)'), useTelaLarga = midia('(min-width: 64rem)'), useTelaExtra = midia('(min-width: 80rem)');

type Props = { titulo: string; aoFechar: () => void; children: ReactNode; rodape?: ReactNode; aoEnviar?: () => void; larga?: boolean; cabecalho?: ReactNode };
export function Janela({ titulo, aoFechar, children, rodape, aoEnviar, larga, cabecalho }: Props) {
  const grande = useTelaGrande(), y = useMotionValue(0), arrastar = useDragControls(), mexeu = useRef(false), [descartar, setDescartar] = useState(false);
  // Tocar fora, arrastar ou voltar sem querer não pode apagar o que a pessoa digitou. "Cancelar" fecha direto.
  const tentarFechar = () => { if (!aoEnviar || !mexeu.current) { aoFechar(); return true; } setDescartar(true); animate(y, 0, { duration: 0.18 }); return false; };
  useVoltar(true, tentarFechar);
  const enviar = (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); aoEnviar?.(); };
  const miolo = (
    <form onSubmit={enviar} onInput={() => { mexeu.current = true; }} noValidate className="flex min-h-0 flex-1 flex-col">
      <div onPointerDown={(e) => !grande && arrastar.start(e)} className="shrink-0 touch-none md:touch-auto">
        <div className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-linha md:hidden" />
        <div className="flex items-center gap-2 pt-1 pr-3 pl-5 md:pt-4 md:pl-6">
          <Dialog.Title className="flex-1 text-[19px] font-semibold">{titulo}</Dialog.Title>
          <Dialog.Close aria-label="Fechar" className="toque grid size-11 place-items-center rounded-full text-fraco"><Icone nome="close" className="size-5.5" /></Dialog.Close>
        </div>
      </div>
      {cabecalho}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-2 pb-5 md:px-6">{children}</div>
      {descartar ? (
        <div key="descartar" role="alertdialog" aria-label="Descartar o que foi preenchido?" className="flex shrink-0 animate-surgir flex-wrap items-center justify-end gap-2 border-t border-linha bg-ambar-leve px-5 pt-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] md:px-6 md:pb-4">
          <p className="min-w-40 flex-1 font-medium text-ambar">Descartar o que foi preenchido?</p><Botao variante="texto" className="text-vermelho" onClick={aoFechar}>Descartar</Botao><Botao autoFocus onClick={() => setDescartar(false)}>Continuar</Botao>
        </div>
      ) : rodape && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-linha px-5 pt-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] md:px-6 md:pb-4">{rodape}</div>}
    </form>
  );
  const focar = (e: Event) => {
    const alvo = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[data-foco]');
    e.preventDefault();
    (alvo ?? (e.currentTarget as HTMLElement)).focus();
  };
  return (
    <Dialog.Root open onOpenChange={(a) => !a && tentarFechar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-surgir bg-[#0b1626]/45" />
        <Dialog.Content aria-describedby={undefined} asChild onOpenAutoFocus={focar}>
          {grande ? (
            <div className={cx('fixed top-1/2 left-1/2 z-40 flex max-h-[min(90dvh,52rem)] w-[calc(100vw-2rem)] -translate-1/2 animate-surgir flex-col overflow-hidden rounded-[26px] bg-papel shadow-2xl outline-none', larga ? 'max-w-3xl' : 'max-w-lg')}>{miolo}</div>
          ) : (
            <motion.div style={{ y }} drag="y" dragListener={false} dragControls={arrastar} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 1 }}
              onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) { if (aoEnviar && mexeu.current) { tentarFechar(); return; } animate(y, innerHeight, { duration: 0.18 }).then(aoFechar); } }}
              className="fixed inset-x-0 bottom-0 z-40 outline-none">
              <div className="flex max-h-[94dvh] animate-subir flex-col overflow-hidden rounded-t-[26px] bg-papel shadow-2xl">{miolo}</div>
            </motion.div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Pergunta antes de algo que não dá para desfazer. O botão repete a ação, nunca só "OK". */
export function Confirmar({ titulo, children, acao, aoConfirmar, aoFechar, ocupado, perigo = true }: { titulo: string; children: ReactNode; acao: string; aoConfirmar: () => void; aoFechar: () => void; ocupado?: boolean; perigo?: boolean }) {
  return (
    <Janela titulo={titulo} aoFechar={aoFechar} aoEnviar={aoConfirmar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" variante={perigo ? 'perigo' : 'primario'} ocupado={ocupado} data-foco>{acao}</Botao></>}>
      <div className="text-pretty text-fraco">{children}</div>
    </Janela>
  );
}
