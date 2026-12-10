// npm run funcao           confere e mostra o que faria, sem mexer em nada
// npm run funcao:publicar  cria ou atualiza a função "financas" no Appwrite
// A chave do .env.local precisa também dos escopos functions (read e write).
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { AppwriteException, Client, Functions, ProjectKeyScopes, type Runtime } from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';

const { APPWRITE_ENDPOINT, APPWRITE_PROJETO, APPWRITE_CHAVE } = process.env, publicar = process.argv.includes('--publicar'), ID = 'financas';
if (!APPWRITE_ENDPOINT?.startsWith('https://') || !APPWRITE_PROJETO || !APPWRITE_CHAVE) { console.error('Preencha o .env.local com APPWRITE_ENDPOINT (https), APPWRITE_PROJETO e APPWRITE_CHAVE.'); process.exit(1); }
const f = new Functions(new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJETO).setKey(APPWRITE_CHAVE));

/** Junta as regras do app (TypeScript) em um arquivo só, para a função usar as mesmas. */
const montarMcp = (saida: string) => build({ configFile: false, logLevel: 'error', root: import.meta.dirname, ssr: { noExternal: true }, build: { ssr: path.join(import.meta.dirname, 'mcp.entrada.ts'), outDir: saida, emptyOutDir: false, target: 'node20', rollupOptions: { output: { entryFileNames: 'mcp.js', format: 'es' } } } });
if (process.argv.includes('--montar')) { await montarMcp(path.join(import.meta.dirname, '../saida')); process.exit(0); }

try {
  const versoes = (await f.listRuntimes()).runtimes.filter((r) => /^node-/.test(r.$id)).sort((a, b) => parseFloat(b.version) - parseFloat(a.version));
  if (!(parseFloat(versoes[0]?.version ?? '0') >= 20)) throw new Error(`A função precisa do Node 20 ou mais novo, e este Appwrite só tem ${versoes.map((v) => v.$id).join(', ') || 'outras linguagens'}.\nNo .env do Appwrite, acrescente node-22 em _APP_FUNCTIONS_RUNTIMES e rode "docker compose up -d" na pasta dele.`);
  const existe = await f.get({ functionId: ID }).then(() => true, (e) => { if (e instanceof AppwriteException && e.code === 404) return false; throw e; });
  const definicao = {
    functionId: ID, name: 'Finanças', runtime: versoes[0]!.$id as Runtime, entrypoint: 'main.js', commands: 'npm install --omit=dev', timeout: 30, logging: true,
    execute: ['any'], // quem abre um convite ainda não tem conta; cada caminho confere a permissão por dentro
    scopes: [ProjectKeyScopes.UsersRead, ProjectKeyScopes.UsersWrite, ProjectKeyScopes.TeamsRead, ProjectKeyScopes.TeamsWrite, ProjectKeyScopes.RowsRead, ProjectKeyScopes.RowsWrite],
  };
  console.log(`Função "${ID}": ${existe ? 'já existe, seria atualizada' : 'ainda não existe, seria criada'}.\nNode: ${definicao.runtime}\nPermissões dela: ${definicao.scopes.join(', ')}`);
  if (!publicar) { console.log('\nNada foi alterado. Para publicar: npm run funcao:publicar'); process.exit(0); }

  if (existe) await f.update(definicao); else await f.create(definicao);
  const pasta = mkdtempSync(path.join(tmpdir(), 'funcao-')), arquivo = path.join(pasta, 'codigo.tar.gz');
  try {
    for (const a of ['main.js', 'tratador.js', 'package.json']) cpSync(path.join(import.meta.dirname, 'financas', a), path.join(pasta, a));
    await montarMcp(pasta);
    // Caminho relativo: o tar do Git no Windows confunde "C:" com o nome de um computador.
    execFileSync('tar', ['-czf', 'codigo.tar.gz', 'main.js', 'tratador.js', 'mcp.js', 'package.json'], { cwd: pasta });
    const d = await f.createDeployment({ functionId: ID, code: InputFile.fromPath(arquivo, 'codigo.tar.gz'), activate: true });
    process.stdout.write('Montando no servidor');
    for (let i = 0; i < 60; i++) {
      const s = await f.getDeployment({ functionId: ID, deploymentId: d.$id });
      if (s.status === 'ready') { console.log('\nPublicada.'); break; }
      if (s.status === 'failed') throw new Error(`O servidor não conseguiu montar a função:\n${s.buildLogs}`);
      process.stdout.write('.'); await new Promise((r) => setTimeout(r, 3000));
    }
  } finally { rmSync(pasta, { recursive: true, force: true }); }
} catch (e) { console.error(`\nParou com erro: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; }
