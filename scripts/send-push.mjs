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

async function fetchTokens(db) {
  const snap = await db.collection('pushTokens').get();
  const tokens = [];
  snap.forEach((doc) => {
    const t = doc.data()?.token;
    if (t && String(t).startsWith('ExponentPushToken')) {
      tokens.push({ uid: doc.id, token: t });
    }
  });
  return tokens;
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

  for (const notif of pending) {
    const messages = buildMessages(notif, tokens);
    try {
      const results = await sendExpo(messages);
      let ok = 0;
      let err = 0;
      for (const r of results) {
        if (r.status === 'ok') ok++;
        else {
          err++;
          console.warn('Falha token:', r.message || r.details || r);
        }
      }
      await markSent(db, notif.id, { ok, err });
      console.log(`✓ "${notif.title || notif.id}" → ${ok} ok, ${err} erros`);
    } catch (e) {
      console.error(`✗ "${notif.title || notif.id}":`, e.message);
      // Não marca como enviada → tenta na próxima corrida
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
