import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Link, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { hoje } from '../dominio/mes.ts';
import type { Mapa, Pessoa } from '../dominio/tipos.ts';
import { nomeDoEspaco, padraoDe } from '../dominio/visao.ts';
import { Casca } from './casca/Casca.tsx';
import { Tela } from './casca/Tela.tsx';
import { ContextoSessao, useServidor, useSessao, type Abrir, type Sessao } from './dados/contexto.tsx';
import { Busca } from './telas/Busca.tsx';
import { CriarEspaco, Entrar } from './telas/Entrar.tsx';
import { FormLancamento } from './telas/FormLancamento.tsx';
import { Inicio } from './telas/Inicio.tsx';
import { Lancamentos } from './telas/Lancamentos.tsx';
import { PagarFatura } from './telas/PagarFatura.tsx';
import { Marca } from './ui/Icone.tsx';
import { Erro, Ossos, Vazio } from './ui/pecas.tsx';

const sob = <K extends string>(f: () => Promise<Record<K, ComponentType>>, nome: K) => lazy(async () => ({ default: (await f())[nome] }));
const Contas = sob(() => import('./telas/Contas.tsx'), 'Contas'), Cartoes = sob(() => import('./telas/Cartoes.tsx'), 'Cartoes'), Categorias = sob(() => import('./telas/Categorias.tsx'), 'Categorias');
const Orcamentos = sob(() => import('./telas/Orcamentos.tsx'), 'Orcamentos'), Metas = sob(() => import('./telas/Metas.tsx'), 'Metas'), Graficos = sob(() => import('./telas/Graficos.tsx'), 'Graficos');
const Relatorios = sob(() => import('./telas/Relatorios.tsx'), 'Relatorios'), Assistente = sob(() => import('./telas/Assistente.tsx'), 'Assistente'), Importar = sob(() => import('./telas/Importar.tsx'), 'Importar'), Ajustes = sob(() => import('./telas/Ajustes.tsx'), 'Ajustes'), Convite = sob(() => import('./telas/Convite.tsx'), 'Convite'), Avisos = sob(() => import('./telas/Avisos.tsx'), 'Avisos');

const JanelaCartao = lazy(async () => ({ default: (await import('./telas/JanelaCartao.tsx')).JanelaCartao })), JanelaConta = lazy(async () => ({ default: (await import('./telas/JanelaConta.tsx')).JanelaConta }));

const Carregando = () => <main className="grid min-h-dvh place-items-center" role="status" aria-label="Carregando"><Marca className="size-14 animate-pulse" /></main>;

export function App() {
  return useLocation().pathname === '/convite' ? <Suspense fallback={<Carregando />}><Convite /></Suspense> : <Porta />;
}

function Porta() {
  const s = useServidor();
  const pessoa = useQuery({ queryKey: ['pessoa'], queryFn: () => s.pessoa(), staleTime: 5 * 60_000 });
  // 'mapa' na chave: o que ficou guardado no aparelho pela versão anterior (uma lista de espaços) não é lido como mapa.
  const espacos = useQuery({ queryKey: ['espacos', 'mapa', pessoa.data?.id], queryFn: () => s.mapa(pessoa.data!.id), enabled: !!pessoa.data });
  // Com dados guardados no aparelho, uma falha de conexão não impede de abrir.
  if ((pessoa.error && pessoa.data === undefined) || (espacos.error && !espacos.data)) {
    return <main className="mx-auto grid min-h-dvh max-w-md place-items-center p-5"><Erro erro={pessoa.error ?? espacos.error} tentar={() => { pessoa.refetch(); if (pessoa.data) espacos.refetch(); }} /></main>;
  }
  const parada = [pessoa, espacos].some((q) => q.data === undefined && q.fetchStatus === 'paused');
  if (parada) return <main className="grid min-h-dvh place-items-center p-5"><Vazio icone="cloud_off" titulo="Sem internet">Este aparelho ainda não tem seus dados guardados. O app abre sozinho quando a conexão voltar.</Vazio></main>;
  if (pessoa.data === undefined) return <Carregando />;
  if (!pessoa.data) return <Entrar />;
  if (!espacos.data) return <Carregando />;
  if (!espacos.data.espacos.length) return <CriarEspaco familia={espacos.data.familia} />;
  return <Dentro key={pessoa.data.id} pessoa={pessoa.data} mapa={espacos.data} />;
}

/**
 * Abre um lançamento pelo endereço (?abrir=id, e &ditar=1 para já ouvir), de qualquer tela. É para onde levam o aviso
 * de "lançado" do celular e a notificação do assistente numa conversa sobre um lançamento.
 */
function AbrirPeloEndereco() {
  const [p, setP] = useSearchParams(), id = p.get('abrir'), ditar = p.get('ditar') === '1', s = useServidor(), { espacos, abrir } = useSessao();
  useEffect(() => {
    if (!id) return;
    setP((x) => { const resto = new URLSearchParams(x); resto.delete('abrir'); resto.delete('ditar'); return resto; }, { replace: true });
    s.porIds(espacos.map((e) => e.id), [id]).then(
      ([l]) => { if (l) abrir({ janela: 'lancamento', lancamento: l, ditar }); else toast.error('Este lançamento não existe mais.'); },
      () => toast.error('Não deu para abrir o lançamento. Confira a internet.'),
    );
  }, [id]); // uma vez por endereço: o resto muda a cada tela e abriria de novo
  return null;
}

/** Os marcados valem até fechar o app; ao abrir de novo, volta o padrão escolhido nos Ajustes. */
const MARCADOS = 'visao';
const lerMarcados = (): string[] => { try { return JSON.parse(sessionStorage.getItem(MARCADOS) ?? '[]') as string[]; } catch { return []; } };

function Dentro({ pessoa, mapa }: { pessoa: Pessoa; mapa: Mapa }) {
  const [marcados, setMarcados] = useState(lerMarcados), [mes, mudarMes] = useState(() => hoje().slice(0, 7));
  const [aberta, setAberta] = useState<(Abrir & { n: number }) | null>(null);
  const marcar = useCallback((ids: string[]) => { sessionStorage.setItem(MARCADOS, JSON.stringify(ids)); setMarcados(ids); }, []);
  const sessao = useMemo<Sessao>(() => {
    const { espacos, gente } = mapa, eu = pessoa.id, padrao = padraoDe(pessoa, espacos);
    const escolhidos = espacos.filter((e) => marcados.includes(e.id)), vendo = escolhidos.length ? escolhidos : espacos.filter((e) => padrao.includes(e.id));
    // Antes de existir a família, o que é dela (categorias, IA) fica no primeiro espaço da pessoa, como sempre foi.
    const familia = mapa.familia ?? (espacos.find((e) => e.dono === eu) ?? espacos[0]!).id, porId = new Map(espacos.map((e) => [e.id, e]));
    const podeMexer = (id: string) => (id === familia && !porId.has(id) ? true : (porId.get(id)?.nivel ?? 'ver') !== 'ver');
    const ondeCriar = vendo.find((e) => e.dono === eu && e.nivel !== 'ver') ?? vendo.find((e) => e.nivel !== 'ver') ?? espacos.find((e) => e.dono === eu) ?? espacos.find((e) => e.nivel !== 'ver') ?? null;
    return {
      pessoa, espacos, vendo, marcar, padrao, familia, gente, mes, mudarMes, podeMexer, ondeCriar,
      corDe: (id) => gente.find((g) => g.id === id)?.cor ?? '#90a4ae',
      donoDe: (id) => porId.get(id)?.dono ?? eu,
      nomeDe: (id) => { const e = porId.get(id); return e ? nomeDoEspaco(e, eu, gente) : 'Família'; },
      variasPessoas: new Set(vendo.map((e) => e.dono)).size > 1,
      abrir: (o) => setAberta({ ...o, n: Date.now() }),
    };
  }, [pessoa, mapa, marcados, mes, marcar]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); sessao.abrir({ janela: 'busca' }); return; }
      const digitando = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable], [role=dialog], [role=menu]');
      if (!digitando && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); sessao.abrir({ janela: 'lancamento' }); }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [sessao]);
  const fechar = () => setAberta(null);
  return (
    <ContextoSessao value={sessao}>
      <AbrirPeloEndereco />
      <Casca>
        <Suspense fallback={<Tela titulo="" semMes semNovo><Ossos linhas={6} /></Tela>}>
          <Routes>
            <Route path="/" element={<Inicio />} />
            <Route path="/lancamentos" element={<Lancamentos />} />
            <Route path="/contas" element={<Contas />} />
            <Route path="/cartoes" element={<Cartoes />} />
            <Route path="/orcamentos" element={<Orcamentos />} />
            <Route path="/metas" element={<Metas />} />
            <Route path="/graficos" element={<Graficos />} />
            <Route path="/relatorios" element={<Relatorios />} />
            <Route path="/categorias" element={<Categorias />} />
            <Route path="/assistente" element={<Assistente />} />
            <Route path="/avisos" element={<Avisos />} />
            <Route path="/importar" element={<Importar />} />
            <Route path="/ajustes" element={<Ajustes />} />
            <Route path="*" element={<Tela titulo="Página não encontrada" semMes semNovo><Vazio icone="error" titulo="Esta página não existe" acao={<Link to="/" className="font-semibold text-azul-forte underline">Ir para o início</Link>} /></Tela>} />
          </Routes>
        </Suspense>
      </Casca>
      {aberta?.janela === 'lancamento' && <FormLancamento key={aberta.n} {...aberta} aoFechar={fechar} />}
      {aberta?.janela === 'fatura' && <PagarFatura key={aberta.n} {...aberta} aoFechar={fechar} />}
      <Suspense fallback={null}>
        {aberta?.janela === 'cartao' && <JanelaCartao key={aberta.n} {...aberta} aoFechar={fechar} />}
        {aberta?.janela === 'conta' && <JanelaConta key={aberta.n} {...aberta} aoFechar={fechar} />}
      </Suspense>
      {aberta?.janela === 'busca' && <Busca key={aberta.n} aoFechar={fechar} />}
    </ContextoSessao>
  );
}
