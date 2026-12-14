// Gráficos próprios, desenhados a partir dos dados. Todos têm dica ao passar o mouse, tocar ou usar o teclado.
import { arc, area, curveMonotoneX, line, pie } from 'd3-shape';
import { useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { reais } from '../../dominio/lancamento.ts';
import type { Fatia } from '../../dominio/resumo.ts';
import { cx, Dica, tintaSobre } from './pecas.tsx';

export const porcento = (f: number) => f.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: Math.abs(f) < 0.995 ? 1 : 0 });
/** 250000 centavos vira '2,5 mil'. */
export function curto(v: number): string {
  const r = v / 100, n = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return Math.abs(r) >= 1e6 ? `${n(r / 1e6)} mi` : Math.abs(r) >= 1000 ? `${n(r / 1000)} mil` : n(Math.round(r));
}
/** Marcas redondas do eixo, de zero até passar do maior valor. */
export function marcas(max: number, quantas = 5): number[] {
  if (max <= 0) return [0, 100];
  const bruto = max / quantas, base = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map((m) => m * base).find((p) => p >= bruto)!;
  return Array.from({ length: Math.ceil(max / passo - 1e-9) + 1 }, (_, i) => i * passo);
}
function useLargura() {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.floor(e!.contentRect.width)));
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

export function Ranking({ fatias, total, aoEscolher, maximo = 5, alto }: { fatias: Fatia[]; total: number; aoEscolher?: (f: Fatia) => void; maximo?: number; alto?: boolean }) {
  const [ref, w] = useLargura(), lista = fatias.slice(0, maximo), soma = lista.reduce((t, f) => t + f.total, 0);
  const rotulo = Math.min(150, Math.max(86, w * 0.2)), util = Math.max(1, w - rotulo - 18), eixo = marcas(lista[0]?.total ?? 0, util < 260 ? 3 : util < 480 ? 5 : 7), topo = eixo.at(-1)!;
  return (
    <div ref={ref} className="flex flex-1 flex-col">
      {w > 0 && <>
        <div className="relative flex flex-1 flex-col justify-around py-1">
          <div aria-hidden="true" className="absolute inset-y-0" style={{ left: rotulo, width: util }}>{eixo.map((m) => <i key={m} className="absolute inset-y-0 w-px bg-linha" style={{ left: `${(m / topo) * 100}%` }} />)}</div>
          {lista.map((f, i) => {
            const largura = Math.max(6, (f.total / topo) * util), dentro = largura > 58;
            return (
              <Dica key={f.id} texto={<><b>{f.nome}</b><br />{reais(f.total)}, {porcento(f.parte)} do total</>} lado="top">
                <button type="button" onClick={() => aoEscolher?.(f)} aria-label={`${f.nome}: ${reais(f.total)}, ${porcento(f.parte)}`} className={cx('group relative flex w-full items-center rounded-md', alto ? 'min-h-9' : 'min-h-7 md:min-h-5')}>
                  <span className="shrink-0 truncate pr-2 text-right text-[12.5px] text-fraco group-hover:text-texto" style={{ width: rotulo }}>{f.nome}</span>
                  <span className={cx('flex origin-left animate-[crescer_.6s_var(--ease-sai)_backwards] items-center justify-end rounded-r-full pr-2 text-[12px] font-medium transition-[filter] group-hover:brightness-108', alto ? 'h-5.5' : 'h-4.5 md:h-4')} style={{ width: largura, background: f.cor, color: tintaSobre(f.cor), animationDelay: `${i * 45}ms` }}>{dentro && porcento(f.parte)}</span>
                  {!dentro && <span className="pl-1.5 text-[12px] text-fraco">{porcento(f.parte)}</span>}
                </button>
              </Dica>
            );
          })}
        </div>
        <div aria-hidden="true" className="relative mt-1 h-5 text-[12px] text-fraco" style={{ marginLeft: rotulo, width: util }}>{eixo.map((m) => <span key={m} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${(m / topo) * 100}%` }}>{curto(m)}</span>)}</div>
        <p className="pt-2 text-center text-[13px] text-pretty text-fraco">{lista.length === fatias.length ? `Total de ${reais(total)} em ${lista.length} ${lista.length === 1 ? 'categoria' : 'categorias'}.` : `As ${lista.length} maiores somam ${reais(soma)}, ${porcento(soma / total)} do total de ${reais(total)}.`}</p>
      </>}
    </div>
  );
}

export type Parte = { id: string; nome: string; total: number; cor: string };
export function Rosca({ partes, titulo, className = 'max-w-56' }: { partes: Parte[]; titulo: string; className?: string }) {
  const com = partes.filter((p) => p.total > 0), total = com.reduce((t, p) => t + p.total, 0), [foco, focar] = useState<string | null>(null), ativa = com.find((p) => p.id === foco);
  const fatias = pie<Parte>().value((p) => p.total).sort(null)(com), forma = arc<(typeof fatias)[number]>().innerRadius(62).outerRadius(98);
  return (
    <div className={cx('mx-auto w-full', className)}>
      <svg viewBox="-104 -104 208 208" role="group" aria-label={titulo} className="block w-full">
        {fatias.map((f) => {
          const p = f.data, [x, y] = forma.centroid(f), parte = p.total / total;
          return (
            <g key={p.id} tabIndex={0} role="img" aria-label={`${p.nome}: ${reais(p.total)}, ${porcento(parte)}`} onPointerEnter={() => focar(p.id)} onPointerLeave={() => focar(null)} onFocus={() => focar(p.id)} onBlur={() => focar(null)} className="outline-none">
              <path d={forma(f)!} fill={p.cor} stroke={foco === p.id ? p.cor : 'var(--papel)'} strokeWidth={foco === p.id ? 4 : 2} className="transition-[stroke-width,opacity]" opacity={foco && foco !== p.id ? 0.45 : 1} />
              {parte > 0.055 && <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="11.500" fontWeight="600" fill={tintaSobre(p.cor)} pointerEvents="none">{Math.round(parte * 100)}%</text>}
            </g>
          );
        })}
        <text textAnchor="middle" y={ativa ? -9 : 1} dominantBaseline="central" fontSize={ativa ? 11.5 : 15.5} fontWeight={ativa ? 400 : 600} fill={ativa ? 'var(--fraco)' : 'var(--texto)'}>{ativa ? encurtar(ativa.nome) : reais(total)}</text>
        {ativa && <text textAnchor="middle" y="9" dominantBaseline="central" fontSize="15.500" fontWeight="600" fill="var(--texto)">{reais(ativa.total)}</text>}
      </svg>
    </div>
  );
}
const encurtar = (s: string) => (s.length > 17 ? `${s.slice(0, 16)}…` : s);

const Balao = ({ x, w, children }: { x: number; w: number; children: ReactNode }) => (
  <div className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl border border-linha bg-papel px-3 py-2 text-[13px] shadow-lg" style={{ left: Math.min(Math.max(x, 80), w - 80) }}>{children}</div>
);

/** Evolução por dia ou por mês. Uma série só, com a área bem clara embaixo. */
export function Evolucao({ valores, rotulos, cor, titulo, marco, altura = 220 }: { valores: number[]; rotulos: { curto: string; longo: string }[]; cor: string; titulo: string; marco?: number; altura?: number }) {
  const [ref, w] = useLargura(), [foco, focar] = useState<number | null>(null), id = useId();
  const minimo = Math.min(0, ...valores), eixo = marcas(Math.max(...valores, -minimo), 4), topo = eixo.at(-1)!, base = minimo < 0 ? -topo : 0, e = 46, d = 10, b = 24, t = 10;
  const passo = valores.length > 1 ? (w - e - d) / (valores.length - 1) : 0, X = (i: number) => e + i * passo, Y = (v: number) => t + (1 - (v - base) / (topo - base)) * (altura - t - b);
  const pontos = valores.map((v, i) => [X(i), Y(v)] as [number, number]), cada = Math.max(1, Math.ceil(30 / Math.max(passo, 1)));
  const mover = (ev: PointerEvent) => focar(Math.min(valores.length - 1, Math.max(0, Math.round((ev.clientX - ref.current!.getBoundingClientRect().left - e) / passo))));
  return (
    <div ref={ref} className="relative" onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => focar(null)}>
      {w > 0 && <svg width={w} height={altura} role="img" aria-label={`${titulo}. Maior valor: ${reais(Math.max(...valores))}.`} tabIndex={0} onKeyDown={(ev) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (s) { ev.preventDefault(); focar((f) => Math.min(valores.length - 1, Math.max(0, (f ?? (s > 0 ? -1 : valores.length)) + s))); } }} onBlur={() => focar(null)} className="block touch-pan-y">
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor={cor} stopOpacity=".26" /><stop offset="1" stopColor={cor} stopOpacity=".03" /></linearGradient></defs>
        {[...(base < 0 ? eixo.slice(1).map((m) => -m) : []), ...eixo].map((m) => <g key={m}><line x1={e} x2={w - d} y1={Y(m)} y2={Y(m)} stroke="var(--linha)" strokeWidth={m === 0 ? 1.5 : 1} /><text x={e - 8} y={Y(m)} textAnchor="end" dominantBaseline="central" fontSize="12" fill="var(--fraco)">{curto(m)}</text></g>)}
        {rotulos.map((r, i) => i % cada === 0 && <text key={i} x={X(i)} y={altura - 6} textAnchor="middle" fontSize="12" fill="var(--fraco)">{r.curto}</text>)}
        <path d={area<[number, number]>().x((p) => p[0]).y0(Y(0)).y1((p) => p[1]).curve(curveMonotoneX)(pontos)!} fill={`url(#${id})`} />
        <path d={line<[number, number]>().curve(curveMonotoneX)(pontos)!} fill="none" stroke={cor} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {marco !== undefined && pontos[marco] && <circle cx={pontos[marco][0]} cy={pontos[marco][1]} r="4.500" fill="var(--texto)" stroke="var(--papel)" strokeWidth="2" />}
        {foco !== null && <><line x1={X(foco)} x2={X(foco)} y1={t} y2={altura - b} stroke="var(--fraco)" strokeWidth="1" opacity=".5" /><circle cx={X(foco)} cy={Y(valores[foco]!)} r="5" fill={cor} stroke="var(--papel)" strokeWidth="2" /></>}
      </svg>}
      {foco !== null && <Balao x={X(foco)} w={w}><span className="text-fraco">{rotulos[foco]!.longo}</span><br /><b className="num">{reais(valores[foco]!)}</b></Balao>}
    </div>
  );
}

export type MesFluxo = { mes: string; curto: string; longo: string; receita: number; despesa: number };
/** Entradas e saídas lado a lado, um par por mês. */
export function Fluxo({ meses, altura = 210, atual }: { meses: MesFluxo[]; altura?: number; atual?: string }) {
  const [ref, w] = useLargura(), [foco, focar] = useState<number | null>(null);
  const eixo = marcas(Math.max(...meses.flatMap((m) => [m.receita, m.despesa]), 0), 4), topo = eixo.at(-1)!, e = 46, b = 24, t = 8, faixa = (w - e) / meses.length, barra = Math.min(22, Math.max(5, faixa * 0.3)), Y = (v: number) => t + (1 - v / topo) * (altura - t - b);
  const coluna = (x: number, v: number) => { const y = Y(v), h = Y(0) - y, r = Math.min(4, h); return h <= 0 ? '' : `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + barra - r}Q${x + barra} ${y} ${x + barra} ${y + r}V${y + h}Z`; };
  return (
    <div>
      <div ref={ref} className="relative" onPointerLeave={() => focar(null)}>
        {w > 0 && <svg width={w} height={altura} role="group" aria-label="Entradas e saídas por mês" className="block touch-pan-y">
          {eixo.map((m) => <g key={m}><line x1={e} x2={w} y1={Y(m)} y2={Y(m)} stroke="var(--linha)" /><text x={e - 8} y={Y(m)} textAnchor="end" dominantBaseline="central" fontSize="12" fill="var(--fraco)">{curto(m)}</text></g>)}
          {meses.map((m, i) => {
            const c = e + faixa * (i + 0.5);
            return (
              <g key={m.mes} tabIndex={0} role="img" aria-label={`${m.longo}: entrou ${reais(m.receita)}, saiu ${reais(m.despesa)}`} onPointerEnter={() => focar(i)} onPointerDown={() => focar(i)} onFocus={() => focar(i)} onBlur={() => focar(null)} className="outline-none">
                <rect x={c - faixa / 2} y={0} width={faixa} height={altura} rx="10" fill={foco === i ? 'var(--manso)' : 'transparent'} />
                <path d={coluna(c - barra - 1, m.receita)} fill="var(--verde-vivo)" /><path d={coluna(c + 1, m.despesa)} fill="var(--vermelho-vivo)" />
                <text x={c} y={altura - 6} textAnchor="middle" fontSize="12" fontWeight={m.mes === atual ? 700 : 400} fill={m.mes === atual ? 'var(--texto)' : 'var(--fraco)'}>{m.curto}</text>
              </g>
            );
          })}
        </svg>}
        {foco !== null && <Balao x={e + faixa * (foco + 0.5)} w={w}><span className="text-fraco">{meses[foco]!.longo}</span><dl className="mt-1 grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5"><dt>Entrou</dt><dd className="num text-right font-semibold">{reais(meses[foco]!.receita)}</dd><dt>Saiu</dt><dd className="num text-right font-semibold">{reais(meses[foco]!.despesa)}</dd><dt>Sobrou</dt><dd className="num text-right font-semibold">{reais(meses[foco]!.receita - meses[foco]!.despesa)}</dd></dl></Balao>}
      </div>
      <Legenda itens={[['Entradas', 'var(--verde-vivo)'], ['Saídas', 'var(--vermelho-vivo)']]} />
    </div>
  );
}
export const Legenda = ({ itens }: { itens: [string, string][] }) => <ul className="mt-2 flex justify-center gap-5 text-[13px] text-fraco">{itens.map(([n, c]) => <li key={n} className="flex items-center gap-1.5"><i className="size-2.5 rounded-full" style={{ background: c }} />{n}</li>)}</ul>;

/** Barra de utilização. Passou do limite, fica vermelha. `marco` desenha a linha de hoje. */
/** `partes`: o já pago dividido por pessoa, cada pedaço na cor dela (orçamento de mais de uma pessoa). */
export function Progresso({ parte, previsto, cor, rotulo, className, marco, partes }: { parte: number; previsto?: number; cor: string; rotulo: string; className?: string; marco?: number; partes?: { cor: string; parte: number }[] }) {
  const pc = (x: number) => `${Math.min(100, Math.max(0, x * 100))}%`;
  if (partes && partes.length > 1 && parte <= 1) {
    let antes = 0;
    return (
      <div role="meter" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, parte) * 100)} aria-valuetext={porcento(parte)} className={cx('relative h-2.5 w-full overflow-hidden rounded-full bg-linha', className)}>
        {previsto !== undefined && previsto > parte && <i className="absolute inset-y-0 left-0 rounded-full bg-fraco opacity-25" style={{ width: pc(previsto) }} />}
        {partes.map((p, i) => { const l = antes; antes += p.parte; return <i key={i} className="absolute inset-y-0 border-r-2 border-papel last:border-0" style={{ left: pc(l), width: pc(p.parte), background: p.cor }} />; })}
        {marco !== undefined && <i aria-hidden="true" className="absolute -inset-y-1 w-0.5 rounded-full bg-fraco/60" style={{ left: pc(marco) }} />}
      </div>
    );
  }
  return (
    <div role="meter" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, Math.max(0, parte)) * 100)} aria-valuetext={porcento(parte)} className={cx('relative h-2.5 w-full rounded-full bg-linha', className)}>
      {previsto !== undefined && previsto > parte && <i className="absolute inset-y-0 left-0 rounded-full opacity-35" style={{ width: pc(previsto), background: cor }} />}
      {parte > 0 && <i className="absolute inset-y-0 left-0 min-w-2.5 origin-left animate-[crescer_.6s_var(--ease-sai)] rounded-full" style={{ width: pc(parte), background: parte > 1 ? 'var(--vermelho-vivo)' : cor }} />}
      {marco !== undefined && <i aria-hidden="true" className="absolute -inset-y-1 w-0.5 rounded-full bg-fraco/60" style={{ left: pc(marco) }} />}
    </div>
  );
}
