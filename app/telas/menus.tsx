// Menus do cartão e da conta: os mesmos no Início, em Cartões, em Contas e no extrato.
import { useNavigate } from 'react-router';
import type { Conta } from '../../dominio/tipos.ts';
import { useGravar } from '../dados/consultas.ts';
import { useSessao, type AcaoCartao, type AcaoConta } from '../dados/contexto.tsx';
import { atualizar } from '../dados/servidor.ts';
import type { NomeIcone } from '../ui/Icone.tsx';
import type { ItemMenu } from '../ui/pecas.tsx';

export function useMenus(): (c: Conta) => ItemMenu[] {
  const { abrir, mes, espacos, podeMexer } = useSessao(), ir = useNavigate(), gravar = useGravar();
  return (c) => {
    const pode = podeMexer(c.espaco_id), mover = espacos.filter((e) => podeMexer(e.id)).length > 1;
    // Em espaço de só ver, dá para olhar, nunca mudar.
    if (!pode) return c.tipo === 'cartao'
      ? [{ nome: 'Extrato', icone: 'receipt_long', acao: () => ir(`/lancamentos?conta=${c.id}`) }, { nome: 'Histórico de faturas', icone: 'history', acao: () => abrir({ janela: 'cartao', acao: 'historico', cartao: c, mes }) }, { nome: 'Evolução mensal', icone: 'query_stats', acao: () => abrir({ janela: 'cartao', acao: 'evolucao', cartao: c, mes }) }]
      : [{ nome: 'Extrato', icone: 'receipt_long', acao: () => ir(`/lancamentos?conta=${c.id}`) }, { nome: 'Detalhes', icone: 'info', acao: () => abrir({ janela: 'conta', acao: 'detalhes', conta: c }) }];
    if (c.arquivada) return [{ nome: 'Desarquivar', icone: 'unarchive', acao: () => { gravar([atualizar('contas', { ...c, arquivada: false })], `${c.nome} voltou`).catch(() => {}); } }];
    const extrato: ItemMenu = { nome: 'Extrato', icone: 'receipt_long', acao: () => ir(`/lancamentos?conta=${c.id}`) };
    if (c.tipo === 'cartao') {
      const x = (nome: string, icone: NomeIcone, acao: AcaoCartao, perigo = false): ItemMenu => ({ nome, icone, perigo, acao: () => abrir({ janela: 'cartao', acao, cartao: c, mes }) });
      return [
        { nome: 'Nova despesa', icone: 'add', acao: () => abrir({ janela: 'lancamento', tipo: 'despesa', conta_id: c.id }) }, { nome: 'Pagar fatura', icone: 'check_circle', acao: () => abrir({ janela: 'fatura', cartao: c, mes }) },
        x('Reajustar fatura', 'tune', 'reajustar'), x('Parcelar fatura', 'splitscreen_vertical_add', 'parcelar'), x('Mover para o próximo vencimento', 'event_upcoming', 'mover'), { nome: 'Estornar', icone: 'undo', acao: () => abrir({ janela: 'lancamento', tipo: 'despesa', conta_id: c.id, estorno: true }) }, 'linha',
        extrato, x('Histórico de faturas', 'history', 'historico'), x('Evolução mensal', 'query_stats', 'evolucao'), x('Gráfico por categorias', 'donut_small', 'categorias'), x('Conferir com o banco', 'rule', 'conferir'), 'linha',
        x('Editar cartão', 'edit', 'editar'), x('Datas desta fatura', 'calendar_month', 'datas'), mover && x('Mover para outro espaço', 'swap_horiz', 'espaco'), x('Excluir ou arquivar', 'delete', 'remover', true),
      ];
    }
    const x = (nome: string, icone: NomeIcone, acao: AcaoConta, perigo = false): ItemMenu => ({ nome, icone, perigo, acao: () => abrir({ janela: 'conta', acao, conta: c }) });
    return [
      extrato, x('Detalhes', 'info', 'detalhes'), x('Reajustar saldo', 'tune', 'reajustar'), x('Realizar conciliação', 'rule', 'conferir'), 'linha',
      { nome: 'Nova despesa', icone: 'remove', acao: () => abrir({ janela: 'lancamento', tipo: 'despesa', conta_id: c.id }) }, { nome: 'Nova receita', icone: 'add', acao: () => abrir({ janela: 'lancamento', tipo: 'receita', conta_id: c.id }) }, { nome: 'Transferir', icone: 'payments', acao: () => abrir({ janela: 'lancamento', tipo: 'transferencia', conta_id: c.id }) }, 'linha',
      x('Editar conta', 'edit', 'editar'), mover && x('Mover para outro espaço', 'swap_horiz', 'espaco'), x('Excluir ou arquivar', 'delete', 'remover', true),
    ];
  };
}
