// Paleta do CIRA — o site tem um só tema (zinc escuro + âmbar).
// A app tem três: escuro, claro e automático (segue o telemóvel).
//
// COMO FUNCIONA
// Cada ecrã declara os estilos com `makeStyles(() => ({...}))`, que cria o
// StyleSheet com as cores do tema ativo. Ao mudar de tema, o App.js troca a
// `key` da árvore e tudo é redesenhado com os estilos novos.
//   `C` é um objeto Proxy: lê sempre as cores do tema ativo no momento.
// StyleSheet.create devolve objetos que o React Native congela: os estilos ficam
// em objetos normais (o React Native aceita objetos simples em style={}).
import { Appearance } from 'react-native';

const StyleSheet = {
  create: (obj) => {
    const out = {};
    for (const k in obj) out[k] = obj[k] && typeof obj[k] === 'object' ? Object.assign({}, obj[k]) : obj[k];
    return out;
  },
  flatten: (s) => (Array.isArray(s) ? Object.assign({}, ...s.filter(Boolean)) : s),
};
import AsyncStorage from '@react-native-async-storage/async-storage';

/* ---------------- PALETAS ---------------- */

export const DARK = {
  bg: '#09090b',
  card: '#18181b',
  card2: '#27272a',
  border: '#27272a',
  border2: '#3f3f46',
  text: '#ffffff',
  text2: '#a1a1aa',
  text3: '#8b8b94',
  amber: '#f59e0b',
  amberDark: '#b45309',
  amberSoft: 'rgba(245,158,11,0.12)',
  surface: '#27272a', // área de imagem/vídeo (fotos, miniaturas)
  green: '#10b981',
  onGreen: '#ffffff',
  greenSoft: 'rgba(16,185,129,0.15)',
  red: '#ef4444',
  redSoft: 'rgba(239,68,68,0.15)',
  blue: '#3b82f6',
  blueSoft: 'rgba(59,130,246,0.15)',
  overlay: 'rgba(0,0,0,0.85)',
  overlaySoft: 'rgba(0,0,0,0.05)', // realce suave (cabeçalho da app)
  iconBg: '#18181b',               // botão redondo com ícone
  onAccent: '#1c1207',             // texto sobre o âmbar (escuro: âmbar é claro)
  googleBg: '#ffffff',
  googleText: '#111111',
  statusBar: 'light',
};

// Claro: fundo quase branco, cartões brancos, texto zinc-900, âmbar mais escuro
// (o âmbar do tema escuro não se lê sobre branco).
export const LIGHT = {
  bg: '#f6f5f3',
  card: '#ffffff',
  card2: '#e8e6e1',
  border: '#e3e0da',
  border2: '#cfcac1',
  text: '#18181b',
  text2: '#52525b',
  text3: '#6f6f78',
  amber: '#b45309',
  amberDark: '#92400e',
  amberSoft: 'rgba(180,83,9,0.12)',
  surface: '#dcd9d3', // área de imagem/vídeo (cinza claro, não preto)
  green: '#047857',
  onGreen: '#ffffff',
  greenSoft: 'rgba(4,120,87,0.12)',
  red: '#dc2626',
  redSoft: 'rgba(220,38,38,0.12)',
  blue: '#1d4ed8',
  blueSoft: 'rgba(29,78,216,0.12)',
  overlay: 'rgba(24,24,27,0.55)',
  overlaySoft: 'rgba(24,24,27,0.045)',
  iconBg: '#eceae5',
  onAccent: '#ffffff',
  googleBg: '#ffffff',
  googleText: '#111111',
  statusBar: 'dark',
};

const PALETTES = { escuro: DARK, claro: LIGHT };

/* ---------------- ESTADO ---------------- */

const STORAGE_KEY = 'cira_theme_mode'; // 'auto' | 'claro' | 'escuro'

let mode = 'auto';      // escolha do utilizador
let active = 'escuro';  // tema realmente aplicado ('claro' ou 'escuro')

/** Tema efetivo (o que está a ser desenhado agora). */
export function getActiveTheme() {
  return active;
}

/** Escolha do utilizador: 'auto' | 'claro' | 'escuro'. */
export function getThemeMode() {
  return mode;
}

function systemScheme() {
  try {
    const s = Appearance.getColorScheme();
    return s === 'light' ? 'claro' : 'escuro';
  } catch (_) {
    return 'escuro';
  }
}

function resolveTheme(m) {
  return m === 'auto' ? systemScheme() : m;
}

/* ---------------- C (cores) ---------------- */

// Proxy: cada leitura vai buscar a cor ao tema ativo.
export const C = new Proxy({}, {
  get(_t, key) {
    const pal = PALETTES[active] || DARK;
    return pal[key];
  },
  has(_t, key) {
    return key in (PALETTES[active] || DARK);
  },
  ownKeys() {
    return Object.keys(PALETTES[active] || DARK);
  },
  getOwnPropertyDescriptor() {
    return { enumerable: true, configurable: true };
  },
});

/* ---------------- Estilos ---------------- */

/** Cria o StyleSheet já com as cores certas para o tema ativo. */
export function makeStyles(factory) {
  return StyleSheet.create(factory());
}

const listeners = new Set();

/** Quem quiser redesenhar quando o tema muda (App.js usa). */
export function subscribeTheme(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Aplica um tema. `novoMode` é 'auto' | 'claro' | 'escuro'.
 * Devolve o tema efetivo.
 */
export function applyTheme(novoMode) {
  mode = novoMode === 'claro' || novoMode === 'escuro' ? novoMode : 'auto';
  const next = resolveTheme(mode);
  active = next;
  listeners.forEach((fn) => { try { fn(active, mode); } catch (_) {} });
  return active;
}

/**
 * Aplica a escolha guardada. Chamar uma vez, depois do primeiro desenho
 * (num setTimeout), para o arranque nunca esperar pelo armazenamento:
 * o tema efetivo só muda se a escolha guardada for diferente do que já está.
 */
export async function initTheme() {
  let saved = null;
  try { saved = await AsyncStorage.getItem(STORAGE_KEY); } catch (_) { saved = null; }
  if (saved === 'claro' || saved === 'escuro' || saved === 'auto') {
    if (saved !== mode || resolveTheme(saved) !== active) applyTheme(saved);
  }
  return active;
}

/** Escolhe o tema e guarda a escolha. */
export async function setThemeMode(novoMode) {
  applyTheme(novoMode);
  try { await AsyncStorage.setItem(STORAGE_KEY, mode); } catch (_) {}
  return active;
}

// Segue o telemóvel enquanto a escolha for "automático".
let systemSub = null;
export function watchSystemTheme() {
  if (systemSub) return;
  try {
    systemSub = Appearance.addChangeListener(() => {
      if (mode !== 'auto') return;
      applyTheme('auto');
    });
  } catch (_) {}
}

/* ---------------- Resto ---------------- */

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
