// Relatório (só leitura) das contas antigas sem `pendingApproval`.
// Uso: FIREBASE_SERVICE_ACCOUNT='{...}' node mig-contas-sem-pendingApproval.cjs
// Acrescenta --aplicar para gravar pendingApproval:false nos Operadores+.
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
  const snap = await db.collection('users').get();
  const faltam = [];
  snap.forEach((doc) => {
    const d = doc.data() || {};
    if (!('pendingApproval' in d)) faltam.push({ id: doc.id, name: d.name || '', role: d.role || '', team: d.team || '' });
  });
  console.log(`${snap.size} utilizador(es); ${faltam.length} sem o campo pendingApproval:`);
  for (const u of faltam) {
    // Convidado sem o campo conta como pendente (a app e as regras tratam-no assim).
    const tratar = u.role !== 'Convidado';
    console.log(`  ${tratar ? '→ pendingApproval:false' : '(Convidado: fica pendente)'}  ${u.name} [${u.role}] ${u.team}`);
  }
  if (!aplicar) {
    console.log('\nSó a listar. Corre outra vez com --aplicar para gravar.');
    return;
  }
  for (const u of faltam) {
    if (u.role === 'Convidado') continue;
    await db.collection('users').doc(u.id).update({ pendingApproval: false });
  }
  console.log('Feito.');
}
main().catch((e) => { console.error(e); process.exit(1); });
