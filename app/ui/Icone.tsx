import { useId } from 'react';
import { CHEIOS, SIMBOLOS } from './simbolos.ts';

export type NomeIcone = keyof typeof SIMBOLOS;
const cheios: Record<string, string> = CHEIOS;
export const ICONES_CATEGORIA = Object.keys(CHEIOS);

const Desenho = ({ d, className, caixa = '0 -960 960 960' }: { d: string; className: string; caixa?: string }) => <svg viewBox={caixa} fill="currentColor" aria-hidden="true" className={`shrink-0 ${className.includes('size-') ? '' : 'size-5 '}${className}`}><path d={d} /></svg>;
export const Icone = ({ nome, className = 'size-5' }: { nome: NomeIcone; className?: string }) => <Desenho d={SIMBOLOS[nome]} className={className} />;
export const IconeCategoria = ({ nome, className = 'size-5' }: { nome: string | null | undefined; className?: string }) => <Desenho caixa="0 0 24 24" d={cheios[nome ?? ''] ?? CHEIOS.category} className={className} />;

/** Estrela do assistente, nas cores da marca. */
export function Estrela({ className = 'size-5' }: { className?: string }) {
  const id = useId();
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`}>
    <defs><linearGradient id={id} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse"><stop stopColor="#f5622d" /><stop offset=".35" stopColor="#ffb300" /><stop offset=".62" stopColor="#25b27a" /><stop offset="1" stopColor="#1e86e0" /></linearGradient></defs>
    <path d="M12 2.500c.5 4.900 4.100 8.800 9.500 9.500-5.400.7-9 4.600-9.500 9.500-.5-4.900-4.100-8.800-9.500-9.500 5.400-.7 9-4.600 9.500-9.500Z" fill="none" stroke={`url(#${id})`} strokeWidth="2" strokeLinejoin="round" />
  </svg>;
}

/** Marca: uma rosca de gastos com a moeda no centro. */
export const Marca = ({ className = 'size-8' }: { className?: string }) => (
  <svg viewBox="0 0 48 48" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" strokeWidth="8.5">
    <path d="M25.500 7.600A16.500 16.500 0 0 1 40.400 22.500" stroke="#1e86e0" /><path d="M40.400 25.500A16.500 16.500 0 0 1 25.500 40.400" stroke="#17a05d" />
    <path d="M22.500 40.400A16.500 16.500 0 0 1 7.600 25.500" stroke="#ffb300" /><path d="M7.600 22.500A16.500 16.500 0 0 1 22.500 7.600" stroke="#e5533d" /><circle cx="24" cy="24" r="5.500" fill="#1e86e0" stroke="none" />
  </svg>
);
