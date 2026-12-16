// Gera app/ui/simbolos.ts só com os ícones usados.
// Uso: node ferramentas/simbolos.mjs <@material-symbols/svg-400> <@material-design-icons/svg> <@mdi/svg>  (as pastas dos pacotes)
import fs from 'node:fs';
import path from 'node:path';

const INTERFACE = `dashboard account_balance payments credit_card percent target query_stats donut_small sell settings menu chevron_left chevron_right keyboard_arrow_down more_horiz more_vert add open_in_new search check schedule close edit delete person group lock logout dark_mode light_mode sync cloud_off download upload arrow_upward arrow_downward call_received call_made trending_down trending_up remove calendar_month receipt_long swap_horiz undo lightbulb filter_alt visibility visibility_off warning info expand_content repeat event key account_balance_wallet arrow_back done_all history check_circle error send stacks notifications smart_toy content_copy play_arrow lock_open palette archive unarchive contrast event_upcoming currency_exchange splitscreen_vertical_add star image rule money_off bar_chart tune mic stop`.split(' ');
// Também servem para categorias e metas; a pessoa escolhe nesta lista. São os desenhos do Minhas Finanças: Material clássico, cheio.
const CATEGORIAS = `restaurant home directions_car medical_services school sports_esports church checkroom handyman gavel category work redeem savings shopping_cart lunch_dining real_estate_agent storefront water_drop bolt local_fire_department wifi local_gas_station build local_parking directions_bus local_pharmacy local_hospital favorite attractions flight subscriptions volunteer_activism person brush mobile payments celebration trending_up pets child_care fitness_center movie cake book chair toys diamond local_laundry_service local_atm coffee music_note beach_access park two_wheeler local_shipping computer cleaning_services description pentagon sports_soccer group memory smartphone card_giftcard nature content_cut paid replay forum fastfood account_balance bookmark store flight_takeoff circle percent hardware engineering tune credit_card star phone_iphone handshake account_balance_wallet`.split(' ');
// Os que no Minhas Finanças vêm da coleção Material Design Icons, com o nome dela.
const MDI = `silverware-variant food-apple food-fork-drink hammer broom swap-horizontal-variant package-variant-closed account-hard-hat triangle cat stethoscope pill glass-wine pine-tree`.split(' ');
const TROCAS = { church: 'mdi:church', percent: 'mdi:percent', coffee: 'mdi:coffee', credit_card: 'mdi:credit-card', mobile: 'smartphone', paid: 'contorno:paid', description: 'mdi:file-document', group: 'mdi:account-multiple' };

/** Seis pontas finas, que nenhuma das coleções tem. */
const ASTERISCO = [0, 60, 120].map((g) => { const r = (g * Math.PI) / 180, p = [[-1, -8], [1, -8], [1, 8], [-1, 8]].map(([x, y]) => `${(12 + x * Math.cos(r) - y * Math.sin(r)).toFixed(2)} ${(12 + x * Math.sin(r) + y * Math.cos(r)).toFixed(2)}`); return `M${p.join('L')}Z`; }).join('');

const [simbolos, classico, mdi] = process.argv.slice(2), texto = (...p) => fs.readFileSync(path.join(...p), 'utf8');
/** Círculos, retângulos e polígonos também viram caminho, para o ícone ser um texto só. */
function caminho(svg) {
  const n = (a, k, p = 0) => Number(new RegExp(`\\b${k}="([^"]+)"`).exec(a)?.[1] ?? p);
  return [...svg.matchAll(/<(path|circle|rect|polygon|ellipse)\b([^>]*)>/g)].filter(([, , a]) => !/fill="none"/.test(a)).map(([, t, a]) => {
    if (t === 'path') return /\bd="([^"]+)"/.exec(a)[1];
    if (t === 'polygon') return `M${/points="([^"]+)"/.exec(a)[1].trim()}Z`;
    if (t === 'rect') { const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => n(a, k)); return `M${x} ${y}h${w}v${h}h${-w}Z`; }
    const rx = n(a, t === 'circle' ? 'r' : 'rx'), ry = n(a, t === 'circle' ? 'r' : 'ry');
    return `M${n(a, 'cx') - rx} ${n(a, 'cy')}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
  }).join('');
}
const daCategoria = (nome) => { const [de, n] = (TROCAS[nome] ?? nome).split(':').length === 2 ? TROCAS[nome].split(':') : ['cheio', TROCAS[nome] ?? nome]; return caminho(de === 'mdi' ? texto(mdi, 'svg', `${n}.svg`) : texto(classico, de === 'contorno' ? 'outlined' : 'filled', `${n}.svg`)); };
const bloco = (nome, lista, ler) => `export const ${nome} = {\n${lista.map((n) => `  ${n.replaceAll('-', '_')}: '${ler(n)}',`).join('\n')}\n} as const;\n`;
fs.writeFileSync('app/ui/simbolos.ts', `// Gerado por ferramentas/simbolos.mjs.
// SIMBOLOS: Material Symbols Rounded, Google, licença Apache 2.0.
// CHEIOS: Material Icons, Google, e Material Design Icons, Pictogrammers, licença Apache 2.0.
${bloco('SIMBOLOS', INTERFACE, (n) => caminho(texto(simbolos, 'rounded', `${n}.svg`)))}
${bloco('CHEIOS', [...CATEGORIAS, ...MDI, 'asterisk'], (n) => (n === 'asterisk' ? ASTERISCO : MDI.includes(n) ? caminho(texto(mdi, 'svg', `${n}.svg`)) : daCategoria(n)))}`);
console.log(`${INTERFACE.length + CATEGORIAS.length + MDI.length} ícones`);
