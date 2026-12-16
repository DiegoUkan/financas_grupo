import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { use, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import { ContextoCasca, type Tema } from '../casca/Casca.tsx';
import { Avatar, Tela, useSair } from '../casca/Tela.tsx';
import { atualizar, atualizador, procurar, SITE, useAtualizacao } from '../dados/atualizacao.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { compartilhar, podeCompartilhar } from '../dados/sistema.ts';
import { useConfigIa } from '../dados/conversa.ts';
import { aparelho, nativo } from '../dados/aparelho.ts';
import { avisosLigados, desligarAvisos, licencaDoNavegador, pedirLicenca, temNotificacao } from '../dados/avisos-ia.tsx';
import { CORES_PESSOA, type ConfigIa, type Membro, type NivelToken, type TokenIa } from '../dados/servidor.ts';
import type { Espaco, Nivel } from '../../dominio/tipos.ts';
import { quando } from '../../dominio/versao.ts';
import { oQueImpede } from '../../dominio/visao.ts';
import { nomeDaCor } from '../ui/nomes.ts';
import { Chave, Escolha, Texto } from '../ui/Campos.tsx';
import { Icone, type NomeIcone } from '../ui/Icone.tsx';
import { Confirmar, Janela } from '../ui/Janela.tsx';
import { Botao, Cartao, cx, Erro, Etiqueta, Fichas, MenuMais, Ossos } from '../ui/pecas.tsx';

const copiar = async (t: string, aviso: string) => { try { await navigator.clipboard.writeText(t); toast.success(aviso); } catch { toast.error('Não deu para copiar. Selecione o texto e copie.'); } };

/** Duas opções que precisam de explicação, lado a lado quando cabe. */
function Opcoes<T extends string>({ rotulo, valor, mudar, itens }: { rotulo: string; valor: T; mudar: (v: T) => void; itens: { id: T; nome: string; texto: string; icone: NomeIcone }[] }) {
  return (
    <fieldset><legend className="mb-1.5 text-[13.5px] font-medium text-fraco">{rotulo}</legend>
      <div className="grid gap-2 sm:grid-cols-2">{itens.map((i) => (
        <label key={i.id} className={cx('flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-azul', valor === i.id ? 'border-azul bg-azul-leve' : 'border-linha hover:bg-manso')}>
          <input type="radio" name={rotulo} checked={valor === i.id} onChange={() => mudar(i.id)} className="sr-only" /><Icone nome={i.icone} className={cx('mt-0.5 size-5.5 shrink-0', valor === i.id ? 'text-azul-forte' : 'text-fraco')} />
          <span className="min-w-0 flex-1"><span className="block font-medium">{i.nome}</span><span className="block text-[13.5px] text-pretty text-fraco">{i.texto}</span></span>
        </label>
      ))}</div>
    </fieldset>
  );
}

/** Só no app do Android: a versão aberta, se o site tem outra e o botão de atualizar. */
function VersaoDoApp() {
  const e = useAtualizacao(), cache = useQueryClient(), gravando = () => cache.isMutating();
  useEffect(() => { void procurar(); }, []);
  if (!atualizador) return null;
  const ocupado = e.procurando || e.baixando !== null, nova = e.remota && quando(e.remota.data);
  let situacao: ReactNode = null, botao: ReactNode = null;
  if (!SITE) situacao = <p className="text-pretty text-fraco">Este app não sabe o endereço do site. Instale o app novo uma vez para ele passar a se atualizar sozinho.</p>;
  else if (e.baixando !== null) situacao = <div role="status" className="flex flex-col gap-2"><p>Baixando a versão nova: {Math.round(e.baixando * 100)}%</p><div className="h-1.5 overflow-hidden rounded-full bg-linha"><div className="h-full rounded-full bg-azul transition-[width]" style={{ width: `${Math.round(e.baixando * 100)}%` }} /></div></div>;
  else if (e.permitir) { situacao = <p className="text-pretty">Na tela que abriu, ligue a opção de permitir instalar apps do Finanças. Depois volte aqui e toque em instalar.</p>; botao = <Botao icone="download" onClick={() => void atualizar(gravando)}>Instalar</Botao>; }
  else if (e.novidade === 'tela') { situacao = <p className="text-pretty">Há uma versão nova, de {nova}.</p>; botao = <Botao icone="download" onClick={() => void atualizar(gravando)}>Atualizar</Botao>; }
  else if (e.novidade === 'app' && e.remota?.apk) { situacao = <p className="text-pretty">Há uma versão nova, de {nova}. Ela muda a parte do Android: o app novo é baixado e o Android pede para instalar.</p>; botao = <Botao icone="download" onClick={() => void atualizar(gravando)}>Baixar e instalar</Botao>; }
  else if (e.novidade === 'app') situacao = <p className="text-pretty text-fraco">Há uma versão nova, de {nova}, que muda a parte do Android. O site ainda não tem o app novo para baixar.</p>;
  else if (e.novidade === 'nada') situacao = <p className="text-fraco">Esta é a versão mais nova.</p>;
  return (
    <Cartao titulo="Versão do app" acoes={SITE && !ocupado && !botao && <Botao variante="texto" icone="sync" className="px-3 text-sm" onClick={() => void procurar(true)}>Procurar</Botao>}>
      <div className="flex flex-col gap-3">
        <div><p className="font-medium">{e.local ? `Versão de ${quando(e.local.data)}` : e.procurando ? 'Conferindo a versão' : 'Versão do app'}</p>{e.app && <p className="text-[13.5px] text-fraco">App do Android {e.app.nome}</p>}</div>
        {e.procurando && !e.local ? <Ossos linhas={1} /> : situacao}
        {e.voltou && <p className="text-pretty text-fraco">A última versão baixada não abriu, e o app voltou para a anterior.</p>}
        {e.erro && <p role="alert" className="text-pretty text-vermelho">{e.erro}</p>}
        {botao && <div>{botao}</div>}
      </div>
    </Cartao>
  );
}

function Aparencia() {
  const { tema, mudarTema, oculto, alternarOculto } = use(ContextoCasca);
  return (
    <Cartao titulo="Aparência">
      <div className="flex flex-col gap-5">
        <Fichas<Tema> rotulo="Tema" valor={tema} mudar={mudarTema} itens={[{ id: 'sistema', nome: 'Automático' }, { id: 'claro', nome: 'Claro', icone: 'light_mode' }, { id: 'escuro', nome: 'Escuro', icone: 'dark_mode' }]} />
        <Chave rotulo="Ocultar valores" dica="Borra o dinheiro na tela, para abrir o app perto de outras pessoas." ligado={oculto} mudar={alternarOculto} />
      </div>
    </Cartao>
  );
}

function Convidar({ aoFechar }: { aoFechar: () => void }) {
  const s = useServidor(), { familia } = useSessao(), [email, setEmail] = useState(''), [onde, setOnde] = useState<'junto' | 'separado'>('junto'), [tentou, setTentou] = useState(false), valido = /^\S+@\S+\.\S+$/.test(email.trim());
  const criar = useMutation({ mutationFn: () => s.convites.criar(familia, email.trim(), onde === 'separado') }), link = criar.data && `${SITE}/convite#${encodeURIComponent(criar.data.codigo)}`;
  const copiarLink = () => copiar(link!, 'Link copiado');
  if (!SITE) return <Janela titulo="Convidar pessoa" aoFechar={aoFechar} rodape={<Botao onClick={aoFechar}>Entendi</Botao>}><p className="text-pretty">Para convidar, abra o Finanças pelo navegador. O link do convite precisa do endereço do site.</p></Janela>;
  if (link) return (
    <Janela titulo="Convite pronto" aoFechar={aoFechar} rodape={<><Botao variante="texto" onClick={aoFechar}>Fechar</Botao>{podeCompartilhar ? <Botao icone="send" onClick={() => { void compartilhar('Convite para o Finanças', 'Abra este link para criar seu acesso:', link); }}>Enviar link</Botao> : <Botao icone="content_copy" onClick={copiarLink}>Copiar link</Botao>}</>}>
      <p className="text-pretty">Mande este link para <b className="font-semibold break-all">{email.trim()}</b>. Ele vale até {new Date(criar.data.expira_em).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })} e só funciona uma vez.</p>
      <button type="button" onClick={copiarLink} className="flex w-full items-center gap-3 rounded-2xl bg-manso px-4 py-3 text-left hover:bg-linha"><span className="min-w-0 flex-1 text-sm break-all">{link}</span><Icone nome="content_copy" className="text-azul-forte" /><span className="sr-only">Copiar link</span></button>
      <p className="text-sm text-pretty text-fraco">Quem tiver o link pode criar o acesso com esse e-mail. Mande só para a pessoa.</p>
    </Janela>
  );
  return (
    <Janela titulo="Convidar pessoa" aoFechar={aoFechar} aoEnviar={() => { setTentou(true); if (valido) criar.mutate(); }} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={criar.isPending}>Criar convite</Botao></>}>
      <Texto data-foco rotulo="E-mail da pessoa" type="email" autoCapitalize="none" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} erro={tentou && !valido ? 'Informe um e-mail válido.' : null} />
      <Opcoes rotulo="Como ela entra" valor={onde} mudar={setOnde} itens={[{ id: 'junto', nome: 'Na família', texto: 'Cria o próprio espaço e usa as mesmas categorias. Depois cada um escolhe o que dividir.', icone: 'group' }, { id: 'separado', nome: 'Separada', texto: 'Começa do zero, num lugar só dela. Ninguém vê nada do outro.', icone: 'lock' }]} />
      <Erro erro={criar.error} />
    </Janela>
  );
}

/** A família: quem faz parte, a cor de cada um e o convite. */
function Familia() {
  const s = useServidor(), cache = useQueryClient(), { pessoa, gente, familia, espacos, podeMexer, corDe } = useSessao(), [convidar, setConvidar] = useState(false), temFamilia = espacos.some((e) => e.familia);
  const lista = gente.length ? gente : [{ id: pessoa.id, nome: pessoa.nome, cor: corDe(pessoa.id) }];
  const cor = useMutation({ mutationFn: (c: string) => s.salvarCor(familia, pessoa, c), onSuccess: () => cache.invalidateQueries({ queryKey: ['espacos'] }), onError: (e) => toast.error(e.message) });
  return (
    <Cartao titulo="Família" sub="Cada pessoa tem uma cor. Ela marca o que é de quem quando os espaços aparecem somados." acoes={podeMexer(familia) && <Botao variante="texto" icone="add" className="px-3 text-sm" onClick={() => setConvidar(true)}>Convidar</Botao>}>
      <ul>{lista.map((g) => (
        <li key={g.id} className="flex flex-col gap-2 border-b border-linha/70 py-2.5 last:border-0">
          <div className="flex items-center gap-3"><span className="relative"><Avatar nome={g.nome} className="size-10" /><i className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full ring-2 ring-papel" style={{ background: g.cor }} /></span><span className="min-w-0 flex-1 truncate font-medium">{g.nome}{g.id === pessoa.id && ' (você)'}</span></div>
          {g.id === pessoa.id && temFamilia && <div role="radiogroup" aria-label="Sua cor" className="flex flex-wrap gap-2 pl-13">{CORES_PESSOA.map((c) => <button key={c} type="button" role="radio" aria-checked={c === g.cor} aria-label={nomeDaCor(c)} title={nomeDaCor(c)} disabled={cor.isPending} onClick={() => cor.mutate(c)} style={{ background: c }} className="size-8 rounded-full ring-offset-2 ring-offset-papel aria-checked:ring-2 aria-checked:ring-azul" />)}</div>}
        </li>
      ))}</ul>
      {convidar && <Convidar aoFechar={() => setConvidar(false)} />}
    </Cartao>
  );
}

/** Os espaços que abrem marcados. O seletor do topo muda só por agora; aqui fica guardado, em todos os aparelhos. */
function VisaoPadrao() {
  const s = useServidor(), cache = useQueryClient(), { espacos, padrao, marcar, nomeDe, corDe } = useSessao(), [sel, setSel] = useState(padrao), { hash } = useLocation();
  const mudou = sel.length !== padrao.length || sel.some((x) => !padrao.includes(x));
  const salvar = useMutation({ mutationFn: () => s.salvarVisao(sel), onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['pessoa'] }); marcar(sel); toast.success('Visão padrão salva'); }, onError: (e) => toast.error(e.message) });
  useEffect(() => { if (hash === '#visao') document.getElementById('visao')?.scrollIntoView({ block: 'start' }); }, [hash]);
  if (espacos.length < 2) return null;
  return (
    <div id="visao" className="scroll-mt-20">
      <Cartao titulo="Visão padrão" sub="Os espaços que já abrem somados quando você entra. Para ver outros só por agora, use o seletor no topo ou no menu.">
        <div className="flex flex-wrap gap-1.5">{espacos.map((e) => { const marcado = sel.includes(e.id); return (
          <button key={e.id} type="button" aria-pressed={marcado} disabled={marcado && sel.length === 1} onClick={() => setSel(marcado ? sel.filter((x) => x !== e.id) : [...sel, e.id])} className="flex min-h-11 items-center gap-2 rounded-full border border-linha px-3.5 text-sm font-medium text-fraco aria-pressed:border-azul aria-pressed:bg-azul-leve aria-pressed:text-azul-forte">
            <span className={cx('grid size-4.5 place-items-center rounded-full', !marcado && 'border-2')} style={marcado ? { background: corDe(e.dono) } : { borderColor: corDe(e.dono) }}>{marcado && <Icone nome="check" className="size-3.5 text-white" />}</span>{nomeDe(e.id)}
          </button>
        ); })}</div>
        <div className="flex justify-end pt-3"><Botao disabled={!mudou} ocupado={salvar.isPending} onClick={() => salvar.mutate()}>Salvar padrão</Botao></div>
      </Cartao>
    </div>
  );
}

const NIVEL: Record<Exclude<Nivel, 'dono'>, string> = { ver: 'Só ver', mexer: 'Pode mexer' };

/** Com quem o espaço é dividido. Só o dono muda; dividir mostra tudo do espaço para a pessoa. */
function Divisao({ e }: { e: Espaco }) {
  const s = useServidor(), cache = useQueryClient(), { pessoa, gente, espacos } = useSessao(), [janela, setJanela] = useState<'dividir' | 'renomear' | 'excluir' | Membro | null>(null), [nome, setNome] = useState(e.nome), [quem, setQuem] = useState<string | null>(null), [nivel, setNivel] = useState<'ver' | 'mexer'>('ver');
  const membros = useQuery({ queryKey: ['membros', e.id], queryFn: () => s.convites.membros(e.id), staleTime: 5 * 60_000 }), outros = (membros.data ?? []).filter((m) => m.id !== pessoa.id), livres = gente.filter((g) => g.id !== pessoa.id && !outros.some((m) => m.id === g.id));
  const depois = async (aviso: string) => { await Promise.all([cache.invalidateQueries({ queryKey: ['membros', e.id] }), cache.invalidateQueries({ queryKey: ['espacos'] })]); setJanela(null); toast.success(aviso); };
  const dividir = useMutation({ mutationFn: () => s.divisao.dividir(e.id, quem!, nivel), onSuccess: () => depois('Espaço dividido') });
  const mudar = useMutation({ mutationFn: ({ m, n }: { m: Membro; n: 'ver' | 'mexer' }) => s.divisao.mudar(e.id, m.membro, n), onSuccess: () => depois('Alteração salva'), onError: (x) => toast.error(x.message) });
  const tirar = useMutation({ mutationFn: (m: Membro) => s.divisao.tirar(e.id, m.membro), onSuccess: () => depois('A pessoa não vê mais este espaço') });
  const renomear = useMutation({ mutationFn: () => s.renomearEspaco(e.id, nome.trim()), onSuccess: () => depois('Nome salvo') });
  return (
    <li className="border-b border-linha/70 py-2 last:border-0">
      <div className="flex min-h-11 items-center gap-3"><Icone nome="group" className="size-5.5 text-fraco" /><span className="min-w-0 flex-1 truncate font-medium">{e.nome}</span>
        <MenuMais rotulo={`Opções de ${e.nome}`} itens={[{ nome: 'Renomear', icone: 'edit', acao: () => setJanela('renomear') }, livres.length > 0 && { nome: 'Dividir com alguém', icone: 'group', acao: () => { setQuem(livres[0]!.id); setJanela('dividir'); } }, espacos.length > 1 && 'linha', espacos.length > 1 && { nome: 'Excluir espaço', icone: 'delete', perigo: true, acao: () => setJanela('excluir') }]} />
      </div>
      {membros.isPending ? <Ossos linhas={1} /> : !outros.length ? <p className="pb-1 pl-8.5 text-[13.5px] text-fraco">Só você vê.</p> : (
        <ul className="pl-8.5">{outros.map((m) => (
          <li key={m.membro} className="flex min-h-11 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[14.5px]">{m.nome || m.email}</span>
            {m.nivel === 'dono' ? <Etiqueta>Criou o espaço</Etiqueta> : <>
              <Fichas<'ver' | 'mexer'> rotulo={`O que ${m.nome} pode fazer`} valor={m.nivel} mudar={(n) => mudar.mutate({ m, n })} itens={[{ id: 'ver', nome: NIVEL.ver }, { id: 'mexer', nome: NIVEL.mexer }]} />
              <Botao variante="texto" className="px-2 text-sm text-vermelho" onClick={() => setJanela(m)}>Tirar</Botao>
            </>}
          </li>
        ))}</ul>
      )}
      {janela === 'renomear' && <Janela titulo="Renomear espaço" aoFechar={() => setJanela(null)} aoEnviar={() => nome.trim() && renomear.mutate()} rodape={<><Botao variante="texto" onClick={() => setJanela(null)}>Cancelar</Botao><Botao type="submit" disabled={!nome.trim()} ocupado={renomear.isPending}>Salvar</Botao></>}><Texto data-foco rotulo="Nome" maxLength={60} value={nome} onChange={(x) => setNome(x.target.value)} /><Erro erro={renomear.error} /></Janela>}
      {janela === 'dividir' && <Janela titulo={`Dividir ${e.nome}`} aoFechar={() => setJanela(null)} aoEnviar={() => quem && dividir.mutate()} rodape={<><Botao variante="texto" onClick={() => setJanela(null)}>Cancelar</Botao><Botao type="submit" ocupado={dividir.isPending}>Dividir</Botao></>}>
        <Escolha simples rotulo="Com quem" valor={quem} mudar={setQuem} opcoes={livres.map((g) => ({ id: g.id, nome: g.nome }))} />
        <Opcoes rotulo="O que a pessoa pode fazer" valor={nivel} mudar={setNivel} itens={[{ id: 'ver', nome: NIVEL.ver, texto: 'Vê as contas e os lançamentos e pode somar com os dela. Não muda nada.', icone: 'visibility' }, { id: 'mexer', nome: NIVEL.mexer, texto: 'Também lança, edita e exclui aqui.', icone: 'edit' }]} />
        <p className="text-sm text-pretty text-fraco">Tudo que está no espaço vai junto. Dá para tirar a pessoa depois.</p>
        <Erro erro={dividir.error} />
      </Janela>}
      {janela === 'excluir' && <ExcluirEspaco e={e} outros={outros.length} aoFechar={() => setJanela(null)} />}
      {janela && typeof janela === 'object' && <Confirmar titulo={`Tirar ${janela.nome} de ${e.nome}?`} acao="Tirar" ocupado={tirar.isPending} aoFechar={() => setJanela(null)} aoConfirmar={() => tirar.mutate(janela)}>A pessoa deixa de ver este espaço. Nada do que está nele é apagado.<Erro erro={tirar.error} /></Confirmar>}
    </li>
  );
}

/** Só sai o espaço vazio: antes de confirmar, confere o que tem nele e diz o que falta tirar. */
function ExcluirEspaco({ e, outros, aoFechar }: { e: Espaco; outros: number; aoFechar: () => void }) {
  const s = useServidor(), cache = useQueryClient(), { pessoa, familia, vendo, marcar } = useSessao();
  const tem = useQuery({ queryKey: ['vazio', e.id], queryFn: () => s.oQueTem(e.id), staleTime: 0, gcTime: 0 }), falta = tem.data && oQueImpede(tem.data);
  const excluir = useMutation({
    mutationFn: async () => { await s.excluirEspaco(e.id, familia); if (pessoa.visao.includes(e.id)) await s.salvarVisao(pessoa.visao.filter((x) => x !== e.id)); },
    onSuccess: async () => { marcar(vendo.map((x) => x.id).filter((x) => x !== e.id)); await Promise.all([cache.invalidateQueries({ queryKey: ['espacos'] }), cache.invalidateQueries({ queryKey: ['pessoa'] })]); aoFechar(); toast.success(`Espaço ${e.nome} excluído`); },
  });
  if (!tem.data) return <Janela titulo={`Excluir ${e.nome}`} aoFechar={aoFechar}>{tem.error ? <Erro erro={tem.error} tentar={() => { void tem.refetch(); }} /> : <Ossos linhas={2} />}</Janela>;
  if (falta) return (
    <Janela titulo={`${e.nome} ainda não está vazio`} aoFechar={aoFechar} rodape={<Botao onClick={aoFechar}>Entendi</Botao>}>
      <p className="text-pretty">Ele tem {falta}. Para excluir, mova as contas para outro espaço (em Contas, no menu de cada conta) ou exclua o que está nele.</p>
    </Janela>
  );
  return (
    <Confirmar titulo={`Excluir ${e.nome}?`} acao="Excluir espaço" ocupado={excluir.isPending} aoFechar={aoFechar} aoConfirmar={() => excluir.mutate()}>
      O espaço está vazio.{outros > 0 && ` ${outros === 1 ? 'A pessoa com quem ele está dividido deixa' : 'As pessoas com quem ele está dividido deixam'} de vê-lo.`} As categorias que só apareciam nele vão para as arquivadas. Não dá para desfazer.
      <Erro erro={excluir.error} />
    </Confirmar>
  );
}

function Espacos() {
  const { pessoa, espacos, nomeDe, corDe } = useSessao(), [novo, setNovo] = useState(false), meus = espacos.filter((e) => e.dono === pessoa.id), deOutros = espacos.filter((e) => e.dono !== pessoa.id);
  return (
    <Cartao titulo="Seus espaços" sub="Cada espaço tem as contas dele. Você escolhe com quem dividir." acoes={<Botao variante="texto" icone="add" className="px-3 text-sm" onClick={() => setNovo(true)}>Novo espaço</Botao>}>
      <ul>{meus.map((e) => <Divisao key={e.id} e={e} />)}</ul>
      {deOutros.length > 0 && <>
        <h3 className="mt-4 mb-1 text-[13.5px] font-medium text-fraco">Divididos com você</h3>
        <ul>{deOutros.map((e) => <li key={e.id} className="flex min-h-12 items-center gap-3 border-b border-linha/70 last:border-0"><i className="mx-1.5 size-2.5 rounded-full" style={{ background: corDe(e.dono) }} /><span className="min-w-0 flex-1 truncate">{nomeDe(e.id)}</span><Etiqueta icone={e.nivel === 'ver' ? 'visibility' : 'edit'}>{e.nivel === 'ver' ? 'Só ver' : 'Pode mexer'}</Etiqueta></li>)}</ul>
      </>}
      {novo && <NovoEspaco aoFechar={() => setNovo(false)} />}
    </Cartao>
  );
}

const SERVICOS = [['OpenAI', 'https://api.openai.com/v1'], ['OpenRouter', 'https://openrouter.ai/api/v1'], ['Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai'], ['Groq', 'https://api.groq.com/openai/v1']] as const;
function FormIa({ c }: { c: ConfigIa }) {
  const s = useServidor(), { familia } = useSessao(), cache = useQueryClient(), [url, setUrl] = useState(c.url), [chave, setChave] = useState(''), [modelo, setModelo] = useState(c.modelo), [liberdade, setLiberdade] = useState(c.liberdade), [desligar, setDesligar] = useState(false), [tentou, setTentou] = useState(false);
  const guardada = c.temChave && url.trim().replace(/\/+$/, '') === c.url, atualizar = () => cache.invalidateQueries({ queryKey: ['ia', familia] }), dados = () => ({ url: url.trim(), ...(chave.trim() ? { chave: chave.trim() } : {}) });
  const buscar = useMutation({ mutationFn: () => s.ia.modelos(familia, dados()), onSuccess: (r) => { setUrl(r.url); if (modelo && !r.modelos.includes(modelo)) setModelo(null); } });
  const salvar = useMutation({ mutationFn: () => s.ia.salvar(familia, { ...dados(), modelo: modelo!, liberdade }), onSuccess: async () => { setChave(''); await atualizar(); toast.success('Assistente configurado'); } });
  const sair = useMutation({ mutationFn: () => s.ia.desligar(familia), onSuccess: async () => { await atualizar(); toast.success('Assistente desligado'); }, onError: (e) => toast.error(e.message), onSettled: () => setDesligar(false) });
  const modelos = [...new Set([...(modelo ? [modelo] : []), ...(buscar.data?.modelos ?? [])])], mudou = url !== c.url || !!chave || modelo !== c.modelo || liberdade !== c.liberdade;
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); setTentou(true); if (url.trim() && modelo) salvar.mutate(); }} className="flex flex-col gap-5">
      <div>
        <Texto rotulo="Endereço da IA" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://" value={url} onChange={(e) => { setUrl(e.target.value); buscar.reset(); }} erro={tentou && !url.trim() ? 'Informe o endereço.' : null} dica="Qualquer serviço compatível com o formato da OpenAI." />
        <div className="mt-2 flex flex-wrap gap-1.5">{SERVICOS.map(([n, u]) => <button key={n} type="button" aria-pressed={url === u} onClick={() => { setUrl(u); buscar.reset(); if (u !== c.url) setModelo(null); }} className="min-h-9 rounded-full border border-linha px-3.5 text-sm font-medium text-fraco hover:bg-manso aria-pressed:border-azul aria-pressed:bg-azul-leve aria-pressed:text-azul-forte">{n}</button>)}</div>
      </div>
      <Texto rotulo="Chave de acesso" type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} placeholder={guardada ? 'Guardada. Preencha só para trocar.' : ''} dica="Fica guardada no servidor, protegida. Nem você nem ninguém consegue ler de novo pelo app." />
      <div className="flex flex-col gap-3">
        <Botao variante="suave" icone="sync" ocupado={buscar.isPending} disabled={!url.trim()} onClick={() => buscar.mutate()} className="self-start">Buscar modelos</Botao>
        <Erro erro={buscar.error} />
        {buscar.error && <Texto rotulo="Nome do modelo" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} value={modelo ?? ''} onChange={(e) => setModelo(e.target.value || null)} dica="Se o serviço não mostra a lista, digite o nome do modelo como aparece nele." />}
        {!buscar.error && modelos.length > 0 && <Escolha simples rotulo={buscar.data ? `Modelo (${buscar.data.modelos.length} encontrados)` : 'Modelo'} valor={modelo} mudar={setModelo} opcoes={modelos.map((m) => ({ id: m, nome: m }))} vazio="Escolher modelo" erro={tentou && !modelo ? 'Escolha um modelo.' : null} dica="Precisa ser um modelo que saiba usar ferramentas." />}
        {tentou && !modelos.length && !buscar.error && <p role="alert" className="text-[13.5px] text-vermelho">Busque os modelos e escolha um.</p>}
      </div>
      <Opcoes rotulo="Quando ele for mudar algo" valor={liberdade} mudar={setLiberdade} itens={[{ id: 'padrao', nome: 'Confirmar comigo', texto: 'Lança sozinho, mas pergunta antes de alterar, excluir ou lançar mais de 5 de uma vez.', icone: 'check_circle' }, { id: 'total', nome: 'Fazer direto', texto: 'Altera e exclui sem perguntar. Dá para desfazer logo depois, na conversa.', icone: 'play_arrow' }]} />
      <p className="flex gap-2 text-sm text-pretty text-fraco"><Icone nome="info" className="mt-0.5 size-4.5 shrink-0" /><span>O que você pergunta e os lançamentos consultados são enviados ao serviço escolhido. O uso é cobrado por ele.</span></p>
      <Erro erro={salvar.error} />
      <div className="flex justify-end gap-2">{c.modelo && <Botao variante="texto" className="text-vermelho" onClick={() => setDesligar(true)}>Desligar</Botao>}<Botao type="submit" disabled={!mudou} ocupado={salvar.isPending}>Salvar</Botao></div>
      {desligar && <Confirmar titulo="Desligar o assistente?" acao="Desligar" ocupado={sair.isPending} aoFechar={() => setDesligar(false)} aoConfirmar={() => sair.mutate()}>A chave guardada é apagada do servidor. Para usar de novo, será preciso informar outra vez.</Confirmar>}
    </form>
  );
}

/** Notificação do sistema com a resposta do assistente, quando a pessoa está fora do app. Vale só para este aparelho. */
function AvisosDaIa() {
  const [ligado, setLigado] = useState(() => avisosLigados() && licencaDoNavegador() === 'sim'), [bloqueado, setBloqueado] = useState(false);
  // No Android, a licença só se sabe perguntando ao celular.
  useEffect(() => { if (nativo && aparelho) void aparelho.estado().then((e) => { if (!e.avisar) setLigado(false); }, () => {}); }, []);
  const mudar = async (v: boolean) => {
    setBloqueado(false);
    if (!v) { desligarAvisos(); setLigado(false); return; }
    setLigado(true);
    if (!(await pedirLicenca(true))) { setLigado(false); setBloqueado(true); }
  };
  return (
    <div className="mt-5 flex flex-col gap-2 border-t border-linha pt-4">
      <Chave rotulo="Notificar as respostas" dica="Fora do app, a resposta chega como notificação, com os botões para responder ali mesmo. Vale para este aparelho." ligado={ligado} mudar={(v) => void mudar(v)} />
      {bloqueado && <p role="alert" className="flex gap-2 text-sm text-pretty text-fraco"><Icone nome="info" className="mt-0.5 size-4.5 shrink-0" /><span>{nativo ? 'O Android não deixou. Libere as notificações do app nos ajustes do celular e ligue de novo.' : 'O navegador bloqueou as notificações deste site. Libere no cadeado ao lado do endereço e ligue de novo.'}</span></p>}
    </div>
  );
}

function Assistente() {
  const q = useConfigIa(), { hash } = useLocation(), c = q.data;
  useEffect(() => { if (hash === '#ia' && !q.isPending) document.getElementById('ia')?.scrollIntoView({ block: 'start' }); }, [hash, q.isPending]);
  return (
    <div id="ia" className="scroll-mt-20">
      <Cartao titulo="Assistente de IA" acoes={c && <span className="pr-2"><Etiqueta tom={c.modelo ? 'verde' : 'neutro'}>{c.modelo ? 'Ligado' : 'Desligado'}</Etiqueta></span>}>
        {q.isPending ? <Ossos linhas={4} /> : q.error && !c ? <Erro erro={q.error} tentar={() => q.refetch()} /> : c!.podeMudar ? <FormIa key={`${c!.url}${c!.modelo}`} c={c!} /> : <p className="text-pretty text-fraco">{c!.modelo ? `Usando o modelo ${c!.modelo}. ` : ''}Só quem criou a família pode mudar a IA.</p>}
        {c?.modelo && temNotificacao && <AvisosDaIa />}
      </Cartao>
    </div>
  );
}

const NIVEIS: { id: NivelToken; nome: string; texto: string; icone: NomeIcone }[] = [
  { id: 'leitura', nome: 'Só consultar', texto: 'Vê saldos, lançamentos, orçamentos e metas. Não muda nada.', icone: 'visibility' },
  { id: 'lancar', nome: 'Consultar e lançar', texto: 'Também cria lançamentos, orçamentos e metas e paga faturas.', icone: 'add' },
  { id: 'tudo', nome: 'Tudo', texto: 'Também altera e exclui. Por aqui não há botão de desfazer.', icone: 'edit' },
];
type Programa = 'claude' | 'codex' | 'outra';
const comoLigar = (p: Programa, url: string, token: string) => p === 'claude' ? `claude mcp add --transport http --scope user financas ${url} --header "Authorization: Bearer ${token}"`
  : p === 'codex' ? `[mcp_servers.financas]\nurl = "${url}"\nhttp_headers = { "Authorization" = "Bearer ${token}" }`
  : JSON.stringify({ mcpServers: { financas: { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
const ONDE: Record<Programa, string> = { claude: 'Cole no terminal.', codex: 'Cole no fim do arquivo .codex/config.toml, na sua pasta de usuário.', outra: 'Cole na configuração de MCP do programa. Ele precisa aceitar servidor HTTP com cabeçalho.' };

function NovoToken({ aoFechar }: { aoFechar: () => void }) {
  const s = useServidor(), { familia } = useSessao(), cache = useQueryClient(), [nome, setNome] = useState(''), [nivel, setNivel] = useState<NivelToken>('lancar'), [programa, setPrograma] = useState<Programa>('claude'), [tentou, setTentou] = useState(false);
  const criar = useMutation({ mutationFn: () => s.tokens.criar(familia, nome.trim(), nivel), onSuccess: () => cache.invalidateQueries({ queryKey: ['tokens', familia] }) });
  if (criar.data) {
    const t = comoLigar(programa, `${SITE}/mcp`, criar.data.token);
    return (
      <Janela titulo="Token criado" aoFechar={aoFechar} rodape={<><Botao variante="texto" onClick={aoFechar}>Já guardei</Botao><Botao icone="content_copy" onClick={() => copiar(t, 'Copiado')}>Copiar</Botao></>}>
        <p className="text-pretty">Copie agora. <b className="font-semibold">O token não aparece de novo.</b></p>
        <Fichas<Programa> rotulo="Programa" valor={programa} mudar={setPrograma} itens={[{ id: 'claude', nome: 'Claude Code' }, { id: 'codex', nome: 'Codex' }, { id: 'outra', nome: 'Outra' }]} />
        <pre tabIndex={0} className="max-h-64 overflow-auto rounded-2xl bg-manso p-4 text-[13px] break-all whitespace-pre-wrap select-all">{t}</pre>
        <p className="text-sm text-pretty text-fraco">{ONDE[programa]} Quem tiver o token entra com o acesso que você escolheu. Não mande para ninguém.</p>
      </Janela>
    );
  }
  return (
    <Janela titulo="Novo token" aoFechar={aoFechar} aoEnviar={() => { setTentou(true); if (nome.trim()) criar.mutate(); }} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={criar.isPending}>Criar token</Botao></>}>
      <Texto data-foco rotulo="Nome" placeholder="Claude Code do notebook" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} erro={tentou && !nome.trim() ? 'Dê um nome para reconhecer depois.' : null} />
      <Opcoes rotulo="O que ele pode fazer" valor={nivel} mudar={setNivel} itens={NIVEIS} />
      <p className="text-sm text-pretty text-fraco">A IA age em seu nome, nos espaços que você vê. Sem dizer quais, usa a sua visão padrão. O que ela consultar é enviado ao serviço dela.</p>
      <Erro erro={criar.error} />
    </Janela>
  );
}

function OutrasIas() {
  const s = useServidor(), { familia } = useSessao(), cache = useQueryClient(), [novo, setNovo] = useState(false), [fora, setFora] = useState<TokenIa | null>(null), q = useQuery({ queryKey: ['tokens', familia], queryFn: () => s.tokens.listar(familia), retry: false }), dia = (d: string) => new Date(d).toLocaleDateString('pt-BR');
  const cancelar = useMutation({ mutationFn: (id: string) => s.tokens.cancelar(familia, id), onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['tokens', familia] }); toast.success('Token cancelado'); }, onError: (e) => toast.error(e.message), onSettled: () => setFora(null) });
  return (
    <Cartao titulo="Usar com outras IAs" sub="Claude Code, Codex e outras que aceitam MCP" acoes={SITE && q.data && <Botao variante="texto" icone="add" className="px-3 text-sm" onClick={() => setNovo(true)}>Novo token</Botao>}>
      {!SITE ? <p className="text-pretty text-fraco">Para criar um token, abra o Finanças pelo navegador.</p> : q.isPending ? <Ossos linhas={2} /> : q.error && !q.data ? <Erro erro={q.error} tentar={() => q.refetch()} /> : !q.data!.length ? <p className="text-pretty text-fraco">Crie um token para outra IA consultar e lançar nas suas finanças.</p> : (
        <ul>{q.data!.map((t) => <li key={t.id} className="flex min-h-15 items-center gap-3 border-b border-linha/70 last:border-0"><Icone nome="lock" className="size-5.5 text-fraco" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{t.nome}</span><span className="block text-[13.5px] text-fraco">{NIVEIS.find((n) => n.id === t.nivel)?.nome}, final {t.final}. {t.usado_em ? `Usado em ${dia(t.usado_em)}` : 'Nunca usado'}</span></span><Botao variante="texto" className="px-3 text-sm text-vermelho" onClick={() => setFora(t)}>Cancelar</Botao></li>)}</ul>
      )}
      {novo && <NovoToken aoFechar={() => setNovo(false)} />}
      {fora && <Confirmar titulo={`Cancelar o token ${fora.nome}?`} acao="Cancelar token" ocupado={cancelar.isPending} aoFechar={() => setFora(null)} aoConfirmar={() => cancelar.mutate(fora.id)}>A IA que usa este token perde o acesso na hora.</Confirmar>}
    </Cartao>
  );
}

function NovoEspaco({ aoFechar }: { aoFechar: () => void }) {
  const s = useServidor(), cache = useQueryClient(), { pessoa, espacos, vendo, marcar } = useSessao(), [nome, setNome] = useState('');
  const criarEspaco = useMutation({
    // As categorias são da família: um espaço novo usa as mesmas. Só a primeira família ganha as sugeridas.
    mutationFn: async () => {
      const e = await s.criarEspaco(nome.trim(), espacos.find((x) => x.familia)?.familia ?? null, pessoa), casa = e.familia ?? e.id;
      if (!(await s.listar('categorias', [casa])).length) { const [{ categoriasSugeridas }, { criar }] = await Promise.all([import('./Entrar.tsx'), import('../dados/servidor.ts')]); await s.gravar(categoriasSugeridas(casa).map((c) => criar('categorias', c))); }
      return e;
    },
    onSuccess: async (e) => { await cache.invalidateQueries({ queryKey: ['espacos'] }); marcar([...vendo.map((x) => x.id), e.id]); aoFechar(); toast.success(`Espaço ${e.nome} criado`); },
  });
  return (
    <Janela titulo="Novo espaço" aoFechar={aoFechar} aoEnviar={() => nome.trim() && criarEspaco.mutate()} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" disabled={!nome.trim()} ocupado={criarEspaco.isPending}>Criar espaço</Botao></>}>
      <Texto data-foco rotulo="Nome" placeholder="Empresa, por exemplo" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} dica="As contas ficam separadas. As categorias são as da família." />
      <Erro erro={criarEspaco.error} />
    </Janela>
  );
}

const Atalho = ({ para, icone, nome, texto }: { para: string; icone: NomeIcone; nome: string; texto: string }) => <Link to={para} className="-mx-2 flex min-h-15 items-center gap-3 rounded-2xl px-2 hover:bg-manso"><Icone nome={icone} className="size-5.5 text-fraco" /><span className="min-w-0 flex-1"><span className="block">{nome}</span><span className="block text-[13.5px] text-fraco">{texto}</span></span><Icone nome="chevron_right" className="size-5 text-fraco" /></Link>;

export function Ajustes() {
  const { pessoa } = useSessao(), sair = useSair();
  return (
    <Tela titulo="Ajustes" semMes semNovo>
      <div className="grid items-start gap-3 md:gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3 md:gap-4">
          <Cartao><div className="flex items-center gap-3.5"><Avatar nome={pessoa.nome} className="size-14 text-xl" /><div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold">{pessoa.nome}</h2><p className="truncate text-fraco">{pessoa.email}</p></div><Botao variante="texto" icone="logout" className="px-3 text-sm text-vermelho" onClick={() => { void sair(); }}>Sair</Botao></div></Cartao>
          <VisaoPadrao />
          <Espacos />
          <Familia />
          <Aparencia />
          <VersaoDoApp />
          <Cartao titulo="Dados"><Atalho para="/importar" icone="upload" nome="Importar do Minhas Finanças" texto="Traga o histórico em CSV" /><Atalho para="/relatorios" icone="download" nome="Exportar" texto="Monte um relatório e baixe em planilha" /></Cartao>
        </div>
        <div className="flex min-w-0 flex-col gap-3 md:gap-4"><Assistente /><OutrasIas /></div>
      </div>
    </Tela>
  );
}
