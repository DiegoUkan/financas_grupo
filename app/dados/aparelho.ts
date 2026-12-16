// O que só existe no app do Android: ler os avisos que os bancos mandam. No navegador, `aparelho` é null.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { BANCO_DO_APP, type Aviso } from '../../dominio/notificacao.ts';

/**
 * `ligado`: o celular tem o passe para lançar sozinho no servidor, mesmo com o app fechado.
 * `final`: os 4 últimos caracteres desse token, para achá-lo em Ajustes. `ultimo`: quando o servidor respondeu a última vez.
 * `bateria`: o Android não segura o app para poupar bateria. `avisar`: pode mostrar o aviso de "lançado".
 */
export type EstadoAparelho = { permitido: boolean; apps: string[]; ligado: boolean; final: string | null; ultimo: number | null; sozinho: boolean; bateria: boolean; avisar: boolean };

export interface Aparelho {
  estado(): Promise<EstadoAparelho>;
  pedirPermissao(): Promise<void>;
  abrirDadosDoApp(): Promise<void>;
  /** Pede ao Android para não pôr o app para dormir. Sem isso, alguns celulares só entregam os avisos quando o app abre. */
  pedirBateria(): Promise<void>;
  /** Android 13 em diante: pede para mostrar o aviso de "lançado". */
  pedirAvisar(): Promise<{ avisar: boolean }>;
  apps(): Promise<{ apps: { id: string; nome: string }[] }>;
  escolher(x: { apps: string[] }): Promise<void>;
  pendentes(): Promise<{ avisos: Aviso[] }>;
  remover(x: { ids: string[] }): Promise<void>;
  /** Guarda o passe (token só de lançar) para o celular falar com o servidor sozinho. */
  ligar(x: { endpoint: string; projeto: string; token: string }): Promise<void>;
  /** O que a tela decide e o celular precisa saber quando ela está fechada. */
  ajustar(x: { sozinho: boolean; lembradas: Record<string, string> }): Promise<void>;
  /** Manda agora o que estiver esperando. `ok` falso: algo ficou sem resposta (sem internet ou servidor fora do ar). */
  enviar(): Promise<{ ok: boolean }>;
  limpar(): Promise<void>;
  addListener(evento: 'novo', f: () => void): Promise<PluginListenerHandle>;
  /** Tocou no aviso de "lançado" ou "para conferir": a tela vai para a rota. */
  addListener(evento: 'abrir', f: (x: { rota: string }) => void): Promise<PluginListenerHandle>;
}

export const nativo = Capacitor.isNativePlatform();
// Na demonstração, um aparelho de mentira deixa ver e testar a tela no navegador.
export const aparelho: Aparelho | null = nativo ? registerPlugin<Aparelho>('Notificacoes') : import.meta.env.DEV && import.meta.env.MODE === 'demo' ? (await import('./aparelho-simulado.ts')).simulado() : null;

export const nomeDoApp = (a: { app: string; nomeApp: string }) => BANCO_DO_APP[a.app] ?? a.nomeApp;
export const nomeDoPacote = (id: string, nome: string) => BANCO_DO_APP[id] ?? nome;
