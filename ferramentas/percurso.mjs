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
  const foto = async (nome) => process.env.FOTOS && (await p.waitForTimeout(400), p.screenshot({ path: `${process.env.FOTOS}/${nome}-${tamanho}.png` }));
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
  await passo('extrato: cores, barra de pendente, efetivar, e a transferência vista das duas contas', async () => {
    const linha = (t) => p.locator('main li').filter({ hasText: t }).first(), cor = async (t) => linha(t).locator('.num').last().evaluate((e) => (e.classList.contains('text-verde') ? 'verde' : e.classList.contains('text-vermelho') ? 'vermelho' : 'neutra'));
    await ir('/lancamentos'); await botao('Novo lançamento').click(); await janela().getByRole('tab', { name: 'Transferência' }).click();
    await campo('Valor').pressSequentially('4321'); await janela().getByLabel(/^Descrição/).first().fill('Teste dois lados'); await escolher('Sai de', /Nubank/); await escolher('Vai para', /Reserva/); await salvar();
    await ir('/lancamentos?conta=nubank'); assert.equal(await cor('Teste dois lados'), 'vermelho'); assert.match(await linha('Teste dois lados').innerText(), /Foi para Reserva[\s\S]*-R\$\s43,21/);
    await ir('/lancamentos?conta=reserva'); assert.equal(await cor('Teste dois lados'), 'verde'); assert.match(await linha('Teste dois lados').innerText(), /Veio de Nubank/);
    await ir('/lancamentos?situacao=pendentes'); const efetivar = p.getByRole('button', { name: /^Efetivar/ }).first(), nome = (await efetivar.getAttribute('aria-label')).replace('Efetivar ', '');
    const pendentes = async () => (await dados()).lancamentos.filter((l) => l.descricao === nome && !l.efetivado_em).length, antes = await pendentes();
    await efetivar.click(); await p.waitForTimeout(500); assert.equal(await p.getByRole('dialog').count(), 0); assert.equal(await pendentes(), antes - 1);
    await botao('Desfazer').click(); await p.waitForTimeout(500); assert.equal(await pendentes(), antes);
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
  await passo('menu do cartão: estorna, reajusta, move, parcela, e mostra histórico, evolução e categorias', async () => {
    const abrirMenu = async (item) => { await ir('/cartoes'); await p.getByRole('button', { name: 'Opções de Itaú Platinum' }).click(); await p.getByRole('menuitem', { name: item, exact: true }).click(); await janela().waitFor(); await p.waitForTimeout(400); };
    const doCartao = async () => (await dados()).lancamentos.filter((l) => l.conta_id === 'cartao-itau'), id = (await achar('contas', (c) => c.nome === 'Itaú Platinum')).id, mes = await p.evaluate(() => new Date().toLocaleDateString('sv').slice(0, 7));
    const fatura = async (m = mes) => (await dados()).lancamentos.filter((l) => l.conta_id === id && l.mes_caixa === m && l.tipo !== 'pagamento_fatura').reduce((s, l) => s - l.valor, 0), fechar = () => p.getByRole('dialog').waitFor({ state: 'detached' });
    await abrirMenu('Estornar'); await campo('Valor').pressSequentially('1500'); await campo('Descrição').fill('Teste estorno'); await salvar();
    const e = await achar('lancamentos', (l) => l.descricao === 'Teste estorno'); assert.deepEqual([e.valor, e.tipo, e.conta_id], [1500, 'despesa', id]);
    await abrirMenu('Reajustar fatura'); const v = campo('Qual o valor real da fatura?'); await v.press('Control+a'); await v.pressSequentially('123456'); await janela().getByRole('button', { name: 'Reajustar', exact: true }).click(); await fechar(); await p.waitForTimeout(400); assert.equal(await fatura(), 123456);
    await abrirMenu('Mover para o próximo vencimento'); const caixa = janela().getByRole('checkbox').nth(1), n = await janela().getByRole('checkbox').count(), antes = await fatura(); await caixa.check(); await botao(/^Mover para/, janela()).click(); await fechar(); await p.waitForTimeout(400);
    assert.notEqual(await fatura(), antes); await abrirMenu('Mover para o próximo vencimento'); assert.equal(await janela().getByRole('checkbox').count(), n - 1); await foto('mover-fatura'); await p.keyboard.press('Escape'); await fechar();
    const total = await fatura(), jaPago = (await dados()).lancamentos.filter((l) => l.conta_id === id && l.mes_caixa === mes && l.tipo === 'pagamento_fatura').reduce((s, l) => s + l.valor, 0);
    if (total > jaPago) { await abrirMenu('Parcelar fatura'); await botao('Aumentar parcelas', janela()).click(); await foto('parcelar-fatura'); await janela().getByRole('button', { name: 'Parcelar', exact: true }).click(); await fechar(); await p.waitForTimeout(400); assert.equal(await fatura(), jaPago); assert.equal((await dados()).lancamentos.filter((l) => /parcelada$/.test(l.descricao) && l.parcela).length, 3); }
    await abrirMenu('Histórico de faturas'); await foto('historico'); assert.ok(await janela().getByRole('button', { name: /^Opções da fatura/ }).count() > 2); await janela().getByRole('radio', { name: 'Evolução' }).click(); await janela().getByText('Média por fatura').waitFor(); await p.keyboard.press('Escape'); await fechar();
    await abrirMenu('Gráfico por categorias'); await janela().getByRole('button', { name: 'Anterior' }).click(); await janela().getByText(/%$/).first().waitFor(); await p.keyboard.press('Escape'); await fechar();
    assert.ok((await doCartao()).every((l) => l.mes_caixa === l.vence_em.slice(0, 7)));
  });
  await passo('troca o dia do cartão: só as faturas abertas andam', async () => {
    const d0 = await dados(), c0 = d0.contas.find((c) => c.nome === 'Itaú Platinum'), hoje = await p.evaluate(() => new Date().toLocaleDateString('sv')), passadas = (d) => d.lancamentos.filter((l) => l.conta_id === c0.id && l.mes_caixa < hoje.slice(0, 7)).map((l) => l.id + l.vence_em).sort().join();
    await ir('/cartoes'); await p.getByRole('button', { name: 'Opções de Itaú Platinum' }).click(); await p.getByRole('menuitem', { name: 'Editar cartão' }).click(); await campo('Vence no dia').fill('25'); await janela().getByText('A mudança vale daqui para a frente').waitFor(); await salvar();
    const d = await dados(), longe = d.lancamentos.filter((l) => l.conta_id === c0.id && l.mes_caixa > hoje.slice(0, 7).replace(/..$/, (m) => String(Number(m) + 1).padStart(2, '0')));
    assert.equal(passadas(d), passadas(d0)); assert.ok(d.faturas.filter((f) => f.conta_id === c0.id).length > 2); assert.ok(longe.every((l) => Number(l.vence_em.slice(8)) >= 25));
  });
  await passo('menu da conta: detalhes, reajuste, conciliação com arquivo e troca de logo', async () => {
    const abrirMenu = async (item) => { await ir('/contas'); await p.getByRole('button', { name: 'Opções de Nubank' }).click(); await p.getByRole('menuitem', { name: item, exact: true }).click(); await janela().waitFor(); await p.waitForTimeout(400); };
    await abrirMenu('Detalhes'); await janela().getByText('Resultado do mês').waitFor(); await p.keyboard.press('Escape');
    await abrirMenu('Reajustar saldo'); const v = campo('Saldo que aparece no banco agora'); await v.press('Control+a'); await v.pressSequentially('777700'); await janela().getByRole('button', { name: 'Ajustar', exact: true }).click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForTimeout(400);
    assert.ok(await achar('lancamentos', (l) => l.tipo === 'ajuste' && l.conta_id === 'nubank')); assert.match(await p.locator('main li').filter({ has: p.getByRole('heading', { name: 'Nubank', exact: true }) }).innerText(), /7\.777,00/);
    const d = await dados(), hoje = await p.evaluate(() => new Date().toLocaleDateString('sv')), l = d.lancamentos.find((x) => x.conta_id === 'nubank' && x.efetivado_em?.startsWith(hoje.slice(0, 7)) && x.tipo !== 'ajuste');
    await abrirMenu('Realizar conciliação'); const csv = ['Data,Valor,Identificador,Descrição', [l.efetivado_em.split('-').reverse().join('/'), (l.valor / 100).toFixed(2), 'a', l.descricao].join(), [hoje.split('-').reverse().join('/'), '-12.34', 'b', 'Tarifa do banco'].join()].join('\n');
    await janela().locator('input[type=file]').setInputFiles({ name: 'extrato.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await janela().getByText(/^1 bate\. 1 só no banco/).waitFor(); await foto('conciliacao');
    await botao(/^Lançar Tarifa do banco/, janela()).click(); await p.waitForTimeout(700); const nova = await achar('lancamentos', (x) => x.descricao === 'Tarifa do banco'); assert.deepEqual([nova.valor, nova.tipo, nova.conta_id], [-1234, 'despesa', 'nubank']); await p.keyboard.press('Escape');
    await abrirMenu('Editar conta'); await botao('Trocar logo, ícone ou cor', janela()).click(); await janela().getByRole('radio', { name: 'Inter', exact: true }).click(); await salvar(); assert.equal((await achar('contas', (c) => c.id === 'nubank')).icone, 'banco:inter');
    await abrirMenu('Editar conta'); await botao('Trocar logo, ícone ou cor', janela()).click(); await botao('Voltar ao automático', janela()).click(); await salvar(); assert.equal((await achar('contas', (c) => c.id === 'nubank')).icone, null);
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
  const cab = 'Descrição,Valor,Encargos,Lançamento,Vencimento,Efetivação,Recorrência,Parcela,Parcelas,Categoria,Subcategoria,Cartão,Conta,Observações,Tags', arq = (linhas) => ({ name: 'despesas.csv', mimeType: 'text/csv', buffer: Buffer.from([cab, ...linhas].join('\n')) });
  await passo('importa do Minhas Finanças, não repete e desfaz', async () => {
    const linhas = ['Importada um,10.50,0,01/12/2026 8:00,01/12/2026,01/12/2026,Nenhuma,0,0,Alimentação,Café,-,Nubank,,', 'Importada dois,20,0,02/12/2026 8:00,02/12/2026,-,Nenhuma,0,0,Nova Categoria,-,-,Banco Novo,,'], quantas = async () => (await dados()).lancamentos.filter((l) => l.descricao.startsWith('Importada')).length;
    const trazer = async () => { await ir('/importar'); await p.locator('input[type=file]').setInputFiles(arq(linhas)); await botao('Continuar').click(); };
    await trazer(); await botao('Importar 2 lançamentos').click(); await p.getByText('2 lançamentos importados').waitFor(); assert.equal(await quantas(), 2);
    await trazer(); await p.getByText('Já importado').first().waitFor(); assert.ok(await p.getByRole('button', { name: /^Importar 0/ }).isDisabled());
    await ir('/importar'); await botao('Desfazer').click(); await janela().getByRole('button', { name: 'Desfazer importação' }).click(); await p.waitForTimeout(900); assert.equal(await quantas(), 0);
  });
  await passo('move a conta para outro espaço, importa sem criar de novo, e traz de volta', async () => {
    const mover = async (para) => { await ir('/contas'); await p.getByRole('button', { name: 'Opções de Itaú' }).click(); await p.getByRole('menuitem', { name: 'Mover para outro espaço' }).click(); await janela().getByText(`para ${para}`).first().waitFor(); await foto('mover-conta'); await botao(`Mover para ${para}`).click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); };
    const daConta = async () => { const d = await dados(), ls = d.lancamentos.filter((l) => l.conta_id === 'itau'); return { n: ls.length, soma: ls.reduce((t, l) => t + l.valor, 0), espacos: [...new Set([...ls, ...d.series.filter((x) => x.conta_id === 'itau'), ...d.contas.filter((c) => c.id === 'itau')].map((x) => x.espaco_id))], nomes: ls.map((l) => d.categorias.find((c) => c.id === l.categoria_id)?.nome).sort().join() }; };
    // Vendo só a Casa: a conta sai da tela ao ir para a Empresa.
    const ver = async (...ids) => { await p.evaluate((x) => sessionStorage.setItem('visao', JSON.stringify(x)), ids); };
    await ver('casa'); const antes = await daConta(); await mover('Empresa');
    assert.deepEqual(await daConta(), { ...antes, espacos: ['empresa'] }); assert.equal(await p.getByRole('heading', { name: 'Itaú', exact: true }).count(), 0);
    const linhas = ['Itaú', 'Nubank'].map((c, i) => `Importada ${i + 3},1${i}.50,0,01/12/2026 8:00,01/12/2026,01/12/2026,Nenhuma,0,0,Alimentação,Café,-,${c},,`);
    await ir('/importar'); await p.locator('input[type=file]').setInputFiles(arq(linhas)); await p.getByText('Esta conta está no espaço Empresa').waitFor(); await foto('importar-conta-de-fora'); await botao('Continuar').click(); await botao('Importar 1 lançamento').waitFor();
    await ver('empresa'); await ir('/contas'); await p.getByRole('heading', { name: 'Itaú', exact: true }).waitFor(); await foto('conta-no-outro-espaco');
    await mover('Casa'); assert.deepEqual(await daConta(), { ...antes, espacos: ['casa'] });
    await ver('casa'); await ir('/contas'); await p.getByRole('heading', { name: 'Itaú', exact: true }).waitFor();
    await p.evaluate(() => sessionStorage.removeItem('visao'));
  });
  await passo('seletor de espaços: soma o espaço do Bruno, que só dá para ver, e volta ao padrão', async () => {
    await ir('/lancamentos'); assert.equal(await p.getByText('Salário Bruno').count(), 0);
    const visao = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('visao') ?? '[]'));
    if (tamanho === 'pc') {
      await p.getByRole('button', { name: /^Espaços na tela/ }).click(); await p.getByText('Ver somados').waitFor(); await foto('seletor-espacos');
      await p.getByRole('menuitemcheckbox', { name: /Pessoal/ }).click(); await p.keyboard.press('Escape');
    } else {
      await botao('Abrir menu').click(); await p.getByRole('heading', { name: 'Ver somados' }).waitFor(); await foto('seletor-espacos');
      await p.getByRole('button', { name: /^Pessoal/ }).click(); await p.keyboard.press('Escape');
    }
    assert.deepEqual((await visao()).sort(), ['bruno', 'casa', 'empresa']);
    await p.waitForTimeout(600); await p.getByText('Salário Bruno').first().click(); await p.waitForTimeout(300);
    assert.equal(await janela().getByRole('button', { name: 'Editar' }).count(), 0, 'no espaço só para ver não há Editar');
    assert.equal(await janela().getByLabel('Valor', { exact: true }).count(), 0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    if (tamanho === 'pc') { await p.getByRole('button', { name: /^Espaços na tela/ }).click(); await p.getByRole('menuitem', { name: 'Voltar ao padrão' }).click(); }
    else { await botao('Abrir menu').click(); await botao('Voltar ao padrão').click(); await p.keyboard.press('Escape'); }
    await p.waitForTimeout(400); assert.equal(await p.getByText('Salário Bruno').count(), 0);
  });
  await passo('espaço vazio: cria, exclui, e não deixa excluir o que tem dados', async () => {
    await ir('/ajustes'); await botao('Novo espaço').click(); await campo('Nome').fill('Teste vazio'); await janela().getByRole('button', { name: 'Criar espaço' }).click();
    await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForTimeout(500);
    await botao('Opções de Empresa').click(); await p.getByRole('menuitem', { name: 'Excluir espaço' }).click();
    await janela().getByText('Empresa ainda não está vazio').waitFor(); await janela().getByText(/Ele tem \d+ conta/).waitFor(); await foto('espaco-com-dados'); await botao('Entendi').click();
    await botao('Opções de Teste vazio').click(); await p.getByRole('menuitem', { name: 'Excluir espaço' }).click();
    await janela().getByText('O espaço está vazio.').waitFor(); await botao('Excluir espaço', janela()).click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await p.waitForTimeout(500);
    assert.equal(await p.getByRole('button', { name: 'Opções de Teste vazio' }).count(), 0);
    assert.ok(!(await dados()).mapa.espacos.some((e) => e.nome === 'Teste vazio'));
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
