// Perfil: dados do operador, assiduidade e alteração de palavra-passe.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, Image, Alert, TouchableOpacity,
} from 'react-native';
import {
  EmailAuthProvider, reauthenticateWithCredential, updatePassword, sendPasswordResetEmail,
} from 'firebase/auth';
import { C, S, makeStyles, getThemeMode, setThemeMode, subscribeTheme } from '../theme';
import { Card, Badge, Btn, Field, SectionTitle, ModalSheet } from '../components';
import { fetchEvents, fetchUsers } from '../data';
import { isPendente, quotaState, quotaDate } from '../utils';
import { auth } from '../firebase';
import appJson from '../../app.json';

const APP_VERSION = appJson?.expo?.version || '1.0.0';
const APP_BUILD = appJson?.expo?.android?.versionCode || 0;

const TEMAS = [
  { key: 'claro', label: 'Claro', icon: '☀️' },
  { key: 'escuro', label: 'Escuro', icon: '🌙' },
  { key: 'auto', label: 'Automático', icon: '📱' },
];

export default function ProfileScreen({ profile, onLogout, onRefresh }) {
  const [stats, setStats] = useState(null);
  const [tema, setTema] = useState(getThemeMode());
  const [showPass, setShowPass] = useState(false);
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newPass2, setNewPass2] = useState('');
  const [busy, setBusy] = useState(false);

  const loadStats = useCallback(async () => {
    try {
      const events = await fetchEvents();
      let going = 0, maybe = 0, notGoing = 0;
      events.forEach((ev) => {
        const s = (ev.rsvps || {})[profile?.uid];
        if (s === 'going') going++;
        else if (s === 'maybe') maybe++;
        else if (s === 'not_going') notGoing++;
      });
      const total = going + maybe + notGoing;
      setStats({ going, maybe, notGoing, total, rate: total ? Math.round((going / total) * 100) : 0 });
    } catch (_) {}
  }, [profile?.uid]);

  useEffect(() => { loadStats(); }, [loadStats]);

  // Se o tema mudar (aqui ou por o telemóvel mudar), o seletor acompanha
  useEffect(() => subscribeTheme((_ativo, modo) => setTema(modo)), []);

  const escolherTema = (key) => { setTema(key); setThemeMode(key); };

  const hasPassword = !!auth.currentUser?.providerData?.some((p) => p.providerId === 'password');

  const changePassword = async () => {
    if (newPass.length < 6) return Alert.alert('Atenção', 'A nova palavra-passe deve ter pelo menos 6 caracteres.');
    if (newPass !== newPass2) return Alert.alert('Atenção', 'As palavras-passe novas não coincidem.');
    setBusy(true);
    try {
      const user = auth.currentUser;
      if (hasPassword) {
        if (!oldPass) { setBusy(false); return Alert.alert('Atenção', 'Escreve a palavra-passe atual.'); }
        const cred = EmailAuthProvider.credential(user.email, oldPass);
        await reauthenticateWithCredential(user, cred);
        await updatePassword(user, newPass);
        Alert.alert('Feito', 'Palavra-passe alterada.');
      } else {
        await sendPasswordResetEmail(auth, user.email);
        Alert.alert('Email enviado', `Abre o email em ${user.email} e define aí a tua palavra-passe.`);
      }
      setShowPass(false);
      setOldPass(''); setNewPass(''); setNewPass2('');
    } catch (e) {
      Alert.alert('Erro', traduz(e));
    } finally {
      setBusy(false);
    }
  };

  const p = profile || {};
  const inicial = (p.name || p.email || 'OP').slice(0, 2).toUpperCase();
  const pendente = isPendente(p);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <View style={{ alignItems: 'center', marginBottom: 18 }}>
        {p.photoUrl ? (
          <Image source={{ uri: p.photoUrl }} style={st.avatar} />
        ) : (
          <View style={[st.avatar, st.avatarEmpty]}><Text style={st.avatarText}>{inicial}</Text></View>
        )}
        <Text style={st.name}>{p.name || 'Sem nome'}</Text>
        <Text style={st.sub}>{p.role || 'Convidado'} · {p.rank || 'Recruta'}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Badge label={p.team || 'SEM EQUIPA'} />
          {/* Regras: a conta conta como pendente se o documento o diz OU se o
              cargo ainda é Convidado (contas antigas não têm pendingApproval). */}
          <Badge
            label={pendente ? 'PENDENTE' : 'CONTA ATIVA'}
            color={pendente ? C.amber : C.green}
            bg={pendente ? C.amberSoft : C.greenSoft}
          />
        </View>
      </View>

      <Card>
        <Row label="Email" value={p.email || auth.currentUser?.email || '—'} />
        <Row label="Equipa" value={p.team || 'Nenhuma'} />
        <Row label="Patente" value={p.rank || '—'} />
        <Row label="Função" value={p.position || '—'} />
        <Row label="Cargo" value={p.role || 'Convidado'} last />
      </Card>

      <SectionTitle>Assiduidade</SectionTitle>
      <Card>
        {!stats ? (
          <Text style={st.muted}>A calcular...</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
              <Stat label="Presenças" value={stats.going} color={C.green} />
              <Stat label="Talvez" value={stats.maybe} color={C.amber} />
              <Stat label="Faltas" value={stats.notGoing} color={C.red} />
            </View>
            <View style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                <Text style={st.muted}>Assiduidade</Text>
                <Text style={{ color: C.amber, fontSize: 12, fontWeight: 'bold' }}>{stats.rate}%</Text>
              </View>
              <View style={st.barBg}><View style={[st.barFill, { width: `${stats.rate}%` }]} /></View>
              <Text style={[st.muted, { marginTop: 5 }]}>{stats.total} evento(s) com resposta</Text>
            </View>
          </>
        )}
      </Card>

      {!pendente && (
        <>
          <SectionTitle>Cota</SectionTitle>
          <Card>
            {(() => {
              const est = quotaState(profile);
              return (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={st.muted}>
                      {est === 'em-dia' ? 'Válida até' : est === 'em-falta' ? 'Expirou em' : 'Ainda sem pagamento registado'}
                    </Text>
                    {est !== 'sem-registo' && (
                      <Text style={{ color: C.text, fontSize: 18, fontWeight: '800', marginTop: 3 }}>{quotaDate(profile.quotaValidUntil)}</Text>
                    )}
                  </View>
                  {est === 'em-dia' && <Badge label="EM DIA" color={C.green} bg={C.greenSoft} />}
                  {est === 'em-falta' && <Badge label="EM FALTA" color={C.red} bg={C.redSoft} />}
                  {est === 'sem-registo' && <Badge label="SEM REGISTO" color={C.text3} bg={C.overlaySoft} />}
                </View>
              );
            })()}
          </Card>
        </>
      )}

      <SectionTitle>Tema</SectionTitle>
      <Card>
        <Text style={st.muted}>Escolhe o aspeto da app. Em “Automático” segue o tema do telemóvel.</Text>
        <View style={st.temaRow}>
          {TEMAS.map((t) => {
            const ativo = tema === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => escolherTema(t.key)}
                activeOpacity={0.75}
                style={[st.temaBtn, ativo && st.temaBtnAtivo]}
              >
                <Text style={{ fontSize: 18 }}>{t.icon}</Text>
                <Text style={[st.temaLabel, ativo && { color: C.amber, fontWeight: 'bold' }]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Card>

      <SectionTitle>Segurança</SectionTitle>
      <Btn
        title={hasPassword ? 'Alterar palavra-passe' : 'Definir palavra-passe'}
        icon="🔑"
        outline
        color={C.amber}
        onPress={() => setShowPass(true)}
      />
      <Btn title="Sair da conta" icon="🚪" outline color={C.red} onPress={onLogout} style={{ marginTop: 10 }} />

      <View style={{ alignItems: 'center', marginTop: 22 }}>
        <Text style={[st.muted, { fontSize: 11 }]}>CIRA Airsoft · versão {APP_VERSION} (build {APP_BUILD})</Text>
      </View>

      <ModalSheet
        visible={showPass}
        title={hasPassword ? 'Alterar palavra-passe' : 'Definir palavra-passe'}
        onClose={() => setShowPass(false)}
        footer={<Btn title={busy ? 'A guardar...' : 'Guardar'} onPress={changePassword} disabled={busy} style={{ marginTop: 14 }} />}
      >
        {hasPassword ? (
          <>
            <Field label="Palavra-passe atual" value={oldPass} onChangeText={setOldPass} secureTextEntry placeholder="••••••••" />
            <Field label="Nova palavra-passe" value={newPass} onChangeText={setNewPass} secureTextEntry placeholder="mínimo 6 caracteres" />
            <Field label="Repetir nova" value={newPass2} onChangeText={setNewPass2} secureTextEntry placeholder="••••••••" />
          </>
        ) : (
          <>
            <Text style={st.muted}>
              A tua conta foi criada com o Google. Vamos enviar um link para {auth.currentUser?.email} e defines aí a palavra-passe.
            </Text>
            <Btn title="Enviar link" onPress={changePassword} disabled={busy} style={{ marginTop: 14 }} />
          </>
        )}
      </ModalSheet>
    </ScrollView>
  );
}

function Row({ label, value, last }) {
  return (
    <View style={[st.row, !last && { borderBottomWidth: 1, borderBottomColor: C.border }]}>
      <Text style={st.rowLabel}>{label}</Text>
      <Text style={st.rowValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function Stat({ label, value, color }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color, fontSize: 22, fontWeight: 'bold' }}>{value}</Text>
      <Text style={st.muted}>{label}</Text>
    </View>
  );
}

function traduz(err) {
  const c = String(err?.code || '');
  if (c.includes('wrong-password') || c.includes('invalid-credential')) return 'Palavra-passe atual incorreta.';
  if (c.includes('weak-password')) return 'Palavra-passe demasiado fraca.';
  if (c.includes('too-many-requests')) return 'Demasiadas tentativas. Tenta mais tarde.';
  if (c.includes('network')) return 'Sem ligação à internet.';
  return err?.message || 'Erro desconhecido.';
}

const st = makeStyles(() => ({
  avatar: { width: 100, height: 100, borderRadius: 50, borderWidth: 2, borderColor: C.amber + '88', backgroundColor: C.surface },
  avatarEmpty: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: C.amber, fontSize: 32, fontWeight: '800' },
  name: { color: C.text, fontSize: 22, fontWeight: '800', marginTop: 12, lineHeight: 28 },
  sub: { color: C.text3, fontSize: 13, marginTop: 4, fontWeight: '500' },
  muted: { color: C.text3, fontSize: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  rowLabel: { color: C.text3, fontSize: 13, fontWeight: '500' },
  rowValue: { color: C.text, fontSize: 13, fontWeight: '600', flex: 1, textAlign: 'right', marginLeft: 12 },
  temaRow: { flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' },
  temaBtn: {
    flex: 1, minWidth: 80, alignItems: 'center', paddingVertical: 14, borderRadius: 12,
    borderWidth: 1.5, borderColor: C.border2, backgroundColor: C.card,
    elevation: 1, shadowColor: C.overlay, shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2, shadowRadius: 2,
  },
  temaBtnAtivo: { borderColor: C.amber, backgroundColor: C.amberSoft },
  temaLabel: { color: C.text2, fontSize: 12, marginTop: 6, fontWeight: '500' },
  barBg: { height: 8, backgroundColor: C.surface, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  barFill: { height: 8, backgroundColor: C.amber, borderRadius: 4 },
}));
