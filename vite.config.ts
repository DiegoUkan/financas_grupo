import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

export default defineConfig(({ mode }) => {
  // O .env.local também guarda a chave de administrador. Só estes dois valores, que são públicos,
  // entram no app; a chave nunca pode aparecer aqui.
  const env = loadEnv(mode, import.meta.dirname, 'APPWRITE_');
  return {
    plugins: [react(), tailwindcss(), semInternet()],
    publicDir: 'publico',
    define: {
      'import.meta.env.VITE_APPWRITE_ENDPOINT': JSON.stringify(env.APPWRITE_ENDPOINT ?? ''),
      'import.meta.env.VITE_APPWRITE_PROJETO': JSON.stringify(env.APPWRITE_PROJETO ?? ''),
    },
    server: { port: 5173, strictPort: true },
  };
});
