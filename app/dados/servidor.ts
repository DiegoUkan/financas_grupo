// O que o app precisa de um servidor. Há duas versões: Appwrite (real) e demonstração (só no navegador).
import type { Espaco, Lancamento, Linhas, Operacao, Pessoa, Somas, Tabela } from '../../dominio/tipos.ts';
import type { MensagemIa } from './ferramentas.ts';

export type Periodo = { de: string; ate: string; por?: 'caixa_em' | 'lancado_em' };
export type TabelaPequena = Exclude<Tabela, 'lancamentos'>;

export type ConfigIa = { url: string; modelo: string | null; liberdade: 'padrao' | 'total'; temChave: boolean; podeMudar: boolean };
export type NivelToken = 'leitura' | 'lancar' | 'tudo';
export type TokenIa = { id: string; nome: string; nivel: NivelToken; final: string; criado_em: string; usado_em: string | null };
export type Membro = { id: string; nome: string; email: string; dono: boolean };
export type Convite = { email: string; espaco: string | null; temConta: boolean };

export interface Servidor {
  readonly demonstracao: boolean;
  pessoa(): Promise<Pessoa | null>;
  entrar(email: string, senha: string): Promise<void>;
  sair(): Promise<void>;
  espacos(): Promise<Espaco[]>;
  criarEspaco(nome: string): Promise<Espaco>;
  /** Tabelas pequenas vêm inteiras. Lançamentos têm consultas próprias. */
  listar<T extends TabelaPequena>(tabela: T, espacoId: string): Promise<Linhas[T][]>;
  lancamentos(espacoId: string, p: Periodo): Promise<Lancamento[]>;
  /** Tudo que ainda não foi pago ou recebido e vence até o dia, inclusive atrasados antigos. */
  pendentes(espacoId: string, ate: string): Promise<Lancamento[]>;
  buscar(espacoId: string, termo: string): Promise<Lancamento[]>;
  /** Lançamentos ligados por uma série, um grupo, uma conta ou uma importação. */
  ligados(campo: 'serie_id' | 'grupo_id' | 'conta_id' | 'importacao_id', id: string): Promise<Lancamento[]>;
  porIds(espacoId: string, ids: string[]): Promise<Lancamento[]>;
  somas(espacoId: string, mes: string): Promise<Somas>;
  contaTemLancamentos(contaId: string): Promise<boolean>;
  /** Grava todas ou nenhuma. Repetir a mesma gravação de criação não duplica. */
  gravar(operacoes: Operacao[]): Promise<void>;
  /** A chave da IA só vai, nunca volta. */
  ia: {
    config(espacoId: string): Promise<ConfigIa>;
    modelos(espacoId: string, d: { url: string; chave?: string }): Promise<{ url: string; modelos: string[] }>;
    salvar(espacoId: string, d: { url: string; chave?: string; modelo: string; liberdade: ConfigIa['liberdade'] }): Promise<void>;
    desligar(espacoId: string): Promise<void>;
    conversar(espacoId: string, mensagens: MensagemIa[], ferramentas: unknown[]): Promise<MensagemIa>;
  };
  /** Acesso de outras IAs pelo MCP. O token aparece uma vez só, ao criar. */
  tokens: {
    listar(espacoId: string): Promise<TokenIa[]>;
    criar(espacoId: string, nome: string, nivel: NivelToken): Promise<{ token: string }>;
    cancelar(espacoId: string, id: string): Promise<void>;
  };
  convites: {
    membros(espacoId: string): Promise<Membro[]>;
    /** `separado`: a pessoa ganha um espaço só dela, sem ver o seu. */
    criar(espacoId: string, email: string, separado: boolean): Promise<{ codigo: string; expira_em: string }>;
    ver(codigo: string): Promise<Convite>;
    aceitar(codigo: string, nome?: string, senha?: string): Promise<{ email: string }>;
  };
}

/** Erro com texto que pode ser mostrado para a pessoa. */
export class ErroAmigavel extends Error {}
export class SessaoExpirada extends ErroAmigavel {}

/** Nome do que fica guardado no aparelho para abrir sem internet. */
export const GUARDADO = 'financas';
export const POR_GRAVACAO = 100; // limite do Appwrite por transação
export const novoId = () => crypto.randomUUID().replaceAll('-', '');
export const criar = <T extends Tabela>(tabela: T, linha: Linhas[T]) => ({ acao: 'criar', tabela, linha }) as unknown as Operacao;
export const atualizar = <T extends Tabela>(tabela: T, linha: Linhas[T]) => ({ acao: 'atualizar', tabela, linha }) as unknown as Operacao;
export const excluir = (tabela: Tabela, id: string) => ({ acao: 'excluir', tabela, id }) as Operacao;
