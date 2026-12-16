// Avisos que os bancos mandaram ao celular, prontos para virar lançamento com um toque.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { bancoPeloNome } from '../../dominio/bancos.ts';
import { nomeDoDia } from '../../dominio/mes.ts';
import { Tela } from '../casca/Tela.tsx';
import { aparelho, nativo, nomeDoApp, nomeDoPacote } from '../dados/aparelho.ts';
import { lancaSozinho, mudarLancaSozinho, useAparelho, useAvisos, type Pronto } from '../dados/avisos.ts';
import { useCategorias, useContas } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { Chave, Escolha } from '../ui/Campos.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, Cartao, Etiqueta, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { opcoesDeConta } from './FormLancamento.tsx';

const hora = (q: number) => new Date(q).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const quandoFoi = (q: number) => { const d = new Date(q), h = new Date(); return d.toDateString() === h.toDateString() ? `hoje às ${hora(q)}` : `em ${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'numeric' })} às ${hora(q)}`; };

function Apps({ escolhidos, aoFechar }: { escolhidos: string[]; aoFechar: () => void }) {
  const cache = useQueryClient(), q = useQuery({ queryKey: ['aparelho', 'apps'], queryFn: async () => (await aparelho!.apps()).apps, networkMode: 'always', staleTime: 0 }), [marcados, setMarcados] = useState(new Set(escolhidos)), [todos, setTodos] = useState(false);
  const lista = (q.data ?? []).map((a) => ({ ...a, nome: nomeDoPacote(a.id, a.nome) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), bancos = lista.filter((a) => bancoPeloNome(a.nome) || marcados.has(a.id) || escolhidos.includes(a.id)), outros = lista.filter((a) => !bancos.includes(a));
  const linha = (a: { id: string; nome: string }) => <li key={a.id}><label className="flex min-h-13 cursor-pointer items-center gap-3"><Selo nome={a.nome} cor={bancoPeloNome(a.nome)?.cor ?? '#546e7a'} /><span className="flex-1">{a.nome}</span><input type="checkbox" checked={marcados.has(a.id)} onChange={() => setMarcados((m) => { const n = new Set(m); if (!n.delete(a.id)) n.add(a.id); return n; })} className="size-5.5 accent-azul-botao" /></label></li>;
  return (
    <Janela titulo="De quais apps ler" aoFechar={aoFechar} aoEnviar={() => { aparelho!.escolher({ apps: [...marcados] }).then(() => { void cache.invalidateQueries({ queryKey: ['aparelho'] }); aoFechar(); }, (e: Error) => toast.error(e.message)); }} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit">Salvar</Botao></>}>
      <p className="text-pretty text-fraco">Só os apps marcados são lidos. Avisos dos outros são ignorados na hora.</p>
      {q.isPending ? <Ossos linhas={4} /> : <>
        {bancos.length > 0 ? <ul>{bancos.map(linha)}</ul> : <p>Nenhum banco conhecido neste celular. Procure na lista completa.</p>}
        {outros.length > 0 && (todos ? <ul className="border-t border-linha pt-2">{outros.map(linha)}</ul> : <Botao variante="texto" className="self-start" onClick={() => setTodos(true)}>Mostrar todos os apps</Botao>)}
      </>}
    </Janela>
  );
}

function Item({ p, avisos }: { p: Pronto; avisos: ReturnType<typeof useAvisos> }) {
  const { contas, cartoes } = useContas(), cats = useCategorias(), { abrir } = useSessao(), [contaId, setConta] = useState(p.conta?.id ?? null), [ocupado, setOcupado] = useState(false), [ver, setVer] = useState(false);
  const opcoes = p.e.tipo === 'receita' ? contas : [...contas, ...cartoes], conta = opcoes.find((c) => c.id === contaId), v = cats.visual(p.categoria_id);
  const lancar = async () => { setOcupado(true); try { await avisos.lancar(p, conta!); } catch (e) { toast.error((e as Error).message); setOcupado(false); } };
  const editar = () => { const base = conta ?? opcoes[0]; if (base) abrir({ janela: 'lancamento', copia: true, lancamento: avisos.montar(p, base), aviso: { id: avisos.idDe(p.aviso), feito: () => { void avisos.remover([p.aviso.id]); } } }); };
  return (
    <li><Cartao>
      <div className="flex items-start gap-3"><Selo nome={p.categoria_id ? v.nome : nomeDoApp(p.aviso)} cor={p.categoria_id ? v.cor : bancoPeloNome(nomeDoApp(p.aviso))?.cor ?? '#546e7a'} icone={p.categoria_id ? v.icone : null} className="size-11" />
        <div className="min-w-0 flex-1"><h3 className="text-[17px] leading-snug font-medium">{p.descricao}</h3><p className="text-[13.5px] text-fraco">{nomeDoDia(p.dia)}, {hora(p.aviso.quando)}{p.categoria_id && `, ${v.nome}`}</p></div>
        <Valor v={p.e.tipo === 'receita' ? p.e.valor : -p.e.valor} tinta="auto" className="text-[17px] font-semibold" />
      </div>
      {p.parecido && <p className="mt-3 flex items-start gap-2 rounded-2xl bg-ambar-leve px-3.5 py-2.5 text-sm text-ambar"><Icone nome="warning" className="mt-px size-4.5 shrink-0" />Já existe um lançamento com este valor neste dia.</p>}
      <div className="mt-3"><Escolha rotulo={p.e.tipo === 'receita' ? 'Entrou em' : p.e.cartao ? 'Cartão' : 'Saiu de'} valor={contaId} mudar={setConta} opcoes={opcoesDeConta(opcoes)} vazio="Escolher conta ou cartão" /></div>
      {ver && <p className="mt-3 rounded-2xl bg-manso px-3.5 py-2.5 text-sm text-pretty text-fraco"><b className="font-medium text-texto">{nomeDoApp(p.aviso)}</b>: {p.aviso.texto}</p>}
      <div className="-ml-2.5 mt-3 flex items-center"><Botao variante="texto" className="px-2.5 text-sm whitespace-nowrap" onClick={() => setVer(!ver)}>{ver ? 'Esconder' : 'Ver aviso'}</Botao><span className="flex-1" /><Botao variante="texto" className="px-2.5 text-sm" onClick={() => { void avisos.remover([p.aviso.id]); }}>Ignorar</Botao><Botao variante="texto" className="px-2.5 text-sm" onClick={editar}>Editar</Botao><Botao disabled={!conta} ocupado={ocupado} onClick={lancar} className="px-4">Lançar</Botao></div>
    </Cartao></li>
  );
}

export function Avisos() {
  const estado = useAparelho(), avisos = useAvisos(), [escolher, setEscolher] = useState(false), [sozinho, setSozinho] = useState(lancaSozinho), [verOutros, setVerOutros] = useState(false), e = estado.data;
  if (!aparelho) return <Tela titulo="Avisos do banco" semMes semNovo larga={false}><Cartao><Vazio icone="notifications" titulo="Só no app do Android">A leitura dos avisos do banco funciona no app instalado no celular.</Vazio></Cartao></Tela>;
  const pronto = e?.permitido && e.apps.length > 0;
  const permitir = () => { void aparelho!.pedirPermissao().then(() => estado.refetch()); };
  const ligarSozinho = async (v: boolean) => {
    // Para mostrar o que foi lançado, o Android 13 em diante pede licença para notificar.
    if (v && e && !e.avisar) await aparelho!.pedirAvisar().catch(() => null);
    mudarLancaSozinho(v); setSozinho(v); void estado.refetch();
  };
  return (
    <Tela titulo="Avisos do banco" semMes semNovo larga={false} acoes={pronto ? [{ nome: 'Escolher apps', icone: 'smart_toy', acao: () => setEscolher(true) }, { nome: 'Permissão do Android', icone: 'settings', acao: () => { void aparelho!.pedirPermissao(); } }] : []}>
      {!e ? <Cartao><Ossos linhas={3} /></Cartao> : !e.permitido ? <>
        <Cartao><div className="flex flex-col items-center gap-4 py-6 text-center"><span className="grid size-16 place-items-center rounded-full bg-azul-leve text-azul-forte"><Icone nome="notifications" className="size-8" /></span><h2 className="text-xl font-semibold">Lance sem digitar</h2><p className="max-w-96 text-pretty text-fraco">Quando o banco avisar uma compra ou um Pix, o app lança na hora, mesmo fechado. O que ele não tiver certeza espera você conferir.</p>
          <ul className="flex max-w-96 flex-col gap-2.5 text-left">{(['Só lê os apps que você escolher.', 'Só guarda avisos com valor em reais.', 'O texto do aviso só vai ao seu servidor, e não fica guardado lá.'] as const).map((t) => <li key={t} className="flex gap-2.5"><Icone nome="check" className="mt-0.5 size-5 text-verde" />{t}</li>)}</ul>
          <Botao onClick={permitir}>Permitir no Android</Botao>
        </div></Cartao>
        <Cartao titulo="A chave ficou cinza ou o Android disse que é restrito?">
          <p className="text-pretty text-fraco">Em apps instalados fora da loja, o Android esconde essa permissão até você liberar. É só uma vez:</p>
          <ol className="mt-3 flex flex-col gap-2.5">{([
            'Toque em Permitir no Android e tente ligar a chave do Finanças. Se aparecer "Configuração restrita", toque em OK.',
            'Toque em Abrir dados do app, logo abaixo.',
            'Toque nos três pontos no canto de cima e em "Permitir configurações restritas". Confirme com a digital ou a senha do celular.',
            'Volte aqui, toque em Permitir no Android e ligue a chave.',
          ] as const).map((t, i) => <li key={t} className="flex gap-3"><span className="grid size-6.5 shrink-0 place-items-center rounded-full bg-azul-leve text-sm font-semibold text-azul-forte">{i + 1}</span><span className="text-pretty">{t}</span></li>)}</ol>
          <p className="mt-3 text-sm text-pretty text-fraco">Os três pontos só aparecem depois da tentativa do passo 1.</p>
          <div className="mt-4 flex flex-wrap gap-2"><Botao variante="suave" onClick={() => { void aparelho!.abrirDadosDoApp(); }}>Abrir dados do app</Botao><Botao variante="texto" onClick={permitir}>Permitir no Android</Botao></div>
        </Cartao>
      </> : !e.apps.length ? <Cartao><Vazio icone="notifications" titulo="De quais bancos?" acao={<Botao onClick={() => setEscolher(true)}>Escolher apps</Botao>}>Escolha os apps que mandam avisos de compra e Pix.</Vazio></Cartao> : <>
        <Cartao>
          <Chave rotulo="Lançar sozinho" dica="O que o app reconhecer sem dúvida entra na hora, mesmo com o app fechado, e o celular mostra o que lançou. O resto espera aqui." ligado={sozinho} mudar={(v) => { void ligarSozinho(v); }} />
          {sozinho && nativo && <ul className="mt-3 flex flex-col gap-2.5 border-t border-linha/70 pt-3 text-sm">
            {e.ligado
              ? <li className="flex gap-2.5"><Icone nome="check_circle" className="size-5 shrink-0 text-verde" /><span className="text-pretty">Ligado neste celular. {e.ultimo ? `O servidor respondeu ${quandoFoi(e.ultimo)}.` : 'Esperando o primeiro aviso.'}</span></li>
              : <li className="flex gap-2.5"><Icone nome="sync" className="size-5 shrink-0 text-fraco" /><span className="text-pretty text-fraco">Ligando ao servidor. Precisa de internet uma vez; até lá, o app lança quando você abre.</span></li>}
            {!e.bateria && <li className="flex flex-col gap-2 rounded-2xl bg-ambar-leve px-3.5 py-3 text-ambar"><span className="flex gap-2.5"><Icone nome="warning" className="size-5 shrink-0" /><span className="text-pretty">O Android pode pôr o app para dormir e segurar os avisos até você abrir. Deixe o Finanças sem restrição de bateria.</span></span><Botao variante="suave" className="self-start" onClick={() => { void aparelho!.pedirBateria().then(() => estado.refetch()); }}>Tirar a restrição</Botao></li>}
            {!e.avisar && <li className="flex flex-col gap-2 rounded-2xl bg-manso px-3.5 py-3"><span className="flex gap-2.5"><Icone nome="notifications" className="size-5 shrink-0 text-fraco" /><span className="text-pretty text-fraco">Os lançamentos entram, mas o celular não pode mostrar o que lançou.</span></span><Botao variante="suave" className="self-start" onClick={() => { void aparelho!.pedirAvisar().then(() => estado.refetch()); }}>Permitir notificações</Botao></li>}
          </ul>}
        </Cartao>
        {avisos.carregando ? <Cartao><Ossos linhas={4} /></Cartao> : avisos.prontos.length ? <ul className="grid grid-cols-1 gap-3 md:gap-4">{avisos.prontos.map((p) => <Item key={p.aviso.id} p={p} avisos={avisos} />)}</ul> : <Cartao><Vazio icone="done_all" titulo="Tudo lançado">Quando chegar um aviso que precise de você, ele aparece aqui.</Vazio></Cartao>}
        {avisos.outros.length > 0 && <Cartao titulo="Avisos sem lançamento" sub="Faturas, propaganda e o que o app não entendeu" acoes={<span className="mr-3"><Etiqueta>{avisos.outros.length}</Etiqueta></span>}>
          {verOutros && <ul>{avisos.outros.map((a) => <li key={a.id} className="border-b border-linha/70 py-2.5 text-sm last:border-0"><b className="font-medium">{nomeDoApp(a)}</b> <span className="text-fraco">{hora(a.quando)}</span><p className="text-pretty text-fraco">{a.texto}</p></li>)}</ul>}
          <div className="-mx-3 flex"><Botao variante="texto" className="px-3 text-sm" onClick={() => setVerOutros(!verOutros)}>{verOutros ? 'Esconder' : 'Ver'}</Botao><Botao variante="texto" className="px-3 text-sm" onClick={() => { void avisos.remover(avisos.outros.map((a) => a.id)); }}>Limpar</Botao></div>
        </Cartao>}
      </>}
      {escolher && <Apps escolhidos={e?.apps ?? []} aoFechar={() => setEscolher(false)} />}
    </Tela>
  );
}
