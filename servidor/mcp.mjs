// Porta de entrada do MCP: recebe o pedido da IA e repassa à função do Appwrite. Não guarda nem registra nada.
import { createServer } from 'node:http';

const { APPWRITE_ENDPOINT, APPWRITE_PROJETO, PORTA = '8096' } = process.env, LIMITE = 200_000;
if (!APPWRITE_ENDPOINT || !APPWRITE_PROJETO) { console.error('Faltam APPWRITE_ENDPOINT e APPWRITE_PROJETO.'); process.exit(1); }

createServer(async (req, res) => {
  const responder = (codigo, json, topo = {}) => { res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...topo }); res.end(json === null ? undefined : JSON.stringify(json)); };
  const erro = (codigo, message, topo) => responder(codigo, { jsonrpc: '2.0', id: null, error: { code: -32000, message } }, topo);
  try {
    if (req.method !== 'POST') return erro(405, 'Use POST.', { allow: 'POST' });
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) return erro(401, 'Falta o token. Crie um no app, em Ajustes.');
    let corpo = '';
    req.setEncoding('utf8');
    for await (const parte of req) { corpo += parte; if (corpo.length > LIMITE) return erro(413, 'Pedido grande demais.', { connection: 'close' }); }
    let pedido;
    try { pedido = JSON.parse(corpo); } catch { return responder(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido.' } }); }
    const r = await fetch(`${APPWRITE_ENDPOINT}/functions/financas/executions`, {
      method: 'POST', signal: AbortSignal.timeout(35_000), headers: { 'content-type': 'application/json', 'x-appwrite-project': APPWRITE_PROJETO, 'user-agent': 'financas-mcp' },
      body: JSON.stringify({ path: '/mcp', method: 'POST', async: false, body: JSON.stringify({ token, pedido }) }),
    });
    if (r.status === 404) return erro(503, 'A função do servidor ainda não foi publicada.');
    if (r.status === 429) return erro(429, 'Muitos pedidos seguidos. Espere um minuto.');
    if (!r.ok) return erro(502, 'O servidor não respondeu.');
    const x = await r.json(), j = JSON.parse(x.responseBody || 'null');
    if (x.responseStatusCode !== 200 || !j) return erro(x.responseStatusCode === 401 || x.responseStatusCode === 403 ? x.responseStatusCode : 502, j?.erro ?? 'O servidor não conseguiu concluir.');
    responder(j.http, j.json);
  } catch { if (!res.headersSent) erro(502, 'O servidor não respondeu.'); }
}).listen(Number(PORTA), '127.0.0.1', () => console.log('MCP pronto.'));
