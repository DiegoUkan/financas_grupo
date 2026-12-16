// Versão do app: o que o site tem de novo e se dá para trocar só a tela ou se precisa do APK novo.

/** O `versao.json` que acompanha cada montagem do app (vite.config.ts). */
export type Versao = {
  /** Impressão de todos os arquivos: muda quando qualquer um muda. */
  versao: string;
  /** Quando foi montada, em ISO. Só se oferece a mais nova. */
  data: string;
  /** Impressão da parte Android. Tela nova com Android diferente só roda num APK novo. */
  nativo: string | null;
  /** O site tem o APK montado junto, em /Financas.apk. */
  apk?: boolean;
  /** Caminho, tamanho em bytes e SHA-256 de cada arquivo. */
  arquivos: [string, number, string][];
};

export type Novidade = 'nada' | 'tela' | 'app';

/** `tela`: baixa e recarrega. `app`: a parte Android mudou e só um APK novo traz. */
export function comparar(local: Versao, remota: Versao): Novidade {
  if (remota.versao === local.versao || remota.data <= local.data) return 'nada';
  return remota.nativo && remota.nativo === local.nativo ? 'tela' : 'app';
}

/** "16/12 às 01:31", na hora de Brasília. */
export const quando = (iso: string) => {
  const d = new Date(iso), f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', ...o });
  return Number.isNaN(d.getTime()) ? '' : `${f({ day: '2-digit', month: '2-digit', year: 'numeric' })} às ${f({ hour: '2-digit', minute: '2-digit' })}`;
};
