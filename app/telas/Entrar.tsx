import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { CATEGORIAS_SUGERIDAS } from '../../dominio/categorias-sugeridas.ts';
import type { Categoria } from '../../dominio/tipos.ts';
import { useServidor } from '../dados/contexto.tsx';
import { criar, novoId } from '../dados/servidor.ts';
import { Texto } from '../ui/Campos.tsx';
import { Marca } from '../ui/Icone.tsx';
import { Botao, Erro } from '../ui/pecas.tsx';

export function Portaria({ titulo, texto, aoEnviar, children }: { titulo: string; texto: string; aoEnviar: () => void; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col bg-topo md:items-center md:justify-center md:bg-fundo md:p-6">
      <div className="grid min-h-[30dvh] flex-1 place-items-center pt-[env(safe-area-inset-top)] md:hidden"><span className="grid size-24 place-items-center rounded-[28px] bg-white shadow-xl"><Marca className="size-16" /></span></div>
      <form onSubmit={(e) => { e.preventDefault(); aoEnviar(); }} noValidate className="flex animate-subir flex-col gap-4 rounded-t-[30px] bg-papel px-6 pt-7 pb-[calc(2rem+env(safe-area-inset-bottom))] md:w-full md:max-w-sm md:animate-surgir md:rounded-[30px] md:p-8 md:shadow-cartao">
        <Marca className="size-12 max-md:hidden" />
        <div><h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1><p className="mt-1 text-pretty text-fraco">{texto}</p></div>
        {children}
      </form>
    </main>
  );
}

/** Se outra pessoa entrar neste aparelho, nada da anterior pode aparecer para ela. */
export function useEntrar() {
  const s = useServidor(), cache = useQueryClient();
  return async (email: string, senha: string) => {
    await s.entrar(email, senha);
    const p = await s.pessoa();
    if (p && localStorage.getItem('pessoa') !== p.id) {
      cache.removeQueries({ predicate: (q) => q.queryKey[0] !== 'pessoa' });
      const fila = cache.getMutationCache();
      for (const m of fila.getAll()) if (m.state.isPaused) fila.remove(m);
      localStorage.setItem('pessoa', p.id); localStorage.removeItem('espaco');
    }
    cache.setQueryData(['pessoa'], p);
  };
}

export function Entrar() {
  const acessar = useEntrar(), [email, setEmail] = useState(''), [senha, setSenha] = useState(''), [tentou, setTentou] = useState(false);
  const entrar = useMutation({ mutationFn: () => acessar(email.trim(), senha) });
  return (
    <Portaria titulo="Entrar" texto="As finanças da família, em um lugar só." aoEnviar={() => { setTentou(true); if (email.trim() && senha) entrar.mutate(); }}>
      <Texto rotulo="E-mail" type="email" name="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} erro={tentou && !email.trim() ? 'Informe seu e-mail.' : null} />
      <Texto rotulo="Senha" type="password" name="senha" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} erro={tentou && !senha ? 'Informe sua senha.' : null} />
      <Erro erro={entrar.error} />
      <Botao type="submit" ocupado={entrar.isPending} className="min-h-12!">Entrar</Botao>
      <p className="text-center text-[13.5px] text-fraco">Ainda não tem acesso? Peça um convite a quem administra.</p>
    </Portaria>
  );
}

/** As categorias são da família toda: `familia` é onde elas moram. */
export function categoriasSugeridas(familia: string): Categoria[] {
  return CATEGORIAS_SUGERIDAS.flatMap(({ filhas, ...c }) => {
    const id = novoId(), base = { espaco_id: familia, tipo: c.tipo, arquivada: false, espacos: [], conferir: false };
    return [{ ...base, id, nome: c.nome, cor: c.cor, icone: c.icone, pai_id: null }, ...filhas.map(([nome, icone]) => ({ ...base, id: novoId(), nome, icone, cor: null, pai_id: id }))];
  });
}

/** Primeiro espaço da pessoa. Quem chega por convite entra numa família que já tem categorias; quem começa do zero ganha as sugeridas. */
export function CriarEspaco({ familia }: { familia: string | null }) {
  const s = useServidor(), cache = useQueryClient(), [nome, setNome] = useState('Pessoal'), pessoa = useQuery({ queryKey: ['pessoa'], queryFn: () => s.pessoa() });
  const gravar = useMutation({
    mutationFn: async () => {
      const e = await s.criarEspaco(nome.trim(), familia, pessoa.data!);
      const casa = e.familia ?? e.id;
      if (!(await s.listar('categorias', [casa])).length) await s.gravar(categoriasSugeridas(casa).map((c) => criar('categorias', c)));
    },
    onSettled: () => cache.invalidateQueries({ queryKey: ['espacos'] }),
  });
  return (
    <Portaria titulo="Crie seu espaço" texto={familia ? 'É onde ficam suas contas e lançamentos. Depois você escolhe com quem da família dividir.' : 'É onde ficam suas contas e lançamentos. Você pode criar outros (a empresa, por exemplo) e convidar a família depois.'} aoEnviar={() => nome.trim() && gravar.mutate()}>
      <Texto rotulo="Nome do espaço" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} erro={nome.trim() ? null : 'Dê um nome ao espaço.'} />
      <Erro erro={gravar.error} />
      <Botao type="submit" ocupado={gravar.isPending} disabled={!pessoa.data} className="min-h-12!">Criar espaço</Botao>
    </Portaria>
  );
}
