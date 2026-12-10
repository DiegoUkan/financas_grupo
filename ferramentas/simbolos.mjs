// Gera app/ui/simbolos.ts só com os ícones usados. Uso: node ferramentas/simbolos.mjs <pasta do @material-symbols/svg-400>
import fs from 'node:fs';
import path from 'node:path';

const INTERFACE = `dashboard account_balance payments credit_card percent target query_stats donut_small sell settings menu chevron_left chevron_right keyboard_arrow_down more_horiz add open_in_new search check schedule close edit delete person group lock logout dark_mode light_mode sync cloud_off download upload arrow_upward arrow_downward trending_down trending_up remove calendar_month receipt_long swap_horiz undo lightbulb filter_alt visibility visibility_off warning info expand_content repeat event key account_balance_wallet arrow_back done_all history check_circle error send stacks notifications smart_toy content_copy play_arrow lock_open palette archive unarchive contrast`.split(' ');
// Também servem para categorias e metas; a pessoa escolhe nesta lista.
const CATEGORIAS = `restaurant home directions_car medical_services school sports_esports church checkroom handyman gavel category work redeem savings shopping_cart lunch_dining real_estate_agent storefront water_drop bolt local_fire_department wifi local_gas_station build local_parking directions_bus local_pharmacy local_hospital favorite attractions flight subscriptions volunteer_activism person brush mobile payments celebration trending_up pets child_care fitness_center movie cake book chair toys diamond local_laundry_service local_atm coffee music_note beach_access park two_wheeler local_shipping computer cleaning_services`.split(' ');

const pasta = path.join(process.argv[2], 'rounded');
const ler = (n, fill) => {
  const svg = fs.readFileSync(path.join(pasta, `${n}${fill ? '-fill' : ''}.svg`), 'utf8');
  return [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('');
};
const bloco = (nome, lista, fill) => `export const ${nome} = {\n${lista.map((n) => `  ${n}: '${ler(n, fill)}',`).join('\n')}\n} as const;\n`;
fs.writeFileSync('app/ui/simbolos.ts', `// Gerado por ferramentas/simbolos.mjs. Material Symbols Rounded, Google, licença Apache 2.0.\n${bloco('SIMBOLOS', INTERFACE, false)}\n${bloco('CHEIOS', CATEGORIAS, true)}`);
console.log(`${INTERFACE.length + CATEGORIAS.length} ícones`);
