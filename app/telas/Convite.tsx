// Aceitar um convite. O código vem depois do # para não aparecer nos registros de nenhum servidor.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useSair } from '../casca/Tela.tsx';
import { useServidor } from '../dados/contexto.tsx';
import { Texto } from '../ui/Campos.tsx';
import { Botao, Erro, Ossos } from '../ui/pecas.tsx';
import { Portaria, useEntrar } from './Entrar.tsx';

export function Convite() {
  const s = useServidor(), cache = useQueryClient(), ir = useNavigate(), entrar = useEntrar(), sair = useSair(), codigo = decodeURIComponent(useLocation().hash.slice(1)), [nome, setNome] = useState(''), [senha, setSenha] = useState(''), [tentou, setTentou] = useState(false);
  const pessoa = useQuery({ queryKey: ['pessoa'], queryFn: () => s.pessoa(), staleTime: 5 * 60_000 }), convite = useQuery({ queryKey: ['convite', codigo], queryFn: () => s.convites.ver(codigo), enabled: !!codigo, retry: false, staleTime: Infinity, gcTime: 0 });
  const c = convite.data, dentro = pessoa.data, mesma = !!dentro && dentro.email.toLowerCase() === c?.email.toLowerCase(), nova = !!c && !c.temConta;
  const aceitar = useMutation({
    mutationFn: async () => {
      if (nova) { await s.convites.aceitar(codigo, nome.trim(), senha); await entrar(c.email, senha); }
      else { if (!mesma) await entrar(c!.email, senha); await s.convites.aceitar(codigo); }
    },
    onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['espacos'] }); void ir('/', { replace: true }); },
  });
  const voltar = <Link to="/" replace className="text-center font-semibold text-azul-forte">Ir para o app</Link>;
  if (!codigo || convite.error) return <Portaria titulo="Convite" texto="Este link não serve para entrar." aoEnviar={() => {}}><Erro erro={convite.error ?? new Error('O link do convite está incompleto. Copie de novo, inteiro.')} />{voltar}</Portaria>;
  if (!c || pessoa.isPending) return <Portaria titulo="Convite" texto="Conferindo seu convite." aoEnviar={() => {}}><Ossos linhas={2} /></Portaria>;
  if (dentro && !mesma) return <Portaria titulo="Este convite é para outra pessoa" texto={`Ele foi feito para ${c.email}, e você está usando a conta de ${dentro.nome}.`} aoEnviar={() => { void sair(); }}><p className="text-sm text-pretty text-fraco">Saia da conta e abra o link do convite de novo.</p><Botao type="submit">Sair desta conta</Botao>{voltar}</Portaria>;
  const faltaNome = nova && !nome.trim(), faltaSenha = nova ? senha.length < 8 : !mesma && !senha;
  return (
    <Portaria titulo={c.familia ? 'Entrar na família' : c.espaco ? `Entrar no espaço ${c.espaco}` : 'Você foi convidado'} texto={c.familia ? 'Você vai criar o seu espaço e usar as mesmas categorias da família. Depois cada um escolhe o que dividir.' : c.espaco ? 'Você vai ver as contas deste espaço. Quem criou decide se você também pode mexer.' : 'Você vai ter um espaço só seu. Ninguém mais vê o que você colocar nele.'} aoEnviar={() => { setTentou(true); if (!faltaNome && !faltaSenha) aceitar.mutate(); }}>
      <p className="rounded-2xl bg-manso px-4 py-3"><span className="block text-[13.5px] text-fraco">Seu e-mail de acesso</span><span className="break-all">{c.email}</span></p>
      <input type="email" name="email" autoComplete="username" value={c.email} readOnly hidden />
      {nova && <Texto rotulo="Seu nome" name="nome" autoComplete="name" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} erro={tentou && faltaNome ? 'Informe seu nome.' : null} />}
      {!mesma && <Texto rotulo={nova ? 'Crie uma senha' : 'Sua senha'} type="password" name="senha" autoComplete={nova ? 'new-password' : 'current-password'} value={senha} onChange={(e) => setSenha(e.target.value)} dica={nova ? 'Pelo menos 8 caracteres.' : undefined} erro={tentou && faltaSenha ? (nova ? 'A senha precisa de pelo menos 8 caracteres.' : 'Informe sua senha.') : null} />}
      <Erro erro={aceitar.error} />
      <Botao type="submit" ocupado={aceitar.isPending} className="min-h-12!">{nova ? 'Criar acesso' : 'Aceitar convite'}</Botao>
    </Portaria>
  );
}
