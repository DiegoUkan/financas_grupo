import assert from 'node:assert/strict';
import { test } from 'node:test';
import { permissoesDaLinha } from '../app/dados/appwrite.ts';
import { planejarFamilia, TABELAS_DE_LINHAS, type Estado } from '../banco/familia.ts';
import type { Categoria, Lancamento, Operacao } from '../dominio/tipos.ts';

// Dois espaços da Ana (Casa e Loja) e um do Caio, no formato antigo: cada espaço com as suas categorias.
const antigas = (espaco: string) => [`read("team:${espaco}")`, `update("team:${espaco}")`, `delete("team:${espaco}")`];
const cat = (id: string, espaco_id: string, nome: string, pai_id: string | null = null, tipo: 'despesa' | 'receita' = 'despesa') => ({ id, espaco_id, nome, pai_id, tipo, cor: '#123456', icone: null, arquivada: false, permissoes: antigas(espaco_id) }) as unknown as Categoria & { permissoes: string[] };
const lanc = (id: string, espaco_id: string, categoria_id: string | null) => ({ id, espaco_id, dono_id: 'x', compartilhado: true, categoria_id, valor: -100, permissoes: antigas(espaco_id) }) as unknown as Lancamento & { permissoes: string[] };
function estado(): Estado {
  const linhas = Object.fromEntries(TABELAS_DE_LINHAS.map((t) => [t, []])) as unknown as Estado['linhas'];
  linhas.categorias = [
    cat('ali-casa', 'casa', 'Alimentação'), cat('mer-casa', 'casa', 'Mercado', 'ali-casa'), cat('sal-casa', 'casa', 'Salário', null, 'receita'),
    cat('ali-loja', 'loja', 'Alimentação'),
    cat('ali-caio', 'caio', 'alimentacao '), cat('mer-caio', 'caio', 'Mercado', 'ali-caio'), cat('ube-caio', 'caio', 'Uber'), cat('sal-caio', 'caio', 'Salário', null, 'despesa'),
  ];
  linhas.lancamentos = [lanc('l1', 'casa', 'mer-casa'), lanc('l2', 'caio', 'mer-caio'), lanc('l3', 'caio', 'ube-caio'), { ...lanc('l4', 'casa', null), permissoes: permissoesDaLinha({ espaco_id: 'casa' }) }];
  linhas.orcamentos = [{ id: 'o1', espaco_id: 'caio', dono_id: 'caio', compartilhado: true, nome: 'Comida', categoria_ids: ['ali-caio', 'mer-caio'], valor: 1, base: 'caixa', mes_inicio: '2026-01', mes_fim: null, permissoes: antigas('caio') } as never];
  return {
    times: [{ id: 'caio', nome: 'Caio', criado: '2026-03-01', prefs: {} }, { id: 'casa', nome: 'Casa', criado: '2026-01-01', prefs: {} }, { id: 'loja', nome: 'Loja', criado: '2026-02-01', prefs: {} }],
    membros: [
      { id: 'm1', time: 'casa', pessoa: 'ana', nome: 'Ana', papeis: ['owner'], confirmado: true }, { id: 'm2', time: 'casa', pessoa: 'caio', nome: 'Caio', papeis: [], confirmado: true },
      { id: 'm3', time: 'loja', pessoa: 'ana', nome: 'Ana', papeis: ['owner'], confirmado: true }, { id: 'm4', time: 'caio', pessoa: 'caio', nome: 'Caio', papeis: ['owner'], confirmado: true },
      { id: 'm5', time: 'loja', pessoa: 'zeca', nome: 'Zeca', papeis: [], confirmado: false },
    ],
    pessoas: [], linhas,
    servidor: [{ tabela: 'ia_config', id: 'cfg-caio', espaco_id: 'caio' }, { tabela: 'ia_config', id: 'cfg-casa', espaco_id: 'casa' }, { tabela: 'ia_tokens', id: 't1', espaco_id: 'casa' }],
  };
}
const ops = (p: ReturnType<typeof planejarFamilia>) => p.grupos.flatMap((g) => g.ops);
const linha = <T>(os: Operacao[], id: string) => (os.find((o) => o.acao !== 'excluir' && o.linha.id === id) as { linha: T } | undefined)?.linha;

test('família: cria o time, dá os papéis e as cores, e quem criou o primeiro espaço é a dona', () => {
  const p = planejarFamilia(estado(), () => 'fam');
  assert.deepEqual([p.familia.id, p.familia.criar, p.familia.dono], ['fam', true, 'ana']);
  assert.deepEqual(p.membros.filter((m) => m.time === 'fam').map((m) => [m.pessoa, m.papeis]), [['ana', ['owner', 'mexer']], ['caio', ['mexer']]]);
  // Quem já participa do espaço de outra pessoa continua podendo mexer, a não ser que se peça só ver. Convite não aceito fica como está.
  assert.deepEqual(p.membros.filter((m) => m.time === 'casa').map((m) => [m.pessoa, m.membro, m.papeis]), [['ana', 'm1', ['owner', 'mexer']], ['caio', 'm2', ['mexer']]]);
  assert.ok(!planejarFamilia(estado(), () => 'fam', 'ver').membros.some((m) => m.time === 'casa' && m.pessoa === 'caio'));
  assert.ok(!p.membros.some((m) => m.pessoa === 'zeca'));
  assert.deepEqual(p.pessoas.map((g) => [g.id, g.cor]), [['ana', '#1e88e5'], ['caio', '#e91e63']]);
  assert.deepEqual(p.prefs.find((x) => x.time === 'caio')!.prefs, { familia: 'fam', dono: 'caio' });
});

test('família: categorias de mesmo nome viram uma, as referências mudam e a sem par fica para conferir', () => {
  const p = planejarFamilia(estado(), () => 'fam'), os = ops(p);
  const ali = linha<Categoria>(os, 'ali-casa')!, mer = linha<Categoria>(os, 'mer-casa')!;
  assert.deepEqual([ali.espaco_id, ali.espacos, mer.espacos, mer.pai_id], ['fam', [], ['casa', 'caio'], 'ali-casa']);
  // Salário de receita e de despesa não se juntam.
  assert.deepEqual([linha<Categoria>(os, 'sal-casa')!.espacos, linha<Categoria>(os, 'sal-caio')!.espacos], [['casa'], ['caio']]);
  assert.deepEqual(p.resumo.conferir.sort(), ['Salário (Caio)', 'Uber (Caio)']);
  const e = estado(); e.linhas.categorias.push(cat('fil', 'caio', 'Outros', 'ube-caio'), cat('out', 'caio', 'Outros', 'ali-caio'));
  assert.deepEqual(planejarFamilia(e, () => 'fam').resumo.conferir.sort(), ['Alimentação > Outros (Caio)', 'Salário (Caio)', 'Uber (Caio)'], 'a filha da Uber segue a mãe');
  assert.equal(linha<Lancamento>(os, 'l2')!.categoria_id, 'mer-casa');
  assert.deepEqual(linha<{ categoria_ids: string[]; espacos: string[] }>(os, 'o1'), { ...linha(os, 'o1')!, categoria_ids: ['ali-casa', 'mer-casa'], espacos: [] });
  assert.deepEqual(os.filter((o) => o.acao === 'excluir').map((o) => (o as { id: string }).id).sort(), ['ali-caio', 'ali-loja', 'mer-caio']);
  assert.equal(p.grupos.at(-1)!.nome, 'categorias repetidas', 'apaga só no fim');
  assert.ok(!os.some((o) => o.acao !== 'excluir' && o.linha.id === 'l4'), 'linha já no formato novo não muda');
  assert.deepEqual(p.servidor, [{ tabela: 'ia_config', id: 'cfg-casa', espaco_id: 'fam' }, { tabela: 'ia_tokens', id: 't1', espaco_id: 'fam' }]);
});

test('família: rodar de novo depois de gravar não muda nada', () => {
  const antes = estado(), p = planejarFamilia(antes, () => 'fam'), depois = structuredClone(antes);
  depois.times.push({ id: 'fam', nome: 'Família', criado: '2026-12-14', prefs: { tipo: 'familia' } });
  for (const x of p.prefs) depois.times.find((t) => t.id === x.time)!.prefs = x.prefs;
  for (const m of p.membros) { const a = depois.membros.find((y) => y.id === m.membro); if (a) a.papeis = m.papeis; else depois.membros.push({ id: `n-${m.time}-${m.pessoa}`, time: m.time, pessoa: m.pessoa, nome: m.pessoa, papeis: m.papeis, confirmado: true }); }
  depois.pessoas = p.pessoas;
  for (const o of ops(p)) {
    const t = depois.linhas[o.tabela] as { id: string; permissoes: string[] }[], i = t.findIndex((l) => l.id === (o.acao === 'excluir' ? o.id : o.linha.id));
    if (o.acao === 'excluir') t.splice(i, 1); else t[i] = { ...o.linha, permissoes: permissoesDaLinha(o.linha) };
  }
  depois.servidor = depois.servidor.map((x) => p.servidor.find((y) => y.id === x.id) ?? x);
  const de_novo = planejarFamilia(depois, () => 'outra');
  assert.deepEqual([de_novo.familia.criar, de_novo.prefs, de_novo.membros, de_novo.pessoas, de_novo.grupos, de_novo.servidor], [false, [], [], [], [], []]);
});

test('família: linha particular para tudo, em vez de abrir para o espaço', () => {
  const e = estado(); e.linhas.lancamentos.push({ ...lanc('p', 'casa', null), compartilhado: false });
  assert.throws(() => planejarFamilia(e, () => 'fam'), /particulares/);
});
