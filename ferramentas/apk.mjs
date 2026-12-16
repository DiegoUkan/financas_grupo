// npm run apk   monta o app do Android e deixa o arquivo pronto em apk/Financas.apk
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

const FERRAMENTAS = 'E:\\Programas\\Android', env = { ...process.env }, raiz = path.join(import.meta.dirname, '..'), android = path.join(raiz, 'android');
if (!env.JAVA_HOME) { const jdk = existsSync(`${FERRAMENTAS}\\jdk`) && readdirSync(`${FERRAMENTAS}\\jdk`).find((n) => n.startsWith('jdk-21')); if (!jdk) { console.error('Não achei o Java 21. Veja o passo 5 do INSTALACAO.md.'); process.exit(1); } env.JAVA_HOME = `${FERRAMENTAS}\\jdk\\${jdk}`; }
if (!env.GRADLE_USER_HOME && existsSync(FERRAMENTAS)) env.GRADLE_USER_HOME = `${FERRAMENTAS}\\gradle`;
const rodar = (c, cwd = raiz) => execSync(c, { cwd, env, stdio: 'inherit' });
// Endereço do site, para o app saber de onde vêm as versões novas. Só esta linha do .env.local é lida.
const local = path.join(raiz, '.env.local'), site = process.env.ENDERECO_DO_APP ?? (existsSync(local) ? /^ENDERECO_DO_APP=(.+)$/m.exec(readFileSync(local, 'utf8'))?.[1]?.trim() : undefined);
if (site) env.VITE_ENDERECO_DO_APP = site; else console.log('Sem ENDERECO_DO_APP no .env.local: este APK não vai achar versões novas no site.');
// Cresce a cada commit, para o Android aceitar instalar por cima da versão anterior.
const codigo = execSync('git rev-list --count HEAD', { cwd: raiz }).toString().trim();

rodar('npm run android');
rmSync(path.join(android, 'app/build/outputs/apk/release'), { recursive: true, force: true });
rodar(`${process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew'} assembleRelease --console=plain -q -PcodigoDaVersao=${codigo}`, android);
mkdirSync(path.join(raiz, 'apk'), { recursive: true });
const destino = path.join(raiz, 'apk', 'Financas.apk');
copyFileSync(path.join(android, 'app/build/outputs/apk/release/app-release.apk'), destino);
console.log(`\nPronto: apk/Financas.apk (${(statSync(destino).size / 1048576).toFixed(1)} MB), assinado com ${existsSync(path.join(android, 'assinatura.properties')) ? 'a sua chave' : 'a chave de teste deste PC'}.`);
