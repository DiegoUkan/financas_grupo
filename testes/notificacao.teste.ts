// Textos inventados no estilo dos avisos de banco. Os de verdade ainda precisam ser conferidos no celular.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chaveDaOrigem, contaDoAviso, entender } from '../dominio/notificacao.ts';
import type { Conta } from '../dominio/tipos.ts';

const ler = (texto: string, titulo = '') => { const e = entender({ titulo, texto }); return e && [e.tipo, e.valor, e.descricao, e.final, e.cartao]; };

test('entende compras, Pix, transferências e saques', () => {
  assert.deepEqual(ler('Compra de R$ 45,90 APROVADA em MERCADO SAO JOSE para o cartão com final 1234.', 'Compra no crédito aprovada'), ['despesa', 4590, 'Mercado Sao Jose', '1234', true]);
  assert.deepEqual(ler('Você comprou? Compra aprovada no cartão final 9876, valor R$ 1.234,56 em 10/12 às 14:30, POSTO DO ZE.'), ['despesa', 123456, 'Compra', '9876', true]);
  assert.deepEqual(ler('Compra aprovada no cartão final 9090: R$ 212,35 em POSTO AVENIDA às 18:20.'), ['despesa', 21235, 'Posto Avenida', '9090', true]);
  assert.deepEqual(ler('Compra de R$ 12,00 no débito aprovada em Padaria Central.'), ['despesa', 1200, 'Padaria Central', null, false]);
  assert.deepEqual(ler('Você recebeu um Pix de R$ 100,00 de Maria da Silva.', 'Pix recebido'), ['receita', 10000, 'Maria da Silva', null, false]);
  assert.deepEqual(ler('Você enviou um Pix de R$ 80,00 para João Souza.', 'Pix enviado'), ['despesa', 8000, 'João Souza', null, false]);
  assert.deepEqual(ler('Transferência enviada de R$ 2.000,00 para Imobiliária Boa Casa', 'Transferência'), ['despesa', 200000, 'Imobiliária Boa Casa', null, false]);
  assert.deepEqual(ler('Saque de R$ 50,00 realizado com sucesso.'), ['despesa', 5000, 'Saque', null, false]);
  assert.deepEqual(ler('Um valor de R$ 300 caiu na sua conta.'), ['receita', 30000, 'Dinheiro recebido', null, false]);
});

test('não inventa lançamento com propaganda, cobrança, código ou compra recusada', () => {
  for (const t of ['Sua fatura fechou em R$ 1.500,00 e vence em 10/12.', 'Compra de R$ 99,90 não aprovada em LOJA X.', 'Compra recusada: R$ 10,00 em Loja', 'Aproveite: empréstimo de até R$ 5.000,00 pré-aprovado!', 'Seu código é 123456', 'Seu limite aumentou para R$ 3.000,00', 'Pix agendado de R$ 50,00 para Ana', 'Bom dia! Veja as novidades', 'Compra aprovada em LOJA', 'Compra estornada de R$ 20,00 em Loja', 'Boleto de R$ 90,00 vence amanhã']) assert.equal(entender({ titulo: '', texto: t }), null, t);
});

test('acha a conta certa e não escolhe quando há dúvida', () => {
  const c = (id: string, nome: string, tipo: Conta['tipo'], final_cartao: string | null = null) => ({ id, nome, tipo, final_cartao, arquivada: false }) as Conta;
  const contas = [c('conta', 'Nubank', 'corrente'), c('roxo', 'Nubank', 'cartao', '1234'), c('itau', 'Itaú Platinum', 'cartao', '5555'), c('itau2', 'Itaú Gold', 'cartao', '6666')], nu = { nomeApp: 'Nu' }, n = { nomeApp: 'Nubank' }, i = { nomeApp: 'Itaú' };
  const cartao = (f: string | null) => ({ tipo: 'despesa', valor: 1, descricao: 'x', final: f, cartao: true }) as const, pix = { tipo: 'receita', valor: 1, descricao: 'x', final: null, cartao: false } as const;
  assert.equal(contaDoAviso(n, cartao('1234'), contas)?.id, 'roxo');
  assert.equal(contaDoAviso(n, cartao(null), contas)?.id, 'roxo');
  assert.equal(contaDoAviso(n, cartao('0000'), contas), null); // final de outro cartão
  assert.equal(contaDoAviso(n, pix, contas)?.id, 'conta');
  assert.equal(contaDoAviso(i, cartao(null), contas), null); // dois cartões do mesmo banco
  assert.equal(contaDoAviso(i, cartao('6666'), contas)?.id, 'itau2');
  assert.equal(contaDoAviso(nu, pix, contas, { [chaveDaOrigem(nu, pix)]: 'conta' })?.id, 'conta'); // aprendeu com a pessoa
});
