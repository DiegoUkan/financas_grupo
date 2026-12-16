// Efetivar pergunta o dia: o que estava previsto ou hoje. Quando os dois são o mesmo, efetiva direto.
import type { ReactNode } from 'react';
import { diaCurto, hoje } from '../../dominio/mes.ts';
import type { Lancamento } from '../../dominio/tipos.ts';
import { useAlternarPago } from '../dados/consultas.ts';
import { Menu } from '../ui/pecas.tsx';

export function Efetivar({ l, rotulo, className, children }: { l: Lancamento; rotulo: string; className?: string; children: ReactNode }) {
  const alternar = useAlternarPago(), h = hoje(), previsto = l.vence_em;
  if (previsto === h) return <button type="button" aria-label={rotulo} onClick={() => void alternar(l, h)} className={className}>{children}</button>;
  const pergunta = l.tipo === 'receita' ? 'Recebido em que dia?' : l.tipo === 'transferencia' ? 'Feita em que dia?' : 'Pago em que dia?';
  return (
    <Menu titulo={pergunta} itens={[
      { nome: `Na data prevista, ${diaCurto(previsto)}`, icone: previsto < h ? 'history' : 'event_upcoming', acao: () => void alternar(l, previsto) },
      { nome: `Hoje, ${diaCurto(h)}`, icone: 'schedule', acao: () => void alternar(l, h) },
    ]}>
      <button type="button" aria-label={rotulo} className={className}>{children}</button>
    </Menu>
  );
}
