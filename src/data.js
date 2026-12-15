// Camada de dados: toda a leitura/escrita no Firestore do CIRA.
// Reaproveita as mesmas coleções do site, por isso app e site veem o mesmo.
import {
  collection, getDocs, getDoc, doc, addDoc, setDoc, updateDoc,
  deleteDoc, onSnapshot, query, orderBy, limit, where,
} from 'firebase/firestore';
import { db, auth } from './firebase';

/* ---------------- UTIL ---------------- */

/** uid de quem está com sessão (as regras novas usam authorUid / byUid). */
function meuUid() {
  try { return (auth && auth.currentUser && auth.currentUser.uid) || ''; } catch (_) { return ''; }
}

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

/** Lista de utilizadores. Com as regras atuais só o Comandante e o Site Admin
 *  leem todos; Tenente e Capitão só leem a própria equipa; os restantes só o
 *  seu documento. Em vez de falhar, devolve o que a conta pode ler. */
export async function fetchUsers() {
  try {
    return await fetchAll('users');
  } catch (e) {
    if (e?.code !== 'permission-denied') throw e;
  }
  const uid = meuUid();
  if (!uid) return [];
  let eu = null;
  try { eu = await getUser(uid); } catch (_) {}
  if (!eu) return [];
  const lista = [{ id: uid, ...eu }];
  const equipa = String(eu.team || '').trim();
  if (equipa && equipa.toLowerCase() !== 'nenhuma') {
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('team', '==', equipa)));
      snap.docs.forEach((d) => { if (d.id !== uid) lista.push({ id: d.id, ...d.data() }); });
    } catch (_) { /* sem permissão: fica só o próprio */ }
  }
  return lista;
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

export async function createNews({ title, content, author }) {
  return addDoc(collection(db, 'news'), {
    title, content, author: author || 'Comando', authorUid: meuUid(), createdAt: new Date().toISOString(),
  });
}

export async function updateNews(id, { title, content }) {
  await updateDoc(doc(db, 'news', id), { title, content, updatedAt: new Date().toISOString() });
}

export async function createAar({ title, date, description, author }) {
  return addDoc(collection(db, 'aar'), {
    title, date, description, author: author || 'Comando', authorUid: meuUid(), createdAt: new Date().toISOString(),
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

export async function createEvent({ title, date, description, mapsUrl, yardGame, status, statusNote }) {
  return addDoc(collection(db, 'events'), {
    title, date, description, mapsUrl: mapsUrl || '', yardGame: !!yardGame,
    status: status || 'active', statusNote: statusNote || '',
    rsvps: {}, authorUid: meuUid(), createdAt: new Date().toISOString(),
  });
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
    authorUid: meuUid(), createdAt: new Date().toISOString(),
  });
}

export async function addGalleryVideo({ album, youtubeUrl, desc }) {
  return addDoc(collection(db, 'gallery'), {
    type: 'youtube', album: album || 'Geral', url: youtubeUrl, desc: desc || '',
    authorUid: meuUid(), createdAt: new Date().toISOString(),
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

/** Cria um campo. O site liga campo e equipa assim: o campo guarda o NOME da
 *  equipa em `team` e a equipa guarda o id do campo na lista `fieldIds`. */
export async function createField({ name, location, team, teamId, mapsUrl, lat, lng }) {
  const nomeEquipa = team || 'Nenhuma';
  const ref = await addDoc(collection(db, 'fields'), {
    name, location: location || '', team: nomeEquipa, teamId: teamId || '',
    mapsUrl: mapsUrl || '', lat: lat ?? null, lng: lng ?? null,
    createdAt: new Date().toISOString(),
  });
  await linkFieldToTeam(nomeEquipa, ref.id);
  return ref;
}

/** Acrescenta o campo à lista fieldIds da equipa (sem repetir). */
export async function linkFieldToTeam(teamName, fieldId) {
  if (!teamName || teamName === 'Nenhuma' || !fieldId) return;
  try {
    const teams = await fetchTeams();
    const t = teams.find((x) => String(x.name || '').trim() === String(teamName).trim());
    if (!t) return;
    const ids = Array.isArray(t.fieldIds) ? t.fieldIds.filter(Boolean) : [];
    if (t.fieldId && !ids.includes(t.fieldId)) ids.push(t.fieldId);
    if (ids.includes(fieldId)) return;
    ids.push(fieldId);
    await updateDoc(doc(db, 'teams', t.id), { fieldIds: ids });
  } catch (e) {
    console.warn('Não consegui ligar o campo à equipa:', e.message);
  }
}

/** Tira o campo da lista fieldIds da equipa (ao mudar de equipa). */
export async function unlinkFieldFromTeam(teamName, fieldId) {
  if (!teamName || teamName === 'Nenhuma' || !fieldId) return;
  try {
    const teams = await fetchTeams();
    const t = teams.find((x) => String(x.name || '').trim() === String(teamName).trim());
    if (!t || !Array.isArray(t.fieldIds)) return;
    await updateDoc(doc(db, 'teams', t.id), { fieldIds: t.fieldIds.filter((i) => i !== fieldId) });
  } catch (e) {
    console.warn('Não consegui desligar o campo da equipa:', e.message);
  }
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

export async function createMarketplace({ title, category, condition, price, description, photoUrl, whatsapp, showWhatsapp }) {
  return addDoc(collection(db, 'marketplace'), {
    title, category: category || '', condition: condition || '',
    price: price || '', description: description || '', photoUrl: photoUrl || '',
    whatsapp: whatsapp || '', showWhatsapp: !!showWhatsapp,
    status: 'active', createdAt: new Date().toISOString(),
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

/** Lê o chat de uma aba. Em `equipa` traz as mensagens da equipa indicada
 *  (e, para Comandante / Site Admin, as de todas). */
export async function fetchClubChat(aba = 'geral', equipa = '') {
  const lista = await fetchAll(colecaoChat(aba));
  if (aba !== 'equipa') return lista;
  const minha = String(equipa || '').trim().toLowerCase();
  const daEquipa = lista.filter((m) => String(m.team || '').trim().toLowerCase() === minha);
  return daEquipa.length ? daEquipa : lista;
}

export async function sendClubChatMessage({ aba = 'geral', uid, authorName, authorTeam, text }) {
  const dados = {
    uid, authorName, authorTeam,
    text: text.slice(0, 300),
    createdAt: new Date().toISOString(),
  };
  // No chat de equipa a mensagem fica marcada com a equipa de quem escreve
  if (aba === 'equipa') dados.team = String(authorTeam || '').trim();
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
    registeredBy: actor.uid || '',
    registeredByName: actor.name || 'Admin',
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

/** Notificações para a conta atual. As regras só deixam ler as que são
 *  globais, pessoais (targetUid) ou do cargo (targetRole). Se a leitura da
 *  coleção inteira for recusada, juntam-se as pessoais e as do cargo; se nada
 *  puder ser lido devolve [] (nunca deixa o Início falhar). */
export async function fetchNotifications(max = 40) {
  try {
    const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(max));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (e) {
    if (e?.code !== 'permission-denied') throw e;
  }
  const uid = meuUid();
  const out = new Map();
  const juntar = (snap) => snap.docs.forEach((d) => out.set(d.id, { id: d.id, ...d.data() }));
  if (uid) {
    try { juntar(await getDocs(query(collection(db, 'notifications'), where('targetUid', '==', uid)))); } catch (_) {}
    try {
      const eu = await getUser(uid);
      if (eu && eu.role) {
        juntar(await getDocs(query(collection(db, 'notifications'), where('targetRole', 'array-contains', eu.role))));
      }
    } catch (_) {}
  }
  return [...out.values()]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, max);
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

/* ---------------- INSCRIÇÕES EXTERNAS ---------------- */

export async function fetchPublicRsvps(eventId) {
  const all = await fetchAll('public_rsvps');
  return all.filter((r) => r.eventId === eventId);
}

/* ---------------- REGISTO DE ALTERAÇÕES ---------------- */

export async function writeAuditLog(action, details = {}, actor = {}) {
  try {
    await addDoc(collection(db, 'audit'), {
      action,
      details,
      by: actor.name || actor.email || 'app',
      // As regras exigem byUid, byName e byRole iguais aos do documento do autor
      byUid: actor.uid || meuUid(),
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
