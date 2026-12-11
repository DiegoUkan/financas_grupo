import { useMemo, useRef, useState } from 'react';
import { datasDaCompra, novoLancamento, reais } from '../../dominio/lancamento.ts';
import { diaCurto, nomeDoMes } from '../../dominio/mes.ts';
import type { Conta } from '../../dominio/tipos.ts';
import { conciliar, lerExtratoBanco, type LinhaBanco } from '../../importacao/extrato-banco.ts';
import { useCategorias, useContexto, useDoMes, useGravar } from '../dados/consultas.ts';
import { useSessao } from '../dados/contexto.tsx';
import { criar } from '../dados/servidor.ts';
import { Icone } from '../ui/Icone.tsx';
import { Janela } from '../ui/Janela.tsx';
import { Botao, Erro, Ossos, Selo, Valor, Vazio } from '../ui/pecas.tsx';
import { useHistorico } from './FormLancamento.tsx';
import { aparencia } from './Lancamentos.tsx';

const lerMarcas = (chave: string): string[] => { try { return JSON.parse(localStorage.getItem(chave) ?? '[]') as string[]; } catch { return []; } };

/** Confere lançamento por lançamento com o extrato do banco. O arquivo marca sozinho o que bate; sem arquivo, a pessoa marca à mão. */
export function Conciliar({ conta, aoFechar }: { conta: Conta; aoFechar: () => void }) {
  const { mes } = useSessao(), doMes = useDoMes(), cats = useCategorias(), ctx = useContexto(), gravar = useGravar(), historico = useHistorico(), entrada = useRef<HTMLInputElement>(null), cartao = conta.tipo === 'cartao', chave = `conferido:${conta.id}:${mes}`;
  const [marcas, setMarcas] = useState(() => new Set(lerMarcas(chave))), [banco, setBanco] = useState<LinhaBanco[] | null>(null), [erro, setErro] = useState<unknown>(null), [ocupado, setOcupado] = useState<LinhaBanco | null>(null);
  const ls = useMemo(() => (doMes.data ?? []).filter((l) => l.conta_id === conta.id && (cartao || l.efetivado_em)).sort((a, b) => (cartao ? b.lancado_em.localeCompare(a.lancado_em) : b.caixa_em.localeCompare(a.caixa_em))), [doMes.data, conta.id, cartao]);
  // Na conta, só interessa o mês aberto. A fatura traz compras de dois meses, então vale o arquivo inteiro.
  const r = useMemo(() => banco && conciliar(cartao ? banco : banco.filter((b) => b.dia.startsWith(mes)), ls, cartao), [banco, ls, cartao, mes]);
  const feitas = ls.filter((l) => marcas.has(l.id)), falta = ls.filter((l) => !marcas.has(l.id));
  const guardar = (n: Set<string>) => { setMarcas(n); localStorage.setItem(chave, JSON.stringify([...n])); };
  const alternar = (id: string) => { const n = new Set(marcas); if (!n.delete(id)) n.add(id); guardar(n); };
  const ler = async (a: File | undefined) => {
    if (!a) return;
    setErro(null);
    try {
      const bytes = await a.arrayBuffer(), utf8 = new TextDecoder().decode(bytes), linhas = lerExtratoBanco(utf8.includes('�') ? new TextDecoder('windows-1252').decode(bytes) : utf8, cartao);
      const doPeriodo = cartao ? linhas : linhas.filter((l) => l.dia.startsWith(mes));
      if (!doPeriodo.length) throw new Error(`Este arquivo não tem movimentos de ${nomeDoMes(mes).toLowerCase()}. Troque o mês no topo da tela ou escolha outro arquivo.`);
      setBanco(linhas);
      guardar(new Set([...marcas, ...conciliar(doPeriodo, ls, cartao).batem.keys()]));
    } catch (e) { setErro(e); }
  };
  const lancar = async (b: LinhaBanco) => {
    setOcupado(b); setErro(null);
    const tipo = b.valor > 0 && !cartao ? ('receita' as const) : ('despesa' as const), igual = historico.find((l) => l.tipo === tipo && l.descricao.toLowerCase() === b.descricao.toLowerCase()), datas = { lancado_em: b.dia, vence_em: b.dia, efetivado_em: b.dia };
    const novo = novoLancamento(conta, ctx, { tipo, descricao: b.descricao, valor: b.valor, categoria_id: igual?.categoria_id ?? null, ...(cartao ? datasDaCompra(conta, { ...datas, fatura_mes: mes }, ctx.faturas) : datas) });
    try { await gravar([criar('lancamentos', novo)], `${b.descricao} lançado`); guardar(new Set([...marcas, novo.id])); } catch (e) { setErro(e); }
    setOcupado(null);
  };
  const soma = (x: typeof ls) => x.reduce((t, l) => t + l.valor, 0), certo = r && !r.soNoBanco.length && !falta.length;
  return (
    <Janela larga titulo={`${cartao ? 'Conferir com o banco' : 'Conciliação'}: ${conta.nome}`} aoFechar={aoFechar} rodape={<><p className="num mr-auto text-sm text-fraco" aria-live="polite">{feitas.length} de {ls.length} conferidos</p><Botao onClick={aoFechar}>Pronto</Botao></>}>
      <p className="text-pretty text-fraco">{cartao ? `Fatura de ${nomeDoMes(mes).toLowerCase()}.` : `Movimentos de ${nomeDoMes(mes).toLowerCase()}.`} Marque o que aparece no extrato do banco, ou traga o arquivo do banco (OFX ou CSV) e o app marca o que bate. O arquivo é lido aqui no aparelho e não é enviado.</p>
      <div><Botao variante="suave" icone="upload" onClick={() => entrada.current?.click()}>{banco ? 'Trocar o arquivo' : 'Trazer o arquivo do banco'}</Botao><input ref={entrada} type="file" accept=".ofx,.csv,.txt" aria-label="Arquivo do extrato do banco" className="sr-only" tabIndex={-1} onChange={(e) => { void ler(e.target.files?.[0]); e.target.value = ''; }} /></div>
      <Erro erro={erro ?? doMes.error} />
      {r && <p role="status" className={certo ? 'rounded-2xl bg-verde-leve px-4 py-3 text-verde' : 'rounded-2xl bg-ambar-leve px-4 py-3 text-ambar'}>{certo ? 'Tudo bate com o banco.' : <>{r.batem.size} {r.batem.size === 1 ? 'bate' : 'batem'}. {r.soNoBanco.length > 0 && `${r.soNoBanco.length} só no banco. `}{r.soNoApp.length > 0 && `${r.soNoApp.length} só no app.`}</>}</p>}
      {r && r.soNoBanco.length > 0 && <section><h3 className="mb-1 font-semibold">Só no extrato do banco</h3><ul>{r.soNoBanco.map((b, i) => <li key={i} className="flex min-h-13 items-center gap-3 border-b border-linha/70 last:border-0"><span className="min-w-0 flex-1"><span className="block truncate">{b.descricao}</span><span className="text-[13px] text-fraco">{diaCurto(b.dia)}</span></span><Valor v={b.valor} tinta="auto" /><Botao variante="suave" className="min-h-9 px-3.5 text-sm" ocupado={ocupado === b} disabled={!!ocupado} aria-label={`Lançar ${b.descricao}, ${reais(b.valor)}`} onClick={() => lancar(b)}>Lançar</Botao></li>)}</ul></section>}
      {doMes.isPending ? <Ossos linhas={5} /> : !ls.length ? <Vazio titulo="Nada para conferir">{cartao ? 'Esta fatura ainda não tem compras.' : 'Nenhum movimento efetivado neste mês.'}</Vazio> : ([['Falta conferir', falta], ['Conferidos', feitas]] as const).map(([nome, x]) => x.length > 0 && (
        <section key={nome}><h3 className="mb-1 flex justify-between font-semibold">{nome}<Valor v={soma(x)} className="font-normal text-fraco" /></h3>
          <ul>{x.map((l) => { const v = aparencia(l, cats); return (
            <li key={l.id} className="border-b border-linha/70 last:border-0"><label className="flex min-h-13 cursor-pointer items-center gap-3"><input type="checkbox" checked={marcas.has(l.id)} onChange={() => alternar(l.id)} className="size-5 shrink-0 accent-azul-botao" /><Selo nome={v.nome} cor={v.cor} icone={v.icone} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate">{l.descricao}{l.parcela && l.parcelas ? ` ${l.parcela}/${l.parcelas}` : ''}</span><span className="text-[13px] text-fraco">{diaCurto(cartao ? l.lancado_em : l.caixa_em)}</span></span><Valor v={l.valor} tinta="auto" />{marcas.has(l.id) && <Icone nome="check" className="text-verde" />}</label></li>
          ); })}</ul>
        </section>
      ))}
    </Janela>
  );
}
