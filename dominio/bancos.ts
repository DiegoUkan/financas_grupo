// Bancos, vales e bandeiras: a cor, as iniciais e qual logotipo usar no círculo da conta.
export type Banco = { id: string; nome: string; cor: string; sigla: string; /** Como aparece no nome da conta, quando não é só o nome do banco. */ chaves?: string[]; /** Sem arquivo em app/ui/logos: mostra as iniciais. */ semLogo?: true };
export const BANCOS: Banco[] = [
  { id: 'nuinvest', nome: 'Nu invest', cor: '#54007c', sigla: 'nu', chaves: ['nu invest', 'nuinvest'] }, { id: 'nubank', nome: 'Nubank', cor: '#820ad1', sigla: 'nu' },
  { id: 'itau', nome: 'Itaú', cor: '#ff6200', sigla: 'it' }, { id: 'santander', nome: 'Santander', cor: '#ec0000', sigla: 'S' }, { id: 'bradesco', nome: 'Bradesco', cor: '#cc092f', sigla: 'B' },
  { id: 'bb', nome: 'Banco do Brasil', cor: '#f7d417', sigla: 'BB', chaves: ['banco do brasil', 'bb'] }, { id: 'caixa', nome: 'Caixa', cor: '#0070af', sigla: 'CX' }, { id: 'inter', nome: 'Inter', cor: '#ff7a00', sigla: 'in' },
  { id: 'c6', nome: 'C6 Bank', cor: '#2a2a2a', sigla: 'C6', chaves: ['c6'] }, { id: 'mercadopago', nome: 'Mercado Pago', cor: '#00a5e0', sigla: 'MP' }, { id: 'picpay', nome: 'PicPay', cor: '#11a353', sigla: 'PP' },
  { id: 'pagbank', nome: 'PagBank', cor: '#12a388', sigla: 'PB', chaves: ['pagbank', 'pagseguro'] }, { id: 'sicoob', nome: 'Sicoob', cor: '#00524f', sigla: 'SC' }, { id: 'sicredi', nome: 'Sicredi', cor: '#3f9c35', sigla: 'SI' },
  { id: 'neon', nome: 'Neon', cor: '#0aa5c4', sigla: 'ne' }, { id: 'pluxee', nome: 'Pluxee', cor: '#2b2170', sigla: 'px' }, { id: 'vr', nome: 'VR', cor: '#00a526', sigla: 'VR' }, { id: 'ticket', nome: 'Ticket', cor: '#e5231b', sigla: 'TK' },
  { id: 'alelo', nome: 'Alelo', cor: '#00703c', sigla: 'al', semLogo: true }, { id: 'flash', nome: 'Flash', cor: '#e6157a', sigla: 'fl', semLogo: true }, { id: 'wise', nome: 'Wise', cor: '#2f5711', sigla: 'W' },
  { id: 'btg', nome: 'BTG', cor: '#1d4f91', sigla: 'BT' }, { id: 'xp', nome: 'XP', cor: '#111111', sigla: 'XP' }, { id: 'safra', nome: 'Safra', cor: '#0b1f3f', sigla: 'SA' }, { id: 'pan', nome: 'Banco Pan', cor: '#0090d0', sigla: 'PN', chaves: ['pan'] },
  { id: 'stone', nome: 'Stone', cor: '#00a868', sigla: 'ST' }, { id: 'asaas', nome: 'Asaas', cor: '#0030e0', sigla: 'AS' },
];
export const BANDEIRAS = [{ id: 'mastercard', nome: 'Mastercard' }, { id: 'visa', nome: 'Visa' }, { id: 'elo', nome: 'Elo' }, { id: 'amex', nome: 'American Express' }, { id: 'hipercard', nome: 'Hipercard' }];

const simples = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
export function bancoPeloNome(nome: string): Banco | undefined {
  const n = ` ${simples(nome)} `;
  return BANCOS.find((b) => (b.chaves ?? [b.nome]).some((c) => n.includes(` ${simples(c)} `)));
}
export const iniciais = (nome: string) => bancoPeloNome(nome)?.sigla ?? nome.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');

/** Logotipo escolhido à mão (`banco:itau`) ou, sem escolha, o do banco que está no nome. Vazio: usa ícone ou iniciais. */
export function logoDaConta(nome: string, icone: string | null | undefined): string | null {
  if (icone) return icone.startsWith('banco:') ? icone.slice(6) : null;
  const b = bancoPeloNome(nome);
  return b && !b.semLogo ? b.id : null;
}
