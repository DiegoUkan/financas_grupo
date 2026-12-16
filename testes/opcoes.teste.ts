// Respostas prontas: cada linha de opções vira os botões da pergunta logo acima dela.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ehOutro, juntar, paraAviso, separarOpcoes } from '../dominio/opcoes.ts';

test('opções: uma pergunta no fim, como antes', () => {
  assert.deepEqual(separarOpcoes('Foi combustível ou manutenção?\n[opções: Combustível | Manutenção | Outro]'), [{ texto: 'Foi combustível ou manutenção?', opcoes: ['Combustível', 'Manutenção', 'Outro'] }]);
  assert.deepEqual(separarOpcoes('Tudo certo.'), [{ texto: 'Tudo certo.', opcoes: [] }]);
});

test('opções: cada pergunta com as suas, e o texto que sobra no fim', () => {
  const p = separarOpcoes('Vou lançar o **café**.\nQuanto foi?\n[opções: R$ 0,85 | R$ 1,70 | R$ 2,55 | Outro]\nEm qual conta?\n[Opções: **Nubank** | Pluxee | Cartão]\nDepois confiro a categoria.');
  assert.deepEqual(p.map((x) => x.opcoes), [['R$ 0,85', 'R$ 1,70', 'R$ 2,55', 'Outro'], ['Nubank', 'Pluxee', 'Cartão'], []]);
  assert.equal(p[0]!.texto, 'Vou lançar o **café**.\nQuanto foi?');
  assert.equal(p[1]!.texto, 'Em qual conta?');
  assert.equal(p[2]!.texto, 'Depois confiro a categoria.');
  // Na mesma linha da pergunta também vale.
  assert.deepEqual(separarOpcoes('Qual conta? [opções: A | B]'), [{ texto: 'Qual conta?', opcoes: ['A', 'B'] }]);
});

test('opções: escolhas juntas e o "Outro"', () => {
  assert.equal(juntar(['R$ 1,70', 'Nubank']), 'R$ 1,70 e Nubank');
  assert.equal(juntar(['A', 'B', 'C']), 'A, B e C');
  assert.equal(juntar(['A']), 'A');
  assert.ok(ehOutro('Outro') && ehOutro('outra conta') && !ehOutro('Outubro'));
});

test('notificação: texto corrido e os botões só de uma pergunta', () => {
  assert.deepEqual(paraAviso('A despesa de **R$ 80,00** foi de quê?\n[opções: Combustível | Manutenção | Outro]'), { corpo: 'A despesa de R$ 80,00 foi de quê?', opcoes: ['Combustível', 'Manutenção', 'Outro'] });
  // Duas perguntas: a resposta junta as duas, o que um botão só não faz. Fica para escrever.
  assert.deepEqual(paraAviso('Quanto foi?\n[opções: R$ 5,00 | Outro]\nEm qual conta?\n[opções: Nubank | Itaú]').opcoes, []);
  assert.equal(paraAviso('Ainda vencem:\n- **Luz**, R$ 120,00\n\n- Água').corpo, 'Ainda vencem:\n• Luz, R$ 120,00\n• Água');
  assert.equal(paraAviso('[opções: Sim | Não]').corpo, 'O assistente respondeu.');
});
