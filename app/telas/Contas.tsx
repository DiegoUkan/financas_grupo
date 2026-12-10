import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { BANCOS, bancoPeloNome } from '../../dominio/bancos.ts';
import { CORES } from '../../dominio/categorias-sugeridas.ts';
import { novoLancamento, reais } from '../../dominio/lancamento.ts';
import { hoje } from '../../dominio/mes.ts';
import { saldoDaConta } from '../../dominio/saldo.ts';
import { TIPOS_CONTA, type Conta, type TipoConta } from '../../dominio/tipos.ts';
import { Pilula, Tela } from '../casca/Tela.tsx';
import { useContas, useContexto, useGravar, useSomas } from '../dados/consultas.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, excluir, novoId, POR_GRAVACAO } from '../dados/servidor.ts';
import { Chave, Dinheiro, Escolha, Texto } from '../ui/Campos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Confirmar, Janela } from '../ui/Janela.tsx';
import { nomeDaCor } from '../ui/nomes.ts';
import { Botao, Cartao, cx, Erro, Etiqueta, MenuMais, Osso, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { MoverConta } from './MoverConta.tsx';

export const NOMES_CONTA: Record<TipoConta, string> = { corrente: 'Conta corrente', poupanca: 'Poupança', dinheiro: 'Dinheiro', investimento: 'Investimento', beneficio: 'Vale ou benefício', cartao: 'Cartão de crédito', outro: 'Outra' };

export const contaVazia = (espaco_id: string, dono_id: string, m: Partial<Conta> = {}): Conta => ({
  id: novoId(), espaco_id, dono_id, compartilhado: true, nome: '', tipo: 'corrente', saldo_inicial: 0, no_total: true, arquivada: false, cor: null, icone: null, ordem: 0,
  limite: null, dia_vencimento: null, fechamento_regra: null, fechamento_valor: null, conta_pagamento_id: null, final_cartao: null, ...m,
});

/** Cores prontas mais as dos bancos, escolhidas pelo nome. */
export function Cores({ valor, mudar }: { valor: string | null; mudar: (c: string) => void }) {
  const lista = valor && !(CORES as readonly string[]).includes(valor) ? [valor, ...CORES] : CORES;
  return (
    <div role="radiogroup" aria-label="Cor" className="flex flex-wrap gap-2">
      {lista.map((c) => <button key={c} type="button" role="radio" aria-checked={c === valor} aria-label={nomeDaCor(c)} title={nomeDaCor(c)} onClick={() => mudar(c)} style={{ background: c }} className="size-9 rounded-full ring-offset-2 ring-offset-papel aria-checked:ring-2 aria-checked:ring-azul" />)}
    </div>
  );
}

/** Quem pode ver. Ao mudar, tudo que já está na conta muda junto. */
export function QuemVe({ compartilhado, mudar, oque, pode = true }: { compartilhado: boolean; mudar: (v: boolean) => void; oque: string; pode?: boolean }) {
  const { espaco } = useSessao();
  return (
    <fieldset className="flex flex-col gap-2"><legend className="mb-1.5 text-[13.5px] font-medium text-fraco">Quem vê {oque}</legend>
      {([[true, 'group', `Todos do espaço ${espaco.nome}`, 'Todos podem ver e mudar.'], [false, 'lock', 'Só eu', 'Não aparece para mais ninguém.']] as const).map(([v, icone, nome, texto]) => (
        <button key={nome} type="button" role="radio" aria-checked={compartilhado === v} disabled={!pode} onClick={() => mudar(v)} className="flex min-h-14 items-center gap-3 rounded-2xl border border-linha px-4 text-left transition-colors aria-checked:border-azul aria-checked:bg-azul-leve disabled:opacity-60"><Icone nome={icone} className="size-5.5 text-fraco" /><span className="flex-1"><span className="block font-medium">{nome}</span><span className="block text-[13.5px] text-fraco">{texto}</span></span>{compartilhado === v && <Icone nome="check" className="text-azul-forte" />}</button>
      ))}
      {!pode && <p className="text-[13.5px] text-fraco">Só quem criou pode mudar isso.</p>}
    </fieldset>
  );
}

/** Leva conta, lançamentos e séries para a nova visibilidade, em partes. Se parar no meio, salvar de novo termina. */
export function useSalvarConta() {
  const gravar = useGravar(), s = useServidor();
  return async (nova: Conta, antiga?: Conta) => {
    const aviso = antiga ? 'Alteração salva' : nova.tipo === 'cartao' ? 'Cartão criado' : 'Conta criada';
    if (!antiga) { await gravar([criar('contas', nova)], aviso); return; }
    if (nova.compartilhado !== antiga.compartilhado) {
      const ls = (await s.ligados('conta_id', nova.id)).filter((l) => l.compartilhado !== nova.compartilhado);
      const series = (await s.listar('series', nova.espaco_id)).filter((x) => x.conta_id === nova.id), faturas = (await s.listar('faturas', nova.espaco_id)).filter((x) => x.conta_id === nova.id);
      const v = { compartilhado: nova.compartilhado, ...(nova.compartilhado ? {} : { dono_id: nova.dono_id }) };
      const ops = [...ls.map((l) => atualizar('lancamentos', { ...l, ...v })), ...series.map((x) => atualizar('series', { ...x, ...v })), ...faturas.map((x) => atualizar('faturas', { ...x, ...v }))];
      for (let i = 0; i < ops.length; i += POR_GRAVACAO) await gravar(ops.slice(i, i + POR_GRAVACAO));
    }
    await gravar([atualizar('contas', nova)], aviso);
  };
}

export function FormConta({ conta, aoFechar }: { conta?: Conta; aoFechar: () => void }) {
  const { espaco, pessoa } = useSessao(), { todas } = useContas(), salvar = useSalvarConta(), [c, setC] = useState<Conta>(() => conta ?? contaVazia(espaco.id, pessoa.id, { ordem: todas.length }));
  const [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), [corManual, setCorManual] = useState(!!conta);
  const por = (m: Partial<Conta>) => setC((a) => ({ ...a, ...m }));
  const enviar = async () => {
    setTentou(true);
    if (!c.nome.trim()) return;
    setOcupado(true);
    try { await salvar({ ...c, nome: c.nome.trim(), cor: c.cor ?? '#1e88e5' }, conta); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={conta ? 'Editar conta' : 'Nova conta'} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></>}>
      <div className="flex items-end gap-3"><Selo nome={c.nome || '?'} cor={c.cor ?? '#1e88e5'} icone={c.icone} className="size-12" /><Texto className="flex-1" rotulo="Nome" value={c.nome} maxLength={80} autoComplete="off" list="bancos" data-foco onChange={(e) => por({ nome: e.target.value, ...(corManual ? {} : { cor: bancoPeloNome(e.target.value)?.cor ?? null }) })} erro={tentou && !c.nome.trim() ? 'Dê um nome à conta.' : null} placeholder="Ex.: Nubank" /></div>
      <datalist id="bancos">{BANCOS.map((b) => <option key={b.nome} value={b.nome} />)}</datalist>
      <Escolha simples rotulo="Tipo" valor={c.tipo} mudar={(t) => por({ tipo: t as TipoConta })} opcoes={TIPOS_CONTA.filter((t) => t !== 'cartao').map((t) => ({ id: t, nome: NOMES_CONTA[t] }))} />
      <Dinheiro rotulo="Saldo inicial" valor={c.saldo_inicial} mudar={(v) => por({ saldo_inicial: v })} negativo dica={conta ? 'Mudar o saldo inicial altera o saldo de todos os meses. Para acertar só o de hoje, use "Ajustar saldo".' : 'Quanto há na conta hoje. Para saldo negativo, digite o sinal de menos.'} />
      <Cores valor={c.cor} mudar={(cor) => { setCorManual(true); por({ cor }); }} />
      <Chave rotulo="Somar no saldo total" dica="Desligue para reservas e investimentos que você não quer contar no dia a dia." ligado={c.no_total} mudar={(v) => por({ no_total: v })} />
      <QuemVe oque="esta conta" compartilhado={c.compartilhado} mudar={(v) => por({ compartilhado: v })} pode={!conta || conta.dono_id === pessoa.id} />
      <Erro erro={erro} />
    </Janela>
  );
}

/** Cria um lançamento com a diferença, para o saldo do app bater com o do banco sem mexer no passado. */
function AjustarSaldo({ conta, atual, aoFechar }: { conta: Conta; atual: number; aoFechar: () => void }) {
  const [valor, setValor] = useState(atual), ctx = useContexto(), gravar = useGravar(), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), dif = valor - atual, h = hoje();
  const enviar = async () => {
    if (!dif) { aoFechar(); return; }
    setOcupado(true);
    try { await gravar([criar('lancamentos', novoLancamento(conta, ctx, { tipo: 'ajuste', descricao: 'Ajuste de saldo', valor: dif, lancado_em: h, vence_em: h, efetivado_em: h }))], 'Saldo ajustado'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={`Ajustar saldo: ${conta.nome}`} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Ajustar</Botao></>}>
      <Dinheiro rotulo="Saldo que aparece no banco agora" valor={valor} mudar={setValor} grande foco negativo />
      <p className="text-fraco">{dif ? <>Será criado um ajuste de <b className="text-texto">{reais(dif)}</b> com a data de hoje. Ele não conta como receita nem despesa.</> : 'O saldo já está igual ao do app.'}</p>
      <Erro erro={erro} />
    </Janela>
  );
}

/** Conta com lançamentos é arquivada; só a vazia pode ser excluída. */
export function RemoverConta({ conta, aoFechar }: { conta: Conta; aoFechar: () => void }) {
  const s = useServidor(), gravar = useGravar(), [usada, setUsada] = useState<boolean | null>(null), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), nome = conta.tipo === 'cartao' ? 'cartão' : 'conta';
  useEffect(() => { s.contaTemLancamentos(conta.id).then(setUsada, setErro); }, [s, conta.id]);
  if (usada === null) return <Janela titulo={`Excluir ${conta.nome}`} aoFechar={aoFechar}>{erro ? <Erro erro={erro} /> : <Ossos linhas={1} />}</Janela>;
  const confirmar = async () => {
    setOcupado(true);
    try { await gravar([usada ? atualizar('contas', { ...conta, arquivada: true }) : excluir('contas', conta.id)], usada ? `${conta.nome} em arquivadas` : `${conta.nome} excluída`); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Confirmar titulo={usada ? `Arquivar ${conta.nome}?` : `Excluir ${conta.nome}?`} acao={usada ? 'Arquivar' : 'Excluir'} perigo={!usada} ocupado={ocupado} aoConfirmar={confirmar} aoFechar={aoFechar}>
      {usada ? `Há lançamentos nesta ${nome === 'conta' ? 'conta' : 'fatura'}, então ela não pode ser excluída. Arquivar esconde das telas e guarda o histórico. Dá para voltar quando quiser.` : 'Não há nenhum lançamento aqui. Nada mais será perdido.'}<Erro erro={erro} />
    </Confirmar>
  );
}

export function Contas() {
  const { contas, todas, isPending, error, refetch } = useContas(), somas = useSomas(), gravar = useGravar(), [p, setP] = useSearchParams(), ir = useNavigate(), { abrir, pessoa, espacos } = useSessao();
  const [janela, setJanela] = useState<{ tipo: 'form' | 'ajustar' | 'mover' | 'remover'; conta?: Conta } | null>(() => (p.get('nova') ? { tipo: 'form' } : null)), [arquivadas, setArquivadas] = useState(false);
  const fechar = () => { setJanela(null); if (p.get('nova')) setP({}, { replace: true }); };
  const saldo = (c: Conta) => (somas.data ? saldoDaConta(c, somas.data, todas) : null), guardadas = todas.filter((c) => c.arquivada && c.tipo !== 'cartao');
  const mostrar = arquivadas ? guardadas : contas, somar = (k: 'atual' | 'previsto') => contas.filter((c) => c.no_total).reduce((t, c) => t + (saldo(c)?.[k] ?? 0), 0);
  const resumo = <dl className="flex rounded-cartao bg-papel py-3 text-texto md:gap-x-8 md:px-6">{(['atual', 'previsto'] as const).map((k) => <div key={k} className="flex flex-1 flex-col items-center md:flex-row md:gap-2"><dt className="text-[13px] whitespace-nowrap text-fraco md:text-sm">{k === 'atual' ? 'Saldo atual' : 'Previsto no fim do mês'}</dt><dd>{somas.data ? <Valor v={somar(k)} className="text-lg font-semibold md:text-base" /> : <Osso className="h-6 w-24" />}</dd></div>)}</dl>;
  return (
    <Tela titulo="Contas" novo={() => setJanela({ tipo: 'form' })} rotuloNovo="Nova conta" topo={resumo} acoes={[{ nome: 'Transferir entre contas', icone: 'swap_horiz', acao: () => abrir({ janela: 'lancamento', tipo: 'transferencia' }) }, guardadas.length > 0 && { nome: arquivadas ? 'Ver contas ativas' : `Ver arquivadas (${guardadas.length})`, icone: arquivadas ? 'unarchive' : 'archive', acao: () => setArquivadas(!arquivadas) }]}>
      {error && <Erro erro={error} tentar={refetch} />}
      {isPending ? <Cartao><Ossos linhas={4} /></Cartao> : !mostrar.length ? <Cartao><Vazio icone="account_balance" titulo={arquivadas ? 'Nenhuma conta arquivada' : 'Nenhuma conta ainda'} acao={!arquivadas && <Botao icone="add" onClick={() => setJanela({ tipo: 'form' })}>Criar conta</Botao>}>{!arquivadas && 'Conta corrente, carteira, vale-alimentação, poupança: cada lugar onde há dinheiro é uma conta.'}</Vazio></Cartao> : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
          {mostrar.map((c) => {
            const s = saldo(c);
            return (
              <li key={c.id}><Cartao semMargem className="h-full">
                <div className="flex items-center gap-3 pt-4 pr-2 pl-5"><Selo nome={c.nome} cor={c.cor} icone={c.icone} className="size-11" /><div className="min-w-0 flex-1"><h2 className="truncate text-[17px] font-medium">{c.nome}</h2><p className="text-[13.5px] text-fraco">{NOMES_CONTA[c.tipo]}</p></div>
                  <MenuMais rotulo={`Opções de ${c.nome}`} itens={c.arquivada ? [{ nome: 'Desarquivar', icone: 'unarchive', acao: () => { gravar([atualizar('contas', { ...c, arquivada: false })], `${c.nome} voltou`).catch(() => {}); } }] : [
                    { nome: 'Editar', icone: 'edit', acao: () => setJanela({ tipo: 'form', conta: c }) }, { nome: 'Ajustar saldo', icone: 'contrast', acao: () => setJanela({ tipo: 'ajustar', conta: c }) },
                    { nome: 'Nova despesa', icone: 'remove', acao: () => abrir({ janela: 'lancamento', tipo: 'despesa', conta_id: c.id }) }, { nome: 'Nova receita', icone: 'add', acao: () => abrir({ janela: 'lancamento', tipo: 'receita', conta_id: c.id }) }, 'linha',
                    espacos.length > 1 && { nome: 'Mover para outro espaço', icone: 'swap_horiz', acao: () => setJanela({ tipo: 'mover', conta: c }) },
                    { nome: 'Excluir ou arquivar', icone: 'delete', perigo: true, acao: () => setJanela({ tipo: 'remover', conta: c }) },
                  ]} /></div>
                <dl className="mt-3 grid grid-cols-2 px-5"><div className="flex flex-col"><dt className="text-[13.5px] text-fraco">Saldo atual</dt><dd>{s ? <Valor v={s.atual} tinta={s.atual < 0 ? 'saida' : 'neutra'} className="text-xl font-semibold" /> : <Osso className="h-6 w-24" />}</dd></div><div className="flex flex-col items-end justify-between"><dt className="text-[13.5px] text-fraco">Previsto</dt><dd>{s && <Valor v={s.previsto} tinta={s.previsto < 0 ? 'saida' : 'neutra'} />}</dd></div></dl>
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-linha/70 py-2 pr-2 pl-5"><Etiqueta icone={c.compartilhado ? 'group' : 'lock'}>{c.compartilhado ? 'Compartilhada' : c.dono_id === pessoa.id ? 'Só você vê' : 'Particular'}</Etiqueta>{!c.no_total && <Etiqueta>Fora do total</Etiqueta>}<Link to={`/lancamentos?conta=${c.id}`} className={cx('ml-auto flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-azul-forte hover:bg-azul-leve')}>Ver extrato</Link></div>
              </Cartao></li>
            );
          })}
        </ul>
      )}
      {contas.length > 0 && <Pilula>{resumo}</Pilula>}
      {!arquivadas && !isPending && <button type="button" onClick={() => ir('/cartoes')} className="flex min-h-12 items-center gap-3 self-start rounded-full px-4 text-fraco hover:bg-papel"><Icone nome="credit_card" />Cartões de crédito ficam na tela Cartões<Icone nome="chevron_right" /></button>}
      {janela?.tipo === 'form' && <FormConta conta={janela.conta} aoFechar={fechar} />}
      {janela?.tipo === 'ajustar' && <AjustarSaldo conta={janela.conta!} atual={(saldo(janela.conta!)?.atual ?? 0)} aoFechar={fechar} />}
      {janela?.tipo === 'mover' && <MoverConta conta={janela.conta!} aoFechar={fechar} />}
      {janela?.tipo === 'remover' && <RemoverConta conta={janela.conta!} aoFechar={fechar} />}
    </Tela>
  );
}
