// Nomes e formatos usados pelo banco, pelo app, pela importação e pela IA.
export const TIPOS_CONTA = ['corrente', 'poupanca', 'dinheiro', 'investimento', 'beneficio', 'cartao', 'outro'] as const;
export const TIPOS_LANCAMENTO = ['receita', 'despesa', 'transferencia', 'pagamento_fatura', 'ajuste'] as const;
export const ORIGENS = ['manual', 'recorrencia', 'ia', 'importacao', 'notificacao'] as const;
export const FREQUENCIAS = ['semanal', 'quinzenal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual'] as const;

export type TipoConta = (typeof TIPOS_CONTA)[number];
export type TipoLancamento = (typeof TIPOS_LANCAMENTO)[number];
export type Frequencia = (typeof FREQUENCIAS)[number];

export type Pessoa = { id: string; nome: string; email: string };
export type Espaco = { id: string; nome: string };

/** Quem enxerga a linha: todos do espaço (compartilhado) ou só o dono. */
export type Visibilidade = { espaco_id: string; dono_id: string; compartilhado: boolean };

export type Conta = Visibilidade & {
  id: string; nome: string; tipo: TipoConta; saldo_inicial: number; no_total: boolean; arquivada: boolean;
  cor: string | null; icone: string | null; ordem: number; /** Já vem escolhida em um lançamento novo. */ principal: boolean;
  // Só no cartão:
  limite: number | null; dia_vencimento: number | null; fechamento_regra: 'dias_antes' | 'dia_fixo' | null; fechamento_valor: number | null;
  conta_pagamento_id: string | null; final_cartao: string | null; bandeira: string | null;
  /** Vencimento em dia sem banco passa para o próximo dia útil. */ vencimento_util: boolean;
};
export type Categoria = {
  id: string; espaco_id: string; nome: string; tipo: 'receita' | 'despesa'; pai_id: string | null; cor: string | null; icone: string | null; arquivada: boolean;
};
export type Lancamento = Visibilidade & {
  id: string; criado_por: string; conta_id: string; tipo: TipoLancamento; descricao: string; valor: number; categoria_id: string | null;
  lancado_em: string; vence_em: string; efetivado_em: string | null; caixa_em: string; mes_caixa: string; mes_compra: string;
  grupo_id: string | null; grupo_tipo: 'transferencia' | 'pagamento_fatura' | 'divisao' | null;
  serie_id: string | null; parcela: number | null; parcelas: number | null;
  observacoes: string | null; etiquetas: string[]; origem: (typeof ORIGENS)[number]; origem_chave: string | null; importacao_id: string | null;
};
export type Serie = Visibilidade & {
  id: string; tipo: 'fixa' | 'parcelada'; frequencia: Frequencia; lancamento_tipo: 'receita' | 'despesa' | 'transferencia';
  descricao: string; valor: number; conta_id: string; conta_destino_id: string | null; categoria_id: string | null;
  inicia_em: string; termina_em: string | null; parcela_inicial: number; parcelas: number | null; gerada_ate: string | null; ativa: boolean;
};
export type Fatura = Visibilidade & { id: string; conta_id: string; mes: string; fecha_em: string; vence_em: string };
export type Orcamento = Visibilidade & { id: string; nome: string; categoria_ids: string[]; valor: number; base: 'caixa' | 'compra'; mes_inicio: string; mes_fim: string | null };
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
