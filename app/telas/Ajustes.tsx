import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { use, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import { ContextoCasca, type Tema } from '../casca/Casca.tsx';
import { Avatar, Tela, useSair } from '../casca/Tela.tsx';
import { nativo } from '../dados/aparelho.ts';
import { useServidor, useSessao } from '../dados/contexto.tsx';
import { compartilhar, podeCompartilhar } from '../dados/sistema.ts';
import { useConfigIa } from '../dados/conversa.ts';
import type { ConfigIa, NivelToken, TokenIa } from '../dados/servidor.ts';
import { Chave, Escolha, Texto } from '../ui/Campos.tsx';
import { Icone, type NomeIcone } from '../ui/Icone.tsx';
import { Confirmar, Janela } from '../ui/Janela.tsx';
import { Botao, Cartao, cx, Erro, Etiqueta, Fichas, Ossos } from '../ui/pecas.tsx';

/** Endereço do site. No app do Android só existe se foi informado ao montar. */
const SITE = (import.meta.env['VITE_ENDERECO_DO_APP'] as string | undefined)?.replace(/\/+$/, '') ?? (nativo ? null : location.origin);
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
  const s = useServidor(), { espaco } = useSessao(), [email, setEmail] = useState(''), [onde, setOnde] = useState<'junto' | 'separado'>('junto'), [tentou, setTentou] = useState(false), valido = /^\S+@\S+\.\S+$/.test(email.trim());
  const criar = useMutation({ mutationFn: () => s.convites.criar(espaco.id, email.trim(), onde === 'separado') }), link = criar.data && `${SITE}/convite#${encodeURIComponent(criar.data.codigo)}`;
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
      <Opcoes rotulo="O que ela vai ver" valor={onde} mudar={setOnde} itens={[{ id: 'junto', nome: `Entrar no espaço ${espaco.nome}`, texto: 'Vê e muda as contas compartilhadas. Suas contas pessoais continuam só suas.', icone: 'group' }, { id: 'separado', nome: 'Ter um espaço separado', texto: 'Ganha um lugar só dela. Uma não vê nada da outra.', icone: 'lock' }]} />
      <Erro erro={criar.error} />
    </Janela>
  );
}

function Pessoas() {
  const s = useServidor(), { espaco, pessoa } = useSessao(), [convidar, setConvidar] = useState(false), membros = useQuery({ queryKey: ['membros', espaco.id], queryFn: () => s.convites.membros(espaco.id), staleTime: 5 * 60_000 }), dono = membros.data?.find((m) => m.id === pessoa.id)?.dono;
  return (
    <Cartao titulo="Pessoas" sub={`Espaço ${espaco.nome}`} acoes={dono && <Botao variante="texto" icone="add" className="px-3 text-sm" onClick={() => setConvidar(true)}>Convidar</Botao>}>
      {membros.isPending ? <Ossos linhas={2} /> : membros.error && !membros.data ? <Erro erro={membros.error} tentar={() => membros.refetch()} /> : (
        <ul>{membros.data!.map((m) => <li key={m.id} className="flex min-h-15 items-center gap-3 border-b border-linha/70 last:border-0"><Avatar nome={m.nome || m.email || '?'} className="size-10" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.nome || 'Sem nome'}{m.id === pessoa.id && ' (você)'}</span><span className="block truncate text-[13.5px] text-fraco">{m.email}</span></span>{m.dono && <Etiqueta>Administra</Etiqueta>}</li>)}</ul>
      )}
      {membros.data && !dono && <p className="pt-2 text-sm text-fraco">Só quem administra pode convidar.</p>}
      {convidar && <Convidar aoFechar={() => setConvidar(false)} />}
    </Cartao>
  );
}

const SERVICOS = [['OpenAI', 'https://api.openai.com/v1'], ['OpenRouter', 'https://openrouter.ai/api/v1'], ['Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai'], ['Groq', 'https://api.groq.com/openai/v1']] as const;
function FormIa({ c }: { c: ConfigIa }) {
  const s = useServidor(), { espaco } = useSessao(), cache = useQueryClient(), [url, setUrl] = useState(c.url), [chave, setChave] = useState(''), [modelo, setModelo] = useState(c.modelo), [liberdade, setLiberdade] = useState(c.liberdade), [desligar, setDesligar] = useState(false), [tentou, setTentou] = useState(false);
  const guardada = c.temChave && url.trim().replace(/\/+$/, '') === c.url, atualizar = () => cache.invalidateQueries({ queryKey: ['ia', espaco.id] }), dados = () => ({ url: url.trim(), ...(chave.trim() ? { chave: chave.trim() } : {}) });
  const buscar = useMutation({ mutationFn: () => s.ia.modelos(espaco.id, dados()), onSuccess: (r) => { setUrl(r.url); if (modelo && !r.modelos.includes(modelo)) setModelo(null); } });
  const salvar = useMutation({ mutationFn: () => s.ia.salvar(espaco.id, { ...dados(), modelo: modelo!, liberdade }), onSuccess: async () => { setChave(''); await atualizar(); toast.success('Assistente configurado'); } });
  const sair = useMutation({ mutationFn: () => s.ia.desligar(espaco.id), onSuccess: async () => { await atualizar(); toast.success('Assistente desligado'); }, onError: (e) => toast.error(e.message), onSettled: () => setDesligar(false) });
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

function Assistente() {
  const q = useConfigIa(), { hash } = useLocation(), c = q.data;
  useEffect(() => { if (hash === '#ia' && !q.isPending) document.getElementById('ia')?.scrollIntoView({ block: 'start' }); }, [hash, q.isPending]);
  return (
    <div id="ia" className="scroll-mt-20">
      <Cartao titulo="Assistente de IA" acoes={c && <span className="pr-2"><Etiqueta tom={c.modelo ? 'verde' : 'neutro'}>{c.modelo ? 'Ligado' : 'Desligado'}</Etiqueta></span>}>
        {q.isPending ? <Ossos linhas={4} /> : q.error && !c ? <Erro erro={q.error} tentar={() => q.refetch()} /> : c!.podeMudar ? <FormIa key={`${c!.url}${c!.modelo}`} c={c!} /> : <p className="text-pretty text-fraco">{c!.modelo ? `Usando o modelo ${c!.modelo}. ` : ''}Só quem administra o espaço pode mudar a IA.</p>}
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
  const s = useServidor(), { espaco } = useSessao(), cache = useQueryClient(), [nome, setNome] = useState(''), [nivel, setNivel] = useState<NivelToken>('lancar'), [programa, setPrograma] = useState<Programa>('claude'), [tentou, setTentou] = useState(false);
  const criar = useMutation({ mutationFn: () => s.tokens.criar(espaco.id, nome.trim(), nivel), onSuccess: () => cache.invalidateQueries({ queryKey: ['tokens', espaco.id] }) });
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
      <p className="text-sm text-pretty text-fraco">Vale só para o espaço {espaco.nome}. O que a IA consultar é enviado ao serviço dela.</p>
      <Erro erro={criar.error} />
    </Janela>
  );
}

function OutrasIas() {
  const s = useServidor(), { espaco } = useSessao(), cache = useQueryClient(), [novo, setNovo] = useState(false), [fora, setFora] = useState<TokenIa | null>(null), q = useQuery({ queryKey: ['tokens', espaco.id], queryFn: () => s.tokens.listar(espaco.id), retry: false }), dia = (d: string) => new Date(d).toLocaleDateString('pt-BR');
  const cancelar = useMutation({ mutationFn: (id: string) => s.tokens.cancelar(espaco.id, id), onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['tokens', espaco.id] }); toast.success('Token cancelado'); }, onError: (e) => toast.error(e.message), onSettled: () => setFora(null) });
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
  const s = useServidor(), cache = useQueryClient(), { trocarEspaco } = useSessao(), [nome, setNome] = useState('');
  const criarEspaco = useMutation({
    mutationFn: async () => { const [{ categoriasSugeridas }, { criar }] = await Promise.all([import('./Entrar.tsx'), import('../dados/servidor.ts')]), e = await s.criarEspaco(nome.trim()); await s.gravar(categoriasSugeridas(e.id).map((c) => criar('categorias', c))); return e; },
    onSuccess: async (e) => { await cache.invalidateQueries({ queryKey: ['espacos'] }); trocarEspaco(e.id); toast.success(`Espaço ${e.nome} criado`); },
  });
  return (
    <Janela titulo="Novo espaço" aoFechar={aoFechar} aoEnviar={() => nome.trim() && criarEspaco.mutate()} rodape={<><Botao variante="texto" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" disabled={!nome.trim()} ocupado={criarEspaco.isPending}>Criar espaço</Botao></>}>
      <Texto data-foco rotulo="Nome" placeholder="Empresa, por exemplo" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} dica="Contas, categorias e relatórios ficam separados dos outros espaços." />
      <Erro erro={criarEspaco.error} />
    </Janela>
  );
}

const Atalho = ({ para, icone, nome, texto }: { para: string; icone: NomeIcone; nome: string; texto: string }) => <Link to={para} className="-mx-2 flex min-h-15 items-center gap-3 rounded-2xl px-2 hover:bg-manso"><Icone nome={icone} className="size-5.5 text-fraco" /><span className="min-w-0 flex-1"><span className="block">{nome}</span><span className="block text-[13.5px] text-fraco">{texto}</span></span><Icone nome="chevron_right" className="size-5 text-fraco" /></Link>;

export function Ajustes() {
  const { pessoa, espacos, espaco, trocarEspaco } = useSessao(), sair = useSair(), [novo, setNovo] = useState(false);
  return (
    <Tela titulo="Ajustes" semMes semNovo>
      <div className="grid items-start gap-3 md:gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3 md:gap-4">
          <Cartao><div className="flex items-center gap-3.5"><Avatar nome={pessoa.nome} className="size-14 text-xl" /><div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold">{pessoa.nome}</h2><p className="truncate text-fraco">{pessoa.email}</p></div><Botao variante="texto" icone="logout" className="px-3 text-sm text-vermelho" onClick={() => { void sair(); }}>Sair</Botao></div></Cartao>
          <Pessoas key={espaco.id} />
          <Cartao titulo="Seus espaços" acoes={<Botao variante="texto" icone="add" className="px-3 text-sm" onClick={() => setNovo(true)}>Novo espaço</Botao>}>
            <ul>{espacos.map((e) => <li key={e.id} className="border-b border-linha/70 last:border-0"><button type="button" aria-pressed={e.id === espaco.id} onClick={() => trocarEspaco(e.id)} className="flex min-h-13 w-full items-center gap-3 text-left"><Icone nome="group" className="size-5.5 text-fraco" /><span className="min-w-0 flex-1 truncate">{e.nome}</span>{e.id === espaco.id && <span className="flex items-center gap-1 text-sm text-azul-forte"><Icone nome="check" className="size-5" />Aberto</span>}</button></li>)}</ul>
          </Cartao>
          <Aparencia />
          <Cartao titulo="Dados"><Atalho para="/importar" icone="upload" nome="Importar do Minhas Finanças" texto="Traga o histórico em CSV" /><Atalho para="/relatorios" icone="download" nome="Exportar" texto="Monte um relatório e baixe em planilha" /></Cartao>
        </div>
        <div className="flex min-w-0 flex-col gap-3 md:gap-4"><Assistente /><OutrasIas key={espaco.id} /></div>
      </div>
      {novo && <NovoEspaco aoFechar={() => setNovo(false)} />}
    </Tela>
  );
}
