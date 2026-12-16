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
  /** Android 13 em diante: pede para mostrar o aviso de "lançado" e as respostas do assistente. `semAjustes`: se o Android já não pergunta, não abre a tela das notificações. */
  pedirAvisar(x?: { semAjustes?: boolean }): Promise<{ avisar: boolean }>;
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
  /**
   * Resposta do assistente numa notificação, só com o app por trás (`mostrado` falso com ele na frente). Cada opção vira um
   * botão; `escrever` abre a caixa de resposta do próprio Android. `confirmar`: os botões confirmam ou cancelam o pedido.
   */
  mostrarIa(x: { sessao: string; titulo: string; texto: string; rota: string; opcoes: { texto: string; escrever: boolean }[]; confirmar?: { acao: string; verbo: string } }): Promise<{ mostrado: boolean }>;
  /** A conversa foi aberta: a notificação dela sai da barra. */
  limparIa(x: { sessao: string }): Promise<void>;
  /** Respostas dadas na notificação com o app fechado. Saem da lista ao ler. */
  respostasGuardadas(): Promise<{ respostas: RespostaDeFora[] }>;
  addListener(evento: 'novo', f: () => void): Promise<PluginListenerHandle>;
  /** Tocou num botão (ou escreveu) na notificação do assistente. */
  addListener(evento: 'responder', f: (x: RespostaDeFora) => void): Promise<PluginListenerHandle>;
  /** Tocou no aviso de "lançado" ou "para conferir": a tela vai para a rota. */
  addListener(evento: 'abrir', f: (x: { rota: string }) => void): Promise<PluginListenerHandle>;
}

/** Resposta dada fora da conversa: na notificação ou no aviso dentro do app. `acao`: confirmou (ou não) um pedido. */
export type RespostaDeFora = { sessao: string; texto: string } | { sessao: string; acao: string; sim: boolean };

export const nativo = Capacitor.isNativePlatform();
// Na demonstração, um aparelho de mentira deixa ver e testar a tela no navegador.
export const aparelho: Aparelho | null = nativo ? registerPlugin<Aparelho>('Notificacoes') : import.meta.env.DEV && import.meta.env.MODE === 'demo' ? (await import('./aparelho-simulado.ts')).simulado() : null;

export const nomeDoApp = (a: { app: string; nomeApp: string }) => BANCO_DO_APP[a.app] ?? a.nomeApp;
export const nomeDoPacote = (id: string, nome: string) => BANCO_DO_APP[id] ?? nome;
