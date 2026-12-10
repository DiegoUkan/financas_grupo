// O que só existe no app do Android: ler os avisos que os bancos mandam. No navegador, `aparelho` é null.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Aviso } from '../../dominio/notificacao.ts';

export interface Aparelho {
  estado(): Promise<{ permitido: boolean; apps: string[] }>;
  pedirPermissao(): Promise<void>;
  abrirDadosDoApp(): Promise<void>;
  apps(): Promise<{ apps: { id: string; nome: string }[] }>;
  escolher(x: { apps: string[] }): Promise<void>;
  pendentes(): Promise<{ avisos: Aviso[] }>;
  remover(x: { ids: string[] }): Promise<void>;
  limpar(): Promise<void>;
  addListener(evento: 'novo', f: () => void): Promise<PluginListenerHandle>;
}

export const nativo = Capacitor.isNativePlatform();
// Na demonstração, um aparelho de mentira deixa ver e testar a tela no navegador.
export const aparelho: Aparelho | null = nativo ? registerPlugin<Aparelho>('Notificacoes') : import.meta.env.DEV && import.meta.env.MODE === 'demo' ? (await import('./aparelho-simulado.ts')).simulado() : null;

/** Alguns apps de banco têm um nome diferente do banco no celular. */
const BANCO_DO_APP: Record<string, string> = { 'com.nu.production': 'Nubank', 'com.itau': 'Itaú', 'br.com.intermedium': 'Inter', 'com.santander.app': 'Santander', 'com.bradesco': 'Bradesco', 'br.com.bb.android': 'Banco do Brasil', 'br.com.gabba.Caixa': 'Caixa', 'com.c6bank.app': 'C6 Bank', 'com.mercadopago.wallet': 'Mercado Pago', 'com.picpay': 'PicPay', 'br.com.uol.ps.myaccount': 'PagBank' };
export const nomeDoApp = (a: { app: string; nomeApp: string }) => BANCO_DO_APP[a.app] ?? a.nomeApp;
export const nomeDoPacote = (id: string, nome: string) => BANCO_DO_APP[id] ?? nome;
