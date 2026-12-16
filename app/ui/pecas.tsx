// Peças básicas, usadas em todas as telas.
import { DropdownMenu, Tabs, Tooltip } from 'radix-ui';
import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { iniciais, logoDaConta } from '../../dominio/bancos.ts';
import { reais } from '../../dominio/lancamento.ts';
import { Icone, IconeCategoria, type NomeIcone } from './Icone.tsx';
import { LOGOS } from './logos.ts';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Branco ou quase preto, o que tiver leitura melhor sobre a cor. */
export function tintaSobre(cor: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(cor.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42 ? '#26303e' : '#ffffff';
}

/** Mesma cor, mais clara. Separa o cartão da conta do mesmo banco nos gráficos. */
export const clarear = (cor: string, quanto = 0.45) => `#${[1, 3, 5].map((i) => { const c = parseInt(cor.slice(i, i + 2), 16); return Math.round(c + (255 - c) * quanto).toString(16).padStart(2, '0'); }).join('')}`;

const VARIANTES = {
  primario: 'bg-azul-botao text-white hover:brightness-110 active:brightness-95',
  suave: 'bg-azul-leve text-azul-forte hover:brightness-97',
  neutro: 'border border-linha bg-papel hover:bg-manso',
  texto: 'text-azul-forte hover:bg-azul-leve',
  perigo: 'bg-vermelho-vivo text-white hover:brightness-110',
};
/** `key={type}`: sem isso, um botão comum que vira "Salvar" no mesmo lugar, durante o clique, enviaria o formulário. */
export function Botao({ variante = 'primario', icone, children, className, type = 'button', ocupado, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: keyof typeof VARIANTES; icone?: NomeIcone; ocupado?: boolean }) {
  return (
    <button key={type} type={type} disabled={disabled || ocupado} className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 font-semibold transition-[filter,background-color] disabled:opacity-55 md:min-h-10', VARIANTES[variante], className)} {...p}>
      {ocupado ? <Icone nome="sync" className="size-5 animate-spin [animation-direction:reverse]" /> : icone && <Icone nome={icone} />}{children}
    </button>
  );
}
/** `rotulo` vira o nome lido pelo leitor de tela e a dica ao passar o mouse. */
export function BotaoIcone({ nome, rotulo, className, tamanho = 'size-5', ...p }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { nome: NomeIcone; rotulo: string; tamanho?: string }) {
  return <Dica texto={rotulo}><button type="button" aria-label={rotulo} className={cx('toque grid size-11 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-40 md:size-9', className)} {...p}><Icone nome={nome} className={tamanho} /></button></Dica>;
}
export const Dica = ({ texto, lado = 'bottom', children }: { texto: ReactNode; lado?: 'bottom' | 'right' | 'top'; children: ReactNode }) => (
  <Tooltip.Root>
    <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    <Tooltip.Portal><Tooltip.Content side={lado} sideOffset={6} collisionPadding={8} className="z-60 max-w-64 animate-surgir rounded-lg bg-[#26303e] px-2.5 py-1.5 text-[13px] text-white shadow-lg dark:bg-[#33435a]">{texto}</Tooltip.Content></Tooltip.Portal>
  </Tooltip.Root>
);

const TINTAS = { neutra: '', entrada: 'text-verde', saida: 'text-vermelho' };
export function Valor({ v, tinta = 'neutra', sinal, className }: { v: number; tinta?: keyof typeof TINTAS | 'auto'; sinal?: boolean; className?: string }) {
  const t = tinta === 'auto' ? (v > 0 ? 'entrada' : v < 0 ? 'saida' : 'neutra') : tinta;
  return <span className={cx('num', TINTAS[t], className)}>{sinal && v > 0 && '+'}{reais(v)}</span>;
}

export function Cartao({ titulo, sub, acoes, children, className, semMargem }: { titulo?: ReactNode; sub?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string; semMargem?: boolean }) {
  return (
    <section className={cx('flex min-w-0 flex-col rounded-cartao border border-linha/70 bg-papel shadow-cartao', className)}>
      {titulo && (
        <header className="flex min-h-13 items-center gap-1 pt-2 pr-2 pl-5">
          <div className="min-w-0 flex-1"><h2 className="truncate text-[17px] font-medium">{titulo}</h2>{sub && <p className="text-[13px] text-fraco">{sub}</p>}</div>
          {acoes}
        </header>
      )}
      <div className={cx('flex min-h-0 flex-1 flex-col', !semMargem && (titulo ? 'px-5 pt-1 pb-5' : 'p-5'))}>{children}</div>
    </section>
  );
}

/** Círculo da conta ou da categoria: o logotipo do banco, o ícone ou as iniciais. No cartão, a bandeira fica no canto. */
export function Selo({ nome, cor, icone, className = 'size-9', quadrado, bandeira }: { nome: string; cor: string | null | undefined; icone?: string | null; className?: string; quadrado?: boolean; bandeira?: string | null }) {
  const fundo = cor ?? '#546e7a', sigla = iniciais(nome), logo = LOGOS[logoDaConta(nome, icone) ?? ''], marca = bandeira && LOGOS[bandeira];
  const circulo = (classe: string) => (
    <span aria-hidden="true" style={logo ? undefined : { background: fundo, color: tintaSobre(fundo) }} className={cx('grid shrink-0 place-items-center overflow-hidden', quadrado ? 'rounded-[28%]' : 'rounded-full', logo && 'bg-white ring-1 ring-black/8', classe)}>
      {logo ? <img src={logo} alt="" draggable={false} className="size-full object-cover" /> : icone && !icone.startsWith('banco:') ? <IconeCategoria nome={icone} className="size-[56%]" /> : <svg viewBox="0 0 40 40" className="size-full"><text x="20" y="20.500" textAnchor="middle" dominantBaseline="central" fill="currentColor" fontWeight="700" fontSize={sigla.length > 1 ? 17 : 21}>{sigla}</text></svg>}
    </span>
  );
  if (!marca) return circulo(className);
  return <span aria-hidden="true" className={cx('relative inline-block shrink-0', className)}>{circulo('size-full')}<img src={marca} alt="" draggable={false} className="absolute -right-[16%] -bottom-[12%] size-[52%] rounded-full bg-white shadow-sm ring-1 ring-black/10" /></span>;
}

export type ItemMenu = { nome: string; icone?: NomeIcone; acao: () => void; perigo?: boolean; marcado?: boolean } | 'linha' | false | null | undefined;
export function Menu({ itens, children, lado = 'end', titulo }: { itens: ItemMenu[]; children: ReactNode; lado?: 'start' | 'end'; /** Pergunta no topo do menu. */ titulo?: string }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={lado} sideOffset={6} collisionPadding={10} className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-52 origin-(--radix-dropdown-menu-content-transform-origin) animate-brotar overflow-y-auto rounded-2xl border border-linha bg-papel p-1.5 shadow-xl">
          {titulo && <DropdownMenu.Label className="px-3 pt-1.5 pb-1 text-[13px] font-medium text-fraco">{titulo}</DropdownMenu.Label>}
          {itens.map((i, n) => !i ? null : i === 'linha' ? <DropdownMenu.Separator key={n} className="mx-2 my-1.5 h-px bg-linha" /> : (
            <DropdownMenu.Item key={n} onSelect={i.acao} className={cx('flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 outline-none select-none data-highlighted:bg-manso md:min-h-9.5', i.perigo && 'text-vermelho')}>
              {i.icone && <Icone nome={i.icone} className={cx('size-5', !i.perigo && 'text-fraco')} />}<span className="flex-1">{i.nome}</span>{i.marcado && <Icone nome="check" className="size-5 text-azul-forte" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export const MenuMais = ({ itens, rotulo = 'Mais opções', className }: { itens: ItemMenu[]; rotulo?: string; className?: string }) => (
  <Menu itens={itens}><button type="button" aria-label={rotulo} className={cx('toque grid size-11 shrink-0 place-items-center rounded-full text-fraco transition-colors md:size-9', className)}><Icone nome="more_vert" className="size-6" /></button></Menu>
);

/** Abas com linha embaixo. A cor acompanha o assunto: vermelho em despesas, verde em receitas. */
const CORES_ABA = { azul: 'data-[state=active]:text-azul-forte after:bg-azul', despesa: 'data-[state=active]:text-vermelho after:bg-vermelho-vivo', receita: 'data-[state=active]:text-verde after:bg-verde-vivo' };
export function Abas<T extends string>({ valor, mudar, itens, children, className }: { valor: T; mudar: (v: T) => void; itens: { id: T; nome: string; cor?: keyof typeof CORES_ABA }[]; children?: ReactNode; className?: string }) {
  return (
    <Tabs.Root value={valor} onValueChange={(v) => mudar(v as T)} className={className}>
      <Tabs.List className="flex border-b border-linha">
        {itens.map((i) => <Tabs.Trigger key={i.id} value={i.id} className={cx('relative min-h-11 flex-1 px-3 font-medium text-fraco transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-[3px] after:origin-center after:scale-x-0 after:rounded-full after:transition-transform after:duration-200 hover:text-texto data-[state=active]:after:scale-x-100', CORES_ABA[i.cor ?? 'azul'])}>{i.nome}</Tabs.Trigger>)}
      </Tabs.List>
      {children}
    </Tabs.Root>
  );
}
/** Escolha entre poucas opções, sempre visível. */
export function Fichas<T extends string>({ valor, mudar, itens, rotulo, className }: { valor: T; mudar: (v: T) => void; itens: { id: T; nome: ReactNode; icone?: NomeIcone }[]; rotulo: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className={cx('flex gap-1 rounded-full bg-manso p-1', className)}>
      {itens.map((i) => (
        <button key={i.id} type="button" role="radio" aria-checked={valor === i.id} onClick={() => mudar(i.id)} className="flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium whitespace-nowrap text-fraco transition-colors aria-checked:bg-papel aria-checked:text-texto aria-checked:shadow-sm">
          {i.icone && <Icone nome={i.icone} className="size-4.5" />}{i.nome}
        </button>
      ))}
    </div>
  );
}

export const Vazio = ({ icone = 'receipt_long', titulo, children, acao }: { icone?: NomeIcone; titulo: string; children?: ReactNode; acao?: ReactNode }) => (
  <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-8 text-center">
    <span className="grid size-13 place-items-center rounded-full bg-azul-leve text-azul-forte"><Icone nome={icone} className="size-6.5" /></span>
    <strong className="font-semibold">{titulo}</strong>{children && <p className="max-w-80 text-sm text-pretty text-fraco">{children}</p>}{acao && <div className="mt-2">{acao}</div>}
  </div>
);
export function Erro({ erro, tentar }: { erro: unknown; tentar?: () => void }) {
  if (!erro) return null;
  return (
    <div role="alert" className="flex items-center gap-3 rounded-2xl bg-vermelho-leve px-4 py-3 text-vermelho">
      <Icone nome="error" /><span className="flex-1 text-sm text-pretty">{erro instanceof Error ? erro.message : 'Algo deu errado. Tente de novo.'}</span>
      {tentar && <button type="button" onClick={tentar} className="min-h-10 rounded-full px-3 font-semibold hover:bg-papel/50">Tentar de novo</button>}
    </div>
  );
}
export const Osso = ({ className }: { className?: string }) => <div className={cx('animate-brilho rounded-lg bg-linha', className)} />;
export const Ossos = ({ linhas = 3 }: { linhas?: number }) => (
  <div role="status" aria-label="Carregando" className="flex flex-col gap-4 py-2">{Array.from({ length: linhas }, (_, i) => <div key={i} className="flex items-center gap-3"><Osso className="size-9 rounded-full" /><Osso className="h-4 flex-1" /><Osso className="h-4 w-20" /></div>)}</div>
);
const TONS = { neutro: 'bg-manso text-fraco', azul: 'bg-azul-leve text-azul-forte', verde: 'bg-verde-leve text-verde', vermelho: 'bg-vermelho-leve text-vermelho', ambar: 'bg-ambar-leve text-ambar' };
export const Etiqueta = ({ tom = 'neutro', icone, children }: { tom?: keyof typeof TONS; icone?: NomeIcone; children: ReactNode }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12.5px] font-medium whitespace-nowrap', TONS[tom])}>{icone && <Icone nome={icone} className="size-4" />}{children}</span>
);
