import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useMemo, useState, type ComponentType } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router';
import { hoje } from '../dominio/mes.ts';
import type { Espaco, Pessoa } from '../dominio/tipos.ts';
import { Casca } from './casca/Casca.tsx';
import { Tela } from './casca/Tela.tsx';
import { ContextoSessao, useServidor, type Abrir, type Sessao } from './dados/contexto.tsx';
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
  const espacos = useQuery({ queryKey: ['espacos', pessoa.data?.id], queryFn: () => s.espacos(), enabled: !!pessoa.data });
  // Com dados guardados no aparelho, uma falha de conexão não impede de abrir.
  if ((pessoa.error && pessoa.data === undefined) || (espacos.error && !espacos.data)) {
    return <main className="mx-auto grid min-h-dvh max-w-md place-items-center p-5"><Erro erro={pessoa.error ?? espacos.error} tentar={() => { pessoa.refetch(); if (pessoa.data) espacos.refetch(); }} /></main>;
  }
  const parada = [pessoa, espacos].some((q) => q.data === undefined && q.fetchStatus === 'paused');
  if (parada) return <main className="grid min-h-dvh place-items-center p-5"><Vazio icone="cloud_off" titulo="Sem internet">Este aparelho ainda não tem seus dados guardados. O app abre sozinho quando a conexão voltar.</Vazio></main>;
  if (pessoa.data === undefined) return <Carregando />;
  if (!pessoa.data) return <Entrar />;
  if (!espacos.data) return <Carregando />;
  if (!espacos.data.length) return <CriarEspaco />;
  return <Dentro key={pessoa.data.id} pessoa={pessoa.data} espacos={espacos.data} />;
}

function Dentro({ pessoa, espacos }: { pessoa: Pessoa; espacos: Espaco[] }) {
  const [espacoId, setEspacoId] = useState(() => localStorage.getItem('espaco')), [mes, mudarMes] = useState(() => hoje().slice(0, 7));
  const [aberta, setAberta] = useState<(Abrir & { n: number }) | null>(null);
  const espaco = espacos.find((e) => e.id === espacoId) ?? espacos[0]!;
  const sessao = useMemo<Sessao>(() => ({
    pessoa, espaco, espacos, mes, mudarMes,
    trocarEspaco: (id) => { localStorage.setItem('espaco', id); setEspacoId(id); },
    abrir: (o) => setAberta({ ...o, n: Date.now() }),
  }), [pessoa, espaco, espacos, mes]);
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
      <Casca key={espaco.id}>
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
