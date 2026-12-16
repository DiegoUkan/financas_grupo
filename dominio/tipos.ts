// Nomes e formatos usados pelo banco, pelo app, pela importação e pela IA.
export const TIPOS_CONTA = ['corrente', 'poupanca', 'dinheiro', 'investimento', 'beneficio', 'cartao', 'outro'] as const;
export const TIPOS_LANCAMENTO = ['receita', 'despesa', 'transferencia', 'pagamento_fatura', 'ajuste'] as const;
export const ORIGENS = ['manual', 'recorrencia', 'ia', 'importacao', 'notificacao'] as const;
export const FREQUENCIAS = ['semanal', 'quinzenal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual'] as const;

export type TipoConta = (typeof TIPOS_CONTA)[number];
export type TipoLancamento = (typeof TIPOS_LANCAMENTO)[number];
export type Frequencia = (typeof FREQUENCIAS)[number];

/** `visao`: espaços que abrem marcados. Vazio: os espaços da própria pessoa. */
export type Pessoa = { id: string; nome: string; email: string; visao: string[] };
/** O que a pessoa logada pode fazer no espaço: o dono e quem pode mexer criam e mudam; quem só vê, só vê. */
export type Nivel = 'dono' | 'mexer' | 'ver';
/** `familia`: de onde vêm as categorias. `dono`: quem criou o espaço, e de quem é a cor dele. */
export type Espaco = { id: string; nome: string; familia: string | null; dono: string; nivel: Nivel };
/** Pessoa da família, com a cor que a identifica no app todo. */
export type Gente = { id: string; nome: string; cor: string };
/** Tudo o que a pessoa enxerga: os espaços, a família e quem faz parte dela. */
export type Mapa = { espacos: Espaco[]; familia: string | null; gente: Gente[] };

/** Quem enxerga a linha é quem participa do espaço. `dono_id` é quem criou; `compartilhado` ficou sempre ligado. */
export type Visibilidade = { espaco_id: string; dono_id: string; compartilhado: boolean };

export type Conta = Visibilidade & {
  id: string; nome: string; tipo: TipoConta; saldo_inicial: number; no_total: boolean; arquivada: boolean;
  cor: string | null; icone: string | null; ordem: number; /** Já vem escolhida em um lançamento novo. */ principal: boolean;
  // Só no cartão:
  limite: number | null; dia_vencimento: number | null; fechamento_regra: 'dias_antes' | 'dia_fixo' | null; fechamento_valor: number | null;
  conta_pagamento_id: string | null; final_cartao: string | null; bandeira: string | null;
  /** Vencimento em dia sem banco passa para o próximo dia útil. */ vencimento_util: boolean;
};
/** Da família toda (`espaco_id` é a família). `espacos` vazio: aparece em todos; senão, só nesses. `conferir`: veio de outro espaço sem par com o mesmo nome. */
export type Categoria = {
  id: string; espaco_id: string; nome: string; tipo: 'receita' | 'despesa'; pai_id: string | null; cor: string | null; icone: string | null; arquivada: boolean;
  espacos: string[]; conferir: boolean;
};
export type Lancamento = Visibilidade & {
  id: string; criado_por: string; conta_id: string; tipo: TipoLancamento; descricao: string; valor: number; categoria_id: string | null;
  lancado_em: string; vence_em: string; efetivado_em: string | null; caixa_em: string; mes_caixa: string; mes_compra: string;
  grupo_id: string | null; grupo_tipo: 'transferencia' | 'pagamento_fatura' | 'divisao' | null;
  serie_id: string | null; parcela: number | null; parcelas: number | null;
  observacoes: string | null; etiquetas: string[]; origem: (typeof ORIGENS)[number]; origem_chave: string | null; importacao_id: string | null;
  /** Quanto do valor é IOF e quanto é juros, em centavos e positivos: o valor já inclui os dois. Vazio: não informado. */
  iof?: number | null; juros?: number | null;
  /** Só na tela, nunca gravado: o outro lado desta transferência está num espaço fora da visão. */ externa?: boolean;
};
export type Serie = Visibilidade & {
  id: string; tipo: 'fixa' | 'parcelada'; frequencia: Frequencia; lancamento_tipo: 'receita' | 'despesa' | 'transferencia';
  descricao: string; valor: number; conta_id: string; conta_destino_id: string | null; categoria_id: string | null;
  /** Transferência entre espaços: categoria do lado que recebe (a de cima é a do lado que paga). */ categoria_destino_id?: string | null;
  inicia_em: string; termina_em: string | null; parcela_inicial: number; parcelas: number | null; gerada_ate: string | null; ativa: boolean;
};
export type Fatura = Visibilidade & { id: string; conta_id: string; mes: string; fecha_em: string; vence_em: string };
/** Conjunto: `espaco_id` é a família e `espacos` diz de quais espaços o gasto é somado. */
export type Orcamento = Visibilidade & { id: string; nome: string; categoria_ids: string[]; valor: number; base: 'caixa' | 'compra'; mes_inicio: string; mes_fim: string | null; espacos: string[] };
export type Meta = Visibilidade & { id: string; nome: string; valor_alvo: number; valor_inicial: number; prazo: string | null; conta_id: string | null; concluida_em: string | null; cor: string | null; icone: string | null };
export type Deposito = Visibilidade & { id: string; meta_id: string; valor: number; feito_em: string; observacao: string | null };
export type Importacao = { id: string; espaco_id: string; dono_id: string; arquivo: string; criados: number; repetidos: number; situacao: 'em_andamento' | 'concluida' | 'desfeita' };

export type Linhas = {
  contas: Conta; categorias: Categoria; lancamentos: Lancamento; series: Serie; faturas: Fatura;
  orcamentos: Orcamento; metas: Meta; metas_depositos: Deposito; importacoes: Importacao;
};
export type Tabela = keyof Linhas;
export type Operacao = { [T in Tabela]: { acao: 'criar' | 'atualizar'; tabela: T; linha: Linhas[T] } | { acao: 'excluir'; tabela: T; id: string } }[Tabela];

/** Somas por conta, em centavos. `pendente` é o que falta no mês (veja `pendenteDesde`); `vencido` soma tudo que cai até o fim do mês, pago ou não; `total` não tem limite de data. */
export type Somas = Record<'antes' | 'ate' | 'pendente' | 'vencido' | 'total', Record<string, number>>;
