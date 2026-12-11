import { createContext, use } from 'react';
import type { Conta, Espaco, Lancamento, Pessoa } from '../../dominio/tipos.ts';
import type { Servidor } from './servidor.ts';

export type AcaoCartao = 'editar' | 'reajustar' | 'historico' | 'evolucao' | 'mover' | 'parcelar' | 'categorias' | 'datas' | 'conferir' | 'espaco' | 'remover';
export type AcaoConta = 'editar' | 'detalhes' | 'reajustar' | 'conferir' | 'espaco' | 'remover';
/** O que pode ser aberto de qualquer tela. */
export type Abrir =
  | { janela: 'lancamento'; tipo?: 'despesa' | 'receita' | 'transferencia'; lancamento?: Lancamento; copia?: boolean; conta_id?: string; destino_id?: string; valor?: number; /** Devolução de uma compra. */ estorno?: boolean; /** Veio de um aviso do banco: ao salvar, o aviso sai da lista. */ aviso?: { id: string; feito: () => void } }
  | { janela: 'fatura'; cartao: Conta; mes: string }
  | { janela: 'cartao'; acao: AcaoCartao; cartao: Conta; mes: string }
  | { janela: 'conta'; acao: AcaoConta; conta: Conta }
  | { janela: 'busca' };

export type Sessao = {
  pessoa: Pessoa;
  espaco: Espaco;
  espacos: Espaco[];
  trocarEspaco(id: string): void;
  mes: string;
  mudarMes(mes: string): void;
  abrir(o: Abrir): void;
};
export const ContextoServidor = createContext<Servidor | null>(null);
export const ContextoSessao = createContext<Sessao | null>(null);

export function useServidor() { const s = use(ContextoServidor); if (!s) throw new Error('Servidor ausente'); return s; }
export function useSessao() { const s = use(ContextoSessao); if (!s) throw new Error('Sessão ausente'); return s; }
