// Versão nova do app: quando dá para trocar só a tela e quando precisa do APK novo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparar, quando, type Versao } from '../dominio/versao.ts';

const v = (x: Partial<Versao>): Versao => ({ versao: 'aaaaaa', data: '2026-12-16T05:00:00.000Z', nativo: 'n1', arquivos: [], ...x });

test('versão: mesma impressão ou montagem mais antiga não é novidade', () => {
  assert.equal(comparar(v({}), v({})), 'nada');
  assert.equal(comparar(v({}), v({ data: '2026-12-17T00:00:00.000Z' })), 'nada');
  // O APK montado aqui pode ser mais novo que o site: não oferece voltar para trás.
  assert.equal(comparar(v({ data: '2026-12-17T00:00:00.000Z' }), v({ versao: 'bbbbbb' })), 'nada');
});

test('versão: tela nova com a mesma parte Android troca na hora; Android diferente pede o APK', () => {
  const nova = { versao: 'bbbbbb', data: '2026-12-17T00:00:00.000Z' };
  assert.equal(comparar(v({}), v({ ...nova })), 'tela');
  assert.equal(comparar(v({}), v({ ...nova, nativo: 'n2' })), 'app');
  // Sem a impressão do Android no site, não dá para saber se a tela roda no app instalado.
  assert.equal(comparar(v({}), v({ ...nova, nativo: null })), 'app');
});

test('versão: data e hora de Brasília', () => {
  assert.equal(quando('2026-12-16T04:31:00.000Z'), '16/12/2026 às 01:31');
  assert.equal(quando('nada'), '');
});
