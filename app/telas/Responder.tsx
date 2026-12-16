// Respostas dadas fora da conversa (botão da notificação, aviso dentro do app): vão para a conversa certa assim que
// o assistente estiver pronto. Só é montado quando chega a primeira, para não carregar o assistente à toa.
import { useEffect } from 'react';
import { tirarDaFila, useFilaDeRespostas } from '../dados/avisos-ia.tsx';
import { useConversa } from '../dados/conversa.ts';

export function Responder() {
  const conversa = useConversa(), fila = useFilaDeRespostas(), { pronta } = conversa;
  useEffect(() => {
    if (!fila.length || (!pronta && !('acao' in fila[0]!))) return;
    const r = tirarDaFila();
    if (!r) return;
    if ('acao' in r) conversa.responder(r.acao, r.sim);
    else void conversa.enviar(r.texto, r.sessao);
  }, [conversa, fila, pronta]);
  return null;
}
