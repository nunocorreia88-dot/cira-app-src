// Cotas (só Comandante e Site Admin — igual ao site e às regras do Firestore).
//  · Jogadores   → estado da cota de cada membro + registar pagamento
//  · Equipas     → resumo por equipa + email de cobrança ao capitão
//  · Pagamentos  → histórico, email de confirmação ao jogador, eliminar
// Não há valor fixo: cada pagamento leva o valor que for pago (6 €, 50 €, ...).
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, Alert, TouchableOpacity, TextInput, Linking, RefreshControl,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Badge, Btn, Field, Loading, Empty, Chip, ModalSheet } from '../components';
import {
  fetchUsers, fetchTeams, fetchQuotas,
  createQuotaPayment, deleteQuotaPayment, writeAuditLog,
} from '../data';
import { isCommander, quotaState, quotaDate, euros, todayISO } from '../utils';

const METODOS = [
  { key: 'transferencia', label: 'Transferência' },
  { key: 'mbway', label: 'MB Way' },
  { key: 'dinheiro', label: 'Dinheiro' },
  { key: 'outro', label: 'Outro' },
];
const labelMetodo = (k) => (METODOS.find((m) => m.key === k) || { label: k || '-' }).label;

const equipaDe = (u) => String(u.team || u.teamName || 'Nenhuma').trim() || 'Nenhuma';

function EstadoBadge({ estado }) {
  if (estado === 'em-dia') return <Badge label="EM DIA" color={C.green} bg={C.greenSoft} />;
  if (estado === 'em-falta') return <Badge label="EM FALTA" color={C.red} bg={C.redSoft} />;
  return <Badge label="SEM REGISTO" color={C.text3} bg={C.overlaySoft} />;
}

function abrirEmail(para, assunto, corpo) {
  const url = `mailto:${encodeURIComponent(para || '')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  Linking.openURL(url).catch(() => Alert.alert('Erro', 'Não foi possível abrir a app de email.'));
}

function emailConfirmacao(q) {
  const assunto = `CIRA — Cota confirmada · válida até ${quotaDate(q.validUntil)}`;
  const corpo = `Olá ${q.userName || ''},

Confirmamos a receção do pagamento da tua cota do CIRA.

- Valor: ${euros(q.amount)}
- Duração: ${q.durationYears} ano(s)
- Data de pagamento: ${quotaDate(q.paidAt)}
- Válida até: ${quotaDate(q.validUntil)}
- Método: ${labelMetodo(q.method)}
${q.notes ? '- Notas: ' + q.notes + '\n' : ''}
Obrigado e até ao próximo jogo!

CIRA — Contingente Independente do Ribatejo e Arredores`;
  return { assunto, corpo };
}

function emailCobrancaEquipa(equipa, emFalta) {
  const linhas = emFalta.map((m) => `- ${m.name || '(sem nome)'} (${m.rank || 'sem patente'}) — `
    + (quotaState(m) === 'em-falta' ? 'cota expirada em ' + quotaDate(m.quotaValidUntil) : 'sem registo de pagamento')).join('\n');
  const assunto = `CIRA — Cobrança de cotas · ${equipa}`;
  const corpo = `Olá,

Pedimos a tua ajuda na cobrança das cotas anuais da equipa ${equipa}.

Situação atual:
${linhas || '- Todos os jogadores estão com a cota em dia.'}

Podes confirmar os pagamentos no Backoffice > Cotas, ou responder a este email com quem já regularizou.

Obrigado,
CIRA`;
  return { assunto, corpo };
}

export default function QuotasScreen({ profile }) {
  const [users, setUsers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState('jogadores');
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [form, setForm] = useState(null);       // null | { user|null }
  const [teamDetail, setTeamDetail] = useState(null);

  const load = useCallback(async () => {
    try {
      const [us, ts, qs] = await Promise.all([fetchUsers(), fetchTeams(), fetchQuotas()]);
      setUsers(us); setTeams(ts); setPayments(qs);
    } catch (e) {
      Alert.alert('Erro nas cotas', e?.code === 'permission-denied'
        ? 'As regras do Firestore não deixam ler as cotas com esta conta.' : e.message);
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!isCommander(profile)) {
    return <Empty icon="🔒" text="A gestão de cotas é só para o Comandante e o Site Admin." />;
  }
  if (loading) return <Loading text="A carregar as cotas..." />;

  // Só membros aprovados e que não sejam convidados (igual ao site)
  const jogadores = users
    .filter((u) => u.pendingApproval !== true && u.role !== 'Convidado')
    .sort((a, b) => {
      const ta = equipaDe(a); const tb = equipaDe(b);
      if (ta !== tb) return ta.localeCompare(tb, 'pt');
      return String(a.name || '').localeCompare(String(b.name || ''), 'pt');
    });

  const emDia = jogadores.filter((u) => quotaState(u) === 'em-dia').length;
  const emFalta = jogadores.length - emDia;

  const termo = search.trim().toLowerCase();
  const visiveis = jogadores.filter((u) => {
    const est = quotaState(u);
    if (filtro === 'em-dia' && est !== 'em-dia') return false;
    if (filtro === 'em-falta' && est === 'em-dia') return false;
    if (!termo) return true;
    return `${u.name || ''} ${u.email || ''} ${equipaDe(u)}`.toLowerCase().includes(termo);
  });

  const equipas = teams
    .map((t) => {
      const membros = jogadores.filter((u) => equipaDe(u) === t.name);
      const capitao = membros.find((m) => m.role === 'Capitão' || String(m.rank || '').includes('Capitão')) || null;
      const faltam = membros.filter((m) => quotaState(m) !== 'em-dia');
      return { ...t, membros, capitao, faltam, emDia: membros.length - faltam.length };
    })
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt'));

  const apagarPagamento = (q) => {
    Alert.alert('Eliminar pagamento', `Eliminar o pagamento de ${q.userName || 'este membro'} (${euros(q.amount)})?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar', style: 'destructive', onPress: async () => {
          try {
            const res = await deleteQuotaPayment(q.id, q.userId);
            await writeAuditLog('quota_delete', { userId: q.userId, amount: q.amount }, profile);
            if (res && res.userUpdated === false) {
              Alert.alert('Atenção', 'O pagamento foi apagado, mas o estado da cota no perfil do membro não foi recalculado.');
            }
            load();
          } catch (e) { Alert.alert('Erro', e.message); }
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
      >
        <View style={st.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.h1}>Cotas</Text>
            <Text style={st.sub}>{emDia} em dia · {emFalta} por regularizar</Text>
          </View>
          <Btn title="Registar" icon="+" small onPress={() => setForm({ user: null })} />
        </View>

        <View style={st.tabs}>
          {[['jogadores', 'Jogadores'], ['equipas', 'Equipas'], ['pagamentos', 'Pagamentos']].map(([k, l]) => (
            <TouchableOpacity key={k} onPress={() => setView(k)} activeOpacity={0.8}
              style={[st.tab, view === k && st.tabOn]}>
              <Text style={[st.tabTxt, view === k && { color: C.amber, fontWeight: 'bold' }]}>{l}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {view === 'jogadores' && (
          <>
            <TextInput
              style={st.search} value={search} onChangeText={setSearch}
              placeholder="Pesquisar jogador ou equipa..." placeholderTextColor={C.text3}
            />
            <View style={{ flexDirection: 'row', marginTop: 10 }}>
              <Chip label="Todos" active={filtro === 'todos'} onPress={() => setFiltro('todos')} />
              <Chip label="Em falta" active={filtro === 'em-falta'} onPress={() => setFiltro('em-falta')} />
              <Chip label="Em dia" active={filtro === 'em-dia'} onPress={() => setFiltro('em-dia')} />
            </View>
            {visiveis.length === 0 ? (
              <Empty icon="🔎" text="Nenhum jogador com estes critérios." />
            ) : visiveis.map((u) => (
              <Card key={u.id} style={{ marginTop: 10 }}>
                <View style={st.linha}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={st.nome}>{u.name || u.email}</Text>
                    <Text style={st.meta}>{equipaDe(u)}{u.rank ? ` · ${u.rank}` : ''}</Text>
                  </View>
                  <EstadoBadge estado={quotaState(u)} />
                </View>
                <View style={[st.linha, { marginTop: 10 }]}>
                  <Text style={st.meta}>Válida até: <Text style={{ color: C.text, fontWeight: '700' }}>{quotaDate(u.quotaValidUntil)}</Text></Text>
                  <Btn title="Registar" small outline onPress={() => setForm({ user: u })} />
                </View>
              </Card>
            ))}
          </>
        )}

        {view === 'equipas' && (
          equipas.length === 0 ? <Empty icon="🛡️" text="Sem equipas registadas." /> : equipas.map((t) => (
            <Card key={t.id} style={{ marginTop: 10 }}>
              <Text style={st.nome}>{t.name}</Text>
              <Text style={st.meta}>
                {t.membros.length} membro(s) · <Text style={{ color: C.green, fontWeight: '700' }}>{t.emDia} em dia</Text>
                {' · '}<Text style={{ color: t.faltam.length ? C.red : C.text3, fontWeight: '700' }}>{t.faltam.length} em falta</Text>
              </Text>
              <Text style={st.meta}>Capitão: {t.capitao ? (t.capitao.name || t.capitao.email) : 'sem capitão'}</Text>
              <View style={{ flexDirection: 'row', marginTop: 12 }}>
                <Btn title="Ver jogadores" small outline style={{ flex: 1, marginRight: 8 }} onPress={() => setTeamDetail(t)} />
                <Btn
                  title="Email ao capitão" small style={{ flex: 1 }}
                  disabled={!(t.capitao && t.capitao.email)}
                  onPress={() => {
                    const { assunto, corpo } = emailCobrancaEquipa(t.name, t.faltam);
                    abrirEmail(t.capitao.email, assunto, corpo);
                  }}
                />
              </View>
            </Card>
          ))
        )}

        {view === 'pagamentos' && (
          payments.length === 0 ? <Empty icon="🧾" text="Ainda não há pagamentos registados." /> : payments.map((q) => (
            <Card key={q.id} style={{ marginTop: 10 }}>
              <View style={st.linha}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={st.nome}>{q.userName || '-'}</Text>
                  <Text style={st.meta}>{q.userEmail || ''}</Text>
                </View>
                <Text style={st.valor}>{euros(q.amount)}</Text>
              </View>
              <Text style={[st.meta, { marginTop: 8 }]}>
                {q.durationYears} ano(s) · {labelMetodo(q.method)} · pago a {quotaDate(q.paidAt)}
              </Text>
              <Text style={st.meta}>Válida até: <Text style={{ color: C.green, fontWeight: '700' }}>{quotaDate(q.validUntil)}</Text></Text>
              <Text style={st.meta}>Registado por {q.registeredByName || '-'}{q.notes ? ` · ${q.notes}` : ''}</Text>
              <View style={{ flexDirection: 'row', marginTop: 12 }}>
                <Btn
                  title="Email" icon="✉️" small outline style={{ flex: 1, marginRight: 8 }}
                  disabled={!q.userEmail}
                  onPress={() => { const { assunto, corpo } = emailConfirmacao(q); abrirEmail(q.userEmail, assunto, corpo); }}
                />
                <Btn title="Eliminar" small outline color={C.red} style={{ flex: 1 }} onPress={() => apagarPagamento(q)} />
              </View>
            </Card>
          ))
        )}
      </ScrollView>

      {/* Jogadores de uma equipa */}
      <ModalSheet visible={!!teamDetail} title={teamDetail ? teamDetail.name : ''} onClose={() => setTeamDetail(null)}>
        {teamDetail && (teamDetail.membros.length === 0
          ? <Text style={st.muted}>Sem jogadores nesta equipa.</Text>
          : teamDetail.membros.map((m) => (
            <View key={m.id} style={st.detLinha}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={st.nome}>{m.name || m.email}</Text>
                <Text style={st.meta}>{m.rank || '—'} · até {quotaDate(m.quotaValidUntil)}</Text>
              </View>
              <EstadoBadge estado={quotaState(m)} />
              <Btn title="Registar" small outline style={{ marginLeft: 8 }}
                onPress={() => { setTeamDetail(null); setForm({ user: m }); }} />
            </View>
          )))}
      </ModalSheet>

      {form && (
        <PaymentForm
          key={form.user ? form.user.id : 'novo'}
          initialUser={form.user}
          jogadores={jogadores}
          profile={profile}
          onClose={() => setForm(null)}
          onSaved={() => { setForm(null); load(); }}
        />
      )}
    </View>
  );
}

/* ================= FORMULÁRIO DE PAGAMENTO ================= */

function PaymentForm({ initialUser, jogadores, profile, onClose, onSaved }) {
  const [user, setUser] = useState(initialUser);
  const [procura, setProcura] = useState('');
  const [anos, setAnos] = useState(1);
  const [valor, setValor] = useState('');
  const [data, setData] = useState(todayISO());
  const [metodo, setMetodo] = useState('transferencia');
  const [notas, setNotas] = useState('');
  const [busy, setBusy] = useState(false);

  const termo = procura.trim().toLowerCase();
  const sugestoes = !user && termo
    ? jogadores.filter((u) => `${u.name || ''} ${u.email || ''}`.toLowerCase().includes(termo)).slice(0, 6)
    : [];

  const guardar = async () => {
    if (!user) return Alert.alert('Atenção', 'Escolhe o membro.');
    const amount = Number(String(valor).replace(',', '.'));
    if (!String(valor).trim() || !Number.isFinite(amount) || amount < 0) {
      return Alert.alert('Atenção', 'Escreve o valor pago, por exemplo 6 ou 12,50.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || isNaN(new Date(data).getTime())) {
      return Alert.alert('Atenção', 'A data tem de ser AAAA-MM-DD, por exemplo 2026-12-14.');
    }
    const paidAt = new Date(data).getTime() / 1000;
    const validUntil = paidAt + anos * 365.25 * 24 * 60 * 60;
    setBusy(true);
    try {
      const res = await createQuotaPayment({
        userId: user.id, userName: user.name || '', userEmail: user.email || '',
        amount, durationYears: anos, paidAt, validUntil, method: metodo, notes: notas.trim(),
      }, profile);
      await writeAuditLog('quota_payment', { userId: user.id, amount, durationYears: anos }, profile);
      const q = {
        userName: user.name, userEmail: user.email, amount, durationYears: anos,
        paidAt, validUntil, method: metodo, notes: notas.trim(),
      };
      const aviso = res.userUpdated ? '' : '\n\nAtenção: o pagamento ficou gravado, mas o estado da cota no perfil do membro não foi atualizado.';
      if (user.email) {
        Alert.alert('Pagamento registado', `Queres abrir o email de confirmação para ${user.email}?${aviso}`, [
          { text: 'Agora não', style: 'cancel', onPress: onSaved },
          { text: 'Abrir email', onPress: () => { const { assunto, corpo } = emailConfirmacao(q); abrirEmail(user.email, assunto, corpo); onSaved(); } },
        ]);
      } else {
        Alert.alert('Pagamento registado', 'Pagamento de cota registado com sucesso.' + aviso, [{ text: 'OK', onPress: onSaved }]);
      }
    } catch (e) {
      Alert.alert('Erro ao gravar', e?.code === 'permission-denied'
        ? 'As regras do Firestore não deixam gravar o pagamento com esta conta.' : e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalSheet
      visible
      title="Registar pagamento de cota"
      onClose={onClose}
      footer={<Btn title={busy ? 'A guardar...' : 'Guardar pagamento'} onPress={guardar} disabled={busy} style={{ marginTop: 14 }} />}
    >
      <Text style={st.label}>Membro</Text>
      {user ? (
        <View style={st.escolhido}>
          <View style={{ flex: 1 }}>
            <Text style={st.nome}>{user.name || user.email}</Text>
            <Text style={st.meta}>{equipaDe(user)}{user.email ? ` · ${user.email}` : ''}</Text>
          </View>
          {!initialUser && (
            <TouchableOpacity onPress={() => { setUser(null); setProcura(''); }}>
              <Text style={{ color: C.red, fontSize: 12, fontWeight: '700' }}>Limpar</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <>
          <TextInput
            style={st.search2} value={procura} onChangeText={setProcura}
            placeholder="Pesquisar por nome..." placeholderTextColor={C.text3}
          />
          {sugestoes.map((u) => (
            <TouchableOpacity key={u.id} style={st.sugestao} onPress={() => setUser(u)}>
              <Text style={st.nome}>{u.name || u.email}</Text>
              <Text style={st.meta}>{equipaDe(u)}</Text>
            </TouchableOpacity>
          ))}
        </>
      )}

      <Text style={[st.label, { marginTop: 12 }]}>Duração</Text>
      <View style={{ flexDirection: 'row' }}>
        <Chip label="1 ano" active={anos === 1} onPress={() => setAnos(1)} />
        <Chip label="2 anos" active={anos === 2} onPress={() => setAnos(2)} />
      </View>

      <View style={{ marginTop: 12 }}>
        <Field label="Valor (€)" value={valor} onChangeText={setValor} keyboardType="decimal-pad" placeholder="Valor pago, ex: 12" />
        <Field label="Data do pagamento (AAAA-MM-DD)" value={data} onChangeText={setData} placeholder="2026-12-14" maxLength={10} />
      </View>

      <Text style={st.label}>Método</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
        {METODOS.map((m) => (
          <Chip key={m.key} label={m.label} active={metodo === m.key} onPress={() => setMetodo(m.key)} />
        ))}
      </View>

      <Field label="Notas (opcional)" value={notas} onChangeText={setNotas} placeholder="Opcional..." />
    </ModalSheet>
  );
}

const st = makeStyles(() => ({
  topRow: { flexDirection: 'row', alignItems: 'center' },
  h1: { color: C.text, fontSize: 24, fontWeight: '800' },
  sub: { color: C.text3, fontSize: 13, marginTop: 2, fontWeight: '500' },
  tabs: { flexDirection: 'row', marginTop: 16 },
  tab: {
    flex: 1, alignItems: 'center', paddingVertical: 10, marginRight: 8, borderRadius: 12,
    borderWidth: 1.5, borderColor: C.border2, backgroundColor: C.card,
  },
  tabOn: { borderColor: C.amber, backgroundColor: C.amberSoft },
  tabTxt: { color: C.text2, fontSize: 12, fontWeight: '600' },
  search: {
    backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 11, color: C.text, fontSize: 14, marginTop: 14,
  },
  search2: {
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, color: C.text, fontSize: 14,
  },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nome: { color: C.text, fontSize: 14, fontWeight: '700' },
  meta: { color: C.text3, fontSize: 12, marginTop: 3 },
  muted: { color: C.text3, fontSize: 11, lineHeight: 16 },
  valor: { color: C.amber, fontSize: 16, fontWeight: '800' },
  label: { color: C.text2, fontSize: 11, fontWeight: '700', marginBottom: 6 },
  escolhido: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: C.bg,
    borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 12,
  },
  sugestao: {
    paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: C.border,
    borderRadius: 10, marginTop: 6, backgroundColor: C.card,
  },
  detLinha: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: C.border,
  },
}));
