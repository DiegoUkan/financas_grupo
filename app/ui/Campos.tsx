import { Command } from 'cmdk';
import { Popover, Switch } from 'radix-ui';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { reais } from '../../dominio/lancamento.ts';
import { hoje, somarDias } from '../../dominio/mes.ts';
import { Icone, type NomeIcone } from './Icone.tsx';
import { cx, Selo } from './pecas.tsx';

const caixa = 'flex min-h-12 w-full min-w-0 items-center gap-3 rounded-2xl border border-linha bg-manso px-3.5 transition-colors focus-within:border-azul focus-within:bg-papel md:min-h-11';
export function Campo({ rotulo, erro, dica, children, className }: { rotulo: string; erro?: string | null; dica?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13.5px] font-medium text-fraco">{rotulo}</label>{children(id)}
      {erro ? <p role="alert" className="flex items-center gap-1 text-[13.5px] text-vermelho"><Icone nome="error" className="size-4" />{erro}</p> : dica && <p className="text-[13.5px] text-pretty text-fraco">{dica}</p>}
    </div>
  );
}
export function Texto({ rotulo, erro, dica, icone, className, ...p }: Omit<ComponentProps<'input'>, 'id'> & { rotulo: string; erro?: string | null; dica?: ReactNode; icone?: NomeIcone }) {
  return (
    <Campo rotulo={rotulo} erro={erro} dica={dica} className={className}>
      {(id) => <span className={cx(caixa, erro && 'border-vermelho')}>{icone && <Icone nome={icone} className="size-5 text-fraco" />}<input id={id} aria-invalid={!!erro} className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none" {...p} /></span>}
    </Campo>
  );
}
export function Area({ rotulo, ...p }: Omit<ComponentProps<'textarea'>, 'id'> & { rotulo: string }) {
  return <Campo rotulo={rotulo}>{(id) => <textarea id={id} rows={2} className={cx(caixa, 'resize-none py-2.5 text-base outline-none')} {...p} />}</Campo>;
}

/** Digita só números e os centavos entram pela direita, como no app do banco. */
export function Dinheiro({ rotulo, valor, mudar, erro, grande, tinta, dica, foco, negativo }: { rotulo: string; valor: number; mudar: (v: number) => void; erro?: string | null; grande?: boolean; tinta?: string; dica?: ReactNode; foco?: boolean; negativo?: boolean }) {
  // O cursor fica sempre no fim: clicar no meio e digitar mudaria o valor sem a pessoa perceber.
  const noFim = (c: HTMLInputElement) => { if (c.selectionStart === c.selectionEnd && c.selectionEnd !== c.value.length) c.setSelectionRange(c.value.length, c.value.length); };
  const texto = (Math.abs(valor) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  const campo = (id: string, classe: string) => (
    <input id={id} inputMode="numeric" autoComplete="off" aria-invalid={!!erro} data-foco={foco || undefined} value={`${valor < 0 ? '-' : ''}${texto}`} onFocus={(e) => { const c = e.currentTarget; c.setSelectionRange(c.value.length, c.value.length); requestAnimationFrame(() => noFim(c)); }} onSelect={(e) => noFim(e.currentTarget)}
      onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '').slice(0, 12)); mudar(negativo && e.target.value.includes('-') ? -n : n); }} className={classe} />
  );
  return (
    <Campo rotulo={rotulo} erro={erro} dica={dica}>
      {(id) => grande ? <span className={cx('flex items-baseline gap-2 border-b-2 border-linha pb-1 transition-colors focus-within:border-azul', erro && 'border-vermelho', tinta)}><span className="text-xl font-medium">R$</span>{campo(id, 'min-w-0 flex-1 bg-transparent text-[34px] leading-tight font-semibold outline-none')}</span>
        : <span className={cx(caixa, erro && 'border-vermelho')}><span className="text-fraco">R$</span>{campo(id, 'num min-w-0 flex-1 bg-transparent py-2 text-base outline-none')}</span>}
    </Campo>
  );
}

export type ValorOuTaxa = { modo: 'reais' | 'porcento'; n: number };
/** Quanto vale em centavos: em %, sobre a base. */
export const emReais = (v: ValorOuTaxa, base: number) => (v.modo === 'reais' ? v.n : Math.round((base * v.n) / 10_000));
/**
 * Acréscimo digitado em reais ou em % de uma base (IOF, juros). `n` são centavos, ou centésimos de ponto percentual
 * (350 = 3,50%). Trocar entre R$ e % mantém o mesmo valor em reais.
 */
export function CampoValorOuTaxa({ rotulo, valor, mudar, base, dica }: { rotulo: string; valor: ValorOuTaxa; mudar: (v: ValorOuTaxa) => void; base: number; dica?: ReactNode }) {
  const porcento = valor.modo === 'porcento', calculado = emReais(valor, base);
  const noFim = (c: HTMLInputElement) => { if (c.selectionStart === c.selectionEnd && c.selectionEnd !== c.value.length) c.setSelectionRange(c.value.length, c.value.length); };
  const trocar = (modo: ValorOuTaxa['modo']) => {
    if (modo === valor.modo) return;
    mudar(modo === 'reais' ? { modo, n: calculado } : { modo, n: base > 0 ? Math.min(99_999, Math.round((valor.n * 10_000) / base)) : 0 });
  };
  return (
    <Campo rotulo={rotulo} dica={porcento && valor.n > 0 ? <>{`= ${reais(calculado)}`}{dica && <>. {dica}</>}</> : dica}>
      {(id) => <span className={caixa}>
        {!porcento && <span className="text-fraco">R$</span>}
        <input id={id} inputMode="numeric" autoComplete="off" value={(valor.n / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} onFocus={(e) => { const c = e.currentTarget; requestAnimationFrame(() => noFim(c)); }} onSelect={(e) => noFim(e.currentTarget)}
          onChange={(e) => mudar({ ...valor, n: Number(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, porcento ? 5 : 12)) })} className="num min-w-0 flex-1 bg-transparent py-2 text-base outline-none" />
        {porcento && <span className="text-fraco">%</span>}
        <span role="radiogroup" aria-label={`${rotulo} em reais ou em porcentagem`} className="-mr-1.5 flex shrink-0 gap-0.5 rounded-full bg-papel p-0.5 ring-1 ring-linha">
          {(['reais', 'porcento'] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={valor.modo === m} aria-label={m === 'reais' ? 'Em reais' : 'Em porcentagem'} onClick={() => trocar(m)} className="min-h-7 min-w-9 rounded-full px-2 text-[13px] font-semibold text-fraco transition-colors aria-checked:bg-azul-leve aria-checked:text-azul-forte">{m === 'reais' ? 'R$' : '%'}</button>)}
        </span>
      </span>}
    </Campo>
  );
}

export function Data({ rotulo, valor, mudar, atalhos, erro, dica, min }: { rotulo: string; valor: string; mudar: (v: string) => void; atalhos?: boolean; erro?: string | null; dica?: ReactNode; min?: string }) {
  const h = hoje();
  return (
    <Campo rotulo={rotulo} erro={erro} dica={dica}>
      {(id) => <div className="flex min-w-0 flex-col gap-2">
        <span className={cx(caixa, erro && 'border-vermelho')}><input id={id} type="date" min={min} value={valor} onChange={(e) => mudar(e.target.value)} className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none" /></span>
        {atalhos && <span className="flex gap-1.5">{([['Hoje', h], ['Ontem', somarDias(h, -1)], ['Amanhã', somarDias(h, 1)]] as const).map(([n, d]) => <button key={n} type="button" aria-pressed={valor === d} onClick={() => mudar(d)} className="min-h-8 rounded-full border border-linha px-3 text-[13.5px] text-fraco aria-pressed:border-azul aria-pressed:bg-azul-leve aria-pressed:text-azul-forte">{n}</button>)}</span>}
      </div>}
    </Campo>
  );
}

export function Chave({ rotulo, dica, ligado, mudar, disabled }: { rotulo: ReactNode; dica?: ReactNode; ligado: boolean; mudar: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-4">
      <span className="flex-1"><span className="block">{rotulo}</span>{dica && <span className="block text-[13.5px] text-pretty text-fraco">{dica}</span>}</span>
      <Switch.Root checked={ligado} onCheckedChange={mudar} disabled={disabled} className="h-7.5 w-13 shrink-0 rounded-full bg-fraco/45 p-0.5 transition-colors data-[state=checked]:bg-azul-botao disabled:opacity-50"><Switch.Thumb className="block size-6.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-5.5" /></Switch.Root>
    </label>
  );
}

export type Opcao = { id: string; nome: string; detalhe?: string; cor?: string | null; icone?: string | null; bandeira?: string | null; quadrado?: boolean; filha?: boolean; busca?: string };
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Lista com cor e ícone. Com mais de sete opções aparece a busca. */
export function Escolha({ rotulo, valor, mudar, opcoes, vazio = 'Escolher', erro, semNada, dica, simples: semSelo }: { rotulo: string; valor: string | null; mudar: (id: string | null) => void; opcoes: Opcao[]; vazio?: string; erro?: string | null; semNada?: string; dica?: ReactNode; simples?: boolean }) {
  const [aberta, abrir] = useState(false), atual = opcoes.find((o) => o.id === valor);
  const escolher = (id: string | null) => { mudar(id); abrir(false); };
  return (
    <Campo rotulo={rotulo} erro={erro} dica={dica}>
      {(id) => (
        <Popover.Root open={aberta} onOpenChange={abrir} modal>
          <Popover.Trigger id={id} type="button" className={cx(caixa, 'text-left hover:border-fraco/50', erro && 'border-vermelho')}>
            {atual ? <>{!semSelo && <Selo nome={atual.nome} cor={atual.cor} icone={atual.icone} bandeira={atual.bandeira} quadrado={atual.quadrado} className="size-7" />}<span className="min-w-0 flex-1 truncate">{atual.nome}</span></> : <span className="flex-1 truncate text-fraco">{vazio}</span>}
            <Icone nome="keyboard_arrow_down" className="size-5 text-fraco" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content sideOffset={6} collisionPadding={12} align="start" className="z-50 w-(--radix-popover-trigger-width) min-w-64 origin-(--radix-popover-content-transform-origin) animate-brotar overflow-hidden rounded-2xl border border-linha bg-papel shadow-xl outline-none">
              <Command label={rotulo} defaultValue={valor ?? undefined} filter={(v, termo, chaves) => (semAcento(chaves?.join(' ') ?? v).includes(semAcento(termo)) ? 1 : 0)}>
                {opcoes.length > 7 && <div className="flex items-center gap-2 border-b border-linha px-3.5"><Icone nome="search" className="size-5 text-fraco" /><Command.Input placeholder="Buscar" className="min-h-11 flex-1 bg-transparent outline-none" /></div>}
                <Command.List className="max-h-[min(20rem,calc(var(--radix-popover-content-available-height)-3.5rem))] overflow-y-auto overscroll-contain p-1.5">
                  <Command.Empty className="px-3 py-5 text-center text-sm text-fraco">Nada encontrado.</Command.Empty>
                  {semNada && <Item valor="-" chaves={[semNada]} marcado={!valor} escolher={() => escolher(null)}><span className="flex-1 text-fraco">{semNada}</span></Item>}
                  {opcoes.map((o) => (
                    <Item key={o.id} valor={o.id} chaves={[o.nome, o.busca ?? '']} marcado={o.id === valor} escolher={() => escolher(o.id)} recuo={o.filha}>
                      {!semSelo && <Selo nome={o.nome} cor={o.cor} icone={o.icone} bandeira={o.bandeira} quadrado={o.quadrado} className={o.filha ? 'size-6.5' : 'size-8'} />}<span className="min-w-0 flex-1 truncate">{o.nome}{o.detalhe && <span className="block text-[13px] text-fraco">{o.detalhe}</span>}</span>
                    </Item>
                  ))}
                </Command.List>
              </Command>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </Campo>
  );
}
const Item = ({ valor, chaves, marcado, escolher, recuo, children }: { valor: string; chaves: string[]; marcado: boolean; escolher: () => void; recuo?: boolean; children: ReactNode }) => (
  <Command.Item value={valor} keywords={chaves} onSelect={escolher} className={cx('flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2.5 data-[selected=true]:bg-manso', recuo && 'pl-8')}>{children}{marcado && <Icone nome="check" className="size-5 text-azul-forte" />}</Command.Item>
);

export function Contador({ rotulo, valor, min, max, mudar }: { rotulo: string; valor: number; min: number; max: number; mudar: (v: number) => void }) {
  const certo = (v: number) => mudar(Math.min(max, Math.max(min, v || min)));
  return (
    <Campo rotulo={rotulo}>{(id) => (
      <span className="flex items-center rounded-2xl border border-linha bg-manso focus-within:border-azul">
        <button type="button" aria-label={`Diminuir ${rotulo.toLowerCase()}`} disabled={valor <= min} onClick={() => certo(valor - 1)} className="toque grid size-11 place-items-center rounded-2xl disabled:opacity-35"><Icone nome="remove" /></button>
        <input id={id} inputMode="numeric" value={valor} onChange={(e) => certo(Number(e.target.value.replace(/\D/g, '')))} className="num w-0 min-w-0 flex-1 bg-transparent text-center text-base font-semibold outline-none" />
        <button type="button" aria-label={`Aumentar ${rotulo.toLowerCase()}`} disabled={valor >= max} onClick={() => certo(valor + 1)} className="toque grid size-11 place-items-center rounded-2xl disabled:opacity-35"><Icone nome="add" /></button>
      </span>
    )}</Campo>
  );
}

/** Anda de um em um: mês, ano ou fatura. */
export const Setas = ({ rotulo, children, voltar, avancar, className }: { rotulo: string; children: ReactNode; voltar: () => void; avancar: () => void; className?: string }) => (
  <div role="group" aria-label={rotulo} className={cx('flex items-center rounded-full bg-manso px-1', className)}>
    <button type="button" aria-label="Anterior" onClick={voltar} className="toque grid size-11 place-items-center rounded-full"><Icone nome="chevron_left" className="size-6" /></button>
    <span aria-live="polite" className="min-w-0 flex-1 text-center font-medium">{children}</span>
    <button type="button" aria-label="Próximo" onClick={avancar} className="toque grid size-11 place-items-center rounded-full"><Icone nome="chevron_right" className="size-6" /></button>
  </div>
);

/** Opções com explicação, uma embaixo da outra. */
export const Opcoes = <T extends string>({ rotulo, valor, mudar, itens, disabled }: { rotulo: string; valor: T; mudar: (v: T) => void; itens: { id: T; nome: string; texto?: string; icone?: NomeIcone }[]; disabled?: boolean }) => (
  <fieldset className="flex flex-col gap-2" disabled={disabled}><legend className="mb-1.5 text-[13.5px] font-medium text-fraco">{rotulo}</legend>
    {itens.map((i) => (
      <button key={i.id} type="button" role="radio" aria-checked={valor === i.id} onClick={() => mudar(i.id)} className="flex min-h-14 items-center gap-3 rounded-2xl border border-linha px-4 py-2 text-left transition-colors aria-checked:border-azul aria-checked:bg-azul-leve disabled:opacity-60">{i.icone && <Icone nome={i.icone} className="size-5.5 text-fraco" />}<span className="flex-1"><span className="block font-medium">{i.nome}</span>{i.texto && <span className="block text-[13.5px] text-fraco">{i.texto}</span>}</span>{valor === i.id && <Icone nome="check" className="text-azul-forte" />}</button>
    ))}
  </fieldset>
);
