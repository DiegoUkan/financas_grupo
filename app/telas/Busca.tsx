// Busca de tudo: telas, contas, cartões, categorias e lançamentos de qualquer mês. Abre com Ctrl K.
import { Command } from 'cmdk';
import { useDeferredValue, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { diaCurto } from '../../dominio/mes.ts';
import { MENU } from '../casca/Casca.tsx';
import { nomeDaConta, useBusca, useCategorias, useContas } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Selo, Valor } from '../ui/pecas.tsx';

const simples = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function Busca({ aoFechar }: { aoFechar: () => void }) {
  const [termo, setTermo] = useState(''), adiado = useDeferredValue(termo), busca = useBusca(adiado), ir = useNavigate(), { abrir, mudarMes } = useSessao(), { todas, porId } = useContas(), cats = useCategorias();
  const tem = (s: string) => simples(s).includes(simples(termo.trim())), levar = (para: string) => { aoFechar(); ir(para); };
  const telas = MENU.filter((m) => m !== 'linha').filter((m) => !termo || tem(m.nome)), contas = termo ? todas.filter((c) => !c.arquivada && tem(c.nome)) : [], categorias = termo ? cats.categorias.filter((c) => !c.arquivada && tem(c.nome)).slice(0, 5) : [];
  const achados = termo.trim().length >= 2 ? (busca.data ?? []) : [];
  return (
    <Janela titulo="Buscar" aoFechar={aoFechar}>
      <Command shouldFilter={false} label="Buscar em tudo" className="-mx-2 flex min-h-0 flex-col md:h-[26rem]">
        <div className="mx-2 flex items-center gap-3 rounded-full border border-linha bg-manso px-4 focus-within:border-azul focus-within:bg-papel"><Icone nome="search" className="size-5.5 text-azul" /><Command.Input data-foco value={termo} onValueChange={setTermo} placeholder="Descrição, conta, categoria…" className="min-h-12 flex-1 bg-transparent text-base outline-none" /></div>
        <Command.List className="mt-2 min-h-60 flex-1 overflow-y-auto">
          {achados.length > 0 && <Grupo nome="Lançamentos">{achados.slice(0, 30).map((l) => { const v = cats.visual(l.categoria_id); return (
            <Item key={l.id} valor={l.id} escolher={() => { aoFechar(); mudarMes(l.mes_caixa); abrir({ janela: 'lancamento', lancamento: l }); }}><Selo nome={v.nome} cor={v.cor} icone={v.icone} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate">{l.descricao}{l.parcela && l.parcelas && ` ${l.parcela}/${l.parcelas}`}</span><span className="block truncate text-[13px] text-fraco">{diaCurto(l.caixa_em)}, {nomeDaConta(porId.get(l.conta_id))}</span></span><Valor v={l.valor} tinta="auto" /></Item>
          ); })}</Grupo>}
          {contas.length > 0 && <Grupo nome="Contas e cartões">{contas.map((c) => <Item key={c.id} valor={c.id} escolher={() => levar(`/lancamentos?conta=${c.id}`)}><Selo nome={c.nome} cor={c.cor} icone={c.icone} bandeira={c.bandeira} className="size-8" quadrado={c.tipo === 'cartao'} /><span className="flex-1 truncate">{c.nome}</span><span className="text-[13px] text-fraco">{c.tipo === 'cartao' ? 'Cartão' : 'Conta'}</span></Item>)}</Grupo>}
          {categorias.length > 0 && <Grupo nome="Categorias">{categorias.map((c) => { const v = cats.visual(c.id); return <Item key={c.id} valor={c.id} escolher={() => levar(`/lancamentos?categoria=${c.id}`)}><Selo nome={c.nome} cor={v.cor} icone={v.icone} className="size-8" /><span className="flex-1 truncate">{c.nome}</span></Item>; })}</Grupo>}
          {telas.length > 0 && <Grupo nome="Ir para">{telas.map((m) => <Item key={m.para} valor={m.para} escolher={() => levar(m.para)}><span className="grid size-8 place-items-center text-fraco"><Icone nome={m.icone === 'estrela' ? 'smart_toy' : m.icone} className="size-5.5" /></span>{m.nome}</Item>)}</Grupo>}
          {termo && !achados.length && !contas.length && !categorias.length && !telas.length && <p className="px-4 py-10 text-center text-fraco">{busca.isFetching ? 'Buscando…' : busca.error ? (busca.error as Error).message : <>Nada encontrado para “{termo}”.</>}</p>}
        </Command.List>
      </Command>
    </Janela>
  );
}
const Grupo = ({ nome, children }: { nome: string; children: ReactNode }) => <Command.Group heading={nome} className="px-1 py-1 [&>[cmdk-group-heading]]:px-3 [&>[cmdk-group-heading]]:py-1.5 [&>[cmdk-group-heading]]:text-[13px] [&>[cmdk-group-heading]]:text-fraco">{children}</Command.Group>;
const Item = ({ valor, escolher, children }: { valor: string; escolher: () => void; children: ReactNode }) => <Command.Item value={valor} onSelect={escolher} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3 py-1.5 data-[selected=true]:bg-manso">{children}</Command.Item>;
