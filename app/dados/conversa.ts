// A conversa com o assistente: manda para a IA, executa o que ela pede e guarda tudo no aparelho.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { hoje } from '../../dominio/mes.ts';
import type { Lancamento } from '../../dominio/tipos.ts';
import { useContas, useContexto, useGravar, useLista } from './consultas.ts';
import { useServidor, useSessao } from './contexto.tsx';
import { executar, FERRAMENTAS, instrucoes, recentes, type Acesso, type MensagemIa, type Plano } from './ferramentas.ts';
import { novoId } from './servidor.ts';

export type EstadoAcao = 'aguardando' | 'feito' | 'desfeito' | 'recusado' | 'vencido';
export type Item = { id: string; quando: number } & (
  | { de: 'eu' | 'ia' | 'erro'; texto: string }
  | { de: 'link'; nome: string; para: string }
  | { de: 'acao'; plano: Omit<Plano, 'ops'>; estado: EstadoAcao }
);
type Conversa = { itens: Item[]; mensagens: MensagemIa[] };
const VAZIA: Conversa = { itens: [], mensagens: [] }, VOLTAS = 8, GUARDAR = 80;

// Confirmar e desfazer só valem enquanto o app está aberto. Depois disso o cartão aparece como encerrado.
const esperas = new Map<string, (sim: boolean) => void>(), desfazeres = new Map<string, () => Promise<void>>();
const refs = new Map<string, Map<string, Lancamento>>();

/** A IA é uma só para a família. */
export function useConfigIa() {
  const s = useServidor(), { familia } = useSessao();
  return useQuery({ queryKey: ['ia', familia], queryFn: () => s.ia.config(familia), staleTime: 5 * 60_000, retry: false });
}

export function useConversa() {
  const cache = useQueryClient(), s = useServidor(), { pessoa, mes, espacos, vendo, familia, gente } = useSessao(), contas = useContas(), categorias = useLista('categorias'), faturas = useLista('faturas'), orcamentos = useLista('orcamentos'), metas = useLista('metas'), depositos = useLista('metas_depositos'), ctx = useContexto(), gravar = useGravar(), config = useConfigIa();
  // A conversa é da pessoa, não do espaço: ela continua igual quando a pessoa marca outros espaços.
  const chave = ['conversa', pessoa.id], q = useQuery({ queryKey: chave, queryFn: () => cache.getQueryData<Conversa>(chave) ?? VAZIA, staleTime: Infinity, networkMode: 'always' }), conversa = q.data ?? VAZIA, [pensando, setPensando] = useState(false);

  const mexer = useCallback((f: (c: Conversa) => Conversa) => { cache.setQueryData<Conversa>(['conversa', pessoa.id], (c) => f(c ?? VAZIA)); }, [cache, pessoa.id]);
  const juntar = (item: Item) => mexer((c) => ({ ...c, itens: [...c.itens, item].slice(-GUARDAR) }));
  const estado = useCallback((id: string, e: EstadoAcao) => mexer((c) => ({ ...c, itens: c.itens.map((i) => (i.id === id && i.de === 'acao' ? { ...i, estado: e } : i)) })), [mexer]);

  async function enviar(texto: string) {
    const t = texto.trim();
    if (!t || pensando) return;
    setPensando(true);
    juntar({ id: novoId(), quando: Date.now(), de: 'eu', texto: t });
    if (!refs.has(pessoa.id)) refs.set(pessoa.id, new Map());
    // Vai junto o que a pessoa está vendo: os espaços marcados agora. Os cadastros são de todos os espaços dela.
    const acesso: Acesso = { s, nome: pessoa.nome, todos: espacos, vendo, familia, gente, contas: contas.tudo, categorias: categorias.tudo, faturas: faturas.tudo, orcamentos: orcamentos.tudo, metas: metas.tudo, depositos: depositos.tudo, ctx, refs: refs.get(pessoa.id)!, mes };
    const total = config.data?.liberdade === 'total', novas: MensagemIa[] = [{ role: 'user', content: t }];
    try {
      const antes = recentes(cache.getQueryData<Conversa>(chave)?.mensagens ?? []), sistema: MensagemIa = { role: 'system', content: instrucoes(acesso) };
      for (let volta = 0; ; volta++) {
        // Na última volta vai sem ferramentas, para a IA responder com o que já tem.
        const r = await s.ia.conversar(familia, [sistema, ...antes, ...novas], volta < VOLTAS ? FERRAMENTAS : []);
        novas.push(r);
        if (r.content) juntar({ id: novoId(), quando: Date.now(), de: 'ia', texto: r.content });
        if (!r.tool_calls?.length) { if (!r.content) juntar({ id: novoId(), quando: Date.now(), de: 'ia', texto: 'Não entendi. Pode dizer de outro jeito?' }); break; }
        for (const c of r.tool_calls) {
          const feito = await executar(c.function.name, c.function.arguments, acesso, total);
          let resposta = feito.texto;
          if (feito.link) juntar({ id: novoId(), quando: Date.now(), de: 'link', ...feito.link });
          if (feito.plano) {
            const { ops, ...plano } = feito.plano, id = novoId();
            juntar({ id, quando: Date.now(), de: 'acao', plano, estado: 'aguardando' });
            const sim = plano.modo === 'direto' || await new Promise<boolean>((ok) => { esperas.set(id, ok); });
            esperas.delete(id);
            if (!sim) { estado(id, 'recusado'); resposta = 'A pessoa recusou. Nada foi alterado.'; }
            else {
              try {
                const volta = await gravar(ops, plano.aviso, true);
                if (volta) desfazeres.set(id, volta);
                estado(id, 'feito');
                // As próximas ferramentas desta conversa já enxergam o que mudou.
                for (const o of ops) if (o.tabela === 'lancamentos') for (const [r, l] of acesso.refs) if (o.acao === 'excluir' ? l.id === o.id : l.id === o.linha.id) { if (o.acao === 'excluir') acesso.refs.delete(r); else acesso.refs.set(r, o.linha as Lancamento); }
              } catch (e) { estado(id, 'recusado'); resposta = `Erro: ${(e as Error).message}`; juntar({ id: novoId(), quando: Date.now(), de: 'erro', texto: (e as Error).message }); }
            }
          }
          novas.push({ role: 'tool', tool_call_id: c.id, content: resposta });
        }
      }
      mexer((c) => ({ ...c, mensagens: recentes([...c.mensagens, ...novas], 60) }));
    } catch (e) { juntar({ id: novoId(), quando: Date.now(), de: 'erro', texto: (e as Error).message }); }
    setPensando(false);
  }

  return {
    itens: conversa.itens, pensando, config, enviar,
    responder: (id: string, sim: boolean) => { const f = esperas.get(id); if (f) f(sim); else estado(id, 'vencido'); },
    podeDesfazer: (id: string) => desfazeres.has(id),
    desfazer: async (id: string) => { const f = desfazeres.get(id); if (!f) return; await f(); desfazeres.delete(id); estado(id, 'desfeito'); mexer((c) => ({ ...c, mensagens: [...c.mensagens, { role: 'user', content: '(Desfiz a última ação pelo app.)' }, { role: 'assistant', content: 'Certo, a ação foi desfeita.' }] })); },
    limpar: () => { for (const f of esperas.values()) f(false); refs.delete(pessoa.id); mexer(() => VAZIA); },
    esperando: (id: string) => esperas.has(id), hoje: hoje(),
  };
}
