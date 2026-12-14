// O que o app precisa de um servidor. Há duas versões: Appwrite (real) e demonstração (só no navegador).
import type { Espaco, Lancamento, Linhas, Mapa, Nivel, Operacao, Pessoa, Somas, Tabela } from '../../dominio/tipos.ts';
import type { MensagemIa } from './ferramentas.ts';

export type Periodo = { de: string; ate: string; por?: 'caixa_em' | 'lancado_em' };
export type TabelaPequena = Exclude<Tabela, 'lancamentos'>;

export type ConfigIa = { url: string; modelo: string | null; liberdade: 'padrao' | 'total'; temChave: boolean; podeMudar: boolean };
export type NivelToken = 'leitura' | 'lancar' | 'tudo';
export type TokenIa = { id: string; nome: string; nivel: NivelToken; final: string; criado_em: string; usado_em: string | null };
/** `membro`: o id da participação no espaço, para mudar o nível ou tirar. */
export type Membro = { id: string; membro: string; nome: string; email: string; nivel: Nivel };
export type Convite = { email: string; espaco: string | null; familia: boolean; temConta: boolean };

export interface Servidor {
  readonly demonstracao: boolean;
  pessoa(): Promise<Pessoa | null>;
  entrar(email: string, senha: string): Promise<void>;
  sair(): Promise<void>;
  /** Os espaços que a pessoa enxerga, com o nível dela em cada um, a família e quem faz parte. */
  mapa(pessoaId: string): Promise<Mapa>;
  /** Sem família, cria uma junto: ela guarda as categorias e a cor de cada pessoa. */
  criarEspaco(nome: string, familia: string | null, pessoa: Pessoa): Promise<Espaco>;
  renomearEspaco(id: string, nome: string): Promise<void>;
  /** Quantas linhas de cada tabela o espaço guarda (só as que têm alguma). Vazio: pode excluir. */
  oQueTem(espacoId: string): Promise<Partial<Record<Tabela, number>>>;
  /** Só o dono, e só vazio. Tira o espaço das categorias e dos orçamentos conjuntos da família antes de apagar. */
  excluirEspaco(espacoId: string, familia: string): Promise<void>;
  /** Espaços que abrem marcados, em qualquer aparelho. */
  salvarVisao(ids: string[]): Promise<void>;
  salvarCor(familia: string, pessoa: Pessoa, cor: string): Promise<void>;
  /** Tabelas pequenas vêm inteiras, de todos os espaços pedidos. Lançamentos têm consultas próprias. */
  listar<T extends TabelaPequena>(tabela: T, espacos: string[]): Promise<Linhas[T][]>;
  lancamentos(espacos: string[], p: Periodo): Promise<Lancamento[]>;
  /** Tudo que ainda não foi pago ou recebido e vence até o dia, inclusive atrasados antigos. */
  pendentes(espacos: string[], ate: string): Promise<Lancamento[]>;
  buscar(espacos: string[], termo: string): Promise<Lancamento[]>;
  /** Lançamentos ligados por uma série, um grupo, uma conta, uma importação ou uma categoria (de todos os espaços que a pessoa vê). */
  ligados(campo: 'serie_id' | 'grupo_id' | 'conta_id' | 'importacao_id' | 'categoria_id', id: string): Promise<Lancamento[]>;
  porIds(espacos: string[], ids: string[]): Promise<Lancamento[]>;
  somas(espacos: string[], mes: string): Promise<Somas>;
  contaTemLancamentos(contaId: string): Promise<boolean>;
  /** Grava todas ou nenhuma. Repetir a mesma gravação de criação não duplica. */
  gravar(operacoes: Operacao[]): Promise<void>;
  /** A chave da IA só vai, nunca volta. Vale para a família toda: `familia` é o id dela. */
  ia: {
    config(familia: string): Promise<ConfigIa>;
    modelos(familia: string, d: { url: string; chave?: string }): Promise<{ url: string; modelos: string[] }>;
    salvar(familia: string, d: { url: string; chave?: string; modelo: string; liberdade: ConfigIa['liberdade'] }): Promise<void>;
    desligar(familia: string): Promise<void>;
    conversar(familia: string, mensagens: MensagemIa[], ferramentas: unknown[]): Promise<MensagemIa>;
  };
  /** Acesso de outras IAs pelo MCP, em nome da pessoa. O token aparece uma vez só, ao criar. */
  tokens: {
    listar(familia: string): Promise<TokenIa[]>;
    criar(familia: string, nome: string, nivel: NivelToken): Promise<{ token: string }>;
    cancelar(familia: string, id: string): Promise<void>;
  };
  convites: {
    membros(espacoId: string): Promise<Membro[]>;
    /** A pessoa entra na `familia` e cria o próprio espaço. `separado`: não entra em nada (como o seu pai), nada em comum. */
    criar(familia: string, email: string, separado: boolean): Promise<{ codigo: string; expira_em: string }>;
    ver(codigo: string): Promise<Convite>;
    aceitar(codigo: string, nome?: string, senha?: string): Promise<{ email: string }>;
  };
  /** Dividir um espaço com alguém da família, mudar o que a pessoa pode fazer nele ou tirar. Só o dono. */
  divisao: {
    dividir(espacoId: string, pessoaId: string, nivel: Exclude<Nivel, 'dono'>): Promise<void>;
    mudar(espacoId: string, membro: string, nivel: Exclude<Nivel, 'dono'>): Promise<void>;
    tirar(espacoId: string, membro: string): Promise<void>;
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

/** Papéis no time do Appwrite para cada nível. O dono também tem 'mexer': é o que libera mudar as linhas. */
export const PAPEIS: Record<Nivel, string[]> = { dono: ['owner', 'mexer'], mexer: ['mexer'], ver: [] };
export const nivelDe = (papeis: string[]): Nivel => (papeis.includes('owner') ? 'dono' : papeis.includes('mexer') ? 'mexer' : 'ver');
/** Cores para identificar cada pessoa. A primeira livre vai para quem chega. */
export const CORES_PESSOA = ['#1e88e5', '#e91e63', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#f4511e', '#3949ab'];
