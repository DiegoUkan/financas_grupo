import { Client, Query, TablesDB, Teams, Users } from 'node-appwrite';
import { criarTratador } from './tratador.js';

export default async ({ req, res, error }) => {
  // Chave temporária que o próprio Appwrite entrega à função, só com as permissões dela.
  const cliente = new Client().setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT).setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID).setKey(req.headers['x-appwrite-key'] ?? '');
  const tratar = criarTratador({ db: new TablesDB(cliente), users: new Users(cliente), teams: new Teams(cliente), Query, redeLocal: process.env.IA_REDE_LOCAL === 'sim' });
  const r = await tratar(req.path, req.bodyText ?? '', req.headers['x-appwrite-user-id']);
  if (r.falha) error(r.falha.stack ?? String(r.falha)); // nunca registra o corpo: pode ter senha ou chave
  return res.json(r.corpo, r.codigo);
};
