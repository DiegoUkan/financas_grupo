// Contas com mês ('AAAA-MM') e dia ('AAAA-MM-DD') em texto, sem fuso horário no meio.
const dois = (n: number) => String(n).padStart(2, '0');
const emUtc = (dia: string) => new Date(`${dia}T00:00:00Z`);
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const t = a * 12 + (m - 1) + n;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${dois((t % 12) + 1)}`;
}
export const inicioDoMes = (mes: string) => `${mes}-01`;
export function fimDoMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return `${mes}-${dois(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
}
/** Dia 31 em mês curto vira o último dia do mês. */
export const diaNoMes = (mes: string, dia: number) => `${mes}-${dois(Math.min(dia, Number(fimDoMes(mes).slice(8))))}`;
export const somarDias = (dia: string, n: number) => new Date(emUtc(dia).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const diasEntre = (de: string, ate: string) => Math.round((emUtc(ate).getTime() - emUtc(de).getTime()) / 86_400_000);
export const mesesEntre = (de: string, ate: string) => {
  const [a, b] = [de, ate].map((m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7))) as [number, number];
  return b - a;
};
/** Dia de hoje no relógio da pessoa, não em UTC. */
export const hoje = (agora = new Date()) => `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`;

export const nomeDoMes = (mes: string, comAno = true) =>
  maiuscula(emUtc(inicioDoMes(mes)).toLocaleDateString('pt-BR', { month: 'long', ...(comAno ? { year: 'numeric' } : {}), timeZone: 'UTC' }));
export const mesCurto = (mes: string) => maiuscula(emUtc(inicioDoMes(mes)).toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', ''));
/** '17/12', com o ano só quando não é o atual. */
export const diaCurto = (dia: string, hojeIso = hoje()) => `${dia.slice(8)}/${dia.slice(5, 7)}${dia.slice(0, 4) === hojeIso.slice(0, 4) ? '' : `/${dia.slice(0, 4)}`}`;
export function nomeDoDia(dia: string, hojeIso = hoje()): string {
  const d = diasEntre(hojeIso, dia);
  if (d === 0) return 'Hoje';
  if (d === -1) return 'Ontem';
  if (d === 1) return 'Amanhã';
  return maiuscula(emUtc(dia).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));
}
