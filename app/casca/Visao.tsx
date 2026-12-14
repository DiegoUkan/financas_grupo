// Escolher quais espaços ver somados. Pequeno de propósito: uma pílula no topo do computador e bolinhas no menu do celular.
import { DropdownMenu } from 'radix-ui';
import { useNavigate } from 'react-router';
import { nomeDaVisao } from '../../dominio/visao.ts';
import type { Espaco } from '../../dominio/tipos.ts';
import { useSessao } from '../dados/contexto.tsx';
import { Icone } from '../ui/Icone.tsx';
import { cx } from '../ui/pecas.tsx';

const primeiro = (nome: string) => nome.split(' ')[0]!;
const iguais = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Espaços agrupados por pessoa: os seus primeiro. */
function useGrupos() {
  const { pessoa, espacos, gente, corDe } = useSessao();
  const donos = [pessoa.id, ...gente.map((g) => g.id).filter((id) => id !== pessoa.id)];
  for (const e of espacos) if (!donos.includes(e.dono)) donos.push(e.dono);
  return donos.map((id) => ({
    id, cor: corDe(id), eu: id === pessoa.id,
    nome: id === pessoa.id ? 'Seus' : primeiro(gente.find((g) => g.id === id)?.nome ?? 'Outra pessoa'),
    espacos: espacos.filter((e) => e.dono === id),
  })).filter((g) => g.espacos.length);
}

/** Marca e desmarca. O último marcado não sai: a tela nunca fica sem nada. */
function useAlternar() {
  const { vendo, marcar } = useSessao(), ids = vendo.map((e) => e.id);
  return (e: Espaco) => {
    if (ids.includes(e.id)) { if (ids.length > 1) marcar(ids.filter((x) => x !== e.id)); } else marcar([...ids, e.id]);
  };
}

/** Uma bolinha por espaço marcado, na cor de quem é dono. */
export function Bolinhas({ claro }: { claro?: boolean }) {
  const { vendo, corDe } = useSessao();
  return (
    <span className="flex shrink-0 -space-x-1" aria-hidden="true">
      {vendo.slice(0, 4).map((e) => <span key={e.id} className={cx('size-3 rounded-full ring-2', claro ? 'ring-topo' : 'ring-manso')} style={{ background: corDe(e.dono) }} />)}
    </span>
  );
}

const Selo = ({ children }: { children: string }) => <span className="rounded-full bg-manso px-1.5 text-[11.5px] font-medium text-fraco">{children}</span>;

/** No computador: pílula na barra de cima. A lista abre com caixinhas e fica aberta enquanto a pessoa marca. */
export function SeletorDeEspacos() {
  const { espacos, vendo, padrao, marcar, nomeDe, pessoa } = useSessao(), grupos = useGrupos(), alternar = useAlternar(), ir = useNavigate();
  if (espacos.length < 2) return null;
  const ids = vendo.map((e) => e.id), meus = espacos.filter((e) => e.dono === pessoa.id).map((e) => e.id), todos = espacos.map((e) => e.id);
  const nome = nomeDaVisao(vendo, espacos, (e) => nomeDe(e.id));
  const atalho = 'flex min-h-9 cursor-pointer items-center gap-3 rounded-xl px-3 text-[14.5px] outline-none select-none data-highlighted:bg-manso';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label={`Espaços na tela: ${nome}`} className="flex h-10 max-w-60 items-center gap-2 rounded-full bg-manso pr-2 pl-3 hover:bg-linha/70">
          <Bolinhas /><span className="truncate">{nome}</span><Icone nome="keyboard_arrow_down" className="size-5 shrink-0 text-fraco" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} collisionPadding={10} className="z-50 max-h-(--radix-dropdown-menu-content-available-height) w-64 origin-(--radix-dropdown-menu-content-transform-origin) animate-brotar overflow-y-auto rounded-2xl border border-linha bg-papel p-1.5 shadow-xl">
          <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-[13px] text-fraco">Ver somados</DropdownMenu.Label>
          {grupos.map((g) => (
            <DropdownMenu.Group key={g.id}>
              {grupos.length > 1 && <DropdownMenu.Label className="flex items-center gap-2 px-3 pt-2 pb-0.5 text-[12.5px] font-semibold text-fraco"><span className="size-2 rounded-full" style={{ background: g.cor }} />{g.nome}</DropdownMenu.Label>}
              {g.espacos.map((e) => {
                const marcado = ids.includes(e.id), ultimo = marcado && ids.length === 1;
                return (
                  <DropdownMenu.CheckboxItem key={e.id} checked={marcado} disabled={ultimo} onSelect={(ev) => ev.preventDefault()} onCheckedChange={() => alternar(e)}
                    className="flex min-h-10 cursor-pointer items-center gap-3 rounded-xl px-3 outline-none select-none data-disabled:cursor-default data-highlighted:bg-manso">
                    <span className={cx('grid size-5 shrink-0 place-items-center rounded-md border-2', marcado ? 'border-transparent text-white' : 'border-linha')} style={marcado ? { background: g.cor } : undefined}>
                      <DropdownMenu.ItemIndicator><Icone nome="check" className="size-4" /></DropdownMenu.ItemIndicator>
                    </span>
                    <span className="min-w-0 flex-1 truncate">{e.nome}</span>{e.nivel === 'ver' && <Selo>só ver</Selo>}
                  </DropdownMenu.CheckboxItem>
                );
              })}
            </DropdownMenu.Group>
          ))}
          <DropdownMenu.Separator className="mx-2 my-1.5 h-px bg-linha" />
          {!iguais(ids, padrao) && <DropdownMenu.Item onSelect={() => marcar(padrao)} className={atalho}><Icone nome="undo" className="size-5 text-fraco" />Voltar ao padrão</DropdownMenu.Item>}
          {meus.length > 0 && meus.length < todos.length && !iguais(ids, meus) && <DropdownMenu.Item onSelect={() => marcar(meus)} className={atalho}><Icone nome="person" className="size-5 text-fraco" />Só os seus</DropdownMenu.Item>}
          {!iguais(ids, todos) && <DropdownMenu.Item onSelect={() => marcar(todos)} className={atalho}><Icone nome="group" className="size-5 text-fraco" />Todos</DropdownMenu.Item>}
          <DropdownMenu.Item onSelect={() => void ir('/ajustes#visao')} className={atalho}><Icone nome="tune" className="size-5 text-fraco" />Mudar o padrão</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** No celular, dentro do menu dos 3 tracinhos: uma linha de bolinhas que marcam e desmarcam. */
export function EspacosNaGaveta({ aoMudarPadrao }: { aoMudarPadrao: () => void }) {
  const { espacos, vendo, padrao, marcar } = useSessao(), grupos = useGrupos(), alternar = useAlternar(), ids = vendo.map((e) => e.id);
  if (espacos.length < 2) return null;
  return (
    <section aria-labelledby="ver-somados" className="mb-2 rounded-2xl bg-manso p-2.5">
      <div className="mb-1.5 flex items-center px-1">
        <h2 id="ver-somados" className="flex-1 text-[13px] font-semibold text-fraco">Ver somados</h2>
        {!iguais(ids, padrao)
          ? <button type="button" onClick={() => marcar(padrao)} className="-my-2 min-h-11 px-1 text-[13px] font-semibold text-azul-forte">Voltar ao padrão</button>
          : <button type="button" onClick={aoMudarPadrao} className="-my-2 min-h-11 px-1 text-[13px] font-semibold text-azul-forte">Mudar o padrão</button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {grupos.flatMap((g) => g.espacos.map((e) => {
          const marcado = ids.includes(e.id);
          return (
            <button key={e.id} type="button" aria-pressed={marcado} disabled={marcado && ids.length === 1} onClick={() => alternar(e)}
              className={cx('flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors', marcado ? 'border-transparent bg-papel text-texto shadow-sm' : 'border-linha text-fraco')}>
              <span className={cx('grid size-4 place-items-center rounded-full', !marcado && 'border-2')} style={marcado ? { background: g.cor } : { borderColor: g.cor }}>{marcado && <Icone nome="check" className="size-3 text-white" />}</span>
              {e.nome}{!g.eu && <span className="text-[12px] font-normal text-fraco">{g.nome}</span>}
            </button>
          );
        }))}
      </div>
    </section>
  );
}

/**
 * Em qual espaço fica o que está sendo criado. Só aparece quando a pessoa pode mexer em mais de um.
 * `conjunto`: oferece também "Conjunto", que é da família e soma os espaços escolhidos (orçamento e meta).
 */
export function EscolherEspaco({ valor, mudar, oque, conjunto }: { valor: string; mudar: (id: string) => void; oque: string; conjunto?: boolean }) {
  const { espacos, podeMexer, nomeDe, corDe, familia } = useSessao(), meus = espacos.filter((e) => podeMexer(e.id));
  if (meus.length < 2 && !conjunto) return null;
  const itens = [...meus.map((e) => ({ id: e.id, nome: nomeDe(e.id), cor: corDe(e.dono) })), ...(conjunto && espacos.length > 1 ? [{ id: familia, nome: 'Conjunto da família', cor: null }] : [])];
  if (itens.length < 2) return null;
  return (
    <fieldset className="flex flex-col gap-1.5"><legend className="mb-1.5 text-[13.5px] font-medium text-fraco">Em qual espaço fica {oque}</legend>
      <div role="radiogroup" className="flex flex-wrap gap-1.5">
        {itens.map((i) => (
          <button key={i.id} type="button" role="radio" aria-checked={valor === i.id} onClick={() => mudar(i.id)} className="flex min-h-10 items-center gap-2 rounded-full border border-linha px-3.5 text-sm font-medium text-fraco transition-colors aria-checked:border-azul aria-checked:bg-azul-leve aria-checked:text-azul-forte">
            {i.cor ? <span className="size-2.5 rounded-full" style={{ background: i.cor }} /> : <Icone nome="group" className="size-4.5" />}{i.nome}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** De qual espaço é, na cor de quem é dono. Só aparece quando há mais de um espaço na tela. */
export function DoEspaco({ id, className, sempre }: { id: string; className?: string; sempre?: boolean }) {
  const { vendo, nomeDe, corDe, donoDe, podeMexer } = useSessao();
  if (vendo.length < 2 && !sempre) return null;
  return (
    <span className={cx('inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full bg-manso px-2.5 text-[13px] text-fraco', className)}>
      <span className="size-2 shrink-0 rounded-full" style={{ background: corDe(donoDe(id)) }} /><span className="truncate">{nomeDe(id)}</span>{!podeMexer(id) && <Icone nome="visibility" className="size-3.5" />}
    </span>
  );
}

/** Marquinha de cor para listas: aparece quando a tela soma espaços de mais de uma pessoa. */
export function CorDoDono({ espacoId }: { espacoId: string }) {
  const { variasPessoas, corDe, donoDe, nomeDe } = useSessao();
  if (!variasPessoas) return null;
  return <span title={nomeDe(espacoId)} aria-label={`Espaço ${nomeDe(espacoId)}`} className="size-2 shrink-0 rounded-full" style={{ background: corDe(donoDe(espacoId)) }} />;
}
