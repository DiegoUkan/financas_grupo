// Estrutura do banco. É a única fonte da verdade: aplicar.ts lê daqui e cria no Appwrite.
//
// Regras que valem para todas as tabelas:
// - Dinheiro é sempre inteiro em centavos, com sinal: + entra, - sai.
// - Data é texto 'AAAA-MM-DD' e mês é 'AAAA-MM'. O datetime do Appwrite guarda UTC e
//   jogaria um lançamento das 22h para o dia seguinte.
// - Cartão de crédito é uma conta do tipo 'cartao'. Assim todo lançamento pertence a
//   exatamente uma conta, e a visibilidade e os saldos seguem uma regra só.

import { FREQUENCIAS, ORIGENS, TIPOS_CONTA, TIPOS_LANCAMENTO } from '../dominio/tipos.ts';

export type Coluna = { chave: string; obrigatoria?: boolean; lista?: boolean; nota?: string } & (
  | { tipo: 'varchar'; tamanho: number; cifrada?: boolean; padrao?: string }
  | { tipo: 'texto' | 'texto_medio' }
  | { tipo: 'centavos'; padrao?: number }
  | { tipo: 'inteiro'; min?: number; max?: number; padrao?: number }
  | { tipo: 'booleano'; padrao?: boolean }
  | { tipo: 'opcao'; opcoes: readonly string[]; padrao?: string }
);

export type Indice = { chave: string; tipo: 'key' | 'unique'; colunas: string[] };

// linhas:   o app cria; cada linha diz quem pode ler e editar.
// leitura:  só o servidor grava; cada linha diz quem pode ler.
// servidor: o app não acessa de jeito nenhum.
export type Acesso = 'linhas' | 'leitura' | 'servidor';

export type Tabela = { id: string; nome: string; acesso: Acesso; colunas: Coluna[]; indices: Indice[] };

export const BANCO = { id: 'financas', nome: 'Finanças' } as const;


const id = (chave: string, obrigatoria = false, nota?: string): Coluna => ({ chave, tipo: 'varchar', tamanho: 36, obrigatoria, nota });
const data = (chave: string, obrigatoria = false, nota?: string): Coluna => ({ chave, tipo: 'varchar', tamanho: 10, obrigatoria, nota });
const mes = (chave: string, obrigatoria = false, nota?: string): Coluna => ({ chave, tipo: 'varchar', tamanho: 7, obrigatoria, nota });
const nome = (tamanho = 80): Coluna => ({ chave: 'nome', tipo: 'varchar', tamanho, obrigatoria: true });
// Espaço e família são times do Appwrite. As preferências do time dizem o que ele é:
// { tipo: 'familia' } na família; { familia, dono } no espaço. Papéis no time: 'owner' criou,
// 'mexer' cria e muda, sem papel só vê. Cada linha: lê quem é do time, muda quem tem 'mexer'.
const espaco = id('espaco_id', true, 'Espaço = time do Appwrite. Categoria e o que é conjunto: a família');
const dono = id('dono_id', true, 'Pessoa que criou a linha');
const compartilhado: Coluna = { chave: 'compartilhado', tipo: 'booleano', padrao: false, nota: 'Antigo: hoje é sempre true, quem vê é quem participa do espaço' };
const espacos = (nota: string): Coluna => ({ chave: 'espacos', tipo: 'varchar', tamanho: 36, lista: true, nota });

export const TABELAS: Tabela[] = [
  {
    id: 'pessoas', nome: 'Pessoas da família', acesso: 'linhas',
    // O id da linha é o id da pessoa. Lê quem é da família; muda só a própria pessoa.
    colunas: [id('familia_id', true), nome(80), { chave: 'cor', tipo: 'varchar', tamanho: 7, obrigatoria: true }],
    indices: [{ chave: 'familia', tipo: 'key', colunas: ['familia_id'] }],
  },
  {
    id: 'ia_tokens', nome: 'Tokens de outras IAs', acesso: 'servidor',
    colunas: [
      id('espaco_id', true), id('pessoa_id', true),
      nome(60),
      { chave: 'token_hash', tipo: 'varchar', tamanho: 64, obrigatoria: true, nota: 'SHA-256 do token; o token em si nunca é guardado' },
      { chave: 'final', tipo: 'varchar', tamanho: 4, obrigatoria: true, nota: 'Últimos caracteres, para reconhecer na lista' },
      { chave: 'nivel', tipo: 'opcao', opcoes: ['leitura', 'lancar', 'tudo'], obrigatoria: true },
      { chave: 'usado_em', tipo: 'varchar', tamanho: 30 },
    ],
    indices: [{ chave: 'token', tipo: 'unique', colunas: ['token_hash'] }, { chave: 'pessoa', tipo: 'key', colunas: ['pessoa_id'] }],
  },
  {
    id: 'convites', nome: 'Convites', acesso: 'servidor',
    colunas: [
      { chave: 'email', tipo: 'varchar', tamanho: 254, obrigatoria: true },
      { chave: 'codigo_hash', tipo: 'varchar', tamanho: 64, obrigatoria: true, nota: 'SHA-256 do código; o código em si nunca é guardado' },
      id('espaco_id', false, 'Vazio: a pessoa começa um espaço novo'),
      id('criado_por', true),
      { chave: 'expira_em', tipo: 'varchar', tamanho: 30, obrigatoria: true, nota: 'Data e hora ISO em UTC' },
      { chave: 'usado_em', tipo: 'varchar', tamanho: 30 },
    ],
    indices: [{ chave: 'codigo', tipo: 'unique', colunas: ['codigo_hash'] }],
  },
  {
    id: 'contas', nome: 'Contas e cartões', acesso: 'linhas',
    colunas: [
      espaco, dono, compartilhado, nome(),
      { chave: 'tipo', tipo: 'opcao', opcoes: TIPOS_CONTA, obrigatoria: true },
      { chave: 'saldo_inicial', tipo: 'centavos', padrao: 0 },
      { chave: 'no_total', tipo: 'booleano', padrao: true, nota: 'Entra na soma do saldo geral' },
      { chave: 'arquivada', tipo: 'booleano', padrao: false },
      { chave: 'cor', tipo: 'varchar', tamanho: 7 },
      { chave: 'icone', tipo: 'varchar', tamanho: 40 },
      { chave: 'ordem', tipo: 'inteiro', min: 0, padrao: 0 },
      // Só para cartão:
      { chave: 'limite', tipo: 'centavos' },
      { chave: 'dia_vencimento', tipo: 'inteiro', min: 1, max: 31 },
      { chave: 'fechamento_regra', tipo: 'opcao', opcoes: ['dias_antes', 'dia_fixo'] },
      { chave: 'fechamento_valor', tipo: 'inteiro', min: 1, max: 31 },
      id('conta_pagamento_id', false, 'Conta sugerida para pagar a fatura'),
      { chave: 'final_cartao', tipo: 'varchar', tamanho: 4, nota: 'Últimos 4 dígitos, para casar com notificações do banco' },
      { chave: 'bandeira', tipo: 'varchar', tamanho: 20 },
      { chave: 'vencimento_util', tipo: 'booleano', padrao: false, nota: 'Vencimento em dia sem banco passa para o próximo dia útil' },
      { chave: 'principal', tipo: 'booleano', padrao: false, nota: 'Já vem escolhida em um lançamento novo' },
    ],
    indices: [{ chave: 'espaco', tipo: 'key', colunas: ['espaco_id'] }],
  },
  {
    id: 'faturas', nome: 'Faturas', acesso: 'linhas',
    // Só guarda datas confirmadas. O total e "paga" saem da soma dos lançamentos.
    colunas: [
      espaco, dono, compartilhado,
      id('conta_id', true, 'Cartão'),
      mes('mes', true, 'Mês do vencimento'),
      data('fecha_em', true), data('vence_em', true),
    ],
    indices: [{ chave: 'cartao_mes', tipo: 'unique', colunas: ['conta_id', 'mes'] }],
  },
  {
    id: 'categorias', nome: 'Categorias', acesso: 'linhas',
    colunas: [
      espaco, nome(60),
      { chave: 'tipo', tipo: 'opcao', opcoes: ['receita', 'despesa'], obrigatoria: true },
      id('pai_id', false, 'Preenchido quando é subcategoria'),
      { chave: 'cor', tipo: 'varchar', tamanho: 7 },
      { chave: 'icone', tipo: 'varchar', tamanho: 40 },
      { chave: 'arquivada', tipo: 'booleano', padrao: false },
      espacos('Vazio: aparece em todos os espaços da família'),
      { chave: 'conferir', tipo: 'booleano', padrao: false, nota: 'Veio de outro espaço sem par com o mesmo nome' },
    ],
    indices: [{ chave: 'espaco_tipo', tipo: 'key', colunas: ['espaco_id', 'tipo'] }],
  },
  {
    id: 'series', nome: 'Fixas e parceladas', acesso: 'linhas',
    colunas: [
      espaco, dono, compartilhado,
      { chave: 'tipo', tipo: 'opcao', opcoes: ['fixa', 'parcelada'], obrigatoria: true },
      { chave: 'frequencia', tipo: 'opcao', opcoes: FREQUENCIAS, padrao: 'mensal' },
      { chave: 'lancamento_tipo', tipo: 'opcao', opcoes: ['receita', 'despesa', 'transferencia'], obrigatoria: true },
      { chave: 'descricao', tipo: 'varchar', tamanho: 200, obrigatoria: true },
      { chave: 'valor', tipo: 'centavos', obrigatoria: true },
      id('conta_id', true),
      id('conta_destino_id', false, 'Só em transferência'),
      id('categoria_id', false, 'Na transferência entre espaços: a do lado que paga'),
      id('categoria_destino_id', false, 'Só na transferência entre espaços: a do lado que recebe'),
      data('inicia_em', true, 'Vencimento da primeira ocorrência'),
      data('termina_em', false, 'Vazio na fixa sem fim'),
      { chave: 'parcela_inicial', tipo: 'inteiro', min: 1, padrao: 1 },
      { chave: 'parcelas', tipo: 'inteiro', min: 1, max: 999 },
      mes('gerada_ate', false, 'Último mês já transformado em lançamentos'),
      { chave: 'ativa', tipo: 'booleano', padrao: true },
    ],
    indices: [
      { chave: 'espaco', tipo: 'key', colunas: ['espaco_id'] },
      { chave: 'geracao', tipo: 'key', colunas: ['ativa', 'gerada_ate'] },
    ],
  },
  {
    id: 'lancamentos', nome: 'Lançamentos', acesso: 'linhas',
    colunas: [
      espaco, dono, compartilhado,
      id('conta_id', true, 'Conta ou cartão'),
      { chave: 'tipo', tipo: 'opcao', opcoes: TIPOS_LANCAMENTO, obrigatoria: true },
      { chave: 'descricao', tipo: 'varchar', tamanho: 200, obrigatoria: true },
      { chave: 'valor', tipo: 'centavos', obrigatoria: true, nota: 'Despesa positiva é reembolso ou estorno' },
      id('categoria_id', false, 'Categoria ou subcategoria'),
      data('lancado_em', true, 'Dia em que aconteceu'),
      data('vence_em', true, 'No cartão, vencimento da fatura'),
      data('efetivado_em', false, 'Vazio enquanto está pendente'),
      data('caixa_em', true, 'Calculada: efetivado_em ou, se pendente, vence_em'),
      mes('mes_caixa', true, 'Calculado de caixa_em; no cartão, é o mês da fatura'),
      mes('mes_compra', true, 'Calculado de lancado_em'),
      id('grupo_id', false, 'Liga as partes de uma transferência, pagamento de fatura ou compra dividida'),
      { chave: 'grupo_tipo', tipo: 'opcao', opcoes: ['transferencia', 'pagamento_fatura', 'divisao'] },
      id('serie_id'),
      { chave: 'parcela', tipo: 'inteiro', min: 1, max: 9999 },
      { chave: 'parcelas', tipo: 'inteiro', min: 1, max: 999 },
      { chave: 'observacoes', tipo: 'texto' },
      { chave: 'etiquetas', tipo: 'varchar', tamanho: 40, lista: true },
      { chave: 'iof', tipo: 'centavos', nota: 'Parte do valor que é IOF, positiva: o valor já inclui' },
      { chave: 'juros', tipo: 'centavos', nota: 'Parte do valor que é juros, positiva: o valor já inclui' },
      { chave: 'origem', tipo: 'opcao', opcoes: ORIGENS, padrao: 'manual' },
      { chave: 'origem_chave', tipo: 'varchar', tamanho: 64, nota: 'Impressão digital que impede importar ou notificar duas vezes' },
      id('importacao_id'),
      id('criado_por', true),
    ],
    indices: [
      { chave: 'extrato', tipo: 'key', colunas: ['espaco_id', 'caixa_em'] },
      { chave: 'compras', tipo: 'key', colunas: ['espaco_id', 'mes_compra'] },
      { chave: 'conta_caixa', tipo: 'key', colunas: ['conta_id', 'caixa_em'] },
      { chave: 'conta_efetivado', tipo: 'key', colunas: ['conta_id', 'efetivado_em'] },
      { chave: 'categoria_mes', tipo: 'key', colunas: ['categoria_id', 'mes_caixa'] },
      { chave: 'grupo', tipo: 'key', colunas: ['grupo_id'] },
      { chave: 'importacao', tipo: 'key', colunas: ['importacao_id'] },
      { chave: 'sem_repetir', tipo: 'unique', colunas: ['espaco_id', 'dono_id', 'origem_chave'] },
    ],
  },
  {
    id: 'orcamentos', nome: 'Orçamentos', acesso: 'linhas',
    // Mudar o valor encerra a linha atual e cria outra: os meses passados não mudam.
    colunas: [
      espaco, dono, compartilhado, nome(),
      { chave: 'categoria_ids', tipo: 'varchar', tamanho: 36, lista: true, nota: 'Vazio: todas as despesas' },
      { chave: 'valor', tipo: 'centavos', obrigatoria: true },
      { chave: 'base', tipo: 'opcao', opcoes: ['caixa', 'compra'], padrao: 'caixa', nota: 'Conta pelo vencimento ou pelo dia da compra' },
      mes('mes_inicio', true), mes('mes_fim'),
      espacos('Só no orçamento conjunto (espaco_id é a família): de quais espaços o gasto é somado'),
    ],
    indices: [{ chave: 'espaco_inicio', tipo: 'key', colunas: ['espaco_id', 'mes_inicio'] }],
  },
  {
    id: 'metas', nome: 'Metas', acesso: 'linhas',
    colunas: [
      espaco, dono, compartilhado, nome(),
      { chave: 'valor_alvo', tipo: 'centavos', obrigatoria: true },
      { chave: 'valor_inicial', tipo: 'centavos', padrao: 0 },
      data('prazo'),
      id('conta_id', false, 'Vinculada: o progresso é o saldo da conta. Vazia: são os depósitos'),
      data('concluida_em'),
      { chave: 'cor', tipo: 'varchar', tamanho: 7 },
      { chave: 'icone', tipo: 'varchar', tamanho: 40 },
    ],
    indices: [{ chave: 'espaco', tipo: 'key', colunas: ['espaco_id'] }],
  },
  {
    id: 'metas_depositos', nome: 'Depósitos das metas', acesso: 'linhas',
    colunas: [
      espaco, dono, compartilhado,
      id('meta_id', true),
      { chave: 'valor', tipo: 'centavos', obrigatoria: true, nota: 'Negativo é retirada' },
      data('feito_em', true),
      { chave: 'observacao', tipo: 'varchar', tamanho: 200 },
    ],
    indices: [{ chave: 'meta', tipo: 'key', colunas: ['meta_id', 'feito_em'] }],
  },
  {
    id: 'importacoes', nome: 'Importações', acesso: 'linhas',
    colunas: [
      espaco, dono,
      { chave: 'arquivo', tipo: 'varchar', tamanho: 200, obrigatoria: true },
      { chave: 'criados', tipo: 'inteiro', min: 0, padrao: 0 },
      { chave: 'repetidos', tipo: 'inteiro', min: 0, padrao: 0 },
      { chave: 'situacao', tipo: 'opcao', opcoes: ['em_andamento', 'concluida', 'desfeita'], padrao: 'em_andamento' },
    ],
    indices: [{ chave: 'espaco', tipo: 'key', colunas: ['espaco_id'] }],
  },
  {
    id: 'ia_config', nome: 'Configuração da IA', acesso: 'servidor',
    colunas: [
      espaco,
      { chave: 'url', tipo: 'varchar', tamanho: 500, obrigatoria: true },
      { chave: 'chave', tipo: 'varchar', tamanho: 1000, cifrada: true, nota: 'Nunca volta para o app' },
      { chave: 'modelo', tipo: 'varchar', tamanho: 200 },
      { chave: 'liberdade', tipo: 'opcao', opcoes: ['padrao', 'total'], padrao: 'padrao', nota: 'padrao: cria direto, confirma o resto' },
    ],
    indices: [{ chave: 'espaco', tipo: 'unique', colunas: ['espaco_id'] }],
  },
  {
    id: 'ia_conversas', nome: 'Conversas com a IA', acesso: 'leitura',
    colunas: [espaco, dono, { chave: 'titulo', tipo: 'varchar', tamanho: 120 }],
    indices: [{ chave: 'dono', tipo: 'key', colunas: ['dono_id'] }],
  },
  {
    id: 'ia_mensagens', nome: 'Mensagens da IA', acesso: 'leitura',
    colunas: [
      id('conversa_id', true), dono,
      { chave: 'papel', tipo: 'opcao', opcoes: ['usuario', 'assistente', 'ferramenta'], obrigatoria: true },
      { chave: 'conteudo', tipo: 'texto_medio', obrigatoria: true },
    ],
    indices: [{ chave: 'conversa', tipo: 'key', colunas: ['conversa_id'] }],
  },
  {
    id: 'ia_acoes', nome: 'Ações da IA', acesso: 'leitura',
    // Guarda o antes e o depois: é o que permite confirmar e desfazer.
    colunas: [
      espaco, dono,
      id('conversa_id', true),
      id('lote_id', true, 'Ações do mesmo pedido são confirmadas e desfeitas juntas'),
      { chave: 'acao', tipo: 'opcao', opcoes: ['criar', 'editar', 'excluir'], obrigatoria: true },
      { chave: 'tabela', tipo: 'varchar', tamanho: 36, obrigatoria: true },
      id('linha_id', true),
      { chave: 'antes', tipo: 'texto_medio' },
      { chave: 'depois', tipo: 'texto_medio' },
      { chave: 'situacao', tipo: 'opcao', opcoes: ['pendente', 'aplicada', 'recusada', 'desfeita'], obrigatoria: true },
    ],
    indices: [{ chave: 'lote', tipo: 'key', colunas: ['lote_id'] }, { chave: 'conversa', tipo: 'key', colunas: ['conversa_id'] }],
  },
];
