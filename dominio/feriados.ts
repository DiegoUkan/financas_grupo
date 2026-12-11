// Dias em que os bancos não funcionam no Brasil inteiro. Feriado de estado ou cidade não entra.
import { diasEntre, somarDias } from './mes.ts';

const FIXOS = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']);
const dois = (n: number) => String(n).padStart(2, '0');
function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7, f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  return `${ano}-${dois(Math.floor(f / 31))}-${dois((f % 31) + 1)}`;
}
export function feriado(dia: string): boolean {
  if (FIXOS.has(dia.slice(5)) && (dia.slice(5) !== '11-20' || dia >= '2024')) return true;
  return [-48, -47, -2, 60].includes(diasEntre(pascoa(Number(dia.slice(0, 4))), dia)); // carnaval, sexta-feira santa e Corpus Christi
}
/** O próprio dia, ou o primeiro seguinte em que há banco. */
export function diaUtil(dia: string): string {
  const semana = new Date(`${dia}T00:00:00Z`).getUTCDay();
  return semana === 0 || semana === 6 || feriado(dia) ? diaUtil(somarDias(dia, 1)) : dia;
}
