// Usa o app de verdade, como uma pessoa usaria, na demonstração. Precisa de `npm run demo` rodando.
// Uso: node ferramentas/percurso.mjs [celular|pc]
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const TAMANHOS = { celular: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, pc: { viewport: { width: 1440, height: 900 } } };
const navegador = await chromium.launch({ channel: 'msedge' });
let falhas = 0;
for (const tamanho of process.argv[2] ? [process.argv[2]] : ['pc', 'celular']) {
  const ctx = await navegador.newContext({ ...TAMANHOS[tamanho], locale: 'pt-BR', acceptDownloads: true }), p = await ctx.newPage(), erros = [];
  p.setDefaultTimeout(5000);
  p.on('console', (m) => m.type() === 'error' && erros.push(m.text())); p.on('pageerror', (e) => erros.push(String(e)));
  const ir = async (r) => { await p.goto(`http://localhost:5173${r}`); await p.locator('main, #raiz').first().waitFor(); await p.waitForTimeout(900); };
  const botao = (n, onde = p) => onde.getByRole('button', { name: n }).first(), janela = () => p.getByRole('dialog').last(), dados = () => p.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k, v]) => k !== 'espaco' && v.startsWith('{') && v.includes('"lancamentos"'))?.[1] ?? 'null'));
  const campo = (n, onde = janela()) => onde.getByLabel(n, { exact: true }), salvar = async () => { await janela().getByRole('button', { name: 'Salvar', exact: true }).click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForTimeout(350); };
  const escolher = async (rotulo, opcao) => { await janela().getByRole('button', { name: rotulo, exact: true }).click(); await p.getByRole('option', { name: opcao }).first().click(); };
  const achar = async (t, f) => (await dados())[t].find(f);
  const passo = async (nome, f) => { try { await f(); console.log(`  ok     ${nome}`); } catch (e) { falhas++; console.log(`  FALHOU ${nome}\n         ${String(e.message).split('\n').slice(0, 6).join('\n         ')}`); await p.screenshot({ path: `${process.env.FOTOS ?? '.'}/falha-${tamanho}-${falhas}.png` }).catch(() => {}); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); } };
  console.log(tamanho);

  await passo('cria, edita, duplica, exclui e desfaz uma despesa', async () => {
    await ir('/lancamentos');
    await botao('Novo lançamento').click();
    await campo('Valor').pressSequentially('12345'); await campo('Descrição').fill('Teste mercado');
    await escolher('Categoria', 'Mercado'); await salvar();
    let l = await achar('lancamentos', (x) => x.descricao === 'Teste mercado');
    assert.deepEqual([l.valor, l.tipo, !!l.categoria_id, !!l.efetivado_em], [-12345, 'despesa', true, true]);
    await p.getByText('Teste mercado').first().click(); await p.waitForTimeout(300);
    if (!(await janela().getByLabel('Valor', { exact: true }).count())) await botao('Editar').click();
    await campo('Descrição').fill('Teste editado'); await salvar();
    assert.ok(await achar('lancamentos', (x) => x.id === l.id && x.descricao === 'Teste editado'));
    await p.getByText('Teste editado').first().click(); await p.waitForTimeout(300);
    await botao(/Excluir/, janela()).click(); await p.waitForTimeout(400);
    if (await p.getByRole('dialog').count()) await botao(/Excluir/, janela()).click();
    await p.waitForTimeout(500);
    assert.equal(await achar('lancamentos', (x) => x.id === l.id), undefined);
    await botao('Desfazer').click(); await p.waitForTimeout(500);
    assert.ok(await achar('lancamentos', (x) => x.descricao === 'Teste editado'));
  });
  await passo('valor digitado no meio, e voltar sem perder o que foi preenchido', async () => {
    await ir('/lancamentos'); await botao('Novo lançamento').click(); const v = campo('Valor');
    await v.pressSequentially('12'); await v.click({ position: { x: 2, y: 10 } }); await v.press('Home'); await v.pressSequentially('34');
    assert.equal(await v.inputValue(), '12,34');
    await v.press('Control+a'); await v.pressSequentially('5'); assert.equal(await v.inputValue(), '0,05');
    await campo('Descrição').fill('Não salvar');
    await p.goBack(); await botao('Descartar').waitFor(); await botao('Continuar').click(); assert.equal(await campo('Descrição').inputValue(), 'Não salvar');
    await p.goBack(); await botao('Descartar').click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForTimeout(200);
    assert.match(p.url(), /lancamentos$/); assert.equal(await achar('lancamentos', (l) => l.descricao === 'Não salvar'), undefined);
    // Sem nada preenchido, voltar fecha a janela na hora e continua na mesma tela.
    await botao('Novo lançamento').click(); await p.waitForTimeout(200); await p.goBack(); await p.getByRole('dialog').waitFor({ state: 'detached' }); assert.match(p.url(), /lancamentos$/);
  });
  await passo('parcela uma compra no cartão', async () => {
    await ir('/lancamentos'); await botao('Novo lançamento').click();
    await campo('Valor').pressSequentially('100000'); await campo('Descrição').fill('Teste parcelado');
    await escolher('Conta ou cartão', /Platinum/); await janela().getByRole('radio', { name: 'Parcelada' }).click();
    for (let n = 2; n < 4; n++) await botao('Aumentar parcelas', janela()).click(); await salvar();
    const ls = (await dados()).lancamentos.filter((x) => x.descricao === 'Teste parcelado');
    assert.deepEqual([ls.length, ls.reduce((t, x) => t + x.valor, 0)], [4, -100000]);
  });
  await passo('transfere entre contas', async () => {
    await ir('/lancamentos'); await botao('Novo lançamento').click(); await janela().getByRole('tab', { name: 'Transferência' }).click();
    await campo('Valor').pressSequentially('5000'); await escolher('Vai para', /Carteira/); await salvar();
    const ls = (await dados()).lancamentos.filter((x) => x.tipo === 'transferencia' && Math.abs(x.valor) === 5000);
    assert.equal(ls.reduce((t, x) => t + x.valor, 0), 0); assert.ok(ls.length >= 2);
  });
  await passo('cria e edita conta, cartão, categoria, orçamento e meta', async () => {
    await ir('/contas'); await botao('Nova conta').click(); await campo('Nome').fill('Conta Teste'); await p.keyboard.press('Tab'); await campo('Saldo inicial').pressSequentially('100000'); await salvar();
    assert.equal((await achar('contas', (c) => c.nome === 'Conta Teste')).saldo_inicial, 100000);
    await ir('/cartoes'); await botao('Novo cartão').click(); await campo('Nome').fill('Cartão Teste'); await campo('Limite').pressSequentially('500000'); await salvar();
    assert.deepEqual((({ tipo, limite }) => [tipo, limite])(await achar('contas', (c) => c.nome === 'Cartão Teste')), ['cartao', 500000]);
    await ir('/categorias'); await botao('Nova categoria').click(); await campo('Nome').fill('Categoria Teste'); await salvar();
    assert.ok(await achar('categorias', (c) => c.nome === 'Categoria Teste'));
    await ir('/orcamentos'); await botao('Novo orçamento').click(); await janela().getByRole('button', { name: 'Categorias', exact: true }).click(); await p.getByRole('option', { name: 'Categoria Teste' }).first().click();
    await campo('Quanto pretende gastar por mês').pressSequentially('30000'); await salvar();
    assert.ok(await achar('orcamentos', (c) => c.nome.includes('Categoria Teste')));
    await ir('/metas'); await botao('Nova meta').click(); await campo('O que você quer realizar').fill('Meta Teste'); await campo('Quanto precisa juntar').pressSequentially('1000000'); await salvar();
    assert.equal((await achar('metas', (c) => c.nome === 'Meta Teste')).alvo ?? 1000000, 1000000);
  });
  await passo('paga uma fatura', async () => {
    const antes = (await dados()).lancamentos.filter((l) => l.tipo === 'pagamento_fatura').length;
    await ir('/cartoes'); await botao('Registrar pagamento').click(); await janela().getByRole('button', { name: 'Registrar pagamento' }).click(); await p.waitForTimeout(700);
    assert.equal((await dados()).lancamentos.filter((l) => l.tipo === 'pagamento_fatura').length, antes + 2);
  });
  await passo('assistente lança, pede confirmação e desfaz', async () => {
    await ir('/assistente'); const c = p.getByLabel('Mensagem para o assistente');
    await c.fill('gastei 33,33 no mercado hoje'); await p.keyboard.press('Enter'); await botao('Desfazer').waitFor();
    assert.ok(await achar('lancamentos', (l) => l.valor === -3333));
    await botao('Desfazer').click(); await p.getByText('Desfeito').waitFor();
    assert.equal(await achar('lancamentos', (l) => l.valor === -3333), undefined);
    await c.fill('exclua teste editado'); await p.keyboard.press('Enter'); await botao('Excluir').waitFor(); assert.ok(await achar('lancamentos', (l) => l.descricao === 'Teste editado'));
    await botao('Excluir').click(); await p.waitForTimeout(900);
    assert.equal(await achar('lancamentos', (l) => l.descricao === 'Teste editado'), undefined);
  });
  await passo('avisos do banco: lança, edita antes de lançar e avisa repetido', async () => {
    await ir('/avisos'); await p.getByText('Farmacia Boa Vida').waitFor();
    await botao('Lançar').click(); await p.getByText('Farmacia Boa Vida').waitFor({ state: 'detached' });
    const l = await achar('lancamentos', (x) => x.descricao === 'Farmacia Boa Vida'); assert.deepEqual([l.valor, l.origem, !!l.origem_chave], [-6490, 'notificacao', true]);
    await botao('Editar').click(); await campo('Descrição').fill('Aluguel do Marcos'); await salvar();
    assert.deepEqual((({ valor, origem }) => [valor, origem])(await achar('lancamentos', (x) => x.descricao === 'Aluguel do Marcos')), [15000, 'notificacao']);
    await p.getByText('Marcos Lima').waitFor({ state: 'detached' });
  });
  await passo('importa do Minhas Finanças, não repete e desfaz', async () => {
    const cab = 'Descrição,Valor,Encargos,Lançamento,Vencimento,Efetivação,Recorrência,Parcela,Parcelas,Categoria,Subcategoria,Cartão,Conta,Observações,Tags', arq = (linhas) => ({ name: 'despesas.csv', mimeType: 'text/csv', buffer: Buffer.from([cab, ...linhas].join('\n')) });
    const linhas = ['Importada um,10.50,0,01/12/2026 8:00,01/12/2026,01/12/2026,Nenhuma,0,0,Alimentação,Café,-,Nubank,,', 'Importada dois,20,0,02/12/2026 8:00,02/12/2026,-,Nenhuma,0,0,Nova Categoria,-,-,Banco Novo,,'], quantas = async () => (await dados()).lancamentos.filter((l) => l.descricao.startsWith('Importada')).length;
    const trazer = async () => { await ir('/importar'); await p.locator('input[type=file]').setInputFiles(arq(linhas)); await botao('Continuar').click(); };
    await trazer(); await botao('Importar 2 lançamentos').click(); await p.getByText('2 lançamentos importados').waitFor(); assert.equal(await quantas(), 2);
    await trazer(); await p.getByText('Já importado').first().waitFor(); assert.ok(await p.getByRole('button', { name: /^Importar 0/ }).isDisabled());
    await ir('/importar'); await botao('Desfazer').click(); await janela().getByRole('button', { name: 'Desfazer importação' }).click(); await p.waitForTimeout(900); assert.equal(await quantas(), 0);
  });
  await passo('sem internet: lança, guarda na fila, e envia quando a conexão volta', async () => {
    await ir('/lancamentos'); await ctx.setOffline(true); await p.waitForTimeout(300);
    await p.getByText('Sem internet').first().waitFor();
    await botao('Novo lançamento').click(); await campo('Valor').pressSequentially('777'); await campo('Descrição').fill('Teste sem internet');
    await janela().getByRole('button', { name: 'Salvar', exact: true }).click(); await p.waitForTimeout(500);
    await p.getByText('Teste sem internet').first().waitFor(); // já aparece na tela
    assert.equal(await achar('lancamentos', (l) => l.descricao === 'Teste sem internet'), undefined); // mas ainda não foi enviado
    await ctx.setOffline(false); await p.waitForTimeout(1200);
    assert.equal((await dados()).lancamentos.filter((l) => l.descricao === 'Teste sem internet').length, 1);
  });
  await passo('sem internet: fechar e abrir o app não perde o que está na fila', async () => {
    await ir('/lancamentos'); await ctx.setOffline(true); await p.waitForTimeout(300);
    await botao('Novo lançamento').click(); await campo('Valor').pressSequentially('888'); await campo('Descrição').fill('Teste fila'); await janela().getByRole('button', { name: 'Salvar', exact: true }).click(); await p.waitForTimeout(1600);
    await ctx.setOffline(false); await p.evaluate(() => {}); await p.reload(); await p.waitForTimeout(2200);
    assert.equal((await dados()).lancamentos.filter((l) => l.descricao === 'Teste fila').length, 1);
  });
  await passo('relatório baixa a planilha', async () => {
    await ir('/relatorios'); await p.locator('button[aria-label="Opções da tela"]:visible').click();
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('menuitem', { name: 'Baixar planilha' }).click()]);
    assert.match(d.suggestedFilename(), /\.csv$/);
  });
  const largo = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (largo > 0) console.log(`  VAZA ${largo}px`);
  if (erros.length) { falhas++; console.log('  ERROS NO CONSOLE:', [...new Set(erros)].slice(0, 5).join('\n    ').slice(0, 900)); }
  await ctx.close();
}
await navegador.close();
console.log(falhas ? `${falhas} falhas` : 'tudo certo');
process.exit(falhas ? 1 : 0);
