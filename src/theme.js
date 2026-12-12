// Paleta do CIRA — o site tem um só tema (zinc escuro + âmbar).
// A app tem três: escuro, claro e automático (segue o telemóvel).
//
// COMO FUNCIONA
// Cada ecrã declara os estilos com `StyleSheet.create(...)` a partir de `C`,
// por isso os estilos ficam presos às cores da altura em que o módulo carrega.
// Em vez de reescrever os 10 ecrãs, o tema faz duas coisas:
//   1. `C` é um objeto Proxy: lê sempre as cores do tema ativo no momento.
//   2. `applyTheme('claro'|'escuro')` volta a criar todos os StyleSheet a
//      partir do tema ativo (mexe nos `styles` que o StyleSheet guarda) e
//      rebenta a cache de `StyleSheet.create` para as criações futuras.
// Resultado: mudar de tema é imediato, sem reiniciar a app e sem tocar nos ecrãs.
import { Appearance, StyleSheet, Platform, UIManager } from 'react-native';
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
  text3: '#71717a',
  amber: '#f59e0b',
  amberDark: '#b45309',
  amberSoft: 'rgba(245,158,11,0.12)',
  surface: '#27272a', // área de imagem/vídeo (fotos, miniaturas)
  green: '#10b981',
  greenSoft: 'rgba(16,185,129,0.15)',
  red: '#ef4444',
  redSoft: 'rgba(239,68,68,0.15)',
  blue: '#3b82f6',
  blueSoft: 'rgba(59,130,246,0.15)',
  overlay: 'rgba(0,0,0,0.85)',
  onAccent: '#ffffff',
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
  text3: '#8a8a93',
  amber: '#b45309',
  amberDark: '#92400e',
  amberSoft: 'rgba(180,83,9,0.12)',
  surface: '#dcd9d3', // área de imagem/vídeo (cinza claro, não preto)
  green: '#047857',
  greenSoft: 'rgba(4,120,87,0.12)',
  red: '#dc2626',
  redSoft: 'rgba(220,38,38,0.12)',
  blue: '#1d4ed8',
  blueSoft: 'rgba(29,78,216,0.12)',
  overlay: 'rgba(24,24,27,0.55)',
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

/* ---------------- StyleSheet: recriar com o tema novo ---------------- */

// Guarda os argumentos de cada StyleSheet.create e o objeto devolvido.
const registry = [];
const realCreate = StyleSheet.create.bind(StyleSheet);
let cacheCleared = false;

StyleSheet.create = function patchedCreate(...args) {
  const obj = realCreate(...args);
  registry.push({ args, obj });
  return obj;
};

/**
 * Substitui, dentro de um valor de estilo, tudo o que aponta para a paleta
 * antiga por um valor novo calculado com a paleta atual. Os valores das cores
 * são únicos dentro da paleta, por isso a substituição é segura.
 */
function rethemeValue(v) {
  if (typeof v === 'string') {
    for (const key of Object.keys(DARK)) {
      const old = DARK[key];
      const now = C[key];
      if (typeof old === 'string' && typeof now === 'string' && v === old) return now;
    }
    return v;
  }
  if (Array.isArray(v)) return v.map(rethemeValue);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) out[k] = rethemeValue(v[k]);
    return out;
  }
  return v;
}

function rebuildAllStyles() {
  // 1. volta a calcular as definições com a paleta ativa
  for (const entry of registry) {
    const flat = {};
    for (const arg of entry.args) {
      if (arg && typeof arg === 'object') Object.assign(flat, arg);
    }
    const fresh = {};
    for (const name of Object.keys(flat)) fresh[name] = rethemeValue(flat[name]);
    const rebuilt = realCreate(fresh);
    // 2. escreve nos mesmos objetos que os componentes já usam
    for (const name of Object.keys(rebuilt)) {
      entry.obj[name] = rebuilt[name];
    }
  }
}

/** Cria o StyleSheet já com as cores certas para o tema ativo. */
export function makeStyles(factory) {
  return StyleSheet.create(rethemeValue(factory()));
}

function clearStyleSheetCache() {
  if (cacheCleared) return;
  cacheCleared = true;
  try {
    const cache = StyleSheet.flatten && StyleSheet.flatten({});
    if (cache && typeof cache === 'object') Object.keys(cache).forEach((k) => delete cache[k]);
  } catch (_) {}
  try {
    const cs = StyleSheet.__createCache;
    if (cs) {
      if (cs.styles) Object.keys(cs.styles).forEach((k) => delete cs.styles[k]);
      if (cs.sheets) Object.keys(cs.sheets).forEach((k) => delete cs.sheets[k]);
    }
  } catch (_) {}
  if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    // nada a fazer — só garantimos que não rebenta em Hermes antigo
  }
}

/* ---------------- Mudar de tema ---------------- */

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
  if (next !== active) {
    active = next;
    rebuildAllStyles();
    clearStyleSheetCache();
  }
  listeners.forEach((fn) => { try { fn(active, mode); } catch (_) {} });
  return active;
}

/** Lê a escolha guardada e aplica-a. Chamar uma vez no arranque. */
export async function initTheme() {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved === 'claro' || saved === 'escuro' || saved === 'auto') mode = saved;
  } catch (_) {}
  active = resolveTheme(mode);
  // No arranque não há estilos criados: nada a reconstruir, só avisar.
  listeners.forEach((fn) => { try { fn(active, mode); } catch (_) {} });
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
