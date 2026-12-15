/**
 * Marketplace: passa os anúncios antigos de `sellerEmail` para `sellerUid`.
 *
 * Porque: a coleção `marketplace` é de leitura pública e o documento levava o
 * email real do vendedor (auditoria B2, v1.0.19). A partir da v12.44 das regras
 * o dono é o `sellerUid` e o email deixa de existir no documento.
 *
 * Uso (conta de serviço com acesso ao Firestore):
 *   FIREBASE_SERVICE_ACCOUNT='{...}' node mig-marketplace-sellerUid.cjs
 *   FIREBASE_SERVICE_ACCOUNT='{...}' node mig-marketplace-sellerUid.cjs --aplicar
 *
 * Sem `--aplicar` só lista o que faria. Com `--aplicar`:
 *   - cada anúncio com `sellerEmail` e sem `sellerUid` recebe o `sellerUid` do
 *     utilizador com esse email (comparação sem maiúsculas);
 *   - o `sellerEmail` é apagado de todos os anúncios (também dos que não
 *     encontraram dono — o email fica no documento do utilizador, não aqui).
 *
 * Corre DEPOIS de publicar as regras v12.44: enquanto a regra antiga estiver no
 * ar, ela exige `sellerEmail` na criação, e a app 1.0.19 não o envia.
 */
const admin = require('firebase-admin');

async function main() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    console.error('Falta a variável FIREBASE_SERVICE_ACCOUNT (JSON da conta de serviço).');
    process.exit(1);
  }
  const cred = JSON.parse(raw);
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(cred), projectId: cred.project_id || 'cira-a7570' });
  }
  const db = admin.firestore();
  const aplicar = process.argv.includes('--aplicar');

  // uid por email (o email está em users/{uid}.email)
  const porEmail = new Map();
  const users = await db.collection('users').get();
  users.forEach((doc) => {
    const d = doc.data() || {};
    if (d.email) porEmail.set(String(d.email).toLowerCase(), doc.id);
  });
  console.log(`${users.size} utilizador(es) indexados por email.`);

  const snap = await db.collection('marketplace').get();
  let comEmail = 0;
  let comDono = 0;
  let semDono = 0;
  const escritas = [];

  snap.forEach((doc) => {
    const d = doc.data() || {};
    if (!('sellerEmail' in d)) return;
    comEmail++;
    const email = String(d.sellerEmail || '').toLowerCase();
    const uid = porEmail.get(email) || '';
    if (uid) comDono++; else semDono++;
    escritas.push({ id: doc.id, title: d.title || '', email, uid, jaTemUid: !!d.sellerUid });
  });

  console.log(`${snap.size} anúncio(s); ${comEmail} com sellerEmail; `
    + `${comDono} com dono identificado; ${semDono} sem conta correspondente.`);
  for (const e of escritas) {
    console.log(`  ${e.uid ? '→ ' + e.uid : '(sem dono) '}  "${e.title}"  ${e.email}`
      + `${e.jaTemUid ? '  [já tinha sellerUid]' : ''}`);
  }

  if (!aplicar) {
    console.log('\nSó a listar. Corre outra vez com --aplicar para gravar.');
    return;
  }

  const lote = db.batch();
  for (const e of escritas) {
    const patch = { sellerEmail: admin.firestore.FieldValue.delete() };
    if (!e.jaTemUid && e.uid) patch.sellerUid = e.uid;
    lote.update(db.collection('marketplace').doc(e.id), patch);
  }
  await lote.commit();
  console.log('Feito: sellerUid preenchido onde havia dono e sellerEmail apagado de todos.');
}

main().catch((e) => { console.error(e); process.exit(1); });
