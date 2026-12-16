// Moldura de cada tela. No celular, topo azul com o mês; no computador, barra branca com tudo à mão.
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { del, delMany, keys } from 'idb-keyval';
import { use, useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { hoje, nomeDoMes, somarMeses } from '../../dominio/mes.ts';
import { aparelho } from '../dados/aparelho.ts';
import { TOKEN_DO_CELULAR } from '../dados/avisos.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { GUARDADO } from '../dados/servidor.ts';
import { Icone, Marca } from '../ui/Icone.tsx';
import { Botao, BotaoIcone, cx, Dica, Menu, MenuMais, type ItemMenu } from '../ui/pecas.tsx';
import { ContextoCasca } from './Casca.tsx';
import { SeletorDeEspacos } from './Visao.tsx';

function Mes({ celular }: { celular?: boolean }) {
  const { mes, mudarMes } = useSessao(), agora = hoje().slice(0, 7), outroAno = mes.slice(0, 4) !== agora.slice(0, 4);
  const seta = cx('grid size-11 place-items-center rounded-full transition-colors md:size-9', celular ? 'hover:bg-white/15 active:bg-white/25' : 'hover:bg-papel active:bg-linha');
  return (
    <div className={cx('flex items-center', celular ? 'justify-center' : 'rounded-full bg-manso px-1')}>
      <button type="button" className={seta} aria-label="Mês anterior" onClick={() => mudarMes(somarMeses(mes, -1))}><Icone nome="chevron_left" className="size-6" /></button>
      <Menu lado="start" itens={[
        mes !== agora && { nome: 'Voltar para o mês atual', icone: 'undo', acao: () => mudarMes(agora) }, mes !== agora && 'linha',
        ...Array.from({ length: 12 }, (_, i) => somarMeses(mes, i - 5)).map((m) => ({ nome: nomeDoMes(m), acao: () => mudarMes(m), marcado: m === mes })),
      ]}>
        <button type="button" className={cx('min-h-11 rounded-xl text-center font-medium md:min-h-9', celular ? 'min-w-32 text-[17px]' : 'min-w-30')}>
          <span aria-live="polite">{nomeDoMes(mes, outroAno).replace(' de ', ' ')}</span>
        </button>
      </Menu>
      <button type="button" className={seta} aria-label="Próximo mês" onClick={() => mudarMes(somarMeses(mes, 1))}><Icone nome="chevron_right" className="size-6" /></button>
    </div>
  );
}

export const Avatar = ({ nome, className = 'size-9' }: { nome: string; className?: string }) => (
  <span aria-hidden="true" className={cx('grid shrink-0 place-items-center rounded-full bg-azul-leve font-semibold text-azul-forte', className)}>{nome.trim().charAt(0).toUpperCase()}</span>
);

/** Sai da conta e apaga deste aparelho tudo o que estava guardado. */
export function useSair() {
  const s = useServidor(), cache = useQueryClient(), { familia } = useSessao();
  return async () => {
    const espera = cache.getMutationCache().getAll().filter((m) => m.state.isPaused).length;
    if (espera || !onlineManager.isOnline()) { toast.error(espera ? 'Há lançamentos esperando a internet para serem enviados. Conecte antes de sair.' : 'Para sair, conecte à internet.'); return; }
    // O token que este celular usava para lançar sozinho deixa de valer junto com a conta.
    try {
      const e = await aparelho?.estado();
      const t = e?.ligado && e.final ? (await s.tokens.listar(familia)).find((x) => x.nome === TOKEN_DO_CELULAR && x.final === e.final) : null;
      if (t) await s.tokens.cancelar(familia, t.id);
    } catch { /* sem o token o resto continua: ele é apagado do celular logo abaixo */ }
    try { await s.sair(); } catch (e) { toast.error((e as Error).message); return; }
    cache.clear(); localStorage.removeItem('pessoa'); localStorage.removeItem('espaco');
    for (const k of ['avisos-contas', 'avisos-sozinho', 'ultima-conta']) localStorage.removeItem(k);
    // As conversas com o assistente ficam fora do cache, uma chave por pessoa.
    const conversas = (await keys().catch(() => [])).filter((k) => typeof k === 'string' && k.startsWith('conversa'));
    await Promise.all([del(GUARDADO), delMany(conversas), aparelho?.limpar()]).catch(() => {});
    location.assign('/');
  };
}

export function useConta(): ItemMenu[] {
  const sair = useSair(), ir = useNavigate(), { escuro, alternarTema, oculto, alternarOculto } = use(ContextoCasca);
  return [
    { nome: oculto ? 'Mostrar valores' : 'Ocultar valores', icone: oculto ? 'visibility' : 'visibility_off', acao: alternarOculto },
    { nome: escuro ? 'Usar tema claro' : 'Usar tema escuro', icone: escuro ? 'light_mode' : 'dark_mode', acao: alternarTema },
    { nome: 'Ajustes', icone: 'settings', acao: () => ir('/ajustes') }, 'linha',
    { nome: 'Sair', icone: 'logout', perigo: true, acao: () => { void sair(); } },
  ];
}

type Props = { titulo: string; semMes?: boolean; acoes?: ItemMenu[]; topo?: ReactNode; children: ReactNode; larga?: boolean; novo?: () => void; rotuloNovo?: string; semNovo?: boolean };
export function Tela({ titulo, semMes, acoes = [], topo, children, larga = true, novo, rotuloNovo = 'Novo lançamento', semNovo }: Props) {
  const { pessoa, abrir } = useSessao(), { alternarMenu, abrirGaveta } = use(ContextoCasca), conta = useConta(), inicio = titulo === 'Início', { demonstracao } = useServidor();
  const criar = novo ?? (() => abrir({ janela: 'lancamento' }));
  useEffect(() => { document.title = inicio ? 'Finanças' : `${titulo} | Finanças`; }, [titulo, inicio]);
  return (
    <>
      <header className="sticky top-0 z-20 bg-topo text-white md:hidden print:hidden">
        <div className="grid grid-cols-[3rem_1fr_3rem] items-center px-1.5 pt-[calc(.35rem+env(safe-area-inset-top))] pb-1.5">
          <button type="button" aria-label="Abrir menu" onClick={abrirGaveta} className="grid size-11 place-items-center rounded-full active:bg-white/20"><Icone nome="menu" className="size-6" /></button>
          <div className="min-w-0 text-center">
            <h1 className={cx(inicio && 'sr-only', semMes ? 'truncate text-[18px] font-medium' : '-mb-1.5 text-[12.5px] leading-tight opacity-90')}>{titulo}</h1>
            {!semMes && <Mes celular />}
          </div>
          {acoes.some(Boolean) && <Menu itens={acoes}><button type="button" aria-label="Opções da tela" className="grid size-11 place-items-center rounded-full active:bg-white/20"><Icone nome="more_horiz" className="size-7" /></button></Menu>}
        </div>
      </header>
      {topo ? <div className="rounded-b-[26px] bg-topo px-3 pb-3.5 md:hidden print:hidden">{topo}</div> : <div className="h-3 rounded-b-[26px] bg-topo md:hidden print:hidden" />}

      <header className="sticky top-0 z-20 col-span-2 row-start-1 hidden h-16 items-center gap-2 border-b border-linha/70 bg-papel px-4 md:flex print:hidden">
        <BotaoIcone nome="menu" rotulo="Mostrar nomes do menu" onClick={alternarMenu} tamanho="size-6" className="md:size-10" />
        <Marca className="size-8" /><span className={cx('text-[19px] font-semibold tracking-tight', !inicio && 'max-lg:hidden')}>Finanças</span>{demonstracao && <Dica texto="Os dados são inventados e ficam só neste navegador"><span className="rounded-full bg-ambar-leve px-2.5 py-0.5 text-[13px] font-medium text-ambar max-lg:hidden">Demonstração</span></Dica>}
        {!inicio && <h1 className="ml-2 truncate border-l border-linha pl-4 text-[17px] text-fraco max-lg:ml-1 max-lg:border-0 max-lg:pl-1 max-lg:font-semibold max-lg:text-texto">{titulo}</h1>}
        {inicio && <h1 className="sr-only">Início</h1>}
        <div className="flex-1" />
        <Dica texto="Buscar (Ctrl K)"><button type="button" aria-label="Buscar" onClick={() => abrir({ janela: 'busca' })} className="toque grid size-10 place-items-center rounded-full text-fraco"><Icone nome="search" className="size-5.5" /></button></Dica>
        {!semMes && <Mes />}
        {!semNovo && <Dica texto={novo ? rotuloNovo : `${rotuloNovo} (N)`}><button type="button" aria-label={rotuloNovo} onClick={criar} className="grid size-10 shrink-0 place-items-center rounded-full bg-azul-botao text-white transition-[filter] hover:brightness-110"><Icone nome="add" className="size-6" /></button></Dica>}
        {acoes.some(Boolean) && <MenuMais itens={acoes} rotulo="Opções da tela" className="bg-manso md:size-10" />}
        <SeletorDeEspacos />
        <Menu itens={conta}><button type="button" aria-label={`Conta de ${pessoa.nome}`} className="rounded-full"><Avatar nome={pessoa.nome} className="size-10" /></button></Menu>
      </header>

      <main className="mx-auto w-full min-w-0 animate-surgir px-3 pt-3 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:row-start-2 md:p-5 print:p-0">
        <p className="hidden pb-3 text-center text-2xl font-semibold print:block">{titulo}</p>
        <div className={cx('mx-auto flex flex-col gap-3 md:gap-4', larga ? 'max-w-[96rem]' : 'max-w-3xl')}>{children}</div>
      </main>
      {!semNovo && <button type="button" aria-label={rotuloNovo} onClick={criar} className="fixed right-4 bottom-[calc(1.15rem+env(safe-area-inset-bottom))] z-30 print:hidden grid size-15 place-items-center rounded-full bg-azul-botao text-white shadow-[0_6px_18px_rgb(20_90_170/.4)] transition-transform active:scale-95 md:hidden"><Icone nome="add" className="size-7.5" /></button>}
    </>
  );
}

/** Totais da tela no computador, sempre à vista embaixo. No celular eles ficam no topo azul. */
export const Pilula = ({ children }: { children: ReactNode }) => <div className="sticky bottom-4 z-10 mx-auto rounded-full border border-linha bg-papel shadow-lg max-md:hidden [&_dl]:rounded-full [&_dl]:py-2.5">{children}</div>;

/** Botão de criar que aparece dentro de uma tela vazia. */
export const Primeiro = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <Botao icone="add" onClick={onClick}>{children}</Botao>;
