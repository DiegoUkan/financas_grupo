// O celular manda o aviso do banco assim que ele chega, mesmo com o app fechado. Roda na função do servidor.
// A regra é a mesma da tela (dominio/notificacao.ts): o que tem conta certa e não tem outro igual entra; o resto espera a pessoa conferir.
import { impressao } from '../../dominio/impressao.ts';
import { montarLancamento } from '../../dominio/lancamento.ts';
import { somarDias } from '../../dominio/mes.ts';
import { preparar, semDuvida, type Aviso } from '../../dominio/notificacao.ts';
import { criar, novoId, type Servidor } from './servidor.ts';

export type EntradaAviso = { s: Servidor; pessoaId: string; hoje: string };
/**
 * `lancado`: entrou. `conferir`: é compra ou Pix, mas falta a pessoa escolher a conta ou já há outro igual.
 * `outro`: fatura, propaganda ou algo que o app não entendeu; nada é lançado.
 */
export type RespostaAviso =
  | { situacao: 'lancado'; id: string; tipo: 'despesa' | 'receita'; descricao: string; valor: number; conta: string }
  | { situacao: 'conferir'; tipo: 'despesa' | 'receita'; descricao: string; valor: number; motivo: 'conta' | 'parecido' }
  | { situacao: 'outro' };

const FUSO = 'America/Sao_Paulo';
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Só aceita o formato que o celular manda. Um aviso torto não vira lançamento. */
export function lerAviso(x: unknown): Aviso | null {
  const a = (x ?? {}) as Record<string, unknown>;
  if (typeof a.id !== 'string' || !/^[0-9a-f]{32}$/.test(a.id) || typeof a.app !== 'string' || typeof a.quando !== 'number' || !Number.isFinite(a.quando)) return null;
  return { id: a.id, app: a.app.slice(0, 200), nomeApp: texto(a.nomeApp, 200), titulo: texto(a.titulo, 200), texto: texto(a.texto, 1000), quando: a.quando };
}

export async function lancarAviso(dados: { aviso?: unknown; lembradas?: unknown }, e: EntradaAviso): Promise<RespostaAviso> {
  const aviso = lerAviso(dados.aviso);
  if (!aviso) return { situacao: 'outro' };
  const lembradas = Object.fromEntries(Object.entries((dados.lembradas ?? {}) as Record<string, unknown>).filter((x): x is [string, string] => typeof x[1] === 'string').slice(0, 200));
  const { s } = e, mapa = await s.mapa(e.pessoaId), ids = mapa.espacos.filter((x) => x.nivel !== 'ver').map((x) => x.id);
  if (!ids.length) return { situacao: 'outro' };
  // O código sai do aviso e da pessoa, igual ao da tela: se o mesmo aviso chegar pelos dois, o servidor guarda um só.
  const id = impressao(`aviso|${e.pessoaId}|${aviso.id}`);
  const [contas, faturas, recentes, ja] = await Promise.all([s.listar('contas', ids), s.listar('faturas', ids), s.lancamentos(ids, { de: somarDias(e.hoje, -75), ate: somarDias(e.hoje, 45), por: 'lancado_em' }), s.porIds(ids, [id])]);
  // A resposta da primeira vez se perdeu e o celular mandou de novo: já entrou, não é "parecido".
  const feito = ja[0];
  if (feito) return { situacao: 'lancado', id, tipo: feito.tipo === 'receita' ? 'receita' : 'despesa', descricao: feito.descricao, valor: Math.abs(feito.valor), conta: contas.find((c) => c.id === feito.conta_id)?.nome ?? '' };
  const p = preparar(aviso, contas, recentes, lembradas, FUSO);
  if (!p) return { situacao: 'outro' };
  const base = { tipo: p.e.tipo, descricao: p.descricao, valor: p.e.valor };
  if (!semDuvida(p)) return { situacao: 'conferir', ...base, motivo: p.conta ? 'parecido' : 'conta' };
  const conta = p.conta!;
  const l = montarLancamento({ tipo: p.e.tipo, descricao: p.descricao, valor: p.e.valor, categoria_id: p.categoria_id, lancado_em: p.dia, vence_em: p.dia, efetivado_em: p.dia, observacoes: null, etiquetas: [] }, conta, { pessoaId: e.pessoaId, novoId, faturas, origem: 'notificacao' });
  await s.gravar([criar('lancamentos', { ...l, id, origem_chave: id })]);
  return { situacao: 'lancado', id, ...base, conta: conta.nome };
}
