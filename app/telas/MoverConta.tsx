import { onlineManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { moverConta } from '../../dominio/mover.ts';
import type { Conta } from '../../dominio/tipos.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { novoId, POR_GRAVACAO } from '../dados/servidor.ts';
import { Chave } from '../ui/Campos.tsx';
import { Progresso } from '../ui/graficos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, Erro, Ossos } from '../ui/pecas.tsx';

const quantos = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);
const nomes = (l: { nome: string }[]) => l.map((x) => x.nome).join(', ');

/** Leva a conta ou o cartão, com tudo que tem dentro, para outro espaço em que a pessoa pode mexer. */
export function MoverConta({ conta, aoFechar }: { conta: Conta; aoFechar: () => void }) {
  const s = useServidor(), cache = useQueryClient(), { espacos, vendo, marcar, familia, podeMexer, nomeDe } = useSessao(), daqui = conta.espaco_id, outros = espacos.filter((e) => e.id !== daqui && podeMexer(e.id)), cartao = conta.tipo === 'cartao';
  const [id, setId] = useState(outros[0]!.id), [noTotal, setNoTotal] = useState<boolean | null>(null), [feito, setFeito] = useState<number | null>(null), [erro, setErro] = useState<unknown>(null), destino = outros.find((e) => e.id === id)!;
  const ler = async () => {
    // As categorias da família servem aos dois lados: só as antigas, guardadas no espaço, precisam de par lá.
    const [contas, categorias, series, faturas, metas, lancamentos, la, categoriasLa] = await Promise.all([s.listar('contas', [daqui]), s.listar('categorias', [familia, daqui]), s.listar('series', [daqui]), s.listar('faturas', [daqui]), s.listar('metas', [daqui]), s.ligados('conta_id', conta.id), s.listar('contas', [id]), s.listar('categorias', [familia, id])]);
    // No espaço ainda vazio, a conta precisa entrar no total, senão ele começa zerado.
    return { de: { contas, categorias, series, faturas, metas, lancamentos }, la: { id, contas: la, categorias: categoriasLa }, noTotal: noTotal ?? (conta.no_total || !la.some((c) => !c.arquivada)) };
  };
  const q = useQuery({ queryKey: ['mover', conta.id, id], queryFn: ler, gcTime: 0, staleTime: 0 }), soma = noTotal ?? q.data?.noTotal ?? true, m = q.data && moverConta(conta, q.data.la, q.data.de, novoId, soma), ocupado = feito !== null;
  const mover = async () => {
    if (!m || m.impedimento || ocupado) return;
    if (!onlineManager.isOnline()) { setErro(new Error('Para mover é preciso estar com internet.')); return; }
    setErro(null); setFeito(0);
    try {
      const d = await ler(), { ops } = moverConta(conta, d.la, d.de, novoId, soma);
      for (let i = 0; i < ops.length; i += POR_GRAVACAO) { await s.gravar(ops.slice(i, i + POR_GRAVACAO)); setFeito(Math.min(1, (i + POR_GRAVACAO) / ops.length)); }
      const naTela = vendo.some((e) => e.id === id);
      toast.success(`${conta.nome} agora está em ${nomeDe(id)}`, naTela ? {} : { action: { label: `Ver ${destino.nome} junto`, onClick: () => marcar([...vendo.map((e) => e.id), id]) } });
      aoFechar();
    } catch (e) { setErro(new Error(`${(e as Error).message} Nada foi perdido. Mover de novo continua de onde parou.`)); setFeito(null); }
    await cache.invalidateQueries({ predicate: ({ queryKey: [raiz, e] }) => (raiz === 'e' || raiz === 'l') && String(e).split(',').some((x) => x === daqui || x === id) });
  };
  const avisos = m ? [
    m.transferencias > 0 && `${quantos(m.transferencias, 'transferência ou pagamento de fatura é', 'transferências ou pagamentos de fatura são')} com outras contas. Os saldos não mudam: cada conta guarda o seu lado.`,
    m.cartoes.length > 0 && `${nomes(m.cartoes)}: escolha depois outra conta para pagar a fatura.`,
    m.metas.length > 0 && `${nomes(m.metas)}: a meta continua em ${nomeDe(daqui)}, sem conta ligada.`,
    `Quem participa de ${nomeDe(id)} passa a ver ${cartao ? 'este cartão' : 'esta conta'}. Quem está só em ${nomeDe(daqui)} deixa de ver.`,
  ].filter((x) => x !== false) : [];
  return (
    <Janela titulo={`Mover ${conta.nome}`} aoFechar={ocupado ? () => {} : aoFechar} aoEnviar={mover} rodape={<><Botao variante="texto" disabled={ocupado} onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado} disabled={!m || !!m.impedimento}>Mover para {destino.nome}</Botao></>}>
      {outros.length > 1 && <fieldset className="flex flex-col gap-2" disabled={ocupado}><legend className="mb-1.5 text-[13.5px] font-medium text-fraco">Para qual espaço</legend>{outros.map((e) => <button key={e.id} type="button" role="radio" aria-checked={e.id === id} onClick={() => setId(e.id)} className="flex min-h-13 items-center gap-3 rounded-2xl border border-linha px-4 text-left transition-colors aria-checked:border-azul aria-checked:bg-azul-leve"><Icone nome="group" className="size-5.5 text-fraco" /><span className="min-w-0 flex-1 truncate font-medium">{nomeDe(e.id)}</span>{e.id === id && <Icone nome="check" className="text-azul-forte" />}</button>)}</fieldset>}
      {q.error ? <Erro erro={q.error} tentar={() => { void q.refetch(); }} /> : !m ? <Ossos linhas={3} /> : m.impedimento ? <Erro erro={new Error(m.impedimento)} /> : <>
        <p className="text-pretty">{cartao ? 'O cartão vai' : 'A conta vai'} de <b>{nomeDe(daqui)}</b> para <b>{nomeDe(id)}</b> com {m.lancamentos === 0 ? 'o que tem cadastrado' : quantos(m.lancamentos, 'lançamento', 'lançamentos')}{m.repeticoes > 0 && ` e ${quantos(m.repeticoes, 'repetição', 'repetições')} (fixas e parcelas)`}. {m.categorias.length > 0 ? `${quantos(m.categorias.length, 'categoria que falta lá será criada', 'categorias que faltam lá serão criadas')}.` : 'As categorias já existem lá.'}</p>
        {avisos.length > 0 && <ul className="flex flex-col gap-2 rounded-2xl bg-manso px-4 py-3 text-sm text-pretty text-fraco">{avisos.map((a) => <li key={a} className="flex gap-2"><Icone nome="info" className="size-5 shrink-0" /><span>{a}</span></li>)}</ul>}
        {!cartao && <Chave rotulo={`Somar no saldo total de ${destino.nome}`} ligado={soma} mudar={setNoTotal} />}
      </>}
      {ocupado && <div role="status" className="flex flex-col gap-2"><Progresso rotulo="Quanto já foi" parte={feito} cor="#1e88e5" /><p className="text-sm text-fraco">Movendo. Deixe esta tela aberta até terminar.</p></div>}
      <Erro erro={erro} />
    </Janela>
  );
}
