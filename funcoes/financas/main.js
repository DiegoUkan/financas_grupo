import { Client, Query, TablesDB, Teams, Users } from 'node-appwrite';
import { atender, criarAppwrite } from './mcp.js'; // montado por funcoes/publicar.ts a partir de app/dados
import { criarTratador } from './tratador.js';

export default async ({ req, res, error }) => {
  // Chave temporária que o próprio Appwrite entrega à função, só com as permissões dela.
  const cliente = new Client().setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT).setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID).setKey(req.headers['x-appwrite-key'] ?? '');
  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT, projeto = process.env.APPWRITE_FUNCTION_PROJECT_ID, users = new Users(cliente);
  // Age com um passe curto da própria pessoa: as permissões de cada linha continuam valendo. O passe nunca sai daqui.
  const atenderMcp = async (pedido, e) => {
    const [pessoa, { jwt }] = await Promise.all([users.get({ userId: e.pessoaId }), users.createJWT({ userId: e.pessoaId, duration: 120 })]);
    return atender(pedido, { ...e, nome: pessoa.name || 'Pessoa', s: criarAppwrite(endpoint, projeto, jwt) });
  };
  const tratar = criarTratador({ atenderMcp, db: new TablesDB(cliente), users, teams: new Teams(cliente), Query, redeLocal: process.env.IA_REDE_LOCAL === 'sim' });
  const r = await tratar(req.path, req.bodyText ?? '', req.headers['x-appwrite-user-id']);
  if (r.falha) error(r.falha.stack ?? String(r.falha)); // nunca registra o corpo: pode ter senha ou chave
  return res.json(r.corpo, r.codigo);
};
