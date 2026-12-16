import { Client, Query, TablesDB, Teams, Users } from 'node-appwrite';
import { atender, criarAppwrite, lancarAviso } from './mcp.js'; // montado por funcoes/publicar.ts a partir de app/dados
import { criarTratador } from './tratador.js';

export default async ({ req, res, error }) => {
  // Chave temporária que o próprio Appwrite entrega à função, só com as permissões dela.
  const cliente = new Client().setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT).setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID).setKey(req.headers['x-appwrite-key'] ?? '');
  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT, projeto = process.env.APPWRITE_FUNCTION_PROJECT_ID, users = new Users(cliente);
  // Age com um passe curto da própria pessoa: as permissões de cada linha continuam valendo. O passe nunca sai daqui.
  const comoPessoa = async (pessoaId) => criarAppwrite(endpoint, projeto, (await users.createJWT({ userId: pessoaId, duration: 120 })).jwt);
  const atenderMcp = async (pedido, e) => {
    const [pessoa, s] = await Promise.all([users.get({ userId: e.pessoaId }), comoPessoa(e.pessoaId)]);
    return atender(pedido, { ...e, nome: pessoa.name || 'Pessoa', s });
  };
  const atenderAviso = async (dados, e) => lancarAviso(dados, { ...e, s: await comoPessoa(e.pessoaId) });
  const tratar = criarTratador({ atenderMcp, atenderAviso, db: new TablesDB(cliente), users, teams: new Teams(cliente), Query, redeLocal: process.env.IA_REDE_LOCAL === 'sim' });
  const r = await tratar(req.path, req.bodyText ?? '', req.headers['x-appwrite-user-id']);
  if (r.falha) error(r.falha.stack ?? String(r.falha)); // nunca registra o corpo: pode ter senha ou chave
  return res.json(r.corpo, r.codigo);
};
