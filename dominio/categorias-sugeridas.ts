export const CORES = ['#7e57c2', '#3f51b5', '#1e88e5', '#29b6f6', '#00acc1', '#00897b', '#43a047', '#7cb342', '#ffb300', '#fb8c00', '#f4511e', '#e53935', '#d81b60', '#8e24aa', '#6d4c41', '#546e7a'] as const;

type Filha = [nome: string, icone: string];
export const CATEGORIAS_SUGERIDAS: { tipo: 'receita' | 'despesa'; nome: string; cor: string; icone: string; filhas: Filha[] }[] = [
  { tipo: 'despesa', nome: 'Alimentação', cor: '#7e57c2', icone: 'restaurant', filhas: [['Mercado', 'shopping_cart'], ['Restaurante e lanche', 'lunch_dining']] },
  { tipo: 'despesa', nome: 'Moradia', cor: '#ffb300', icone: 'home', filhas: [['Aluguel ou financiamento', 'real_estate_agent'], ['Condomínio', 'storefront'], ['Água', 'water_drop'], ['Energia', 'bolt'], ['Gás', 'local_fire_department'], ['Internet', 'wifi']] },
  { tipo: 'despesa', nome: 'Transporte', cor: '#1e88e5', icone: 'directions_car', filhas: [['Combustível', 'local_gas_station'], ['Manutenção', 'build'], ['Estacionamento', 'local_parking'], ['Aplicativo e ônibus', 'directions_bus']] },
  { tipo: 'despesa', nome: 'Saúde', cor: '#e53935', icone: 'medical_services', filhas: [['Farmácia', 'local_pharmacy'], ['Consultas e exames', 'local_hospital'], ['Plano de saúde', 'favorite']] },
  { tipo: 'despesa', nome: 'Educação', cor: '#00897b', icone: 'school', filhas: [] },
  { tipo: 'despesa', nome: 'Lazer', cor: '#3f51b5', icone: 'sports_esports', filhas: [['Passeios', 'attractions'], ['Viagem', 'flight'], ['Assinaturas', 'subscriptions']] },
  { tipo: 'despesa', nome: 'Igreja', cor: '#00acc1', icone: 'church', filhas: [['Dízimo', 'volunteer_activism'], ['Oferta', 'savings']] },
  { tipo: 'despesa', nome: 'Pessoal', cor: '#d81b60', icone: 'person', filhas: [['Roupas', 'checkroom'], ['Beleza', 'brush'], ['Presentes', 'redeem']] },
  { tipo: 'despesa', nome: 'Serviços', cor: '#fb8c00', icone: 'handyman', filhas: [['Celular', 'mobile']] },
  { tipo: 'despesa', nome: 'Impostos e taxas', cor: '#6d4c41', icone: 'gavel', filhas: [] },
  { tipo: 'despesa', nome: 'Outros', cor: '#546e7a', icone: 'category', filhas: [] },
  { tipo: 'receita', nome: 'Salário', cor: '#43a047', icone: 'work', filhas: [['Adiantamento', 'payments'], ['13º e férias', 'celebration']] },
  { tipo: 'receita', nome: 'Benefícios', cor: '#7cb342', icone: 'redeem', filhas: [] },
  { tipo: 'receita', nome: 'Rendimentos', cor: '#1e88e5', icone: 'trending_up', filhas: [] },
  { tipo: 'receita', nome: 'Serviços prestados', cor: '#fb8c00', icone: 'handyman', filhas: [] },
  { tipo: 'receita', nome: 'Outros', cor: '#546e7a', icone: 'category', filhas: [] },
];
