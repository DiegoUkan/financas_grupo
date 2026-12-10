// npm run importar:conferir -- extrato.csv despesas.csv
// Só lê e mostra o resumo. Não grava nada e não envia nada para lugar nenhum.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { reais } from '../dominio/lancamento.ts';
import { combinar, type Importado } from './minhas-financas.ts';
import { juntarArquivos } from './preparar.ts';

const arquivos = process.argv.slice(2);
if (!arquivos.length) { console.error('Informe os arquivos CSV.'); process.exit(1); }

const { extrato, despesas, tipadas } = juntarArquivos(arquivos.map((a) => readFileSync(a, 'utf8')), arquivos.map((a) => path.basename(a)));
const itens = combinar(extrato, despesas, tipadas);
const linha = (i: Importado) => `  ${i.vence_em}  ${reais(i.valor).padStart(14)}  ${i.descricao}${i.parcelas ? ` ${i.parcela}/${i.parcelas}` : ''}  [${i.conta}${i.conta_destino ? ` → ${i.conta_destino}` : ''}]`;
console.log(`${itens.length} lançamentos`);
for (const tipo of ['receita', 'despesa', 'pagamento_fatura', 'transferencia', 'indefinido'] as const) {
  const l = itens.filter((i) => i.tipo === tipo);
  if (l.length) console.log(`  ${tipo.padEnd(17)} ${String(l.length).padStart(4)}  ${reais(l.reduce((s, i) => s + i.valor, 0)).padStart(14)}`);
}
const listar = (titulo: string, l: Importado[]) => { if (l.length) console.log(`\n${titulo}\n${l.map(linha).join('\n')}`); };
listar('Deduzidos, para confirmar:', itens.filter((i) => i.confirmar));
listar('Compras divididas:', itens.filter((i) => i.divisao));
listar('Faturas pagas (faltam as compras do cartão):', itens.filter((i) => i.tipo === 'pagamento_fatura'));
const hoje = new Date().toLocaleDateString('sv-SE');
listar('Vencidos e não pagos:', itens.filter((i) => !i.efetivado_em && i.vence_em < hoje));
