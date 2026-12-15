// Utilitários partilhados: datas, permissões, compressão de imagem e balanceador.
import * as ImagePicker from 'expo-image-picker';
import { C } from './theme';

/* ---------------- DATAS ---------------- */

export function parseDate(v) {
  if (!v) return null;
  const d = new Date(String(v).length <= 10 ? v + 'T12:00:00' : v);
  return isNaN(d) ? null : d;
}

export function formatDate(v) {
  const d = parseDate(v);
  if (!d) return v || '';
  return d.toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function timeAgo(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 604800) return `há ${Math.floor(s / 86400)} d`;
  return d.toLocaleDateString('pt-PT');
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ---------------- TEXTO ---------------- */

export function stripHtml(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6])>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncate(s, n) {
  const t = String(s || '');
  return t.length > n ? t.slice(0, n).trim() + '…' : t;
}

/** Devolve o link se for um URL https:// público, senão ''.
 *  Auditoria B6: `Linking.openURL` com o que está no documento deixava um
 *  editor de eventos pôr `intent://`, `file://` ou um esquema próprio e
 *  provocar um intent implícito no Android ao tocar em "Abrir no Maps". */
export function linkSeguro(url) {
  const u = String(url || '').trim();
  if (!/^https:\/\//i.test(u)) return '';
  // Sem espaços, aspas nem quebras de linha (o Android corta o intent à
  // primeira destas, e um "intent:" disfarçado depois do https não passa).
  if (/[\s"'<>]/.test(u)) return '';
  return u;
}

/* ---------------- PERMISSÕES ---------------- */

export function normRole(role) {
  return String(role || '').trim().toLowerCase();
}

export function isAdmin(u) {
  if (!u) return false;
  if (u.isAdmin === true) return true;
  const r = normRole(u.role);
  return r === 'site admin' || r === 'admin' || r === 'siteadmin';
}

/** Site Admin e Comandante (o único cargo que cria/apaga equipas e campos). */
export function isAdminOrCommander(u) {
  return isAdmin(u) || normRole(u && u.role) === 'comandante';
}

/** Convidado, ou conta que o documento marca como ainda por aprovar.
 *  Cópia de `userDoc().role == 'Convidado'` / `pendingApproval == true` das regras. */
function contaPendente(u) {
  return normRole(u.role) === 'convidado' || u.pendingApproval === true;
}

/** Igual a contaPendente(), exportado para os ecrãs mostrarem o estado da conta. */
export function isPendente(u) {
  if (!u) return false;
  if (isAdmin(u)) return false;
  return contaPendente(u);
}

/** Comandante e Site Admin (igual a isCommander() das regras do Firestore). */
export function isCommander(u) {
  if (!u) return false;
  return isAdmin(u) || normRole(u.role) === 'comandante';
}

/** Tenente para cima (igual a isLieutenant() das regras). */
export function isLieutenant(u) {
  if (!u) return false;
  return isAdmin(u) || ['tenente', 'capitão', 'capitao', 'comandante'].includes(normRole(u.role));
}

/* ---------------- COTAS ---------------- */

/** quotaValidUntil pode vir em segundos (número) ou como data ISO (texto). */
export function quotaMs(v) {
  if (!v) return 0;
  const ts = typeof v === 'number' ? v * 1000 : new Date(v).getTime();
  return ts && !isNaN(ts) ? ts : 0;
}

/** 'em-dia' | 'em-falta' | 'sem-registo' */
export function quotaState(u) {
  const ms = quotaMs(u && u.quotaValidUntil);
  if (!ms) return 'sem-registo';
  return ms > Date.now() ? 'em-dia' : 'em-falta';
}

export function quotaDate(v) {
  const ms = quotaMs(v);
  return ms ? new Date(ms).toLocaleDateString('pt-PT') : '—';
}

export function euros(n) {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toFixed(2).replace('.', ',') + ' €';
}

/** Quem pode usar o CHAT GERAL. É a regra do Firestore (`club_chat` = isApproved()):
 *  conta aprovada e cargo atribuído — com equipa, independente ou sem equipa.
 *  Convidados e contas pendentes ficam de fora. */
export function podeUsarChat(u) {
  if (!u) return false;
  if (isAdmin(u)) return true;
  if (u.pendingApproval !== false) return false;
  return normRole(u.role) !== 'convidado';
}

/** Equipas que não contam como equipa (independentes, sem equipa, externos).
 *  Usado no chat: quem está numa destas não tem aba de equipa. */
export const SEM_EQUIPA = ['', 'independente', 'sem equipa', 'externo', 'clube externo'];

/** Quem pode usar a aba ADMINISTRAÇÃO do chat (`club_chat_admin` = isLieutenant()):
 *  Tenente, Capitão, Comandante e Site Admin. */
export function isModeradorChat(u) {
  if (!u) return false;
  if (isAdmin(u)) return true;
  return ['tenente', 'capitão', 'capitao', 'comandante'].includes(normRole(u.role));
}

/** Conta aprovada (isApproved() das regras). Uma conta criada antes de existir
 *  o campo `pendingApproval` não fica bloqueada: só conta como pendente se o
 *  documento o disser (`true`) ou se o cargo ainda for Convidado. */
export function isApproved(u) {
  if (!u) return false;
  if (isAdmin(u)) return true;
  return !contaPendente(u);
}

/** Quem pode publicar notícias, AAR, eventos, galeria. */
export function canPublish(u) {
  if (!u) return false;
  if (isAdmin(u)) return true;
  return ['tenente', 'capitão', 'capitao', 'comandante'].includes(normRole(u.role));
}

/** Quem pode gerir equipas e campos: Comando (e Capitão, mas só a sua equipa/campo). */
export function canManageTeams(u) {
  if (!u) return false;
  if (isAdmin(u)) return true;
  return ['comandante', 'capitão', 'capitao'].includes(normRole(u.role));
}

/** Quem pode aprovar utilizadores e mexer no backoffice (igual ao site: Tenente para cima). */
export function canManageUsers(u) {
  if (!u) return false;
  if (isAdmin(u)) return true;
  return ['tenente', 'comandante', 'capitão', 'capitao'].includes(normRole(u.role));
}

/**
 * Aprovar / gerir conta — alinhado com as regras Firestore:
 *  - Site Admin e Comandante: qualquer conta
 *  - Capitão e Tenente: só membros da própria equipa
 */
export function canApproveUser(actor, target) {
  if (!actor || !target) return false;
  if (isAdmin(actor)) return true;
  if (normRole(actor.role) === 'comandante') return true;
  if (['tenente', 'capitão', 'capitao'].includes(normRole(actor.role))) {
    return sameTeam(actor, target);
  }
  return false;
}

/**
 * Apagar registo de utilizador — regras Firestore:
 *  - Site Admin / Comandante: qualquer
 *  - Capitão / Tenente: só pendentes ou Convidados da própria equipa
 */
export function canDeleteUser(actor, target) {
  if (!actor || !target) return false;
  if (isAdmin(actor)) return true;
  if (normRole(actor.role) === 'comandante') return true;
  if (['tenente', 'capitão', 'capitao'].includes(normRole(actor.role))) {
    const pend = target.pendingApproval === true || normRole(target.role) === 'convidado';
    return pend && sameTeam(actor, target);
  }
  return false;
}

/** Compara equipas aceitando o campo antigo (team) e o novo (teamName). */
export function sameTeam(a, b) {
  const ta = String(a?.team || a?.teamName || '').trim().toLowerCase();
  const tb = String(b?.team || b?.teamName || '').trim().toLowerCase();
  return !!ta && ta === tb;
}

/**
 * Teto de patentes (rules canAssignRank): menor número = mais alto.
 *  Site Admin: sem limite.
 *  Comandante: qualquer patente (>= 1).
 *  Capitão e Tenente: até Alféres para baixo (pos >= 3).
 */
export function canAssignRank(actor, targetRank) {
  if (!actor || !targetRank) return false;
  if (isAdmin(actor)) return true;

  const targetRankNum = parseInt(String(targetRank).split('.')[0] || '11', 10);

  if (normRole(actor.role) === 'comandante') {
    return targetRankNum >= 1;
  }
  if (['capitão', 'capitao', 'tenente'].includes(normRole(actor.role))) {
    return targetRankNum >= 3;
  }
  return false;
}

/**
 * Teto de cargos (rules canAssignRole) — só CARGOS, não patentes:
 *  Site Admin: qualquer
 *  Comandante: qualquer menos Site Admin
 *  Capitão: Operador, Tenente, Convidado
 *  Tenente: Operador, Convidado
 */
export function canAssignRole(actor, targetRole) {
  if (!actor || !targetRole) return false;
  if (isAdmin(actor)) return true;

  const r = String(targetRole || '').trim();
  const myRole = normRole(actor.role);

  if (myRole === 'comandante') {
    return r !== 'Site Admin';
  }
  if (myRole === 'capitão' || myRole === 'capitao') {
    return ['Operador', 'Tenente', 'Convidado'].includes(r);
  }
  if (myRole === 'tenente') {
    return ['Operador', 'Convidado'].includes(r);
  }
  return false;
}

/**
 * Capitão edita só a sua equipa (regras: resource.data.name == userDoc().team).
 * teamOrId pode ser o nome da equipa ou o id do documento.
 */
export function canEditTeam(actor, teamOrId) {
  if (!actor || !teamOrId) return false;
  if (isAdmin(actor)) return true;
  if (normRole(actor.role) === 'comandante') return true;
  if (['capitão', 'capitao'].includes(normRole(actor.role))) {
    const minha = String(actor.team || actor.teamName || '').trim().toLowerCase();
    const alvo = String(teamOrId || '').trim().toLowerCase();
    return !!minha && (minha === alvo || actor.teamId === teamOrId);
  }
  return false;
}

/**
 * Capitão edita só campos da sua equipa.
 * fieldTeam pode ser o id ou o nome da equipa associada ao campo.
 */
export function canEditField(actor, fieldTeam) {
  if (!actor || !fieldTeam) return false;
  if (isAdmin(actor)) return true;
  if (normRole(actor.role) === 'comandante') return true;
  if (['capitão', 'capitao'].includes(normRole(actor.role))) {
    const minha = String(actor.team || actor.teamName || '').trim().toLowerCase();
    const alvo = String(fieldTeam || '').trim().toLowerCase();
    return !!minha && (minha === alvo || actor.teamId === fieldTeam);
  }
  return false;
}

/* ---------------- IMAGENS ---------------- */

/**
 * Abre a galeria OU a câmara e devolve { uri, base64 } já comprimido para Base64
 * (o CIRA guarda imagens no Firestore, não no Storage).
 * source: 'camera' | 'gallery'
 */
export async function pickImageBase64({ source = 'gallery', maxWidth = 800, quality = 0.6 } = {}) {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Precisas de dar permissão para aceder à câmara.');
    }
    const res = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality,
      base64: true,
    });
    if (res.canceled || !res.assets?.length) return null;
    const asset = res.assets[0];
    if (!asset.base64) throw new Error('Não foi possível ler a imagem.');
    let b64 = asset.base64;
    if (b64.length > 700000) {
      throw new Error('A imagem ficou demasiado grande. Escolhe uma mais pequena.');
    }
    const mime = asset.mimeType || 'image/jpeg';
    return { uri: `data:${mime};base64,${b64}`, base64: b64 };
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Precisas de dar permissão para aceder às fotos.');
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality,
      base64: true,
    });
    if (res.canceled || !res.assets?.length) return null;
    const asset = res.assets[0];
    if (!asset.base64) throw new Error('Não foi possível ler a imagem.');
    let b64 = asset.base64;
    if (b64.length > 700000) {
      throw new Error('A imagem ficou demasiado grande. Escolhe uma mais pequena.');
    }
    const mime = asset.mimeType || 'image/jpeg';
    return { uri: `data:${mime};base64,${b64}`, base64: b64 };
  }
}

/* ---------------- BALANCEADOR ---------------- */

/**
 * Divide os participantes em duas fações.
 * Regras (iguais ao site): uma equipa nunca se separa, os blocos vão
 * alternando para a fação mais vazia e os jogadores livres entram depois.
 */
export function balanceIntoFactions(participants) {
  const groups = new Map();
  participants.forEach((p) => {
    const key = (p.team || '').trim() || '__livres__';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  });

  const teams = [];
  const free = [];

  groups.forEach((list, key) => {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (key === '__livres__') free.push(...arr);
    else teams.push({ key, members: arr });
  });

  teams.sort((a, b) => b.members.length - a.members.length);
  for (let i = teams.length - 1; i > 0; i--) {
    if (teams[i].members.length === teams[i - 1].members.length && Math.random() < 0.5) {
      [teams[i], teams[i - 1]] = [teams[i - 1], teams[i]];
    }
  }

  const alfa = [];
  const bravo = [];
  teams.forEach((g) => {
    const target = alfa.length <= bravo.length ? alfa : bravo;
    g.members.forEach((m) => target.push({ ...m, grouped: true }));
  });
  free.forEach((p) => {
    const target = alfa.length <= bravo.length ? alfa : bravo;
    target.push({ ...p, grouped: false });
  });

  return { alfa, bravo };
}

/* ---------------- ESTILOS COMPARTILHADOS ---------------- */

export const commonStyles = {
  screen: { flex: 1, backgroundColor: C.bg },
  card: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 14,
  },
  h1: { color: C.text, fontSize: 20, fontWeight: 'bold' },
  h2: { color: C.text, fontSize: 15, fontWeight: '700' },
  label: { color: C.text2, fontSize: 11, marginBottom: 5, fontWeight: '600' },
  muted: { color: C.text3, fontSize: 11 },
  body: { color: C.text2, fontSize: 13, lineHeight: 19 },
};