// Fotografa telas da demonstração para conferência. Uso: node ferramentas/fotos.mjs <pasta> <nome:rota:tamanho[:escuro]> ...
// Precisa de `npm run demo` rodando. Usa o Edge instalado, sem baixar navegador.
import { chromium } from 'playwright-core';

const [pasta, ...pedidos] = process.argv.slice(2), TAMANHOS = { celular: [390, 844], pc: [1440, 900], tablet: [820, 1100] };
const navegador = await chromium.launch({ channel: 'msedge' });
for (const pedido of pedidos) {
  const [nome, rota, tamanho, modo, passos] = pedido.split('|'), [width, height] = TAMANHOS[tamanho];
  const ctx = await navegador.newContext({ viewport: { width, height }, deviceScaleFactor: tamanho === 'celular' ? 2 : 1, hasTouch: tamanho === 'celular', isMobile: tamanho === 'celular', colorScheme: modo?.includes('escuro') ? 'dark' : 'light', locale: 'pt-BR' });
  const p = await ctx.newPage(), erros = []; p.setDefaultTimeout(3000);
  p.on('console', (m) => m.type() === 'error' && erros.push(m.text())); p.on('pageerror', (e) => erros.push(String(e)));
  await p.goto(`http://localhost:5173${rota}`, { timeout: 20000 }); await p.waitForTimeout(1600);
  for (const x of (passos ?? '').split(';').filter(Boolean)) {
    const [acao, alvo, texto] = x.split('=');
    try {
    if (acao === 'clicar') await p.getByRole('button', { name: alvo, exact: texto === 'exato' }).first().click();
    else if (acao === 'texto') await p.getByText(alvo).first().click();
    else if (acao === 'digitar') await p.getByLabel(alvo).first().fill(texto);
    else if (acao === 'tecla') await p.keyboard.press(alvo);
    else if (acao === 'arquivo') await p.locator('input[type=file]').first().setInputFiles(alvo.split(','));
    else if (acao === 'rolar') await p.evaluate((y) => scrollTo(0, y), Number(alvo));
    } catch { console.log(nome, 'NAO ACHEI', x); }
    await p.waitForTimeout(450);
  }
  const largo = await p.evaluate((w) => Math.max(innerWidth, document.documentElement.scrollWidth) - w, width);
  await p.screenshot({ path: `${pasta}/${nome}.png`, fullPage: modo?.includes('inteira') });
  console.log(nome, largo > 0 ? `VAZA ${largo}px na largura` : 'ok', erros.length ? `ERROS: ${erros.slice(0, 3).join(' | ').slice(0, 600)}` : '');
  await ctx.close();
}
await navegador.close();
