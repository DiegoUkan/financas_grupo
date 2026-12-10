import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { bancoPeloNome } from '../../dominio/bancos.ts';
import { datasDaFatura, resumoDaFatura, type SituacaoFatura } from '../../dominio/cartao.ts';
import { reais } from '../../dominio/lancamento.ts';
import { diaCurto, diasEntre, fimDoMes, hoje, inicioDoMes, nomeDoMes, somarMeses } from '../../dominio/mes.ts';
import { limiteUsado } from '../../dominio/saldo.ts';
import type { Conta, Fatura } from '../../dominio/tipos.ts';
import { Pilula, Tela } from '../casca/Tela.tsx';
import { nomeDaConta, useContas, useDoMes, useGravar, useLista, usePeriodo, useSomas } from '../dados/consultas.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, novoId } from '../dados/servidor.ts';
import { Campo, Data, Dinheiro, Escolha, Texto } from '../ui/Campos.tsx';
import { Legenda, Progresso } from '../ui/graficos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, BotaoIcone, Cartao, cx, Dica, Erro, Etiqueta, Fichas, MenuMais, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { contaVazia, Cores, QuemVe, RemoverConta, useSalvarConta } from './Contas.tsx';
import { MoverConta } from './MoverConta.tsx';

const SITUACAO: Record<SituacaoFatura, { nome: string; tom: 'azul' | 'verde' | 'vermelho' | 'neutro' | 'ambar'; icone: 'lock_open' | 'lock' | 'check' | 'warning' | 'remove' }> = {
  aberta: { nome: 'Aberta', tom: 'azul', icone: 'lock_open' }, fechada: { nome: 'Fechada', tom: 'ambar', icone: 'lock' }, atrasada: { nome: 'Atrasada', tom: 'vermelho', icone: 'warning' }, paga: { nome: 'Paga', tom: 'verde', icone: 'check' }, vazia: { nome: 'Sem compras', tom: 'neutro', icone: 'remove' },
};

function FormCartao({ cartao, aoFechar }: { cartao?: Conta; aoFechar: () => void }) {
  const { espaco, pessoa } = useSessao(), { contas, cartoes } = useContas(), salvar = useSalvarConta();
  const [c, setC] = useState<Conta>(() => cartao ?? contaVazia(espaco.id, pessoa.id, { tipo: 'cartao', ordem: cartoes.length, dia_vencimento: 10, fechamento_regra: 'dias_antes', fechamento_valor: 7, conta_pagamento_id: contas[0]?.id ?? null, limite: 0 }));
  const [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), [corManual, setCorManual] = useState(!!cartao);
  const por = (m: Partial<Conta>) => setC((a) => ({ ...a, ...m })), dia = (v: string) => Number(v.replace(/\D/g, '').slice(0, 2)) || null;
  const erros = { nome: c.nome.trim() ? null : 'Dê um nome ao cartão.', vence: c.dia_vencimento && c.dia_vencimento <= 31 ? null : 'Use um dia de 1 a 31.', fecha: c.fechamento_valor && c.fechamento_valor <= (c.fechamento_regra === 'dia_fixo' ? 31 : 25) ? null : c.fechamento_regra === 'dia_fixo' ? 'Use um dia de 1 a 31.' : 'Use de 1 a 25 dias.', final: !c.final_cartao || c.final_cartao.length === 4 ? null : 'São 4 números.' };
  const valido = !Object.values(erros).some(Boolean), previa = !erros.vence && !erros.fecha ? datasDaFatura(c, hoje().slice(0, 7)) : null;
  const enviar = async () => {
    setTentou(true);
    if (!valido) return;
    setOcupado(true);
    try { await salvar({ ...c, nome: c.nome.trim(), cor: c.cor ?? '#1e88e5', final_cartao: c.final_cartao || null }, cartao); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={cartao ? 'Editar cartão' : 'Novo cartão'} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></>}>
      <div className="flex items-end gap-3"><Selo quadrado nome={c.nome || '?'} cor={c.cor ?? '#1e88e5'} className="size-12" /><Texto className="flex-1" rotulo="Nome" value={c.nome} maxLength={80} autoComplete="off" data-foco onChange={(e) => por({ nome: e.target.value, ...(corManual ? {} : { cor: bancoPeloNome(e.target.value)?.cor ?? null }) })} erro={tentou ? erros.nome : null} placeholder="Ex.: Nubank" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Dinheiro rotulo="Limite" valor={c.limite ?? 0} mudar={(v) => por({ limite: v })} />
        <Texto rotulo="Final do cartão (opcional)" inputMode="numeric" value={c.final_cartao ?? ''} onChange={(e) => por({ final_cartao: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="1234" erro={tentou ? erros.final : null} dica="Ajuda a ligar as notificações do banco a este cartão." />
        <Texto rotulo="Vence no dia" inputMode="numeric" value={c.dia_vencimento ?? ''} onChange={(e) => por({ dia_vencimento: dia(e.target.value) })} erro={tentou ? erros.vence : null} />
        <Escolha rotulo="Paga com a conta" valor={c.conta_pagamento_id} mudar={(id) => por({ conta_pagamento_id: id })} opcoes={contas.map((x) => ({ id: x.id, nome: x.nome, cor: x.cor, icone: x.icone }))} />
      </div>
      <Campo rotulo="Fechamento da fatura" dica={previa && `Exemplo: a que vence em ${diaCurto(previa.vence_em)} fecha em ${diaCurto(previa.fecha_em)}. Compra nesse dia já entra na seguinte.`}>{(id) => <>
        <Fichas rotulo="Regra do fechamento" valor={c.fechamento_regra ?? 'dias_antes'} mudar={(r) => por({ fechamento_regra: r })} itens={[{ id: 'dias_antes', nome: 'Dias antes' }, { id: 'dia_fixo', nome: 'Dia fixo' }]} />
        <span className="mt-1 flex items-center gap-2 text-fraco">{c.fechamento_regra === 'dia_fixo' && 'Todo dia'}<input id={id} inputMode="numeric" value={c.fechamento_valor ?? ''} onChange={(e) => por({ fechamento_valor: dia(e.target.value) })} className={cx('min-h-11 w-16 rounded-2xl border border-linha bg-manso text-center text-base text-texto outline-none focus:border-azul', tentou && erros.fecha && 'border-vermelho')} />{c.fechamento_regra !== 'dia_fixo' && 'dias antes do vencimento'}</span>
        {tentou && erros.fecha && <p role="alert" className="text-[13.5px] text-vermelho">{erros.fecha}</p>}
      </>}</Campo>
      <Cores valor={c.cor} mudar={(cor) => { setCorManual(true); por({ cor }); }} />
      <QuemVe oque="este cartão" compartilhado={c.compartilhado} mudar={(v) => por({ compartilhado: v })} pode={!cartao || cartao.dono_id === pessoa.id} />
      <Erro erro={erro} />
    </Janela>
  );
}

/** O banco às vezes muda o dia. A data confirmada aqui vale só para esta fatura. */
function DatasDaFatura({ cartao, mes, faturas, aoFechar }: { cartao: Conta; mes: string; faturas: Fatura[]; aoFechar: () => void }) {
  const gravar = useGravar(), s = useServidor(), atual = faturas.find((f) => f.conta_id === cartao.id && f.mes === mes), d = datasDaFatura(cartao, mes, faturas), [fecha, setFecha] = useState(d.fecha_em), [vence, setVence] = useState(d.vence_em), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false);
  const enviar = async () => {
    if (!fecha || !vence || fecha >= vence) { setErro(new Error('O fechamento precisa ser antes do vencimento.')); return; }
    if (vence.slice(0, 7) !== mes) { setErro(new Error('O vencimento precisa continuar no mesmo mês.')); return; }
    setOcupado(true);
    try {
      const { espaco_id, dono_id, compartilhado } = cartao, linha: Fatura = { id: atual?.id ?? novoId(), espaco_id, dono_id, compartilhado, conta_id: cartao.id, mes, fecha_em: fecha, vence_em: vence };
      // As compras desta fatura acompanham o novo vencimento.
      const compras = (await s.ligados('conta_id', cartao.id)).filter((l) => l.mes_caixa === mes && l.vence_em !== vence);
      await gravar([atual ? atualizar('faturas', linha) : criar('faturas', linha), ...compras.map((l) => atualizar('lancamentos', { ...l, vence_em: vence, caixa_em: vence }))], 'Datas da fatura salvas');
      aoFechar();
    } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo="Datas desta fatura" aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></>}>
      <p className="text-fraco">Use quando o banco mudar o dia só neste mês. A regra do cartão continua igual.</p>
      <div className="grid gap-4 sm:grid-cols-2"><Data rotulo="Fecha em" valor={fecha} mudar={setFecha} /><Data rotulo="Vence em" valor={vence} mudar={setVence} /></div>
      <Erro erro={erro} />
    </Janela>
  );
}

/** O que já está comprometido nos próximos meses, somando parcelas e compras fixas. */
function FaturasFuturas({ cartoes }: { cartoes: Conta[] }) {
  const { mes, mudarMes } = useSessao(), meses = Array.from({ length: 6 }, (_, i) => somarMeses(mes, i)), q = usePeriodo(inicioDoMes(mes), fimDoMes(meses[5]!));
  const linhas = meses.map((m) => ({ m, partes: cartoes.map((c) => ({ c, v: Math.max(0, -(q.data ?? []).reduce((t, l) => (l.conta_id === c.id && l.mes_caixa === m && l.tipo !== 'pagamento_fatura' ? t + l.valor : t), 0)) })) })).map((l) => ({ ...l, total: l.partes.reduce((t, p) => t + p.v, 0) }));
  const maior = Math.max(...linhas.map((l) => l.total), 1);
  if (!q.data) return null;
  return (
    <Cartao titulo="Próximas faturas" sub="Parcelas e compras que já estão lançadas">
      <ul className="flex flex-col">
        {linhas.map((l, i) => (
          <li key={l.m}><button type="button" onClick={() => mudarMes(l.m)} aria-label={`${nomeDoMes(l.m)}: ${reais(l.total)}`} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 text-left hover:bg-manso">
            <span className={cx('w-22 shrink-0', i === 0 ? 'font-medium' : 'text-fraco')}>{nomeDoMes(l.m, false)}</span>
            <span className="flex h-4 min-w-0 flex-1 gap-0.5">{l.partes.filter((p) => p.v > 0).map((p) => <Dica key={p.c.id} texto={<><b>{p.c.nome}</b><br />{reais(p.v)}</>} lado="top"><i className="min-w-1 origin-left animate-[crescer_.6s_var(--ease-sai)] last:rounded-r-full" style={{ width: `${(p.v / maior) * 100}%`, background: p.c.cor ?? '#1e88e5' }} /></Dica>)}</span>
            <Valor v={l.total} className="w-28 shrink-0 text-right" />
          </button></li>
        ))}
      </ul>
      {cartoes.length > 1 && <Legenda itens={cartoes.map((c) => [c.nome, c.cor ?? '#1e88e5'])} />}
    </Cartao>
  );
}

export function Cartoes() {
  const { mes, abrir, espacos } = useSessao(), { cartoes, todas, porId, isPending, error, refetch } = useContas(), faturas = useLista('faturas'), doMes = useDoMes(), somas = useSomas(), gravar = useGravar(), ir = useNavigate(), [p, setP] = useSearchParams(), h = hoje();
  const [janela, setJanela] = useState<{ tipo: 'form' | 'datas' | 'mover' | 'remover'; cartao?: Conta } | null>(() => (p.get('novo') ? { tipo: 'form' } : null)), [arquivados, setArquivados] = useState(false);
  const fechar = () => { setJanela(null); if (p.get('novo')) setP({}, { replace: true }); };
  const guardados = todas.filter((c) => c.arquivada && c.tipo === 'cartao'), mostrar = arquivados ? guardados : cartoes;
  const linhas = mostrar.map((c) => ({ c, f: resumoDaFatura(c, mes, doMes.data ?? [], h, faturas.lista), usado: somas.data ? limiteUsado(c, somas.data) : 0 }));
  const total = linhas.reduce((t, l) => ({ livre: t.livre + (l.c.limite ?? 0) - l.usado, faturas: t.faturas + Math.max(0, l.f.total), falta: t.falta + Math.max(0, l.f.falta) }), { livre: 0, faturas: 0, falta: 0 });
  const reabrir = (c: Conta) => { const ls = (doMes.data ?? []).filter((l) => l.conta_id === c.id && l.tipo === 'pagamento_fatura'); if (ls[0]) abrir({ janela: 'lancamento', lancamento: ls[0] }); };
  const resumo = <dl className="flex rounded-cartao bg-papel py-3 text-texto md:gap-x-8 md:px-6">{([['Faturas do mês', total.faturas], ['Falta pagar', total.falta], ['Limite livre', total.livre]] as const).map(([n, v]) => <div key={n} className="flex flex-1 flex-col items-center md:flex-row md:justify-center md:gap-2"><dt className="text-[12.5px] whitespace-nowrap text-fraco md:text-sm">{n}</dt><dd><Valor v={v} className="font-semibold" /></dd></div>)}</dl>;
  return (
    <Tela titulo="Cartões" topo={cartoes.length > 0 && resumo} novo={() => setJanela({ tipo: 'form' })} rotuloNovo="Novo cartão" acoes={[{ nome: 'Novo cartão', icone: 'add', acao: () => setJanela({ tipo: 'form' }) }, guardados.length > 0 && { nome: arquivados ? 'Ver cartões ativos' : `Ver arquivados (${guardados.length})`, icone: 'archive', acao: () => setArquivados(!arquivados) }]}>
      {(error || doMes.error) && <Erro erro={error ?? doMes.error} tentar={() => { refetch(); doMes.refetch(); }} />}
      {isPending || doMes.isPending ? <Cartao><Ossos linhas={5} /></Cartao> : !mostrar.length ? <Cartao><Vazio icone="credit_card" titulo={arquivados ? 'Nenhum cartão arquivado' : 'Nenhum cartão ainda'} acao={!arquivados && <Botao icone="add" onClick={() => setJanela({ tipo: 'form' })}>Cadastrar cartão</Botao>}>{!arquivados && 'Cadastre o limite e o vencimento. O app descobre em qual fatura cai cada compra.'}</Vazio></Cartao> : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
          {linhas.map(({ c, f, usado }) => {
            const s = SITUACAO[f.situacao], parcial = f.pago > 0 && f.falta > 0, livre = (c.limite ?? 0) - usado, dias = diasEntre(h, f.vence_em);
            return (
              <li key={c.id}><Cartao semMargem className="h-full">
                <div className="flex items-center gap-3 pt-4 pr-2 pl-5"><Selo quadrado nome={c.nome} cor={c.cor} icone={c.icone} className="size-11" /><div className="min-w-0 flex-1"><h2 className="truncate text-[17px] font-medium">{c.nome}</h2><p className="flex items-center gap-1 text-[13.5px] text-fraco">{c.final_cartao ? `Final ${c.final_cartao}` : 'Cartão de crédito'}{!c.compartilhado && <Icone nome="lock" className="size-4" />}</p></div>
                  {!c.arquivada && <><BotaoIcone nome="add" rotulo="Nova compra" onClick={() => abrir({ janela: 'lancamento', tipo: 'despesa', conta_id: c.id })} /><BotaoIcone nome="receipt_long" rotulo="Ver compras" onClick={() => ir(`/lancamentos?conta=${c.id}`)} /></>}
                  <MenuMais rotulo={`Opções de ${c.nome}`} itens={c.arquivada ? [{ nome: 'Desarquivar', icone: 'unarchive', acao: () => { gravar([atualizar('contas', { ...c, arquivada: false })], `${c.nome} voltou`).catch(() => {}); } }] : [{ nome: 'Editar cartão', icone: 'edit', acao: () => setJanela({ tipo: 'form', cartao: c }) }, { nome: 'Datas desta fatura', icone: 'calendar_month', acao: () => setJanela({ tipo: 'datas', cartao: c }) }, 'linha', espacos.length > 1 && { nome: 'Mover para outro espaço', icone: 'swap_horiz', acao: () => setJanela({ tipo: 'mover', cartao: c }) }, { nome: 'Excluir ou arquivar', icone: 'delete', perigo: true, acao: () => setJanela({ tipo: 'remover', cartao: c }) }]} /></div>
                <dl className="mt-3 grid grid-cols-3 px-5 [&_dt]:text-[13px] [&_dt]:text-fraco [&>div:last-child]:text-right [&>div:nth-child(2)]:text-center"><div><dt>Limite</dt><dd><Valor v={c.limite ?? 0} /></dd></div><div><dt>Em aberto</dt><dd><Valor v={usado} /></dd></div><div><dt>Livre</dt><dd><Valor v={livre} tinta={livre < 0 ? 'saida' : 'neutra'} /></dd></div></dl>
                <div className="px-5 pt-2 pb-4"><Progresso rotulo="Limite usado" parte={c.limite ? usado / c.limite : 0} cor={c.cor ?? '#1e88e5'} className="h-3!" /></div>
                <dl className="mx-5 grid grid-cols-3 border-y border-dashed border-linha py-3 [&_dt]:text-[13px] [&_dt]:text-fraco [&>div:last-child]:text-right [&>div:nth-child(2)]:text-center"><div className="min-w-0"><dt>Conta</dt><dd className="truncate">{c.conta_pagamento_id ? nomeDaConta(porId.get(c.conta_pagamento_id)) : 'Nenhuma'}</dd></div><div><dt>{h >= f.fecha_em ? 'Fechou' : 'Fecha'}</dt><dd>{diaCurto(f.fecha_em)}</dd></div><div><dt>{h > f.vence_em ? 'Venceu' : 'Vence'}</dt><dd>{diaCurto(f.vence_em)}</dd></div></dl>
                <div className="flex items-baseline justify-between px-5 pt-3"><span>{parcial ? 'Falta pagar' : 'Fatura'}</span><Valor v={parcial ? f.falta : Math.max(0, f.total)} className="text-xl font-semibold" tinta={f.situacao === 'atrasada' ? 'saida' : 'neutra'} /></div>
                <div className="mt-auto flex min-h-14 items-center gap-2 pr-2.5 pb-2 pl-5"><Etiqueta tom={s.tom} icone={s.icone}>{parcial ? `${s.nome}, paga em parte` : s.nome}</Etiqueta>{['aberta', 'fechada'].includes(f.situacao) && dias >= 0 && dias <= 7 && <span className="text-[13px] whitespace-nowrap text-fraco max-lg:hidden">{dias === 0 ? 'vence hoje' : dias === 1 ? 'vence amanhã' : `vence em ${dias} dias`}</span>}<span className="flex-1" />
                  {f.situacao === 'paga' && f.pago > 0 ? <Botao variante="texto" icone="undo" className="px-3 text-sm" onClick={() => reabrir(c)}>Reabrir</Botao> : f.falta > 0 && <Botao variante="texto" icone="check_circle" className="px-3 text-sm whitespace-nowrap" onClick={() => abrir({ janela: 'fatura', cartao: c, mes })}>Registrar pagamento</Botao>}</div>
              </Cartao></li>
            );
          })}
        </ul>
      )}
      {mostrar.length > 0 && <FaturasFuturas cartoes={cartoes} />}
      {mostrar.length > 0 && <Pilula>{resumo}</Pilula>}
      {janela?.tipo === 'form' && <FormCartao cartao={janela.cartao} aoFechar={fechar} />}
      {janela?.tipo === 'datas' && <DatasDaFatura cartao={janela.cartao!} mes={mes} faturas={faturas.lista} aoFechar={fechar} />}
      {janela?.tipo === 'mover' && <MoverConta conta={janela.cartao!} aoFechar={fechar} />}
      {janela?.tipo === 'remover' && <RemoverConta conta={janela.cartao!} aoFechar={fechar} />}
    </Tela>
  );
}
