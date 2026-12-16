// Parte do sistema que precisa de segredo: falar com a IA sem expor a chave, e convidar pessoas.
// Tudo chega aqui por dependência, para poder ser testado sem servidor.
import { createHash, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const BANCO = 'financas', LIMITE_CORPO = 300_000, ESPERA = 27_000; // o Appwrite encerra a execução em 30 segundos
export class Recusa extends Error { constructor(codigo, texto) { super(texto); this.codigo = codigo; } }

const internos = new BlockList();
for (const [ip, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) internos.addSubnet(ip, n, 'ipv4');
for (const [ip, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]]) internos.addSubnet(ip, n, 'ipv6');
export const ehInterno = (ip) => { const v4 = ip.toLowerCase().startsWith('::ffff:') ? ip.slice(7) : ip; return isIP(v4) === 4 ? internos.check(v4, 'ipv4') : isIP(v4) === 6 ? internos.check(v4, 'ipv6') : true; };

/** Aceita o endereço com ou sem /chat/completions no fim. */
export function arrumarUrl(texto) {
  let u;
  try { u = new URL(String(texto).trim()); } catch { throw new Recusa(400, 'O endereço da IA não é válido. Exemplo: https://api.openai.com/v1'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new Recusa(400, 'O endereço da IA precisa começar com https:// e não pode ter senha.');
  u.hash = ''; u.search = '';
  return u.toString().replace(/\/+$/, '').replace(/\/(chat\/completions|completions|models)$/, '');
}

export function criarTratador({ db, users, teams, Query, buscar = fetch, resolver = (h) => lookup(h, { all: true }), redeLocal = false, atenderMcp = null, atenderAviso = null, agora = () => new Date() }) {
  async function papeis(espacoId, pessoaId) {
    if (!espacoId || !pessoaId) throw new Recusa(401, 'Entre na sua conta de novo.');
    const { memberships } = await teams.listMemberships({ teamId: String(espacoId), queries: [Query.equal('userId', pessoaId), Query.limit(1)] }).catch(() => ({ memberships: [] }));
    const m = memberships.find((x) => x.userId === pessoaId && x.confirm);
    if (!m) throw new Recusa(403, 'Você não faz parte deste espaço.');
    return m.roles;
  }
  const soDono = async (e, p) => { if (!(await papeis(e, p)).includes('owner')) throw new Recusa(403, 'Só quem criou o espaço pode mudar isso.'); };
  const configDe = async (espacoId) => (await db.listRows({ databaseId: BANCO, tableId: 'ia_config', queries: [Query.equal('espaco_id', espacoId), Query.limit(1)] })).rows[0] ?? null;

  async function chamar(url, chave, corpo) {
    const u = new URL(url);
    if (!redeLocal) {
      const ips = await resolver(u.hostname.replace(/^\[|\]$/g, '')).catch(() => { throw new Recusa(502, `O endereço ${u.hostname} não foi encontrado.`); });
      if (!ips.length || ips.some((x) => ehInterno(x.address))) throw new Recusa(400, 'Este endereço é da rede da casa. Para usar uma IA local, libere no servidor com IA_REDE_LOCAL=sim.');
    }
    let r;
    try {
      r = await buscar(url, { method: corpo ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(ESPERA), headers: { accept: 'application/json', ...(corpo ? { 'content-type': 'application/json' } : {}), ...(chave ? { authorization: `Bearer ${chave}` } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    } catch (e) { throw new Recusa(504, e?.name === 'TimeoutError' ? 'A IA demorou demais para responder. Tente de novo ou escolha um modelo mais rápido.' : 'Não foi possível falar com a IA. Confira o endereço nos ajustes.'); }
    if (r.status === 401 || r.status === 403) throw new Recusa(502, 'A chave da IA foi recusada. Confira nos ajustes.');
    if (r.status === 404) throw new Recusa(502, 'A IA não reconheceu o endereço ou o modelo. Confira nos ajustes.');
    if (r.status === 402 || r.status === 429) throw new Recusa(502, 'A conta da IA chegou ao limite de uso ou está sem crédito. Tente mais tarde.');
    if (!r.ok) throw new Recusa(502, `A IA respondeu com o erro ${r.status}. Se continuar, troque o modelo nos ajustes.`);
    try { return await r.json(); } catch { throw new Recusa(502, 'A resposta da IA não pôde ser lida. Confira se o endereço é compatível com a OpenAI.'); }
  }

  const rotas = {
    async '/ia/config'({ espacoId }, pessoaId) {
      const r = await papeis(espacoId, pessoaId), c = await configDe(espacoId);
      return { podeMudar: r.includes('owner'), ...(c ? { url: c.url, modelo: c.modelo ?? null, liberdade: c.liberdade, temChave: !!c.chave } : { url: '', modelo: null, liberdade: 'padrao', temChave: false }) };
    },
    async '/ia/modelos'({ espacoId, url, chave }, pessoaId) {
      await soDono(espacoId, pessoaId);
      const base = arrumarUrl(url), c = await configDe(espacoId);
      // A chave guardada só pode ir para o endereço em que foi cadastrada.
      const usar = chave || (c?.url === base ? c.chave : null), ler = async (b) => { const j = await chamar(`${b}/models`, usar), l = Array.isArray(j) ? j : (j.data ?? j.models); return Array.isArray(l) ? l.map((m) => String(m?.id ?? m?.name ?? m)).filter(Boolean) : null; };
      let lista = null, usada = base, falha = null;
      try { lista = await ler(base); } catch (e) { falha = e; }
      if (!lista && !/\/v\d/.test(base)) { try { lista = await ler(`${base}/v1`); usada = `${base}/v1`; } catch (e) { falha ??= e; } }
      if (!lista) throw falha ?? new Recusa(502, 'Este endereço não devolveu a lista de modelos. Digite o nome do modelo.');
      return { url: usada, modelos: [...new Set(lista)].sort((a, b) => a.localeCompare(b)).slice(0, 500) };
    },
    async '/ia/salvar'({ espacoId, url, chave, modelo, liberdade }, pessoaId) {
      await soDono(espacoId, pessoaId);
      const base = arrumarUrl(url), c = await configDe(espacoId);
      if (!String(modelo ?? '').trim()) throw new Recusa(400, 'Escolha um modelo.');
      if (String(chave ?? '').length > 1000) throw new Recusa(400, 'A chave é longa demais.');
      const dados = { espaco_id: espacoId, url: base, modelo: String(modelo).trim().slice(0, 200), liberdade: liberdade === 'total' ? 'total' : 'padrao', chave: chave ? String(chave).trim() : c?.url === base ? c.chave : null };
      await (c ? db.updateRow({ databaseId: BANCO, tableId: 'ia_config', rowId: c.$id, data: dados }) : db.createRow({ databaseId: BANCO, tableId: 'ia_config', rowId: espacoId, data: dados, permissions: [] }));
      return { ok: true };
    },
    async '/ia/desligar'({ espacoId }, pessoaId) {
      await soDono(espacoId, pessoaId);
      const c = await configDe(espacoId);
      if (c) await db.deleteRow({ databaseId: BANCO, tableId: 'ia_config', rowId: c.$id });
      return { ok: true };
    },
    async '/ia/conversar'({ espacoId, mensagens, ferramentas }, pessoaId) {
      await papeis(espacoId, pessoaId);
      const c = await configDe(espacoId);
      if (!c?.modelo) throw new Recusa(409, 'A IA ainda não foi configurada.');
      if (!Array.isArray(mensagens) || !mensagens.length || mensagens.length > 120) throw new Recusa(400, 'Conversa inválida.');
      const j = await chamar(`${c.url}/chat/completions`, c.chave, { model: c.modelo, messages: mensagens, ...(Array.isArray(ferramentas) && ferramentas.length ? { tools: ferramentas, tool_choice: 'auto' } : {}) }), m = j?.choices?.[0]?.message;
      if (!m) throw new Recusa(502, 'A IA não devolveu resposta. Tente de novo.');
      const chamadas = (m.tool_calls ?? []).filter((t) => t?.function?.name).map((t, i) => ({ id: String(t.id || `c${i}`), type: 'function', function: { name: String(t.function.name), arguments: typeof t.function.arguments === 'string' ? t.function.arguments : JSON.stringify(t.function.arguments ?? {}) } }));
      const texto = Array.isArray(m.content) ? m.content.map((p) => p?.text ?? '').join('') : m.content;
      return { role: 'assistant', content: texto ? String(texto).replace(/<think>[\s\S]*?<\/think>/g, '').trim() : null, ...(chamadas.length ? { tool_calls: chamadas } : {}) };
    },

    async '/tokens/listar'({ espacoId }, pessoaId) {
      await papeis(espacoId, pessoaId);
      return { tokens: (await tokensDe(espacoId, pessoaId)).map((t) => ({ id: t.$id, nome: t.nome, nivel: t.nivel, final: t.final, criado_em: t.$createdAt, usado_em: t.usado_em ?? null })) };
    },
    async '/tokens/criar'({ espacoId, nome, nivel }, pessoaId) {
      await papeis(espacoId, pessoaId);
      const n = String(nome ?? '').trim().slice(0, 60);
      if (!n) throw new Recusa(400, 'Dê um nome ao token.');
      if (!NIVEIS.includes(nivel)) throw new Recusa(400, 'Escolha o que o token pode fazer.');
      if ((await tokensDe(espacoId, pessoaId)).length >= 20) throw new Recusa(409, 'Você já tem 20 tokens. Cancele um que não usa.');
      const token = `fin_${randomBytes(32).toString('base64url')}`;
      await db.createRow({ databaseId: BANCO, tableId: 'ia_tokens', rowId: randomBytes(16).toString('hex'), permissions: [], data: { espaco_id: espacoId, pessoa_id: pessoaId, nome: n, nivel, token_hash: resumo(token), final: token.slice(-4), usado_em: null } });
      return { token };
    },
    async '/tokens/cancelar'({ espacoId, id }, pessoaId) {
      await papeis(espacoId, pessoaId);
      const t = (await tokensDe(espacoId, pessoaId)).find((x) => x.$id === id);
      if (t) await db.deleteRow({ databaseId: BANCO, tableId: 'ia_tokens', rowId: t.$id });
      return { ok: true };
    },
    /** Quem chama é outra IA, só com o token. O acesso vale enquanto a pessoa fizer parte do espaço. */
    async '/mcp'({ token, pedido }) {
      const t = await doToken(token, atenderMcp);
      return atenderMcp(pedido, { espacoId: t.espaco_id, pessoaId: t.pessoa_id, nivel: t.nivel, hoje: hojeAqui() });
    },
    /** O celular manda o aviso do banco assim que chega, com o app fechado. Usa um token só de lançar, criado pelo próprio app. */
    async '/aviso'({ token, aviso, lembradas }) {
      const t = await doToken(token, atenderAviso);
      if (t.nivel === 'leitura') throw new Recusa(403, 'Este token não permite lançar.');
      return atenderAviso({ aviso, lembradas }, { pessoaId: t.pessoa_id, hoje: hojeAqui() });
    },

    /** `familia`: quem convida tem de poder mexer nela. `separado`: a pessoa não entra em nada, começa do zero. */
    async '/convites/criar'({ familia, email, separado }, pessoaId) {
      const r = await papeis(familia, pessoaId);
      if (!r.includes('owner') && !r.includes('mexer')) throw new Recusa(403, 'Só quem pode mexer na família pode convidar.');
      const e = String(email ?? '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) throw new Recusa(400, 'Informe um e-mail válido.');
      const codigo = randomBytes(24).toString('base64url'), expira = new Date(agora().getTime() + 7 * 86_400_000).toISOString();
      await db.createRow({ databaseId: BANCO, tableId: 'convites', rowId: randomBytes(16).toString('hex'), permissions: [], data: { email: e, codigo_hash: resumo(codigo), espaco_id: separado ? null : String(familia), criado_por: pessoaId, expira_em: expira, usado_em: null } });
      return { codigo, expira_em: expira };
    },
    async '/convites/ver'({ codigo }) {
      const c = await convite(codigo), time = c.espaco_id ? await teams.get({ teamId: c.espaco_id }).catch(() => null) : null;
      return { email: c.email, espaco: time?.name ?? null, familia: ehFamilia(time), temConta: (await users.list({ queries: [Query.equal('email', c.email), Query.limit(1)] })).users.length > 0 };
    },
    /** Só o dono divide, e só com quem já é da família do espaço. Dividir de novo muda o nível. */
    async '/espacos/dividir'({ espacoId, pessoaId: alvo, nivel }, pessoaId) {
      await soDono(espacoId, pessoaId);
      if (!['ver', 'mexer'].includes(nivel)) throw new Recusa(400, 'Escolha se a pessoa só vê ou também pode mexer.');
      const familia = (await teams.get({ teamId: String(espacoId) })).prefs?.familia;
      if (!familia) throw new Recusa(409, 'Este espaço ainda não faz parte de uma família.');
      const naFamilia = (await teams.listMemberships({ teamId: familia, queries: [Query.equal('userId', String(alvo)), Query.limit(1)] })).memberships.some((m) => m.userId === alvo && m.confirm);
      if (!naFamilia) throw new Recusa(403, 'Só dá para dividir com quem é da família.');
      const roles = nivel === 'mexer' ? ['mexer'] : [], ja = (await teams.listMemberships({ teamId: String(espacoId), queries: [Query.equal('userId', String(alvo)), Query.limit(1)] })).memberships.find((m) => m.userId === alvo);
      if (ja?.roles.includes('owner')) throw new Recusa(409, 'Esta pessoa é a dona do espaço.');
      await (ja ? teams.updateMembership({ teamId: String(espacoId), membershipId: ja.$id, roles }) : teams.createMembership({ teamId: String(espacoId), userId: String(alvo), roles }));
      return { ok: true };
    },
    /** Quem já tem conta precisa estar dentro dela; quem não tem cria com a senha que escolher. */
    async '/convites/aceitar'({ codigo, nome, senha }, pessoaId) {
      const c = await convite(codigo), existente = (await users.list({ queries: [Query.equal('email', c.email), Query.limit(1)] })).users[0];
      if (existente && existente.$id !== pessoaId) throw new Recusa(409, 'Este e-mail já tem conta. Entre com ela e abra o convite de novo.');
      if (!existente && String(senha ?? '').length < 8) throw new Recusa(400, 'A senha precisa ter pelo menos 8 caracteres.');
      if (!existente && !String(nome ?? '').trim()) throw new Recusa(400, 'Informe seu nome.');
      // Marca como usado antes de criar: dois cliques não criam duas contas.
      await db.updateRow({ databaseId: BANCO, tableId: 'convites', rowId: c.$id, data: { usado_em: agora().toISOString() } });
      try {
        const id = existente?.$id ?? randomBytes(16).toString('hex');
        if (!existente) await users.create({ userId: id, email: c.email, password: String(senha), name: String(nome).trim().slice(0, 80) });
        // Na família a pessoa pode mexer (nas categorias e no que é conjunto) e cria o próprio espaço ao entrar.
        // Convite antigo, para um espaço: entra só vendo, e o dono decide depois.
        if (c.espaco_id) await teams.createMembership({ teamId: c.espaco_id, userId: id, roles: ehFamilia(await teams.get({ teamId: c.espaco_id }).catch(() => null)) ? ['mexer'] : [] });
      } catch (e) {
        await db.updateRow({ databaseId: BANCO, tableId: 'convites', rowId: c.$id, data: { usado_em: null } }).catch(() => {});
        throw e?.type === 'user_already_exists' ? new Recusa(409, 'Este e-mail já tem conta. Entre com ela e abra o convite de novo.') : e?.type?.startsWith?.('password') || e?.type === 'general_argument_invalid' ? new Recusa(400, 'Escolha uma senha mais forte.') : e;
      }
      return { ok: true, email: c.email };
    },
  };
  const NIVEIS = ['leitura', 'lancar', 'tudo'];
  const ehFamilia = (time) => time?.prefs?.tipo === 'familia';
  const tokensDe = async (espacoId, pessoaId) => (await db.listRows({ databaseId: BANCO, tableId: 'ia_tokens', queries: [Query.equal('pessoa_id', pessoaId), Query.equal('espaco_id', espacoId), Query.limit(50)] })).rows;
  const resumo = (codigo) => createHash('sha256').update(String(codigo)).digest('hex');
  const hojeAqui = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora());
  /** O token vale enquanto a pessoa fizer parte do espaço onde ele foi criado. */
  async function doToken(token, atende) {
    const t = /^fin_[\w-]{43}$/.test(String(token)) ? (await db.listRows({ databaseId: BANCO, tableId: 'ia_tokens', queries: [Query.equal('token_hash', resumo(token)), Query.limit(1)] })).rows[0] : null;
    if (!t || !atende) throw new Recusa(401, 'Token inválido ou cancelado. Crie outro no app, em Ajustes.');
    await papeis(t.espaco_id, t.pessoa_id);
    if (!t.usado_em || agora() - new Date(t.usado_em) > 600_000) await db.updateRow({ databaseId: BANCO, tableId: 'ia_tokens', rowId: t.$id, data: { usado_em: agora().toISOString() } });
    return t;
  }
  async function convite(codigo) {
    const c = (await db.listRows({ databaseId: BANCO, tableId: 'convites', queries: [Query.equal('codigo_hash', resumo(codigo ?? '')), Query.limit(1)] })).rows[0];
    if (!c) throw new Recusa(404, 'Este convite não existe. Confira se o link está completo.');
    if (c.usado_em) throw new Recusa(410, 'Este convite já foi usado.');
    if (c.expira_em < agora().toISOString()) throw new Recusa(410, 'Este convite venceu. Peça outro.');
    return c;
  }

  return async function tratar(caminho, corpo, pessoaId) {
    const rota = Object.hasOwn(rotas, caminho) ? rotas[caminho] : null;
    if (!rota) return { codigo: 404, corpo: { erro: 'Caminho desconhecido.' } };
    try {
      if (corpo.length > LIMITE_CORPO) throw new Recusa(413, 'A conversa ficou longa demais. Comece uma nova.');
      let dados;
      try { dados = JSON.parse(corpo || '{}'); } catch { throw new Recusa(400, 'Pedido inválido.'); }
      return { codigo: 200, corpo: await rota(dados ?? {}, pessoaId || null) };
    } catch (e) {
      if (e instanceof Recusa) return { codigo: e.codigo, corpo: { erro: e.message } };
      return { codigo: 500, corpo: { erro: 'O servidor não conseguiu concluir. Tente de novo.' }, falha: e };
    }
  };
}
