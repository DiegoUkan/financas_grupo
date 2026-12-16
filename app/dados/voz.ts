// Falar com o assistente. No navegador, quem ouve é o próprio navegador; no app do Android, o reconhecedor do
// Android, sem janela (VozPlugin). Nos dois, a tela é a do app: ondas, o texto aparecendo e o botão de mandar.
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { nativo } from './aparelho.ts';

interface VozNativa {
  /** `propria`: ouve sem janela, com a tela do app. Sem isso, só a janela de voz do Android (`ouvir`). */
  disponivel(): Promise<{ disponivel: boolean; propria?: boolean }>;
  comecar(): Promise<void>;
  /** Para de ouvir; o que já foi entendido chega no "fim". */
  parar(): Promise<void>;
  cancelar(): Promise<void>;
  ouvir(): Promise<{ texto: string }>;
  addListener(evento: 'parcial', f: (x: { texto: string }) => void): Promise<PluginListenerHandle>;
  addListener(evento: 'nivel', f: (x: { nivel: number }) => void): Promise<PluginListenerHandle>;
  addListener(evento: 'fim', f: (x: { texto: string; erro?: string }) => void): Promise<PluginListenerHandle>;
}
type Resultado = { isFinal: boolean; 0: { transcript: string } };
type Reconhecedor = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<Resultado> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
};

/** Na demonstração, com `localStorage['demo-voz'] = 'sim'`: uma fala de mentira, para ver a tela sem microfone. */
function simulada(): VozNativa {
  const ouvintes = new Set<{ e: string; f: (x: never) => void }>(), avisar = (e: string, x: unknown) => { for (const o of ouvintes) if (o.e === e) o.f(x as never); };
  let tempos: ReturnType<typeof setTimeout>[] = [];
  const parar = (texto: string) => { tempos.forEach(clearTimeout); tempos = []; avisar('fim', { texto }); };
  let dito = '';
  return {
    disponivel: async () => ({ disponivel: true, propria: true }),
    comecar: async () => {
      const palavras = 'gastei cinquenta reais no mercado hoje'.split(' ');
      dito = '';
      for (let i = 0; i < 40; i++) tempos.push(setTimeout(() => avisar('nivel', { nivel: 0.25 + Math.abs(Math.sin(i * 1.7)) * 0.7 }), i * 90));
      palavras.forEach((p, i) => tempos.push(setTimeout(() => { dito = palavras.slice(0, i + 1).join(' '); avisar('parcial', { texto: dito }); }, 500 + i * 450)));
      tempos.push(setTimeout(() => parar(dito), 500 + palavras.length * 450 + 1200));
    },
    parar: async () => parar(dito),
    cancelar: async () => parar(''),
    ouvir: async () => ({ texto: '' }),
    addListener: async (e: string, f: (x: never) => void) => { const o = { e, f }; ouvintes.add(o); return { remove: async () => { ouvintes.delete(o); } }; },
  } as VozNativa;
}

const demo = import.meta.env.DEV && import.meta.env.MODE === 'demo' && typeof localStorage !== 'undefined' && localStorage.getItem('demo-voz') === 'sim';
const vozNativa = nativo ? registerPlugin<VozNativa>('Voz') : demo ? simulada() : null;
const Navegador = typeof window === 'undefined' ? undefined : ((window as unknown as Record<string, unknown>)['SpeechRecognition'] ?? (window as unknown as Record<string, unknown>)['webkitSpeechRecognition']) as (new () => Reconhecedor) | undefined;

const ERROS: Record<string, string> = {
  'not-allowed': 'Permita o uso do microfone para falar com o assistente.', 'service-not-allowed': 'Permita o uso do microfone para falar com o assistente.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale de novo.', 'audio-capture': 'Nenhum microfone encontrado.', network: 'Para entender a fala, o navegador precisa de internet.',
};

/**
 * `parcial`: o que já foi entendido enquanto a pessoa fala. `nivel`: volume da voz de 0 a 1 (só no Android; no
 * navegador fica null e as ondas se mexem sozinhas). Ao terminar, o texto vai para `aoOuvir`; `cancelar` não manda nada.
 */
export function useVoz(aoOuvir: (texto: string) => void) {
  const [disponivel, setDisponivel] = useState(!vozNativa && !!Navegador), [propria, setPropria] = useState(!vozNativa);
  const [ouvindo, setOuvindo] = useState(false), [parcial, setParcial] = useState(''), [nivel, setNivel] = useState<number | null>(null), [erro, setErro] = useState<string | null>(null);
  const atual = useRef<Reconhecedor | null>(null), ouvir = useRef(aoOuvir), cancelado = useRef(false);
  ouvir.current = aoOuvir;
  useEffect(() => {
    if (!vozNativa) return;
    vozNativa.disponivel().then((r) => { setDisponivel(r.disponivel); setPropria(!!r.propria); }, () => setDisponivel(false));
    const hs = [
      vozNativa.addListener('parcial', ({ texto }) => setParcial(texto)),
      vozNativa.addListener('nivel', ({ nivel: n }) => setNivel(n)),
      vozNativa.addListener('fim', ({ texto, erro: e }) => {
        setOuvindo(false); setParcial(''); setNivel(null);
        if (cancelado.current) return;
        if (e) setErro(e); else if (texto.trim()) ouvir.current(texto.trim());
      }),
    ];
    return () => { for (const h of hs) void h.then((x) => x.remove()); void vozNativa.cancelar().catch(() => {}); };
  }, []);
  useEffect(() => () => atual.current?.abort(), []);

  const comecar = useCallback(() => {
    setErro(null); setParcial(''); setNivel(null); cancelado.current = false;
    if (vozNativa) {
      setOuvindo(true);
      if (propria) { vozNativa.comecar().catch((e: Error) => { setOuvindo(false); setErro(e.message); }); return; }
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
    r.onend = () => { atual.current = null; setOuvindo(false); setParcial(''); if (final.trim() && !cancelado.current) ouvir.current(final.trim()); };
    atual.current = r;
    try { r.start(); setOuvindo(true); } catch { atual.current = null; setErro('Não foi possível ligar o microfone.'); }
  }, [propria]);
  /** Para de ouvir e manda o que já foi entendido. */
  const parar = useCallback(() => { if (vozNativa && propria) void vozNativa.parar(); else atual.current?.stop(); }, [propria]);
  /** Para sem mandar nada. */
  const cancelar = useCallback(() => {
    cancelado.current = true;
    if (vozNativa && propria) void vozNativa.cancelar();
    else { atual.current?.abort(); setOuvindo(false); setParcial(''); }
  }, [propria]);
  return { disponivel, ouvindo, parcial, nivel, erro, comecar, parar, cancelar };
}
