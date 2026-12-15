// CIRA Airsoft — app móvel
// Espelha o site: início, eventos (com RSVP que alimenta o balanceador),
// equipas, galeria, perfil e backoffice completo.
import React, { useEffect, useState, useCallback } from 'react';
import {
  Text, View, TextInput, TouchableOpacity, Alert,
  ActivityIndicator, ScrollView, Image, KeyboardAvoidingView, Platform, Modal,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GoogleSignin, statusCodes,
} from '@react-native-google-signin/google-signin';
import {
  GoogleAuthProvider, signInWithCredential, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './src/firebase';
import { C, makeStyles, initTheme, watchSystemTheme, subscribeTheme, getActiveTheme } from './src/theme';
import { getUser, createUserRecord, fetchTeams } from './src/data';
import { canPublish, canManageUsers, podeUsarChat, isApproved } from './src/utils';
import { registarPushToken, desregistarPushToken, escutarNotificacoes } from './src/push';
import appJson from './app.json';

const APP_VERSION = appJson?.expo?.version || '1.0.0';
const APP_BUILD = appJson?.expo?.android?.versionCode || 0;

import HomeScreen from './src/screens/HomeScreen';
import EventsScreen from './src/screens/EventsScreen';
import { TeamsScreen, GalleryScreen } from './src/screens/TeamsGallery';
import ProfileScreen from './src/screens/ProfileScreen';
import BackofficeScreen from './src/screens/BackofficeScreen';
import BalancerScreen from './src/screens/BalancerScreen';
import MarketplaceScreen from './src/screens/MarketplaceScreen';
import FieldsScreen from './src/screens/FieldsScreen';
import RulesScreen from './src/screens/RulesScreen';
import ChatScreen from './src/screens/ChatScreen';

// Login Google NATIVO (não passa pelo navegador).
// O Google deixou de aceitar o retorno por scheme customizado nos clients
// Android, por isso o expo-auth-session dava sempre "400 invalid_request".
// O cliente nativo encontra o client Android pelo pacote + SHA-1 e devolve
// um idToken emitido para o client WEB do mesmo projeto.
// Client Android: 793141943358-72uonqjcs5af7q3c6cnvvd9jgg7sirrj.apps.googleusercontent.com
// SHA-1 do keystore do EAS: 4F:DE:4A:4C:01:AB:F8:AA:77:EA:E2:ED:E6:72:1A:2C:52:DB:C8:F5
const WEB_CLIENT_ID = '793141943358-lkk9pfirogojgb7der2b68lofineqvq1.apps.googleusercontent.com';

GoogleSignin.configure({
  webClientId: WEB_CLIENT_ID,
  offlineAccess: false,
});

function authErrorMessage(err) {
  const code = (err && err.code) || '';
  const msg = (err && err.message) || '';
  if (code.includes('user-not-found')) return 'Não existe conta com esse email.';
  if (code.includes('invalid-email')) return 'Email inválido.';
  if (code.includes('too-many-requests')) return 'Demasiadas tentativas. Tenta dentro de alguns minutos.';
  if (code.includes('network-request-failed')) return 'Sem ligação à internet.';
  if (code.includes('wrong-password') || code.includes('invalid-credential'))
    return 'Email ou palavra-passe incorretos.\n\nSe a tua conta foi criada com o Google, usa o botão "Entrar com o Google".';
  if (code.includes('email-already-in-use')) return 'Já existe uma conta com esse email.';
  if (code.includes('weak-password')) return 'A palavra-passe é demasiado fraca (mínimo 6 caracteres).';
  if (code.includes('operation-not-allowed')) return 'Esta conta não tem palavra-passe definida. Usa "Entrar com o Google".';
  if (code.includes('missing-or-invalid-nonce')) return 'O login Google falhou. Tenta novamente.';
  return msg || 'Erro desconhecido.';
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppInner />
    </SafeAreaProvider>
  );
}

function AppInner() {
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('inicio');
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [name, setName] = useState('');
  // Registo: equipa do clube, equipa/clube externo ou independente (como no site v12.15)
  const [teams, setTeams] = useState([]);
  const [teamChoice, setTeamChoice] = useState('');
  const [externalTeam, setExternalTeam] = useState('');
  const [escolherEquipa, setEscolherEquipa] = useState(false);
  const [tema, setTema] = useState(getActiveTheme());

  // Tema: lê a escolha guardada, passa a seguir o telemóvel e redesenha
  // quando o tema muda (claro ↔ escuro).
  useEffect(() => {
    let vivo = true;
    // Depois do primeiro desenho: o arranque nunca fica à espera do armazenamento.
    const t = setTimeout(() => {
      initTheme().then((ativo) => { if (vivo) setTema(ativo); }).catch(() => {});
    }, 0);
    watchSystemTheme();
    const unsub = subscribeTheme((ativo) => setTema(ativo));
    return () => { vivo = false; clearTimeout(t); unsub(); };
  }, []);

  const refreshProfile = useCallback(async (u) => {
    if (!u) { setProfile(null); return; }
    try {
      const p = await getUser(u.uid);
      setProfile(p
        ? { ...p, uid: u.uid, email: p.email || u.email }
        : { uid: u.uid, email: u.email, name: u.displayName || u.email, role: 'Convidado', pendingApproval: true });
    } catch (e) {
      console.warn('Perfil:', e.message);
      setProfile({ uid: u.uid, email: u.email, name: u.displayName || u.email, role: 'Convidado', pendingApproval: true });
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      try {
        await refreshProfile(u);
      } catch (e) {
        // sem rede ou Firestore a falhar: entra na mesma, sem perfil
        setProfile(null);
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, [refreshProfile]);

  // Push: regista o token quando o utilizador está aprovado
  useEffect(() => {
    if (!user?.uid || !profile) return;
    if (!isApproved(profile)) return;
    registarPushToken(user.uid, profile).catch(() => {});
  }, [user?.uid, profile?.role, profile?.pendingApproval]);

  // Push: escuta notificações recebidas / tocadas
  useEffect(() => {
    const stop = escutarNotificacoes({
      onTocada: (res) => {
        // Se a notificação tiver um link tipo "tab:eventos", muda de separador
        const link = res?.notification?.request?.content?.data?.link;
        if (typeof link === 'string' && link.startsWith('tab:')) {
          setTab(link.slice(4));
        }
      },
    });
    return stop;
  }, []);

  /** Login Google nativo — abre o seletor de contas do Android, sem navegador. */
  async function handleGoogleLogin() {
    setBusy(true);
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const res = await GoogleSignin.signIn();

      // a API mudou entre versões: idToken pode vir na raiz ou em res.data
      const idToken = res?.idToken || res?.data?.idToken;
      if (!idToken) throw new Error('O Google não devolveu o token de identidade (idToken).');

      const credential = GoogleAuthProvider.credential(idToken);
      const cred = await signInWithCredential(auth, credential);

      // se ainda não existe documento no Firestore, cria pendente
      const snap = await getDoc(doc(db, 'users', cred.user.uid));
      if (!snap.exists()) {
        await createUserRecord(cred.user.uid, {
          name: cred.user.displayName || cred.user.email,
          email: cred.user.email,
          team: 'Nenhuma',
        });
      }
      await refreshProfile(cred.user);
    } catch (e) {
      if (e?.code === statusCodes.SIGN_IN_CANCELLED) {
        // o utilizador fechou o seletor — não é erro
      } else if (e?.code === statusCodes.IN_PROGRESS) {
        Alert.alert('Aguarda', 'O login já está a decorrer.');
      } else if (e?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        Alert.alert('Google Play Services', 'O teu telemóvel não tem os serviços do Google atualizados.');
      } else {
        Alert.alert('Erro no login Google', (e?.message || authErrorMessage(e)) +
          '\n\nSe persistir, confirma no Google Cloud que o client Android tem o SHA-1 do build.\nCódigo: ' + (e?.code || 'sem código'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailLogin() {
    if (!email.trim() || !pass) return Alert.alert('Atenção', 'Preenche o email e a palavra-passe.');
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
    } catch (e) {
      Alert.alert('Erro no login', authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister() {
    if (!email.trim() || !pass || !name.trim()) return Alert.alert('Atenção', 'Preenche nome, email e palavra-passe.');
    if (pass.length < 6) return Alert.alert('Atenção', 'A palavra-passe deve ter pelo menos 6 caracteres.');
    const team = teamChoice === '__external__' ? externalTeam.trim() : teamChoice;
    if (teamChoice === '__external__' && !team) return Alert.alert('Atenção', 'Escreve o nome da tua equipa ou clube externo.');
    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
      await createUserRecord(cred.user.uid, { name: name.trim(), email: email.trim(), team: team || 'Nenhuma' });
      Alert.alert('Conta criada', 'A tua conta ficou pendente de aprovação. A patente fica como 10. Recruta até ser aprovada.');
    } catch (e) {
      Alert.alert('Erro no registo', authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** Vai buscar as equipas do clube para a escolha no registo. */
  async function abrirEscolhaEquipa() {
    try { setTeams(await fetchTeams()); } catch (_) {}
    setEscolherEquipa(true);
  }

  async function handleForgot() {
    if (!email.trim()) return Alert.alert('Atenção', 'Escreve o teu email no campo acima.');
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (_) {}
    Alert.alert('Email enviado', `Se existir uma conta com ${email.trim()}, recebeste um link para definir uma nova palavra-passe.\n\nVerifica também a pasta de spam.`);
    setBusy(false);
  }

  async function handleLogout() {
    try {
      if (user?.uid) await desregistarPushToken(user.uid);
      await signOut(auth);
      setTab('inicio');
    } catch (e) {
      Alert.alert('Erro', e.message);
    }
  }

  if (loading) {
    return (
      <View style={st.splash}>
        <StatusBar style={tema === 'claro' ? 'dark' : 'light'} />
        <Image source={require('./icon-square.png')} style={{ width: 88, height: 88, borderRadius: 20 }} />
        <ActivityIndicator size="large" color={C.amber} style={{ marginTop: 20 }} />
      </View>
    );
  }

  // ---------- Sem sessão ----------
  if (!user) {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style={tema === 'claro' ? 'dark' : 'light'} />
        <ScrollView contentContainerStyle={[st.authWrap, { paddingTop: Math.max(insets.top, 20) + 10 }]} keyboardShouldPersistTaps="handled">
          <Image source={require('./icon-square.png')} style={st.logo} />
          <Text style={st.brand}>CIRA</Text>
          <Text style={st.brandSub}>Contingente Independente do Ribatejo e Arredores</Text>

          <View style={st.authCard}>
            <Text style={st.authTitle}>{mode === 'login' ? 'Entrar' : 'Criar conta'}</Text>

            {mode === 'register' && (
              <>
                <Text style={st.label}>Nome</Text>
                <TextInput style={st.input} value={name} onChangeText={setName} placeholder="O teu nome" placeholderTextColor={C.text3} />
              </>
            )}

            <Text style={st.label}>Email</Text>
            <TextInput style={st.input} value={email} onChangeText={setEmail} placeholder="exemplo@cira.pt"
              placeholderTextColor={C.text3} keyboardType="email-address" autoCapitalize="none" />

            <Text style={st.label}>Palavra-passe</Text>
            <TextInput style={st.input} value={pass} onChangeText={setPass} placeholder="••••••••"
              placeholderTextColor={C.text3} secureTextEntry />

            {mode === 'register' && (
              <>
                <Text style={st.label}>Equipa / Clube</Text>
                <TouchableOpacity
                  style={[st.input, { justifyContent: 'center' }]}
                  onPress={abrirEscolhaEquipa}
                >
                  <Text style={{ color: teamChoice ? C.text : C.text3, fontSize: 14 }}>
                    {teamChoice === '__external__'
                      ? (externalTeam.trim() || 'Clube externo — escrever o nome')
                      : (teamChoice || 'Escolher equipa')}
                  </Text>
                </TouchableOpacity>
                {teamChoice === '__external__' && (
                  <TextInput
                    style={[st.input, { marginTop: 8 }]}
                    value={externalTeam}
                    onChangeText={setExternalTeam}
                    placeholder="Nome da equipa ou clube externo"
                    placeholderTextColor={C.text3}
                    maxLength={80}
                  />
                )}
                <Text style={st.hint}>
                  A patente fica como 10. Recruta até um responsável da equipa ou o Comando aprovar o registo.
                </Text>
              </>
            )}

            <TouchableOpacity style={st.primary} disabled={busy}
              onPress={mode === 'login' ? handleEmailLogin : handleRegister}>
              <Text style={st.primaryText}>{busy ? 'Aguarda...' : (mode === 'login' ? 'Entrar' : 'Criar conta')}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={st.google} disabled={busy} onPress={handleGoogleLogin}>
              <Text style={st.googleText}>Entrar com o Google</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setMode(mode === 'login' ? 'register' : 'login')}>
              <Text style={st.link}>{mode === 'login' ? 'Ainda não tenho conta — registar' : 'Já tenho conta — entrar'}</Text>
            </TouchableOpacity>

            {mode === 'login' && (
              <TouchableOpacity onPress={handleForgot}>
                <Text style={[st.link, { color: C.text3 }]}>Esqueci-me da palavra-passe</Text>
              </TouchableOpacity>
            )}
          </View>

          <Text style={st.appVersion}>CIRA Airsoft · v{APP_VERSION} (build {APP_BUILD})</Text>
        </ScrollView>

        {/* Escolha da equipa no registo */}
        <Modal visible={escolherEquipa} transparent animationType="fade" onRequestClose={() => setEscolherEquipa(false)}>
          <View style={st.pickerOverlay}>
            <View style={st.pickerBox}>
              <Text style={st.pickerTitle}>Equipa / Clube</Text>
              <ScrollView style={{ maxHeight: 320 }}>
                <TouchableOpacity
                  style={[st.pickerRow, teamChoice === 'Nenhuma' && { backgroundColor: C.amberSoft }]}
                  onPress={() => { setTeamChoice('Nenhuma'); setEscolherEquipa(false); }}
                >
                  <Text style={st.pickerRowText}>Independente / Sem equipa</Text>
                </TouchableOpacity>
                {teams.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    style={[st.pickerRow, teamChoice === t.name && { backgroundColor: C.amberSoft }]}
                    onPress={() => { setTeamChoice(t.name); setEscolherEquipa(false); }}
                  >
                    <Text style={st.pickerRowText}>{t.name}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  style={[st.pickerRow, teamChoice === '__external__' && { backgroundColor: C.amberSoft }]}
                  onPress={() => { setTeamChoice('__external__'); setEscolherEquipa(false); }}
                >
                  <Text style={st.pickerRowText}>Outra equipa / Clube externo…</Text>
                </TouchableOpacity>
              </ScrollView>
              <TouchableOpacity onPress={() => setEscolherEquipa(false)} style={{ paddingVertical: 12, alignItems: 'center' }}>
                <Text style={{ color: C.amber, fontSize: 12, fontWeight: '700' }}>Cancelar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    );
  }

  // ---------- Com sessão ----------
  // O separador "Gestão" só aparece a quem tem cargo no backoffice
  const temBackoffice = canPublish(profile) || canManageUsers(profile);
  const TABS = [
    { key: 'inicio', label: 'Início', icon: '🏠' },
    { key: 'eventos', label: 'Eventos', icon: '📅' },
    { key: 'campos', label: 'Campos', icon: '📍' },
    { key: 'equipas', label: 'Equipas', icon: '🛡️' },
    { key: 'marketplace', label: 'Market', icon: '🛒' },
    { key: 'galeria', label: 'Galeria', icon: '📷' },
    // O chat só aparece a quem as regras do Firestore deixam entrar
    ...(podeUsarChat(profile) ? [{ key: 'chat', label: 'Chat', icon: '💬' }] : []),
    { key: 'regras', label: 'Regras', icon: '📜' },
    ...(temBackoffice ? [{ key: 'backoffice', label: 'Gestão', icon: '⚙️' }] : []),
    { key: 'perfil', label: 'Perfil', icon: '👤' },
  ];

  return (
    <View key={tema} style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style={tema === 'claro' ? 'dark' : 'light'} />

      {/* Topo: marca + avatar */}
      <View style={[st.header, { paddingTop: Math.max(insets.top, 14) + 8 }]}>
        <View>
          <Text style={st.headerBrand}>CIRA</Text>
          <Text style={st.headerSub}>{profile?.name || user.email}</Text>
        </View>
        <TouchableOpacity onPress={() => setTab('perfil')}>
          {profile?.photoUrl ? (
            <Image source={{ uri: profile.photoUrl }} style={st.headerAvatar} />
          ) : (
            <View style={[st.headerAvatar, { alignItems: 'center', justifyContent: 'center' }]}>
              <Text style={{ color: C.amber, fontWeight: 'bold', fontSize: 12 }}>
                {(profile?.name || 'OP').slice(0, 2).toUpperCase()}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Menu por cima, logo abaixo da marca (rola na horizontal) */}
      <View style={st.tabbarWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.tabbar}
        >
          {TABS.map((t) => {
            const ativo = tab === t.key;
            return (
              <TouchableOpacity key={t.key} onPress={() => setTab(t.key)} style={st.tabBtn} activeOpacity={0.7}>
                <Text style={{ fontSize: 16, opacity: ativo ? 1 : 0.4 }}>{t.icon}</Text>
                <Text style={[st.tabLabel, ativo && { color: C.amber, fontWeight: 'bold' }]}>{t.label}</Text>
                {ativo && <View style={st.tabUnderline} />}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={{ flex: 1 }}>
        {tab === 'inicio' && <HomeScreen profile={profile} />}
        {tab === 'eventos' && <EventsScreen profile={profile} onOpenBalancer={() => setTab('balanceador')} />}
        {tab === 'campos' && <FieldsScreen profile={profile} />}
        {tab === 'equipas' && <TeamsScreen />}
        {tab === 'marketplace' && <MarketplaceScreen profile={profile} />}
        {tab === 'galeria' && <GalleryScreen />}
        {tab === 'chat' && podeUsarChat(profile) && <ChatScreen profile={profile} />}
        {tab === 'regras' && <RulesScreen />}
        {tab === 'backoffice' && <BackofficeScreen profile={profile} />}
        {tab === 'perfil' && <ProfileScreen profile={profile} onLogout={handleLogout} onRefresh={() => refreshProfile(user)} />}
        {tab === 'balanceador' && (
          <View style={{ flex: 1 }}>
            <TouchableOpacity onPress={() => setTab('eventos')} style={st.back}>
              <Text style={{ color: C.amber, fontSize: 12, fontWeight: '700' }}>‹ Voltar aos eventos</Text>
            </TouchableOpacity>
            <BalancerScreen />
          </View>
        )}
      </View>

    </View>
  );
}

const st = makeStyles(() => ({
  splash: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  authWrap: { flexGrow: 1, backgroundColor: C.bg, padding: 20, justifyContent: 'center' },
  logo: { width: 84, height: 84, borderRadius: 20, alignSelf: 'center' },
  brand: { color: C.amber, fontSize: 30, fontWeight: 'bold', letterSpacing: 6, textAlign: 'center', marginTop: 12 },
  brandSub: { color: C.text3, fontSize: 10, textAlign: 'center', marginTop: 4, marginBottom: 22 },
  authCard: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 18 },
  authTitle: { color: C.text, fontSize: 18, fontWeight: 'bold', marginBottom: 14 },
  label: { color: C.text2, fontSize: 11, fontWeight: '700', marginBottom: 5, marginTop: 8 },
  input: {
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 11, color: C.text, fontSize: 14,
  },
  primary: { backgroundColor: C.amber, borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 18 },
  primaryText: { color: C.onAccent, fontWeight: 'bold', fontSize: 14 },
  google: {
    backgroundColor: C.googleBg, borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 10,
  },
  googleText: { color: C.googleText, fontWeight: '700', fontSize: 13 },
  link: { color: C.amber, fontSize: 11, textAlign: 'center', marginTop: 14 },
  appVersion: { color: C.text3, fontSize: 10, textAlign: 'center', marginTop: 22, opacity: 0.6 },
  hint: { color: C.text3, fontSize: 10, lineHeight: 14, marginTop: 8 },
  pickerOverlay: {
    flex: 1, backgroundColor: C.overlay, justifyContent: 'center', padding: 24,
  },
  pickerBox: {
    backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border2, padding: 16,
  },
  pickerTitle: { color: C.amber, fontSize: 15, fontWeight: 'bold', marginBottom: 10 },
  pickerRow: { paddingVertical: 11, paddingHorizontal: 10, borderRadius: 8 },
  pickerRowText: { color: C.text, fontSize: 13 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingBottom: 10,
    borderBottomWidth: 1, borderBottomColor: C.border, backgroundColor: C.overlaySoft,
  },
  headerBrand: { color: C.amber, fontSize: 16, fontWeight: 'bold', letterSpacing: 3 },
  headerSub: { color: C.text3, fontSize: 10, marginTop: 1 },
  headerAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.surface, borderWidth: 1, borderColor: C.amber + '66' },
  tabbarWrap: {
    borderBottomWidth: 1, borderBottomColor: C.border, backgroundColor: C.card,
  },
  tabbar: {
    flexDirection: 'row', alignItems: 'center',
    paddingTop: 8, paddingBottom: 8, paddingHorizontal: 6,
  },
  tabBtn: { minWidth: 62, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabLabel: { color: C.text3, fontSize: 9, marginTop: 2 },
  tabUnderline: {
    position: 'absolute', bottom: -8, height: 2, width: 26,
    borderRadius: 2, backgroundColor: C.amber,
  },
  back: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border },
}));
