import { useState } from 'react';
import { BANCOS, BANDEIRAS, logoDaConta } from '../../dominio/bancos.ts';
import type { Conta } from '../../dominio/tipos.ts';
import { IconeCategoria } from '../ui/Icone.tsx';
import { LOGOS } from '../ui/logos.ts';
import { nomeDoIcone } from '../ui/nomes.ts';
import { Botao } from '../ui/pecas.tsx';
import { Cores } from './Contas.tsx';

const ICONES = ['account_balance_wallet', 'account_balance', 'savings', 'paid', 'credit_card', 'trending_up', 'card_giftcard', 'shopping_cart', 'directions_bus', 'home', 'flight', 'school', 'favorite', 'business_center'];
const quadro = 'grid aspect-square place-items-center overflow-hidden rounded-full ring-offset-2 ring-offset-papel aria-checked:ring-2 aria-checked:ring-azul';

/** O logotipo sai do nome da conta. Aqui dá para trocar por outro banco, por um ícone ou só pelas iniciais. */
export function Aparencia({ c, por, comBandeira }: { c: Conta; por: (m: Partial<Conta>) => void; comBandeira?: boolean }) {
  const [aberto, setAberto] = useState(false), atual = logoDaConta(c.nome, c.icone), logos = [...BANCOS.filter((b) => !b.semLogo), ...(comBandeira ? BANDEIRAS.map((b) => ({ ...b, cor: '#546e7a' })) : [])];
  if (!aberto) return <Botao variante="texto" icone="edit" className="self-start" onClick={() => setAberto(true)}>Trocar logo, ícone ou cor</Botao>;
  return (
    <fieldset className="flex flex-col gap-3 rounded-2xl border border-linha p-4"><legend className="px-1 text-[13.5px] font-medium text-fraco">Logo, ícone ou cor</legend>
      <div role="radiogroup" aria-label="Logo" className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2.5">
        {logos.map((b) => <button key={b.id} type="button" role="radio" aria-checked={atual === b.id} aria-label={b.nome} title={b.nome} onClick={() => por({ icone: `banco:${b.id}`, cor: b.cor })} className={quadro}><img src={LOGOS[b.id]} alt="" className="size-full object-cover" /></button>)}
        {ICONES.map((i) => <button key={i} type="button" role="radio" aria-checked={c.icone === i} aria-label={nomeDoIcone(i)} title={nomeDoIcone(i)} onClick={() => por({ icone: i })} className={`${quadro} bg-manso text-fraco`}><IconeCategoria nome={i} className="size-5.5" /></button>)}
      </div>
      {!atual && <Cores valor={c.cor} mudar={(cor) => por({ cor })} />}
      <Botao variante="texto" className="self-start" onClick={() => por({ icone: null })} disabled={!c.icone}>Voltar ao automático</Botao>
    </fieldset>
  );
}
