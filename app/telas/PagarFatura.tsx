import { useState } from 'react';
import { faturasAbertas } from '../../dominio/saldo.ts';
import { datasDaFatura } from '../../dominio/cartao.ts';
import { montarPagamentoFatura, reais } from '../../dominio/lancamento.ts';
import { diaCurto, fimDoMes, hoje, inicioDoMes, nomeDoMes } from '../../dominio/mes.ts';
import type { Conta } from '../../dominio/tipos.ts';
import { useContas, useContexto, useGravar, usePeriodo, useSomas } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { criar } from '../dados/servidor.ts';
import { Data, Dinheiro, Escolha } from '../ui/Campos.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, Erro, Ossos } from '../ui/pecas.tsx';
import { opcoesDeConta } from './FormLancamento.tsx';

export function PagarFatura({ cartao, mes, aoFechar }: { cartao: Conta; mes: string; aoFechar: () => void }) {
  const doMes = usePeriodo(inicioDoMes(mes), fimDoMes(mes)), somas = useSomas(mes);
  if (!doMes.data || !somas.data) return <Janela titulo="Pagar fatura" aoFechar={aoFechar}>{doMes.error ? <Erro erro={doMes.error} tentar={doMes.refetch} /> : <Ossos />}</Janela>;
  // Sugere a dívida desta fatura. Se sobrou algo de meses anteriores, vem junto.
  return <Formulario cartao={cartao} mes={mes} falta={Math.max(0, -faturasAbertas(cartao, somas.data))} aoFechar={aoFechar} />;
}

function Formulario({ cartao, mes, falta, aoFechar }: { cartao: Conta; mes: string; falta: number; aoFechar: () => void }) {
  const { contas } = useContas(), { abrir } = useSessao(), ctx = useContexto(), gravar = useGravar(), fatura = datasDaFatura(cartao, mes, ctx.faturas);
  const [valor, setValor] = useState(falta), [contaId, setConta] = useState(cartao.conta_pagamento_id ?? contas[0]?.id ?? null), [dia, setDia] = useState(hoje()), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false);
  const enviar = async () => {
    const conta = contas.find((c) => c.id === contaId);
    if (!conta) { setErro(new Error('Escolha a conta de onde sai o dinheiro.')); return; }
    setOcupado(true);
    try { await gravar(montarPagamentoFatura({ valor, dia, fatura }, cartao, conta, ctx).map((l) => criar('lancamentos', l)), valor < falta ? 'Pagamento parcial registrado' : 'Fatura paga'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={`Pagar fatura ${cartao.nome}`} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" className="mr-auto" onClick={() => abrir({ janela: 'cartao', acao: 'parcelar', cartao, mes })}>Parcelar</Botao><Botao type="submit" className="whitespace-nowrap" icone="check" ocupado={ocupado}>Registrar pagamento</Botao></>}>
      <p className="text-fraco">Fatura de {nomeDoMes(mes).toLowerCase()}, vence em {diaCurto(fatura.vence_em)}.</p>
      <Dinheiro rotulo="Valor pago" valor={valor} mudar={setValor} grande foco dica={valor < falta ? `Faltam ${reais(falta - valor)} para quitar.` : valor > falta ? `${reais(valor - falta)} a mais que a fatura.` : undefined} />
      <Escolha rotulo="Sai da conta" valor={contaId} mudar={setConta} opcoes={opcoesDeConta(contas)} />
      <Data rotulo="Pago em" valor={dia} mudar={setDia} atalhos />
      <Erro erro={erro} />
    </Janela>
  );
}
