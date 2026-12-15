// Camada de dados: toda a leitura/escrita no Firestore do CIRA.
// Reaproveita as mesmas coleções do site, por isso app e site veem o mesmo.
import {
  collection, getDocs, getDoc, doc, addDoc, setDoc, updateDoc,
  deleteDoc, onSnapshot, query, orderBy, limit,
} from 'firebase/firestore';
import { db } from './firebase';

/* ---------------- UTIL ---------------- */

/** Lê uma coleção inteira como array de { id, ...data }. */
export async function fetchAll(name) {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function sortByDateDesc(items, field = 'createdAt') {
  return items.sort((a, b) => String(b[field] || '').localeCompare(String(a[field] || '')));
}

/* ---------------- USERS ---------------- */

export async function getUser(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { uid, ...snap.data() } : null;
}

export async function fetchUsers() {
  return fetchAll('users');
}

export async function updateUser(uid, patch) {
  await updateDoc(doc(db, 'users', uid), { ...patch, updatedAt: new Date().toISOString() });
}

export async function approveUser(uid) {
  await updateUser(uid, { pendingApproval: false, role: 'Operador' });
}

export async function deleteUser(uid) {
  await deleteDoc(doc(db, 'users', uid));
}

export async function createUserRecord(uid, data) {
  await setDoc(doc(db, 'users', uid), {
    name: data.name,
    email: data.email,
    team: data.team || 'Nenhuma',
    teamName: data.team || 'Nenhuma',
    teamId: '',
    rank: data.rank || '10. Recruta',
    role: 'Convidado',
    position: 'Assalto',
    pendingApproval: true,
    photoUrl: '',
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
  });
}

/* ---------------- NEWS / AAR ---------------- */

export async function fetchNews() {
  return sortByDateDesc(await fetchAll('news'));
}

export async function fetchAar() {
  return sortByDateDesc(await fetchAll('aar'));
}

/** Feed unificado (notícias + AAR), do mais recente para o mais antigo. */
export async function fetchFeed() {
  const [news, aar] = await Promise.all([fetchNews(), fetchAar()]);
  const items = [
    ...news.map((n) => ({ ...n, _kind: 'news' })),
    ...aar.map((a) => ({ ...a, _kind: 'aar' })),
  ];
  return items.sort((a, b) => {
    const ta = new Date(b.createdAt || b.date || 0).getTime() || 0;
    const tb = new Date(a.createdAt || a.date || 0).getTime() || 0;
    return ta - tb;
  });
}

/** Comandante/Site Admin e Capitão criam notícias e AAR (regras: isLieutenant()
 *  cria). Cada documento leva o autor, porque só o autor (ou o Comandante) o
 *  pode depois editar ou apagar. */
export async function createNews({ title, content, author, authorUid }) {
  return addDoc(collection(db, 'news'), {
    title,
    content,
    author: author || 'Comando',
    authorUid: authorUid || '',
    createdAt: new Date().toISOString(),
  });
}

export async function updateNews(id, { title, content }) {
  await updateDoc(doc(db, 'news', id), { title, content, updatedAt: new Date().toISOString() });
}

export async function createAar({ title, date, description, author, authorUid }) {
  return addDoc(collection(db, 'aar'), {
    title,
    date,
    description,
    author: author || 'Comando',
    authorUid: authorUid || '',
    createdAt: new Date().toISOString(),
  });
}

export async function updateAar(id, { title, date, description }) {
  await updateDoc(doc(db, 'aar', id), { title, date, description, updatedAt: new Date().toISOString() });
}

export async function deletePost(kind, id) {
  await deleteDoc(doc(db, kind, id));
}

/* ---------------- EVENTOS ---------------- */

export async function fetchEvents() {
  const items = await fetchAll('events');
  return items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

/** Cria um evento. `authorUid` é obrigatório para quem o criou poder editá-lo
 *  ou apagá-lo depois (regras: Comandante ou autor). */
export async function createEvent({ title, date, description, mapsUrl, yardGame, status, statusNote, author, authorUid }) {
  const dados = {
    title,
    date,
    description,
    mapsUrl: mapsUrl || '',
    yardGame: !!yardGame,
    status: status || 'active',
    statusNote: statusNote || '',
    rsvps: {},
    createdAt: new Date().toISOString(),
    author: author || 'Comando',
    authorUid: authorUid || '',
  };
  return addDoc(collection(db, 'events'), dados);
}

export async function updateEvent(id, patch) {
  await updateDoc(doc(db, 'events', id), { ...patch, updatedAt: new Date().toISOString() });
}

export async function deleteEvent(id) {
  await deleteDoc(doc(db, 'events', id));
}

/**
 * Responde a um evento. O uid entra em rsvps do evento — e é exatamente
 * isso que o balanceador do site lê para montar as fações.
 */
export async function setRsvp(eventId, uid, status, currentRsvps = {}) {
  const rsvps = { ...currentRsvps };
  if (status) rsvps[uid] = status;
  else delete rsvps[uid];
  await updateDoc(doc(db, 'events', eventId), { rsvps });
}

/** Escuta um evento em tempo real (para o RSVP e o balanceador ao vivo). */
export function watchEvent(eventId, cb) {
  return onSnapshot(doc(db, 'events', eventId), (snap) => {
    if (snap.exists()) cb({ id: snap.id, ...snap.data() });
  });
}

/* ---------------- GALERIA ---------------- */

export async function fetchGallery() {
  return sortByDateDesc(await fetchAll('gallery'));
}

export async function addGalleryPhoto({ album, url, desc }) {
  return addDoc(collection(db, 'gallery'), {
    type: 'photo', album: album || 'Geral', url, desc: desc || '', isCover: false,
    createdAt: new Date().toISOString(),
  });
}

export async function addGalleryVideo({ album, youtubeUrl, desc }) {
  return addDoc(collection(db, 'gallery'), {
    type: 'youtube', album: album || 'Geral', url: youtubeUrl, desc: desc || '',
    createdAt: new Date().toISOString(),
  });
}

export async function deleteGalleryItem(id) {
  await deleteDoc(doc(db, 'gallery', id));
}

/* ---------------- EQUIPAS ---------------- */

export async function fetchTeams() {
  return fetchAll('teams');
}

export async function createTeam({ name, tag, type, description, logoUrl }) {
  const payload = { name, tag: tag || '', type: type || 'Airsoft', description: description || '' };
  if (logoUrl) payload.logoUrl = logoUrl;
  return addDoc(collection(db, 'teams'), payload);
}

export async function updateTeam(id, patch) {
  await updateDoc(doc(db, 'teams', id), patch);
}

export async function deleteTeam(id) {
  await deleteDoc(doc(db, 'teams', id));
}

/* ---------------- CAMPOS ---------------- */

export async function fetchFields() {
  return fetchAll('fields');
}

/* ---------------- CAMPOS (extra) ---------------- */

export async function createField({ name, location, teamId, mapsUrl, lat, lng, team }) {
  return addDoc(collection(db, 'fields'), {
    name,
    location: location || '',
    // O site lê o campo pela equipa em `team` (e liga-o no fieldIds da equipa).
    team: team || '',
    teamId: teamId || '',
    mapsUrl: mapsUrl || '',
    lat: lat != null ? lat : null,
    lng: lng != null ? lng : null,
    createdAt: new Date().toISOString(),
  });
}

export async function updateField(id, patch) {
  await updateDoc(doc(db, 'fields', id), { ...patch, updatedAt: new Date().toISOString() });
}

export async function deleteField(id) {
  await deleteDoc(doc(db, 'fields', id));
}

/* ---------------- MARKETPLACE ---------------- */

export async function fetchMarketplace() {
  return fetchAll('marketplace');
}

/** Cria um anúncio. As regras exigem `sellerEmail` igual ao email de quem está
 *  autenticado — é por ele que o dono edita e apaga o anúncio. */
export async function createMarketplace({ title, category, condition, price, description, photoUrl, whatsapp, showWhatsapp, sellerEmail }) {
  if (!sellerEmail) throw new Error('A tua conta não tem email: não é possível publicar no marketplace.');
  return addDoc(collection(db, 'marketplace'), {
    title,
    category: category || '',
    condition: condition || '',
    price: price || '',
    description: description || '',
    photoUrl: photoUrl || '',
    whatsapp: whatsapp || '',
    showWhatsapp: !!showWhatsapp,
    sellerEmail,
    status: 'active',
    createdAt: new Date().toISOString(),
  });
}

export async function updateMarketplace(id, patch) {
  await updateDoc(doc(db, 'marketplace', id), { ...patch, updatedAt: new Date().toISOString() });
}

export async function toggleMarketplaceSold(id, sold) {
  await updateDoc(doc(db, 'marketplace', id), {
    status: sold ? 'sold' : 'active',
    sold: !!sold,
    soldAt: sold ? new Date().toISOString() : '',
  });
}

export async function deleteMarketplace(id) {
  await deleteDoc(doc(db, 'marketplace', id));
}

/* ---------------- CHAT INTERNO DO CLUBE ---------------- */

/* ---------------- CHAT ---------------- */
// Duas coleções: 'club_chat' é o Geral (todos os aprovados) e 'club_chat_admin'
// é a Administração (só Tenente/Capitão/Comandante/Site Admin, ver firestore.rules).

const COLECOES_CHAT = {
  geral: 'club_chat',
  equipa: 'club_chat_team',
  admin: 'club_chat_admin',
};

function colecaoChat(aba) {
  return COLECOES_CHAT[aba] || COLECOES_CHAT.geral;
}

/** Lê o chat de uma aba. Em `equipa` traz só as mensagens da equipa indicada
 *  (as regras também só deixam ler as da própria equipa; o Comandante e o Site
 *  Admin leem as de todas). */
export async function fetchClubChat(aba = 'geral', equipa = '', verTodas = false) {
  const lista = await fetchAll(colecaoChat(aba));
  if (aba !== 'equipa') return lista;
  // Regras: o Comandante e o Site Admin leem as mensagens de todas as equipas.
  if (verTodas) return lista;
  const minha = String(equipa || '').trim().toLowerCase();
  return lista.filter((m) => String(m.team || '').trim().toLowerCase() === minha);
}

export async function sendClubChatMessage({ aba = 'geral', uid, authorName, authorTeam, text }) {
  const dados = {
    uid, authorName, authorTeam,
    text: text.slice(0, 300),
    createdAt: new Date().toISOString(),
  };
  // Regras (`club_chat_team`): a mensagem tem de levar a equipa de quem escreve
  // e só entra quem é dessa equipa.
  if (aba === 'equipa') {
    const equipa = String(authorTeam || '').trim();
    if (!equipa) throw new Error('Não tens equipa atribuída: o chat de equipa é só para membros de uma equipa.');
    dados.team = equipa;
  }
  return addDoc(collection(db, colecaoChat(aba)), dados);
}

export async function deleteClubChatMessage(id, aba = 'geral') {
  await deleteDoc(doc(db, colecaoChat(aba), id));
}

/* ---------------- REGISTOS / SETTINGS ---------------- */

export async function fetchSettings() {
  return fetchAll('settings');
}

/* ---------------- COTAS ---------------- */
// Mesmas coleções/campos do site: `quotas` (um documento por pagamento) e,
// no utilizador, quotaStatus / quotaValidUntil / lastQuotaId.
// As regras do Firestore só deixam o Comandante e o Site Admin ler/escrever `quotas`.

export async function fetchQuotas() {
  const list = await fetchAll('quotas');
  return list.sort((a, b) => (Number(b.paidAt) || 0) - (Number(a.paidAt) || 0));
}

/** Regista um pagamento e atualiza o estado da cota do membro.
 *  Devolve { id, userUpdated } — se as regras recusarem a atualização do
 *  membro, o pagamento fica gravado na mesma. */
export async function createQuotaPayment(p, actor = {}) {
  const now = new Date().toISOString();
  const ref = await addDoc(collection(db, 'quotas'), {
    userId: p.userId,
    userName: p.userName || '',
    userEmail: p.userEmail || '',
    amount: Number(p.amount),
    durationYears: Number(p.durationYears),
    paidAt: p.paidAt,           // segundos (como no site)
    validUntil: p.validUntil,   // segundos
    method: p.method,
    notes: p.notes || '',
    // Regras: o nome gravado tem de ser o do documento de quem está autenticado.
    registeredBy: actor.uid || '',
    registeredByName: actor.name || actor.email || 'Admin',
    createdAt: now,
    updatedAt: now,
  });
  let userUpdated = true;
  try {
    await updateUser(p.userId, { quotaStatus: 'ativa', quotaValidUntil: p.validUntil, lastQuotaId: ref.id });
  } catch (_) {
    userUpdated = false;
  }
  return { id: ref.id, userUpdated };
}

/** Apaga um pagamento e recalcula a cota do membro com os que restam. */
export async function deleteQuotaPayment(quotaId, userId) {
  await deleteDoc(doc(db, 'quotas', quotaId));
  if (!userId) return;
  const restantes = (await fetchQuotas()).filter((q) => q.userId === userId);
  restantes.sort((a, b) => (Number(b.validUntil) || 0) - (Number(a.validUntil) || 0));
  const ultimo = restantes[0] || null;
  try {
    await updateUser(userId, {
      quotaStatus: ultimo ? 'ativa' : 'sem_cota',
      quotaValidUntil: ultimo ? ultimo.validUntil : null,
      lastQuotaId: ultimo ? ultimo.id : null,
    });
  } catch (_) {}
}

/* ---------------- NOTIFICAÇÕES ---------------- */

export async function fetchNotifications(max = 40) {
  const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(max));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function createNotification({ type, title, text, link }) {
  try {
    await addDoc(collection(db, 'notifications'), {
      type: type || 'geral', title: title || '', text: text || '', link: link || '',
      createdAt: new Date().toISOString(),
    });
  } catch (e) {
    console.warn('Notificação não criada:', e.message);
  }
}

/* ---------------- PUSH TOKENS ---------------- */

/** Grava o Expo push token do dispositivo em pushTokens/{uid}. */
export async function savePushToken(uid, token, extra = {}) {
  if (!uid || !token) return;
  await setDoc(doc(db, 'pushTokens', uid), {
    token,
    platform: extra.platform || 'android',
    deviceName: extra.deviceName || '',
    modelName: extra.modelName || '',
    updatedAt: new Date().toISOString(),
  }, { merge: true });
}

/** Remove o token (logout ou desinstalação). */
export async function removePushToken(uid) {
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'pushTokens', uid));
  } catch (_) {}
}

/* ---------------- INSCRIÇÕES EXTERNAS ---------------- */

export async function fetchPublicRsvps(eventId) {
  const all = await fetchAll('public_rsvps');
  return all.filter((r) => r.eventId === eventId);
}

/* ---------------- REGISTO DE ALTERAÇÕES ---------------- */

/** Registo de alterações. As regras exigem byUid == quem está autenticado e
 *  byName/byRole iguais aos do documento do próprio (não se pode forjar). */
export async function writeAuditLog(action, details = {}, actor = {}) {
  try {
    await addDoc(collection(db, 'audit'), {
      action,
      details,
      by: actor.name || actor.email || 'app',
      byUid: actor.uid || '',
      byName: actor.name || '',
      byRole: actor.role || '',
      at: new Date().toISOString(),
    });
  } catch (e) {
    console.warn('Audit:', e.message);
  }
}

export async function fetchAudit(max = 100) {
  const snap = await getDocs(collection(db, 'audit'));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    .slice(0, max);
}
