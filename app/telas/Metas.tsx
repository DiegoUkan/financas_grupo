import { useState } from 'react';
import { CORES } from '../../dominio/categorias-sugeridas.ts';
import { montarTransferencia, reais } from '../../dominio/lancamento.ts';
import { diaCurto, hoje, mesesEntre, nomeDoMes } from '../../dominio/mes.ts';
import type { Conta, Deposito, Meta } from '../../dominio/tipos.ts';
import { Tela } from '../casca/Tela.tsx';
import { useContas, useContexto, useGravar, useLista } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { atualizar, criar, excluir, novoId } from '../dados/servidor.ts';
import { Campo, Data, Dinheiro, Escolha, Texto } from '../ui/Campos.tsx';
import { porcento } from '../ui/graficos.tsx';
import { Icone, IconeCategoria } from '../ui/Icone.tsx';
import { Confirmar, Janela } from '../ui/Janela.tsx';
import { nomeDoIcone } from '../ui/nomes.ts';
import { Botao, Cartao, cx, Erro, Etiqueta, Fichas, MenuMais, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { Cores } from './Contas.tsx';
import { DoEspaco, EscolherEspaco } from '../casca/Visao.tsx';

const ICONES = ['flight', 'home', 'directions_car', 'savings', 'school', 'beach_access', 'celebration', 'computer', 'child_care', 'two_wheeler', 'diamond', 'local_hospital', 'handyman', 'pets'];

function FormMeta({ meta, aoFechar }: { meta?: Meta; aoFechar: () => void }) {
  const { ondeCriar, pessoa, familia, espacos } = useSessao(), { paraLancar } = useContas(), gravar = useGravar(), metas = useLista('metas');
  const [m, setM] = useState<Meta>(() => meta ?? { id: novoId(), espaco_id: ondeCriar?.id ?? familia, dono_id: pessoa.id, compartilhado: true, nome: '', valor_alvo: 0, valor_inicial: 0, prazo: null, conta_id: null, concluida_em: null, cor: CORES[(metas.lista.length * 3 + 2) % CORES.length]!, icone: 'savings' });
  const [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), por = (x: Partial<Meta>) => setM((a) => ({ ...a, ...x }));
  // No conjunto, o dinheiro pode ficar em qualquer conta da família; numa meta do espaço, só nas contas dele.
  const conjunto = m.espaco_id === familia && !espacos.some((e) => e.id === familia), contas = paraLancar.filter((c) => c.tipo !== 'cartao' && (conjunto || c.espaco_id === m.espaco_id));
  const enviar = async () => {
    setTentou(true);
    if (!m.nome.trim() || m.valor_alvo <= 0) return;
    setOcupado(true);
    try { const linha = { ...m, nome: m.nome.trim() }; await gravar([meta ? atualizar('metas', linha) : criar('metas', linha)], meta ? 'Meta salva' : 'Meta criada'); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={meta ? 'Editar meta' : 'Nova meta'} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></>}>
      <div className="flex items-end gap-3"><Selo nome={m.nome || '?'} cor={m.cor} icone={m.icone} className="size-12" /><Texto className="flex-1" rotulo="O que você quer realizar" value={m.nome} maxLength={80} autoComplete="off" data-foco onChange={(e) => por({ nome: e.target.value })} erro={tentou && !m.nome.trim() ? 'Dê um nome à meta.' : null} placeholder="Ex.: viagem de férias" /></div>
      <Dinheiro rotulo="Quanto precisa juntar" valor={m.valor_alvo} mudar={(v) => por({ valor_alvo: v })} grande erro={tentou && m.valor_alvo <= 0 ? 'Informe o valor da meta.' : null} />
      <div className="grid gap-4 sm:grid-cols-2"><Dinheiro rotulo="Quanto já tem" valor={m.valor_inicial} mudar={(v) => por({ valor_inicial: v })} /><Data rotulo="Até quando (opcional)" valor={m.prazo ?? ''} mudar={(v) => por({ prazo: v || null })} /></div>
      <Escolha rotulo="Onde o dinheiro fica (opcional)" valor={m.conta_id} mudar={(id) => por({ conta_id: id })} opcoes={contas.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, icone: c.icone }))} semNada="Não ligar a uma conta" vazio="Não ligar a uma conta" dica="Com uma conta ligada, guardar na meta pode virar uma transferência." />
      <Campo rotulo="Ícone">{() => <div role="radiogroup" aria-label="Ícone" className="flex flex-wrap gap-1">{ICONES.map((i) => <button key={i} type="button" role="radio" aria-checked={m.icone === i} aria-label={nomeDoIcone(i)} title={nomeDoIcone(i)} onClick={() => por({ icone: i })} className="grid size-11 place-items-center rounded-xl text-fraco hover:bg-manso aria-checked:bg-azul-botao aria-checked:text-white"><IconeCategoria nome={i} className="size-5.5" /></button>)}</div>}</Campo>
      <Cores valor={m.cor} mudar={(cor) => por({ cor })} />
      {!meta && <EscolherEspaco oque="a meta" valor={m.espaco_id} mudar={(espaco_id) => por({ espaco_id, conta_id: null })} conjunto />}
      <Erro erro={erro} />
    </Janela>
  );
}

/** Guardar ou tirar. Quando a meta tem conta, o dinheiro pode sair de outra conta na mesma gravação. */
function Guardar({ meta, guardado, aoFechar }: { meta: Meta; guardado: number; aoFechar: () => void }) {
  const { paraLancar, porId } = useContas(), { donoDe } = useSessao(), contas = paraLancar.filter((c) => c.tipo !== 'cartao'), ctx = useContexto(), gravar = useGravar(), destino = meta.conta_id ? porId.get(meta.conta_id) : undefined;
  const [modo, setModo] = useState<'guardar' | 'tirar'>('guardar'), [valor, setValor] = useState(0), [dia, setDia] = useState(hoje()), [outra, setOutra] = useState<string | null>(null), [obs, setObs] = useState(''), [tentou, setTentou] = useState(false), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false);
  const falha = valor <= 0 ? 'Informe o valor.' : modo === 'tirar' && valor > guardado ? `A meta tem ${reais(guardado)}.` : null;
  const enviar = async () => {
    setTentou(true);
    if (falha) return;
    setOcupado(true);
    const v = modo === 'guardar' ? valor : -valor, total = guardado + v, { espaco_id, compartilhado } = meta, conta = outra ? porId.get(outra) : undefined;
    // A parte é de quem é dono da conta de onde o dinheiro saiu; sem conta, de quem anotou.
    const de = conta ?? destino, dono_id = de ? donoDe(de.espaco_id) : ctx.pessoaId;
    const d: Deposito = { id: novoId(), espaco_id, dono_id, compartilhado, meta_id: meta.id, valor: v, feito_em: dia, observacao: obs.trim() || null };
    const ops = [criar('metas_depositos', d)];
    if (destino && conta) { const [de, para]: [Conta, Conta] = modo === 'guardar' ? [conta, destino] : [destino, conta]; ops.push(...montarTransferencia({ descricao: `Meta: ${meta.nome}`, valor, lancado_em: dia, vence_em: dia, efetivado_em: dia }, de, para, ctx).map((l) => criar('lancamentos', l))); }
    const bateu = total >= meta.valor_alvo;
    if (bateu !== !!meta.concluida_em) ops.push(atualizar('metas', { ...meta, concluida_em: bateu ? dia : null }));
    try { await gravar(ops, bateu && !meta.concluida_em ? `Meta alcançada: ${meta.nome}!` : modo === 'guardar' ? `${reais(valor)} guardados` : `${reais(valor)} retirados`); aoFechar(); } catch (e) { setErro(e); setOcupado(false); }
  };
  return (
    <Janela titulo={meta.nome} aoFechar={aoFechar} aoEnviar={enviar} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>{modo === 'guardar' ? 'Guardar' : 'Retirar'}</Botao></>}>
      <Fichas rotulo="O que fazer" valor={modo} mudar={setModo} itens={[{ id: 'guardar', nome: 'Guardar' }, { id: 'tirar', nome: 'Retirar' }]} />
      <Dinheiro rotulo="Valor" valor={valor} mudar={setValor} grande foco erro={tentou ? falha : null} />
      <Data rotulo="Data" valor={dia} mudar={setDia} atalhos />
      {destino ? <Escolha rotulo={modo === 'guardar' ? `De qual conta sai para ${destino.nome}` : `Para qual conta vai, saindo de ${destino.nome}`} valor={outra} mudar={setOutra} opcoes={contas.filter((c) => c.id !== destino.id).map((c) => ({ id: c.id, nome: c.nome, cor: c.cor, icone: c.icone }))} semNada="Só anotar, sem transferir" vazio="Só anotar, sem transferir" /> : <p className="text-sm text-fraco">Isto só anota quanto foi guardado. O saldo das contas não muda.</p>}
      <Texto rotulo="Observação (opcional)" value={obs} maxLength={200} onChange={(e) => setObs(e.target.value)} />
      <Erro erro={erro} />
    </Janela>
  );
}

/** Anel de progresso com o ícone no centro. */
function Anel({ meta, parte }: { meta: Meta; parte: number }) {
  const r = 42, c = 2 * Math.PI * r, p = Math.min(1, Math.max(0, parte));
  return (
    <span className="relative grid size-24 shrink-0 place-items-center">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 -rotate-90"><circle cx="50" cy="50" r={r} fill="none" stroke="var(--linha)" strokeWidth="9" />{p > 0 && <circle cx="50" cy="50" r={r} fill="none" stroke={meta.cor ?? '#1e88e5'} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} className="transition-[stroke-dasharray] duration-500" />}</svg>
      <Selo nome={meta.nome} cor={meta.cor} icone={meta.icone} className="size-13" />
    </span>
  );
}

function Historico({ meta, depositos, aoFechar }: { meta: Meta; depositos: Deposito[]; aoFechar: () => void }) {
  const gravar = useGravar(), [erro, setErro] = useState<unknown>(null);
  return (
    <Janela titulo={`Histórico de ${meta.nome}`} aoFechar={aoFechar}>
      {!depositos.length ? <Vazio icone="history" titulo="Nada guardado ainda" /> : <ul>{depositos.map((d) => <li key={d.id} className="flex min-h-14 items-center gap-3 border-b border-linha/70 last:border-0"><div className="min-w-0 flex-1"><span className="block">{d.valor > 0 ? 'Guardado' : 'Retirado'} em {diaCurto(d.feito_em)}</span>{d.observacao && <span className="block truncate text-[13.5px] text-fraco">{d.observacao}</span>}</div><Valor v={d.valor} tinta="auto" sinal className="font-medium" /><MenuMais itens={[{ nome: 'Excluir', icone: 'delete', perigo: true, acao: () => { gravar([excluir('metas_depositos', d.id)], 'Anotação excluída').catch(setErro); } }]} /></li>)}</ul>}
      {meta.valor_inicial > 0 && <p className="text-fraco">Começou com {reais(meta.valor_inicial)}.</p>}
      {meta.conta_id && depositos.length > 0 && <p className="text-[13.5px] text-fraco">Excluir aqui tira só a anotação. Se houve transferência, exclua também em Lançamentos.</p>}<Erro erro={erro} />
    </Janela>
  );
}

export function Metas() {
  const metas = useLista('metas'), depositos = useLista('metas_depositos'), { porId } = useContas(), { familia, espacos, corDe, gente, pessoa, podeMexer } = useSessao(), gravar = useGravar(), h = hoje();
  const conjunta = (m: Meta) => m.espaco_id === familia && !espacos.some((e) => e.id === familia);
  const quem = (id: string) => (id === pessoa.id ? 'Você' : gente.find((g) => g.id === id)?.nome.split(' ')[0] ?? 'Outra pessoa');
  const [janela, setJanela] = useState<{ tipo: 'form' | 'guardar' | 'historico' | 'excluir'; meta?: Meta } | null>(null), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState(false), fechar = () => setJanela(null);
  const de = (m: Meta) => depositos.lista.filter((d) => d.meta_id === m.id), guardado = (m: Meta) => de(m).reduce((t, d) => t + d.valor, m.valor_inicial);
  const lista = [...metas.lista].sort((a, b) => Number(!!a.concluida_em) - Number(!!b.concluida_em) || (a.prazo ?? '9').localeCompare(b.prazo ?? '9'));
  const excluirMeta = async (m: Meta) => { setOcupado(true); try { await gravar([...de(m).map((d) => excluir('metas_depositos', d.id)), excluir('metas', m.id)], 'Meta excluída'); fechar(); } catch (e) { setErro(e); } setOcupado(false); };
  return (
    <Tela titulo="Metas" semMes novo={() => setJanela({ tipo: 'form' })} rotuloNovo="Nova meta">
      <Erro erro={metas.error} />
      {metas.isPending || depositos.isPending ? <Cartao><Ossos linhas={3} /></Cartao> : !lista.length ? <Cartao><Vazio icone="target" titulo="Nenhuma meta ainda" acao={<Botao icone="add" onClick={() => setJanela({ tipo: 'form' })}>Criar meta</Botao>}>Uma viagem, a reserva de emergência, um carro. Diga quanto precisa e até quando, e o app calcula quanto guardar por mês.</Vazio></Cartao> : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
          {lista.map((m) => {
            const tem = guardado(m), falta = Math.max(0, m.valor_alvo - tem), meses = m.prazo ? mesesEntre(h.slice(0, 7), m.prazo.slice(0, 7)) + 1 : 0, atrasada = !!m.prazo && m.prazo < h && falta > 0, conta = m.conta_id ? porId.get(m.conta_id) : undefined;
            return (
              <li key={m.id}><Cartao semMargem className="h-full">
                <div className="flex items-start gap-4 pt-4 pr-2 pl-5"><Anel meta={m} parte={tem / m.valor_alvo} />
                  <div className="min-w-0 flex-1 pt-1"><h2 className="truncate text-[17px] font-medium">{m.nome}</h2><Valor v={tem} className="text-xl font-semibold" /><p className="text-[13.5px] text-fraco">de <Valor v={m.valor_alvo} />, {porcento(tem / m.valor_alvo)}</p></div>
                  <MenuMais rotulo={`Opções de ${m.nome}`} itens={podeMexer(m.espaco_id) ? [{ nome: 'Editar', icone: 'edit', acao: () => setJanela({ tipo: 'form', meta: m }) }, { nome: 'Ver histórico', icone: 'history', acao: () => setJanela({ tipo: 'historico', meta: m }) }, 'linha', { nome: 'Excluir', icone: 'delete', perigo: true, acao: () => setJanela({ tipo: 'excluir', meta: m }) }] : [{ nome: 'Ver histórico', icone: 'history', acao: () => setJanela({ tipo: 'historico', meta: m }) }]} /></div>
                {conjunta(m) && (() => { const partes = new Map<string, number>(); for (const d of de(m)) partes.set(d.dono_id, (partes.get(d.dono_id) ?? 0) + d.valor); return partes.size > 0 && <p className="flex flex-wrap gap-x-3 px-5 pt-2 text-[13px] text-fraco">{[...partes].map(([id, v]) => <span key={id} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: corDe(id) }} />{quem(id)} guardou <Valor v={v} className="text-texto" /></span>)}</p>; })()}
                <p className={cx('min-h-11 px-5 pt-3 text-pretty', atrasada ? 'text-vermelho' : 'text-fraco')}>{falta === 0 ? 'Meta alcançada. Parabéns!' : atrasada ? <>O prazo passou em {diaCurto(m.prazo!)} e faltam <Valor v={falta} />.</> : m.prazo ? <>Guarde <b className="num text-texto">{reais(Math.ceil(falta / Math.max(1, meses)))}</b> por mês para chegar em {nomeDoMes(m.prazo.slice(0, 7)).toLowerCase()}.</> : <>Faltam <Valor v={falta} className="text-texto" />.</>}</p>
                <div className="mt-auto flex items-center gap-2 pt-3 pr-3 pb-3 pl-5">{falta === 0 ? <Etiqueta tom="verde" icone="check">Alcançada</Etiqueta> : conta ? <Etiqueta icone="account_balance">{conta.nome}</Etiqueta> : null}{conjunta(m) ? <Etiqueta icone="group">Conjunta</Etiqueta> : <DoEspaco id={m.espaco_id} />}<span className="flex-1" />{podeMexer(m.espaco_id) && <Botao variante="suave" icone="add" onClick={() => setJanela({ tipo: 'guardar', meta: m })}>Guardar</Botao>}</div>
              </Cartao></li>
            );
          })}
        </ul>
      )}
      {janela?.tipo === 'form' && <FormMeta meta={janela.meta} aoFechar={fechar} />}
      {janela?.tipo === 'guardar' && <Guardar meta={janela.meta!} guardado={guardado(janela.meta!)} aoFechar={fechar} />}
      {janela?.tipo === 'historico' && <Historico meta={janela.meta!} depositos={de(janela.meta!)} aoFechar={fechar} />}
      {janela?.tipo === 'excluir' && <Confirmar titulo={`Excluir ${janela.meta!.nome}?`} acao="Excluir" ocupado={ocupado} aoFechar={fechar} aoConfirmar={() => excluirMeta(janela.meta!)}>A meta e o histórico dela somem. O dinheiro nas contas continua como está.<Erro erro={erro} /></Confirmar>}
    </Tela>
  );
}
