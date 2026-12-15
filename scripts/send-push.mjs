/**
 * Envia push Expo para os tokens em pushTokens/ quando há
 * notificações novas em notifications/ ainda sem pushSentAt.
 *
 * Uso local:
 *   FIREBASE_SERVICE_ACCOUNT='{...}' node scripts/send-push.mjs
 *
 * No GitHub Actions: o secret FIREBASE_SERVICE_ACCOUNT é injetado como env.
 *
 * Requisitos:
 *  - Conta de serviço Firebase com permissão de leitura/escrita no Firestore
 *  - Tokens Expo já gravados pela app em pushTokens/{uid}
 */
import admin from 'firebase-admin';

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100; // limite recomendado pela Expo por pedido

function initFirebase() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    console.error('Falta a variável FIREBASE_SERVICE_ACCOUNT (JSON da conta de serviço).');
    process.exit(1);
  }
  let cred;
  try {
    cred = JSON.parse(raw);
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT não é JSON válido.');
    process.exit(1);
  }
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(cred),
      projectId: cred.project_id || 'cira-a7570',
    });
  }
  return admin.firestore();
}

async function fetchPendingNotifications(db) {
  // Sem índice composto: lemos as mais recentes e filtramos em memória.
  const snap = await db.collection('notifications')
    .orderBy('createdAt', 'desc')
    .limit(40)
    .get();

  const pending = [];
  snap.forEach((doc) => {
    const d = doc.data() || {};
    if (d.pushSentAt) return; // já enviada
    // Só as das últimas 48 h (evita spam de histórico antigo na 1.ª corrida)
    const created = Date.parse(d.createdAt || 0);
    if (created && Date.now() - created > 48 * 60 * 60 * 1000) return;
    pending.push({ id: doc.id, ...d });
  });
  // Mais antigas primeiro, para processar por ordem
  pending.reverse();
  return pending;
}

const EXPO_PROJECT_ID = process.env.EXPO_PROJECT_ID || '9f44f7fe-2084-4681-b326-3e6085723504';
const TOKEN_RE = /^ExponentPushToken\[[^\]]+\]$/;

/**
 * Lê os tokens e só fica com os de membros aprovados (auditoria A2):
 * um token só é válido se for mesmo um ExponentPushToken, se for do projeto
 * EAS desta app e se o dono existir em `users`, estiver aprovado e não for
 * Convidado. O que não passa disto é apagado de pushTokens/.
 */
async function fetchTokens(db) {
  const snap = await db.collection('pushTokens').get();
  const docs = [];
  snap.forEach((doc) => {
    const d = doc.data() || {};
    docs.push({ uid: doc.id, token: String(d.token || ''), projectId: d.projectId || '', ref: doc.ref });
  });

  const uids = [...new Set(docs.map((d) => d.uid))];
  const membros = new Map();
  await Promise.all(uids.map(async (uid) => {
    try {
      const u = await db.collection('users').doc(uid).get();
      membros.set(uid, u.exists ? (u.data() || {}) : null);
    } catch {
      membros.set(uid, null);
    }
  }));

  const tokens = [];
  const apagar = [];
  for (const d of docs) {
    const u = membros.get(d.uid);
    const pendente = !!u && (u.pendingApproval === true || u.role === 'Convidado');
    const motivo = !TOKEN_RE.test(d.token) ? 'token inválido'
      : (d.projectId && d.projectId !== EXPO_PROJECT_ID) ? 'token de outro projeto Expo'
        : !u ? 'utilizador inexistente'
          : pendente ? 'conta pendente/Convidado'
            : '';
    if (motivo) apagar.push({ uid: d.uid, motivo, ref: d.ref });
    else tokens.push({ uid: d.uid, token: d.token, name: u.name || '', team: u.team || '', role: u.role || '' });
  }

  for (const a of apagar) {
    console.warn(`- token de ${a.uid} ignorado (${a.motivo})`);
    try {
      await a.ref.delete();
    } catch (e) {
      console.warn(`  não consegui apagar o token de ${a.uid}:`, e.message);
    }
  }
  return tokens;
}

/** A notificação é para todos ou só para alguns? (targetUid / targetRole) */
function destinatarios(notif, tokens) {
  const uid = notif.targetUid;
  const cargos = notif.targetRole;
  if (!uid && !cargos) return tokens;
  return tokens.filter((t) => {
    if (uid) return t.uid === uid;
    return Array.isArray(cargos) ? cargos.includes(t.role) : t.role === cargos;
  });
}

function buildMessages(notif, tokens) {
  const title = String(notif.title || 'CIRA').slice(0, 80);
  const body = String(notif.text || notif.body || '').slice(0, 200);
  const data = {
    link: notif.link || '',
    type: notif.type || 'geral',
    notificationId: notif.id,
  };
  return tokens.map(({ token }) => ({
    to: token,
    title,
    body: body || title,
    sound: 'default',
    channelId: 'cira-default',
    priority: 'high',
    data,
  }));
}

async function sendExpo(messages) {
  const results = [];
  for (let i = 0; i < messages.length; i += BATCH) {
    const chunk = messages.slice(i, i + BATCH);
    const res = await fetch(EXPO_URL, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Expo API ${res.status}: ${text.slice(0, 300)}`);
    }
    const json = await res.json();
    results.push(...(json.data || []));
  }
  return results;
}

async function markSent(db, notifId, stats) {
  await db.collection('notifications').doc(notifId).update({
    pushSentAt: new Date().toISOString(),
    pushRecipients: stats.ok,
    pushErrors: stats.err,
  });
}

/** Apaga tokens que a Expo diz já não existirem (DeviceNotRegistered). */
async function limparTokensMortos(db, mortos) {
  for (const uid of mortos) {
    try {
      await db.collection('pushTokens').doc(uid).ref.delete();
      console.log(`- token morto apagado (${uid})`);
    } catch (e) {
      console.warn(`  não consegui apagar o token morto de ${uid}:`, e.message);
    }
  }
}

async function main() {
  const db = initFirebase();
  const pending = await fetchPendingNotifications(db);
  if (!pending.length) {
    console.log('Nenhuma notificação pendente de push.');
    return;
  }

  const tokens = await fetchTokens(db);
  if (!tokens.length) {
    console.log('Sem tokens em pushTokens/. A app tem de registar o token após login.');
    return;
  }

  console.log(`${pending.length} notificação(ões), ${tokens.length} dispositivo(s).`);

  const mortos = new Set();
  for (const notif of pending) {
    const alvos = destinatarios(notif, tokens);
    if (!alvos.length) {
      // Notificação dirigida a alguém que não tem dispositivo registado:
      // fica marcada para não ser tentada a cada 5 minutos.
      await markSent(db, notif.id, { ok: 0, err: 0 });
      console.log(`- "${notif.title || notif.id}": sem destinatários com token`);
      continue;
    }
    const messages = buildMessages(notif, alvos);
    try {
      const results = await sendExpo(messages);
      let ok = 0;
      let err = 0;
      results.forEach((r, i) => {
        if (r.status === 'ok') {
          ok++;
          return;
        }
        err++;
        console.warn('Falha token:', r.message || r.details || r);
        if (r?.details?.error === 'DeviceNotRegistered' && alvos[i]) mortos.add(alvos[i].uid);
      });
      await markSent(db, notif.id, { ok, err });
      console.log(`✓ "${notif.title || notif.id}" → ${ok} ok, ${err} erros`);
    } catch (e) {
      console.error(`✗ "${notif.title || notif.id}":`, e.message);
      // Não marca como enviada → tenta na próxima corrida
    }
  }
  if (mortos.size) await limparTokensMortos(db, mortos);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
