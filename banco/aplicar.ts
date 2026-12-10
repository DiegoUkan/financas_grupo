// npm run banco           mostra o que falta, sem mexer em nada
// npm run banco:aplicar   cria o que falta
import { Client, Query, TablesDB } from 'node-appwrite';
import { BANCO } from './esquema.ts';
import { sincronizar } from './sincronizar.ts';

const { APPWRITE_ENDPOINT, APPWRITE_PROJETO, APPWRITE_CHAVE } = process.env;
if (!APPWRITE_ENDPOINT || !APPWRITE_PROJETO || !APPWRITE_CHAVE) {
  console.error('Copie .env.exemplo para .env.local e preencha APPWRITE_ENDPOINT, APPWRITE_PROJETO e APPWRITE_CHAVE.');
  process.exit(1);
}
if (!APPWRITE_ENDPOINT.startsWith('https://')) {
  console.error('APPWRITE_ENDPOINT precisa começar com https://, senão a chave viaja aberta pela rede.');
  process.exit(1);
}

const aplicar = process.argv.includes('--aplicar');
const db = new TablesDB(new Client().setEndpoint(APPWRITE_ENDPOINT).setProject(APPWRITE_PROJETO).setKey(APPWRITE_CHAVE));

try {
  const r = await sincronizar(db, { aplicar, avisar: console.log });
  console.log(`\n${r.criados} item(ns) ${aplicar ? 'criado(s)' : 'a criar'}, ${r.diferencas} diferença(s).`);
  if (!aplicar && r.criados) console.log('Nada foi alterado. Para criar: npm run banco:aplicar');
  if (aplicar) {
    // Relatórios dependem de somas no banco, que não existem quando o Appwrite usa MongoDB.
    await db.listRows({ databaseId: BANCO.id, tableId: 'lancamentos', queries: [Query.sum('valor', 'total'), Query.groupBy(['mes_caixa'])] });
    console.log('Somas no banco: funcionando.');
  }
  if (r.diferencas) process.exitCode = 2;
} catch (e) {
  console.error(`\nParou com erro: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
}
