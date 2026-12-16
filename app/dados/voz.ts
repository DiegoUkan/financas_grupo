// Falar com o assistente. No navegador, quem ouve é o próprio navegador; no app do Android, a janela de voz do Android (VozPlugin).
import { registerPlugin } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { nativo } from './aparelho.ts';

interface VozNativa { disponivel(): Promise<{ disponivel: boolean }>; ouvir(): Promise<{ texto: string }> }
type Resultado = { isFinal: boolean; 0: { transcript: string } };
type Reconhecedor = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<Resultado> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
};
const vozNativa = nativo ? registerPlugin<VozNativa>('Voz') : null;
const Navegador = typeof window === 'undefined' ? undefined : ((window as unknown as Record<string, unknown>)['SpeechRecognition'] ?? (window as unknown as Record<string, unknown>)['webkitSpeechRecognition']) as (new () => Reconhecedor) | undefined;

const ERROS: Record<string, string> = {
  'not-allowed': 'Permita o uso do microfone para falar com o assistente.', 'service-not-allowed': 'Permita o uso do microfone para falar com o assistente.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale de novo.', 'audio-capture': 'Nenhum microfone encontrado.', network: 'Para entender a fala, o navegador precisa de internet.',
};

/** `parcial`: o que já foi entendido enquanto a pessoa fala. Ao terminar, o texto vai para `aoOuvir`. */
export function useVoz(aoOuvir: (texto: string) => void) {
  const [disponivel, setDisponivel] = useState(!vozNativa && !!Navegador), [ouvindo, setOuvindo] = useState(false), [parcial, setParcial] = useState(''), [erro, setErro] = useState<string | null>(null);
  const atual = useRef<Reconhecedor | null>(null), ouvir = useRef(aoOuvir);
  ouvir.current = aoOuvir;
  useEffect(() => { if (vozNativa) vozNativa.disponivel().then((r) => setDisponivel(r.disponivel), () => setDisponivel(false)); }, []);
  useEffect(() => () => atual.current?.abort(), []);

  const comecar = useCallback(() => {
    setErro(null); setParcial('');
    if (vozNativa) {
      setOuvindo(true);
      vozNativa.ouvir().then((r) => { if (r.texto.trim()) ouvir.current(r.texto.trim()); }, (e: Error) => setErro(e.message)).finally(() => setOuvindo(false));
      return;
    }
    if (!Navegador) return;
    const r = new Navegador();
    let final = '';
    Object.assign(r, { lang: 'pt-BR', interimResults: true, continuous: false, maxAlternatives: 1 });
    r.onresult = (e) => {
      let meio = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]!; if (x.isFinal) final += x[0].transcript; else meio += x[0].transcript; }
      setParcial((final + meio).trim());
    };
    r.onerror = (e) => { if (e.error !== 'aborted') setErro(ERROS[e.error] ?? 'Não foi possível ouvir agora. Tente de novo.'); };
    r.onend = () => { atual.current = null; setOuvindo(false); setParcial(''); if (final.trim()) ouvir.current(final.trim()); };
    atual.current = r;
    try { r.start(); setOuvindo(true); } catch { atual.current = null; setErro('Não foi possível ligar o microfone.'); }
  }, []);
  /** Para de ouvir e manda o que já foi entendido. */
  const parar = useCallback(() => { atual.current?.stop(); }, []);
  return { disponivel, ouvindo, parcial, erro, comecar, parar };
}
