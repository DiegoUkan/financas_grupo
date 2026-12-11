// Logotipos oficiais dos bancos, dos vales e das bandeiras. As marcas são dos seus donos; aqui só identificam a conta.
const arquivos = import.meta.glob<string>('./logos/*', { eager: true, query: '?url', import: 'default' });
export const LOGOS: Record<string, string> = Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k.split('/').pop()!.split('.')[0]!, v]));
