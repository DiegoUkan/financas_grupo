// Cor e sigla por nome, para o círculo da conta. Sem logotipos: só iniciais.
export const BANCOS: { nome: string; cor: string; sigla: string }[] = [
  { nome: 'Nubank', cor: '#8a05be', sigla: 'nu' }, { nome: 'Itaú', cor: '#ec7000', sigla: 'it' }, { nome: 'Santander', cor: '#e30613', sigla: 'S' },
  { nome: 'Bradesco', cor: '#cc092f', sigla: 'B' }, { nome: 'Banco do Brasil', cor: '#f7d417', sigla: 'BB' }, { nome: 'Caixa', cor: '#0070af', sigla: 'CX' },
  { nome: 'Inter', cor: '#ff7a00', sigla: 'in' }, { nome: 'C6 Bank', cor: '#2a2a2a', sigla: 'C6' }, { nome: 'Mercado Pago', cor: '#00a5e0', sigla: 'MP' },
  { nome: 'PicPay', cor: '#11a353', sigla: 'PP' }, { nome: 'PagBank', cor: '#12a388', sigla: 'PB' }, { nome: 'Sicoob', cor: '#00524f', sigla: 'SC' },
  { nome: 'Sicredi', cor: '#3f9c35', sigla: 'SI' }, { nome: 'Neon', cor: '#0aa5c4', sigla: 'ne' }, { nome: 'Pluxee', cor: '#2b2170', sigla: 'px' },
  { nome: 'Alelo', cor: '#00703c', sigla: 'al' }, { nome: 'Flash', cor: '#e6157a', sigla: 'fl' }, { nome: 'Wise', cor: '#2f5711', sigla: 'W' },
];
const simples = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function bancoPeloNome(nome: string) {
  const n = ` ${simples(nome)} `;
  return BANCOS.find((b) => n.includes(` ${simples(b.nome)} `) || n.includes(` ${simples(b.nome).split(' ')[0]!} `) && b.nome !== 'Banco do Brasil' || (b.sigla === 'BB' && / bb /.test(n)));
}
export const iniciais = (nome: string) => bancoPeloNome(nome)?.sigla ?? nome.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
