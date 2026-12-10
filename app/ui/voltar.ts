// O botão "voltar" do celular fecha a janela que está por cima, em vez de trocar de tela.
import { useEffect, useRef } from 'react';

/** Devolver `false` quer dizer que a janela continua aberta (perguntou antes de descartar). */
type Fechar = () => boolean | void;
const pilha: { fechar: Fechar }[] = [];
let temEntrada = false, ignorar = false;

// Uma entrada só no histórico serve para todas as janelas abertas. A espera curta cobre o caso de fechar uma e abrir outra.
const entrar = () => { history.pushState({ ...history.state, janela: true }, ''); temEntrada = true; };
const acertar = () => setTimeout(() => {
  if (pilha.length && !temEntrada) entrar();
  else if (!pilha.length && temEntrada) { temEntrada = false; if (history.state?.janela) { ignorar = true; history.back(); } }
}, 60);

addEventListener('popstate', () => {
  if (ignorar) { ignorar = false; return; }
  // Quem troca de tela pelo menu ou pela busca deixa para trás a entrada da janela que se fechou: passa direto por ela.
  if (!temEntrada) { if (history.state?.janela) history.back(); return; }
  temEntrada = false;
  if (pilha.at(-1)?.fechar() === false) entrar(); else acertar();
});

export function useVoltar(aberta: boolean, fechar: Fechar) {
  const atual = useRef(fechar);
  useEffect(() => { atual.current = fechar; });
  useEffect(() => {
    if (!aberta) return;
    const eu = { fechar: () => atual.current() };
    pilha.push(eu); acertar();
    return () => { pilha.splice(pilha.indexOf(eu), 1); acertar(); };
  }, [aberta]);
}
