// Salvar arquivo, compartilhar e imprimir. No navegador, ele mesmo faz; no app do Android, quem faz é o SistemaPlugin.
import { registerPlugin } from '@capacitor/core';
import { nativo } from './aparelho.ts';

interface Sistema {
  salvar(x: { nome: string; texto: string; tipo: string }): Promise<{ salvo: boolean }>;
  compartilhar(x: { titulo: string; texto: string }): Promise<void>;
  imprimir(x: { nome: string }): Promise<void>;
}
const sistema = nativo ? registerPlugin<Sistema>('Sistema') : null;

/** Devolve false quando a pessoa desistiu de salvar. */
export async function salvarArquivo(nome: string, texto: string, tipo = 'text/csv'): Promise<boolean> {
  if (sistema) return (await sistema.salvar({ nome, texto, tipo })).salvo;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: `${tipo};charset=utf-8` })); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}
export const podeCompartilhar = nativo || 'share' in navigator;
export async function compartilhar(titulo: string, texto: string, url: string) {
  if (sistema) await sistema.compartilhar({ titulo, texto: `${texto} ${url}` });
  else await navigator.share({ title: titulo, text: texto, url }).catch(() => {}); // desistir não é erro
}
export const imprimir = (nome: string) => { if (sistema) void sistema.imprimir({ nome }); else print(); };
