import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { Dialog } from 'radix-ui';
import { createContext, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { aparelho } from '../dados/aparelho.ts';
import { avisarVersaoNova, iniciarAtualizacao, useAtualizacao } from '../dados/atualizacao.ts';
import { useLancarAvisos } from '../dados/avisos.ts';
import { useAvisosDeFora, useFilaDeRespostas } from '../dados/avisos-ia.tsx';
import { useGerarFixas } from '../dados/consultas.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { Estrela, Icone, Marca, type NomeIcone } from '../ui/Icone.tsx';
import { cx, Dica } from '../ui/pecas.tsx';
import { useVoltar } from '../ui/voltar.ts';
import { nomeDaVisao } from '../../dominio/visao.ts';
import { Avatar, useConta } from './Tela.tsx';
import { Bolinhas, EspacosNaGaveta } from './Visao.tsx';

export const MENU: ({ para: string; nome: string; icone: NomeIcone | 'estrela' } | 'linha')[] = [
  { para: '/', nome: 'Início', icone: 'dashboard' },
  { para: '/lancamentos', nome: 'Lançamentos', icone: 'receipt_long' },
  { para: '/contas', nome: 'Contas', icone: 'account_balance' },
  { para: '/cartoes', nome: 'Cartões', icone: 'credit_card' },
  { para: '/orcamentos', nome: 'Orçamentos', icone: 'percent' },
  { para: '/metas', nome: 'Metas', icone: 'target' },
  { para: '/graficos', nome: 'Gráficos', icone: 'donut_small' },
  { para: '/relatorios', nome: 'Relatórios', icone: 'query_stats' },
  { para: '/categorias', nome: 'Categorias', icone: 'sell' }, 'linha',
  { para: '/assistente', nome: 'Assistente', icone: 'estrela' },
  ...(aparelho ? [{ para: '/avisos', nome: 'Avisos do banco', icone: 'notifications' } as const] : []), 'linha',
  { para: '/ajustes', nome: 'Ajustes', icone: 'settings' },
];
const Responder = lazy(async () => ({ default: (await import('../telas/Responder.tsx')).Responder }));
const Figura = ({ nome }: { nome: NomeIcone | 'estrela' }) => (nome === 'estrela' ? <Estrela className="size-6" /> : <Icone nome={nome} className="size-6" />);

export type Tema = 'sistema' | 'claro' | 'escuro';
export const ContextoCasca = createContext({ escuro: false, tema: 'sistema' as Tema, oculto: false, mudarTema: (_: Tema) => {}, alternarTema: () => {}, alternarOculto: () => {}, alternarMenu: () => {}, abrirGaveta: () => {} });

/** Borra os valores na tela, para abrir o app perto de outras pessoas. */
const aplicarOculto = (v = localStorage.getItem('oculto') === 'sim') => document.documentElement.toggleAttribute('data-oculto', v);

const doSistema = matchMedia('(prefers-color-scheme: dark)');
export function aplicarTema(tema = localStorage.getItem('tema')) {
  if (tema) document.documentElement.dataset.tema = tema; else delete document.documentElement.dataset.tema;
  const escuro = tema ? tema === 'escuro' : doSistema.matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? '#134a80' : '#1e86e0');
  return escuro;
}

export const useOnline = () => useSyncExternalStore((f) => onlineManager.subscribe(f), () => onlineManager.isOnline());

export function Casca({ children }: { children: ReactNode }) {
  const [nomes, setNomes] = useState(() => localStorage.getItem('menu') === 'nomes'), [gaveta, setGaveta] = useState(false), [escuro, setEscuro] = useState(() => aplicarTema()), [tema, setTema] = useState(() => (localStorage.getItem('tema') ?? 'sistema') as Tema), [oculto, setOculto] = useState(() => aplicarOculto());
  const { pathname } = useLocation(), online = useOnline();
  useGerarFixas(); useLancarAvisos();
  // Versão nova no site: avisa com o botão de atualizar.
  const atualizacao = useAtualizacao(), cache = useQueryClient(), aviso = useRef({});
  useEffect(() => iniciarAtualizacao(), []);
  useEffect(() => avisarVersaoNova(atualizacao, () => cache.isMutating(), aviso.current), [atualizacao, cache]);
  // Tocar no aviso de "lançado" ou "para conferir" abre a tela certa.
  const irPara = useNavigate();
  useEffect(() => { if (!aparelho) return; const h = aparelho.addListener('abrir', ({ rota }) => { if (rota.startsWith('/')) void irPara(rota); }); return () => { void h.then((x) => x.remove()); }; }, [irPara]);
  // Respostas ao assistente dadas na notificação ou no aviso: quem manda à conversa só carrega quando chega a primeira.
  const ir = useCallback((rota: string) => { if (rota.startsWith('/')) void irPara(rota); }, [irPara]), respostas = useFilaDeRespostas();
  useAvisosDeFora(ir);
  useEffect(() => { setGaveta(false); scrollTo(0, 0); }, [pathname]);
  useEffect(() => { const f = () => setEscuro(aplicarTema()); doSistema.addEventListener('change', f); return () => doSistema.removeEventListener('change', f); }, []);
  const valor = useMemo(() => {
    const mudarTema = (t: Tema) => { if (t === 'sistema') localStorage.removeItem('tema'); else localStorage.setItem('tema', t); setTema(t); setEscuro(aplicarTema()); };
    return {
    escuro, tema, oculto, mudarTema, abrirGaveta: () => setGaveta(true),
    alternarOculto: () => { localStorage.setItem('oculto', oculto ? 'nao' : 'sim'); setOculto(aplicarOculto(!oculto)); },
    alternarTema: () => mudarTema(escuro ? 'claro' : 'escuro'),
    alternarMenu: () => setNomes((n) => { localStorage.setItem('menu', n ? 'icones' : 'nomes'); return !n; }),
    };
  }, [escuro, tema, oculto]);
  return (
    <ContextoCasca value={valor}>
      <div className="md:grid md:min-h-dvh md:grid-cols-[auto_minmax(0,1fr)] md:grid-rows-[4rem_1fr] print:block">
        <nav aria-label="Principal" className={cx('sticky top-16 row-start-2 hidden h-[calc(100dvh-4rem)] flex-col gap-1 overflow-y-auto border-r border-linha/70 bg-papel p-3 transition-[width] duration-200 md:flex print:hidden', nomes ? 'w-58' : 'w-18')}>
          {MENU.map((m, i) => m === 'linha' ? <hr key={i} className="mx-2 my-1.5 border-linha" /> : (
            <Item key={m.para} dica={!nomes && m.nome}><NavLink to={m.para} end={m.para === '/'} aria-label={m.nome} className="flex h-11 shrink-0 items-center gap-3.5 overflow-hidden rounded-full px-3 font-medium whitespace-nowrap text-fraco transition-colors not-aria-[current=page]:hover:bg-manso not-aria-[current=page]:hover:text-texto aria-[current=page]:bg-azul-leve aria-[current=page]:text-azul-forte"><Figura nome={m.icone} />{nomes && m.nome}</NavLink></Item>
          ))}
        </nav>
        {children}
      </div>
      <Gaveta aberta={gaveta} fechar={() => setGaveta(false)} />
      {respostas.length > 0 && <Suspense fallback={null}><Responder /></Suspense>}
      {!online && (
        <p role="status" className="pointer-events-none fixed bottom-4 left-4 z-30 flex max-w-[calc(100vw-7rem)] items-center gap-2 rounded-2xl bg-ambar-leve px-3.5 py-2 text-[13px] font-medium text-ambar shadow-lg">
          <Icone nome="cloud_off" className="size-4.5" />Sem internet: novos lançamentos serão enviados depois
        </p>
      )}
    </ContextoCasca>
  );
}
const Item = ({ dica, children }: { dica: string | false; children: ReactNode }) => (dica ? <Dica texto={dica} lado="right">{children}</Dica> : children);

function Gaveta({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const { pessoa, espacos, vendo, nomeDe } = useSessao(), conta = useConta(), { demonstracao } = useServidor(), ir = useNavigate();
  useVoltar(aberta, fechar);
  return (
    <Dialog.Root open={aberta} onOpenChange={(a) => !a && fechar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-surgir bg-[#0b1626]/45 md:hidden" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-40 flex w-[min(20rem,86vw)] animate-entrar-esq flex-col overflow-hidden rounded-r-[26px] bg-papel shadow-2xl outline-none md:hidden">
          <div className="bg-topo px-5 pt-[calc(1.1rem+env(safe-area-inset-top))] pb-4 text-white">
            <div className="flex items-center gap-2.5"><span className="grid size-9 place-items-center rounded-xl bg-white"><Marca className="size-7.5" /></span><Dialog.Title className="flex-1 text-lg font-semibold">Finanças</Dialog.Title><Dialog.Close aria-label="Fechar menu" className="-mr-2 grid size-11 place-items-center rounded-full active:bg-white/20"><Icone nome="close" className="size-6" /></Dialog.Close></div>
            <div className="mt-3 flex items-center gap-3"><Avatar nome={pessoa.nome} className="size-10" /><div className="min-w-0"><p className="truncate font-medium">{pessoa.nome}</p><p className="flex items-center gap-1.5 text-sm opacity-90">{espacos.length > 1 && <Bolinhas claro />}<span className="truncate">{nomeDaVisao(vendo, espacos, (e) => nomeDe(e.id))}{demonstracao && ', demonstração'}</span></p></div></div>
          </div>
          <nav aria-label="Menu" className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <EspacosNaGaveta aoMudarPadrao={() => { fechar(); void ir('/ajustes#visao'); }} />
            {MENU.map((m, i) => m === 'linha' ? <hr key={i} className="mx-3 my-1.5 border-linha" /> : (
              <NavLink key={m.para} to={m.para} end={m.para === '/'} onClick={fechar} className={({ isActive }) => cx('flex min-h-12 shrink-0 items-center gap-4 rounded-full px-4 font-medium', isActive ? 'bg-azul-leve text-azul-forte' : 'active:bg-manso [&_svg]:text-fraco')}><Figura nome={m.icone} />{m.nome}</NavLink>
            ))}
            <hr className="mx-3 my-1.5 border-linha" />
            {conta.map((i) => i && i !== 'linha' && i.nome !== 'Ajustes' && <button key={i.nome} type="button" onClick={i.acao} className={cx('flex min-h-12 shrink-0 items-center gap-4 rounded-full px-4 font-medium active:bg-manso', i.perigo && 'text-vermelho')}><Icone nome={i.icone!} className={cx('size-6', !i.perigo && 'text-fraco')} />{i.nome}</button>)}
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
