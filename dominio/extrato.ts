// Como os movimentos aparecem na lista: de que lado a transferência é vista e quanto sobra em cada dia.
import { diasEntre, hoje } from './mes.ts';
import type { Lancamento } from './tipos.ts';

export type Transferencia = { sai?: Lancamento; entra?: Lancamento };
export function transferencias(ls: Lancamento[]): Map<string, Transferencia> {
  const r = new Map<string, Transferencia>();
  for (const l of ls) if (l.grupo_tipo === 'transferencia' && l.grupo_id) r.set(l.grupo_id, { ...r.get(l.grupo_id), [l.valor < 0 ? 'sai' : 'entra']: l });
  return r;
}
/**
 * A ponta que aparece na lista. Com uma conta aberta, é a dela: vermelho se saiu, verde se entrou.
 * Na lista geral é a da conta que entra no total. Se as duas entram, ou nenhuma, o total não muda e a cor é neutra.
 */
export function ponta({ sai, entra }: Transferencia, conta: string | null, noTotal: (conta: string) => boolean): { l: Lancamento; neutra: boolean } {
  if (!sai || !entra) return { l: (sai ?? entra)!, neutra: false };
  if (conta) return { l: entra.conta_id === conta ? entra : sai, neutra: false };
  const [a, b] = [noTotal(sai.conta_id), noTotal(entra.conta_id)];
  return { l: b && !a ? entra : sai, neutra: a === b };
}

/** Saldo no fim de cada dia que tem movimento, contando também o que ainda não foi efetivado. */
export function saldosDoExtrato(inicial: number, ls: Pick<Lancamento, 'caixa_em' | 'valor'>[]): Map<string, number> {
  const r = new Map<string, number>();
  for (const l of [...ls].sort((a, b) => a.caixa_em.localeCompare(b.caixa_em))) r.set(l.caixa_em, (inicial += l.valor));
  return r;
}

/** '10 • quinta-feira (hoje)'. Fora do mês aberto, diz também o mês: '15 de julho • quarta-feira'. */
export function tituloDoDia(dia: string, mes: string, hojeIso = hoje()): string {
  const d = new Date(`${dia}T00:00:00Z`), texto = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('pt-BR', { ...o, timeZone: 'UTC' }), n = diasEntre(hojeIso, dia);
  const numero = dia.startsWith(mes) ? dia.slice(8) : texto({ day: 'numeric', month: 'long', ...(dia.slice(0, 4) === mes.slice(0, 4) ? {} : { year: 'numeric' }) });
  return `${numero} • ${texto({ weekday: 'long' })}${n === 0 ? ' (hoje)' : n === -1 ? ' (ontem)' : n === 1 ? ' (amanhã)' : ''}`;
}
