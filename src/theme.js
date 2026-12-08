// Paleta do CIRA — igual ao site (zinc escuro + âmbar)
export const C = {
  bg: '#09090b',
  card: '#18181b',
  card2: '#27272a',
  border: '#27272a',
  border2: '#3f3f46',
  text: '#ffffff',
  text2: '#a1a1aa',
  text3: '#71717a',
  amber: '#f59e0b',
  amberDark: '#b45309',
  amberSoft: 'rgba(245,158,11,0.12)',
  green: '#10b981',
  greenSoft: 'rgba(16,185,129,0.15)',
  red: '#ef4444',
  redSoft: 'rgba(239,68,68,0.15)',
  blue: '#3b82f6',
  blueSoft: 'rgba(59,130,246,0.15)',
};

export const S = {
  pad: 16,
  radius: 14,
  radiusSm: 10,
};

export const EVENT_STATUS = {
  active: { label: 'Ativo', color: C.green, bg: C.greenSoft },
  postponed: { label: 'Adiado', color: C.amber, bg: C.amberSoft },
  canceled: { label: 'Cancelado', color: C.red, bg: C.redSoft },
};

export const ALL_RANKS = [
  '1. Capitão',
  '2. Tenente',
  '3. Alféres',
  '4. Chefe',
  '5. 1º Sargento',
  '6. 2º Sargento',
  '7. Furriel',
  '8. Cabo',
  '9. Soldado',
  '10. Recruta',
  '11. Convidado / Externo',
];

export const ACCESS_ROLES = ['Convidado', 'Operador', 'Tenente', 'Capitão', 'Comandante', 'Site Admin'];
