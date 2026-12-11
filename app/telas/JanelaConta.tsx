import { useState } from 'react';
import { novoLancamento, reais } from '../../dominio/lancamento.ts';
import { hoje, nomeDoMes } from '../../dominio/mes.ts';
import { detalhesDaConta, faturasAbertas, saldoDaConta } from '../../dominio/saldo.ts';
import type { Conta } from '../../dominio/tipos.ts';
import { useContas, useContexto, useDoMes, useGravar, useSomas } from '../dados/consultas.ts';
import { useSessao, type AcaoConta } from '../dados/contexto.tsx';
import { atualizar, criar } from '../dados/servidor.ts';
import { Dinheiro, Opcoes } from '../ui/Campos.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, cx, Erro, Ossos, Selo, Valor } from '../ui/pecas.tsx';
import { Conciliar } from './Conciliar.tsx';
import { FormConta, NOMES_CONTA, RemoverConta } from './Contas.tsx';
import { MoverConta } from './MoverConta.tsx';

type Props = { conta: Conta; aoFechar: () => void };
export function JanelaConta({ acao, ...p }: Props & { acao: AcaoConta }) {
  const X = { editar: FormConta, detalhes: Detalhes, reajustar: Reajustar, conferir: Conciliar, espaco: MoverConta, remover: RemoverConta }[acao];
  return <X {...p} />;
}

/** De onde saiu o saldo do mês, somado por tipo de movimento. */
function Detalhes({ conta, aoFechar }: Props) {
  const { mes, abrir } = useSessao(), { todas } = useContas(), doMes = useDoMes(), somas = useSomas();
  if (!doMes.data || !somas.data) return <Janela titulo={conta.nome} aoFechar={aoFechar}>{doMes.error || somas.error ? <Erro erro={doMes.error ?? somas.error} /> : <Ossos linhas={6} />}</Janela>;
  const s = saldoDaConta(conta, somas.data, todas), d = detalhesDaConta(conta, doMes.data), abertas = todas.filter((c) => c.tipo === 'cartao' && c.conta_pagamento_id === conta.id).reduce((t, c) => t + faturasAbertas(c, somas.data!), 0);
  const linhas = [['Receitas', d.receitas], ['Transferências recebidas', d.creditadas], ['Transferências enviadas', d.debitadas], ['Despesas', d.despesas], ['Faturas de cartão', { feito: d.faturas.feito, falta: d.faturas.falta + abertas }], ['Ajustes de saldo', d.ajustes]] as const;
  // Contas atrasadas de outros meses e, em mês futuro, o que ainda falta do mês atual também entram no previsto.
  const antes = s.previsto - s.atual - linhas.reduce((t, [, v]) => t + v.falta, 0);
  const total = (nome: string, v: number, forte = false) => <div className="flex min-h-11 items-center justify-between gap-3 border-b border-linha/70 last:border-0"><dt className={forte ? 'font-semibold' : 'text-fraco'}>{nome}</dt><dd><Valor v={v} tinta={v < 0 ? 'saida' : 'neutra'} className={forte ? 'text-lg font-semibold' : ''} /></dd></div>;
  return (
    <Janela titulo="Detalhes da conta" aoFechar={aoFechar} rodape={<><Botao variante="texto" icone="tune" onClick={() => abrir({ janela: 'conta', acao: 'reajustar', conta })}>Reajustar saldo</Botao><Botao onClick={aoFechar}>Fechar</Botao></>}>
      <div className="flex items-center gap-3"><Selo nome={conta.nome} cor={conta.cor} icone={conta.icone} className="size-12" /><div><p className="text-lg font-medium">{conta.nome}</p><p className="text-sm text-fraco">{NOMES_CONTA[conta.tipo]}, {nomeDoMes(mes).toLowerCase()}</p></div></div>
      <dl>{total('Saldo inicial do mês', s.inicial)}</dl>
      <table className="w-full text-right">
        <thead><tr className="text-[13px] text-fraco [&>th]:pb-1 [&>th]:font-normal"><th className="text-left">Movimentos</th><th>Efetivado</th><th>Pendente</th></tr></thead>
        <tbody>{linhas.filter(([n, v]) => v.feito || v.falta || ['Receitas', 'Despesas'].includes(n)).map(([n, v]) => <tr key={n} className="border-t border-linha/70 [&>td]:py-2.5"><td className="text-left">{n}</td><td><Valor v={v.feito} tinta="auto" /></td><td><Valor v={v.falta} tinta="auto" className={cx(!v.falta && 'text-fraco')} /></td></tr>)}
          {antes !== 0 && <tr className="border-t border-linha/70 [&>td]:py-2.5"><td className="text-left">Pendente de outros meses</td><td /><td><Valor v={antes} tinta="auto" /></td></tr>}</tbody>
      </table>
      <dl className="rounded-2xl bg-manso px-4">{total('Saldo atual', s.atual, true)}{total('Previsto no fim do mês', s.previsto, true)}{total('Resultado do mês', s.previsto - s.inicial)}</dl>
    </Janela>
  );
}

type Modo = 'ajuste' | 'lancar' | 'transferir' | 'inicial';
/** O saldo do app não bate com o do banco: a pessoa escolhe como a diferença entra. */
function Reajustar(p: Props) {
  const agora = hoje().slice(0, 7), { todas } = useContas(), somas = useSomas(agora);
  return somas.data ? <FormReajuste {...p} atual={saldoDaConta(p.conta, somas.data, todas).atual} /> : <Janela titulo="Reajustar saldo" aoFechar={p.aoFechar}>{somas.error ? <Erro erro={somas.error} /> : <Ossos linhas={2} />}</Janela>;
}
function FormReajuste({ conta, atual, aoFechar }: Props & { atual: number }) {
  const [valor, setValor] = useState(atual), [modo, setModo] = useState<Modo>('ajuste'), ctx = useContexto(), gravar = useGravar(), { abrir } = useSessao(), { contas } = useContas(), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), dif = valor - atual, h = hoje(), oque = dif > 0 ? 'receita' : 'despesa';
  const enviar = async () => {
    if (!dif) { aoFechar(); return; }
    if (modo === 'lancar') { abrir({ janela: 'lancamento', tipo: oque, conta_id: conta.id, valor: Math.abs(dif) }); return; }
    if (modo === 'transferir') { const outra = contas.find((c) => c.id !== conta.id)?.id; abrir({ janela: 'lancamento', tipo: 'transferencia', valor: Math.abs(dif), ...(dif < 0 ? { conta_id: conta.id } : { conta_id: outra, destino_id: conta.id }) }); return; }
    setOcupado(true);
    try {
      await gravar([modo === 'inicial' ? atualizar('contas', { ...conta, saldo_inicial: conta.saldo_inicial + dif }) : criar('lancamentos', novoLancamento(conta, ctx, { tipo: 'ajuste', descricao: 'Ajuste de saldo', valor: dif, lancado_em: h, vence_em: h, efetivado_em: h }))], 'Saldo ajustado');
      aoFechar();
    } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={`Reajustar saldo: ${conta.nome}`} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>{modo === 'lancar' || modo === 'transferir' ? 'Continuar' : 'Ajustar'}</Botao></>}>
      <Dinheiro rotulo="Saldo que aparece no banco agora" valor={valor} mudar={setValor} grande foco negativo dica={dif ? <>Diferença de <b className="text-texto">{reais(dif)}</b>.</> : 'O saldo já está igual ao do app.'} />
      {dif !== 0 && <Opcoes rotulo="O que fazer com a diferença" valor={modo} mudar={setModo} itens={[
        { id: 'ajuste', icone: 'tune', nome: 'Criar um ajuste', texto: 'Uma linha com a data de hoje. Não conta como receita nem despesa.' },
        { id: 'lancar', icone: dif > 0 ? 'add' : 'remove', nome: `Lançar como ${oque}`, texto: 'Você escolhe a descrição e a categoria.' },
        ...(contas.length > 1 ? [{ id: 'transferir' as const, icone: 'payments' as const, nome: 'Lançar como transferência', texto: dif > 0 ? 'O dinheiro veio de outra conta.' : 'O dinheiro foi para outra conta.' }] : []),
        { id: 'inicial', icone: 'history', nome: 'Mudar o saldo inicial', texto: 'O saldo de todos os meses muda junto.' },
      ]} />}
      <Erro erro={erro} />
    </Janela>
  );
}
