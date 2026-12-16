import type { Aviso } from '../../dominio/notificacao.ts';
import type { Aparelho } from './aparelho.ts';

export function simulado(): Aparelho {
  const agora = Date.now(), h = 3_600_000, nu = { app: 'com.nu.production', nomeApp: 'Nu' }, it = { app: 'com.itau', nomeApp: 'Itaú' };
  let permitido = localStorage.getItem('demo-avisos') !== 'nao', apps = ['com.nu.production', 'com.itau'];
  let avisos: Aviso[] = JSON.parse(sessionStorage.getItem('demo-avisos') ?? 'null') ?? [
    { ...nu, id: 'a1', titulo: 'Compra no crédito aprovada', texto: 'Compra de R$ 64,90 APROVADA em FARMACIA BOA VIDA para o cartão com final 4821.', quando: agora - 2 * h },
    { ...nu, id: 'a2', titulo: 'Pix recebido', texto: 'Você recebeu um Pix de R$ 150,00 de Marcos Lima.', quando: agora - 5 * h },
    { ...it, id: 'a3', titulo: 'Itaú', texto: 'Compra aprovada no cartão final 9090: R$ 212,35 em POSTO AVENIDA às 18:20.', quando: agora - 20 * h },
    { ...nu, id: 'a4', titulo: 'Fatura', texto: 'Sua fatura fechou em R$ 1.240,00.', quando: agora - 30 * h },
  ];
  const guardar = () => sessionStorage.setItem('demo-avisos', JSON.stringify(avisos));
  return {
    estado: async () => ({ permitido, apps, ligado: false, final: null, ultimo: null, sozinho: localStorage.getItem('avisos-sozinho') === 'sim', bateria: true, avisar: true }), pedirPermissao: async () => { permitido = true; localStorage.removeItem('demo-avisos'); }, abrirDadosDoApp: async () => {},
    pedirBateria: async () => {}, pedirAvisar: async () => ({ avisar: true }), ligar: async () => {}, ajustar: async () => {}, enviar: async () => ({ ok: true }),
    apps: async () => ({ apps: [{ id: 'com.nu.production', nome: 'Nu' }, { id: 'com.itau', nome: 'Itaú' }, { id: 'br.com.intermedium', nome: 'Inter' }, { id: 'com.android.chrome', nome: 'Chrome' }, { id: 'com.whatsapp', nome: 'WhatsApp' }, { id: 'com.picpay', nome: 'PicPay' }] }),
    escolher: async (x) => { apps = x.apps; }, pendentes: async () => ({ avisos }), remover: async ({ ids }) => { avisos = avisos.filter((a) => !ids.includes(a.id)); guardar(); },
    limpar: async () => { avisos = []; apps = []; guardar(); }, addListener: async () => ({ remove: async () => {} }),
    // As respostas do assistente na demonstração usam as notificações do navegador, como no site.
    mostrarIa: async () => ({ mostrado: false }), limparIa: async () => {}, respostasGuardadas: async () => ({ respostas: [] }),
  };
}
