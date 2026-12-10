// No app do Android: a cor da hora, da bateria e dos botões do sistema acompanha o que está atrás deles.
import { SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';

export function cuidarDasBarras() {
  const doSistema = matchMedia('(prefers-color-scheme: dark)'), larga = matchMedia('(min-width: 48rem)'), regua = document.createElement('i');
  regua.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;height:env(safe-area-inset-top)';
  document.documentElement.append(regua);
  let antes = '';
  const ajustar = () => {
    const tema = document.documentElement.dataset.tema, escuro = tema ? tema === 'escuro' : doSistema.matches;
    // Em aparelhos com o navegador interno antigo, o app não passa por baixo das barras: elas ficam azuis, e o branco serve.
    const porBaixo = regua.offsetHeight > 0, cor = (b: boolean) => (b ? SystemBarsStyle.Dark : SystemBarsStyle.Light);
    const hora = cor(!porBaixo || escuro || !larga.matches), botoes = cor(!porBaixo || escuro);
    if (antes === hora + botoes) return;
    antes = hora + botoes;
    SystemBars.setStyle({ bar: SystemBarType.StatusBar, style: hora }); SystemBars.setStyle({ bar: SystemBarType.NavigationBar, style: botoes });
  };
  doSistema.addEventListener('change', ajustar); larga.addEventListener('change', ajustar);
  new MutationObserver(ajustar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
  new ResizeObserver(ajustar).observe(regua);
  ajustar();
}
