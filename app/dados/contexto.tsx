import { createContext, use } from 'react';
import type { Conta, Espaco, Gente, Lancamento, Pessoa } from '../../dominio/tipos.ts';
import type { Servidor } from './servidor.ts';

export type AcaoCartao = 'editar' | 'reajustar' | 'historico' | 'evolucao' | 'mover' | 'parcelar' | 'categorias' | 'datas' | 'conferir' | 'espaco' | 'remover';
export type AcaoConta = 'editar' | 'detalhes' | 'reajustar' | 'conferir' | 'espaco' | 'remover';
/** O que pode ser aberto de qualquer tela. */
export type Abrir =
  | { janela: 'lancamento'; tipo?: 'despesa' | 'receita' | 'transferencia'; lancamento?: Lancamento; copia?: boolean; conta_id?: string; destino_id?: string; valor?: number; /** Devolução de uma compra. */ estorno?: boolean; /** Veio de um aviso do banco: ao salvar, o aviso sai da lista. */ aviso?: { id: string; feito: () => void }; /** Abre já ouvindo, para contar mais detalhes ao assistente. */ ditar?: boolean }
  | { janela: 'fatura'; cartao: Conta; mes: string }
  | { janela: 'cartao'; acao: AcaoCartao; cartao: Conta; mes: string }
  | { janela: 'conta'; acao: AcaoConta; conta: Conta }
  | { janela: 'busca' };

export type Sessao = {
  pessoa: Pessoa;
  /** Todos os espaços que a pessoa enxerga. */
  espacos: Espaco[];
  /** Os marcados agora. Nunca fica vazio. */
  vendo: Espaco[];
  /** Marca outros espaços só por agora; ao abrir o app de novo, volta o padrão (que fica nos Ajustes). */
  marcar(ids: string[]): void;
  padrao: string[];
  /** Guarda as categorias, a IA e o que é conjunto. Antes de existir a família, é o primeiro espaço da pessoa. */
  familia: string;
  gente: Gente[];
  corDe(pessoaId: string): string;
  /** O dono do espaço: a parte dele nas somas leva a cor dessa pessoa. */
  donoDe(espacoId: string): string;
  /** Onde nasce o que é criado sem escolher espaço: o primeiro marcado em que a pessoa pode mexer, de preferência dela. */
  ondeCriar: Espaco | null;
  podeMexer(espacoId: string): boolean;
  /** Os de outra pessoa levam o nome dela, para não confundir dois "Pessoal". */
  nomeDe(espacoId: string): string;
  /** Mais de uma pessoa nos espaços marcados: as cores aparecem nas listas. */
  variasPessoas: boolean;
  mes: string;
  mudarMes(mes: string): void;
  abrir(o: Abrir): void;
};
export const ContextoServidor = createContext<Servidor | null>(null);
export const ContextoSessao = createContext<Sessao | null>(null);

export function useServidor() { const s = use(ContextoServidor); if (!s) throw new Error('Servidor ausente'); return s; }
export function useSessao() { const s = use(ContextoSessao); if (!s) throw new Error('Sessão ausente'); return s; }
