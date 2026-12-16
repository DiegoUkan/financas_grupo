import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Monta o sw.js com a lista de arquivos desta versão. */
const semInternet = (): Plugin => ({
  name: 'sem-internet', apply: 'build',
  generateBundle(_, pacote) {
    const arquivos = [...Object.keys(pacote).filter((n) => n !== 'index.html' && !n.endsWith('.map')).map((n) => `/${n}`), '/manifest.webmanifest', '/icone.svg', '/icone-192.png'].sort();
    const modelo = readFileSync('app/offline/sw.js', 'utf8'), versao = createHash('sha256').update(modelo + arquivos.join() + readFileSync('index.html', 'utf8')).digest('hex').slice(0, 12);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: modelo.replace('__VERSAO__', versao).replace('/* __ARQUIVOS__ */ []', JSON.stringify(arquivos)) });
  },
});

/** Arquivos de uma pasta, com caminho relativo separado por /, em ordem. */
const listar = (raiz: string, pasta = ''): string[] => readdirSync(path.join(raiz, pasta), { withFileTypes: true })
  .flatMap((e) => { const p = pasta ? `${pasta}/${e.name}` : e.name; return e.isDirectory() ? listar(raiz, p) : [p]; }).sort();

/**
 * Impressão da parte Android: o que só um APK novo traz (código Java, permissões, recursos e versões do Capacitor).
 * Igual no Windows e no Linux: quebras de linha viram \n antes de contar.
 */
export function parteNativa() {
  const base = 'android/app/src/main';
  if (!existsSync(base)) return null;
  const arquivos = [...['java', 'res'].flatMap((d) => listar(`${base}/${d}`).map((p) => `${base}/${d}/${p}`)), `${base}/AndroidManifest.xml`, 'android/app/build.gradle', 'android/build.gradle', 'android/variables.gradle']
    .filter((p) => existsSync(p) && !p.endsWith('res/xml/config.xml')); // config.xml é refeito pelo cap sync
  const h = createHash('sha256');
  for (const p of arquivos) { const b = readFileSync(p); h.update(p).update(/\.(java|xml|gradle)$/.test(p) ? b.toString('utf8').replaceAll('\r\n', '\n') : b); }
  const trava = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version?: string }> };
  h.update(JSON.stringify(Object.entries(trava.packages).filter(([n]) => /^node_modules\/@capacitor\/[^/]+$/.test(n)).map(([n, x]) => [n, x.version]).sort()));
  return h.digest('hex').slice(0, 12);
}

/**
 * Escreve dist/versao.json: é por ele que o app do Android sabe que o site tem versão nova e o que baixar.
 * No GitHub, o APK montado antes fica em servidor/Financas.apk e vai junto para o site.
 */
const versaoDoApp = (): Plugin => ({
  name: 'versao-do-app', apply: 'build',
  closeBundle() {
    const saida = 'dist', apk = existsSync('servidor/Financas.apk');
    const arquivos = listar(saida).filter((p) => p !== 'versao.json' && p !== 'sw.js' && !p.endsWith('.map') && !p.endsWith('.apk'))
      .map((p): [string, number, string] => { const b = readFileSync(path.join(saida, p)); return [p, b.length, createHash('sha256').update(b).digest('hex')]; });
    const versao = createHash('sha256').update(JSON.stringify(arquivos)).digest('hex').slice(0, 12);
    if (apk) copyFileSync('servidor/Financas.apk', path.join(saida, 'Financas.apk'));
    writeFileSync(path.join(saida, 'versao.json'), JSON.stringify({ versao, data: new Date().toISOString(), nativo: parteNativa(), apk, arquivos }));
  },
});

export default defineConfig(({ mode }) => {
  // O .env.local também guarda a chave de administrador. Só estes dois valores, que são públicos,
  // entram no app; a chave nunca pode aparecer aqui.
  const env = loadEnv(mode, import.meta.dirname, 'APPWRITE_');
  return {
    plugins: [react(), tailwindcss(), semInternet(), versaoDoApp()],
    publicDir: 'publico',
    define: {
      'import.meta.env.VITE_APPWRITE_ENDPOINT': JSON.stringify(env.APPWRITE_ENDPOINT ?? ''),
      'import.meta.env.VITE_APPWRITE_PROJETO': JSON.stringify(env.APPWRITE_PROJETO ?? ''),
    },
    server: { port: 5173, strictPort: true },
  };
});
