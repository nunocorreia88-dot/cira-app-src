// Chat do clube com três abas:
//  · Geral        → coleção `club_chat`, todos os membros aprovados
//                   (com equipa, independentes ou sem equipa).
//  · Equipa       → coleção `club_chat_team`, cada equipa só vê a sua.
//                   Comandante e Site Admin veem a de todas.
//  · Administração → coleção `club_chat_admin`, só Tenente, Capitão,
//                   Comandante e Site Admin.
// As regras são do Firestore; o ecrã só mostra o que o servidor deixa ler.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity,
  Alert, KeyboardAvoidingView, Platform, RefreshControl, Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, makeStyles } from '../theme';
import { Loading, Empty } from '../components';
import { fetchClubChat, sendClubChatMessage, deleteClubChatMessage } from '../data';
import {
  timeAgo, canPublish, podeUsarChat, isModeradorChat, isAdminOrCommander, SEM_EQUIPA,
} from '../utils';

export default function ChatScreen({ profile }) {
  const podeAdmin = isModeradorChat(profile);
  const equipa = String(profile?.team || '').trim();
  // Só tem aba de equipa quem está numa equipa (independentes não)
  const temEquipa = !!equipa && !SEM_EQUIPA.includes(equipa.toLowerCase());
  const [aba, setAba] = useState(temEquipa ? 'equipa' : 'geral');
  const [msgs, setMsgs] = useState([]);
  const [texto, setTexto] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);

  // Espaço para os botões de navegação do Android (voltar / início / recentes).
  // Com botões visíveis o sistema reserva ~48 px em baixo: levantamos a barra do
  // input por essa altura. Com navegação por gestos (só uma linha fina) ou sem
  // barra, fica como estava. Com o teclado aberto não é preciso nada (o teclado
  // já cobre os botões).
  const insets = useSafeAreaInsets();
  const [tecladoAberto, setTecladoAberto] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setTecladoAberto(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setTecladoAberto(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  const botoesVisiveis = insets.bottom >= 36;
  const espacoBotoes = botoesVisiveis && !tecladoAberto ? insets.bottom : 0;

  // Comandante e Site Admin leem as mensagens de todas as equipas (regras).
  const verTodas = isAdminOrCommander(profile);

  const load = useCallback(async (qual = aba) => {
    try {
      const list = await fetchClubChat(qual, equipa, verTodas);
      list.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
      setMsgs(list);
    } catch (e) {
      setMsgs([]);
      Alert.alert(
        'Erro no chat',
        e?.code === 'permission-denied'
          ? 'As regras do Firestore não deixam abrir esta aba. Se o problema continuar, fala com o Comando.'
          : e.message,
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [aba, equipa, profile]);

  useEffect(() => { load(aba); }, [aba, load]);

  const trocarAba = (qual) => {
    if (qual === aba) return;
    setAba(qual);
    setTexto('');
    setLoading(true);
  };

  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    setBusy(true);
    try {
      await sendClubChatMessage({
        aba,
        uid: profile.uid,
        authorName: profile.name || profile.email || 'Operador',
        authorTeam: profile.team || '',
        text: t,
      });
      setTexto('');
      await load(aba);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (e) {
      Alert.alert('Erro ao enviar', e.message);
    } finally {
      setBusy(false);
    }
  };

  const apagar = (m) => {
    const meu = m.uid === profile.uid;
    // Regras: cada um apaga as suas; no chat geral Tenente para cima apaga
    // qualquer uma, no de equipa só o Comandante/Site Admin.
    const possoApagar = meu
      || (aba === 'equipa' ? isAdminOrCommander(profile) : (canPublish(profile) || podeAdmin));
    if (!possoApagar) return;
    Alert.alert('Apagar mensagem', 'Queres apagar esta mensagem?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteClubChatMessage(m.id, aba);
            load(aba);
          } catch (e) {
            Alert.alert('Erro', e.message);
          }
        },
      },
    ]);
  };

  if (loading && !msgs.length) return <Loading text="A carregar o chat..." />;

  if (!podeUsarChat(profile)) {
    return (
      <Empty
        icon="🔒"
        text={'O chat é só para membros aprovados com cargo atribuído.\n\n'
          + 'A tua conta: ' + (profile?.role || 'sem cargo') + '.\n\n'
          + 'Fala com o Comando para te atribuírem o cargo.'}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={st.header}>
        <Text style={st.h1}>Chat</Text>
        <Text style={st.sub}>
          {msgs.length} mensagem(ns) · {
            aba === 'geral' ? 'todos os membros'
              : aba === 'equipa' ? equipa
                : 'só o comando'
          }
        </Text>
      </View>

      <View style={st.abas}>
        {temEquipa && (
          <TouchableOpacity
            onPress={() => trocarAba('equipa')}
            style={[st.aba, aba === 'equipa' && st.abaAtiva]}
            activeOpacity={0.8}
          >
            <Text style={[st.abaTxt, aba === 'equipa' && st.abaTxtAtiva]} numberOfLines={1}>Equipa</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => trocarAba('geral')}
          style={[st.aba, aba === 'geral' && st.abaAtiva]}
          activeOpacity={0.8}
        >
          <Text style={[st.abaTxt, aba === 'geral' && st.abaTxtAtiva]} numberOfLines={1}>Geral</Text>
        </TouchableOpacity>
        {podeAdmin && (
          <TouchableOpacity
            onPress={() => trocarAba('admin')}
            style={[st.aba, aba === 'admin' && st.abaAtiva]}
            activeOpacity={0.8}
          >
            <Text style={[st.abaTxt, aba === 'admin' && st.abaTxtAtiva]} numberOfLines={1}>Administração</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(aba); }} tintColor={C.amber} />}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        {msgs.length === 0 ? (
          <Empty
            icon="💬"
            text={
              aba === 'geral' ? 'Ainda não há mensagens no chat geral. Escreve a primeira.'
                : aba === 'equipa' ? `Ainda não há mensagens da equipa ${equipa}. Escreve a primeira.`
                  : 'Ainda não há mensagens da administração. Escreve a primeira.'
            }
          />
        ) : (
          msgs.map((m) => {
            const meu = m.uid === profile.uid;
            return (
              <TouchableOpacity
                key={m.id}
                activeOpacity={0.8}
                onLongPress={() => apagar(m)}
                style={[st.bubble, meu ? st.mine : st.other]}
              >
                {!meu && (
                  <Text style={st.autor}>
                    {m.authorName || 'Operador'}{m.authorTeam ? ` · ${m.authorTeam}` : ''}
                  </Text>
                )}
                {/* Auditoria M1: o Comandante vê as mensagens de todas as
                    equipas na mesma lista — sem a etiqueta não sabia de quem
                    era a conversa. */}
                {aba === 'equipa' && verTodas && !!(m.team || m.authorTeam) && (
                  <Text style={st.equipaTag}>Equipa {(m.team || m.authorTeam)}</Text>
                )}
                <Text style={[st.msg, meu && { color: C.onAccent }]}>{m.text}</Text>
                <Text style={[st.when, meu && { color: C.onAccent, opacity: 0.6 }]}>{timeAgo(m.createdAt)}</Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <View style={[st.inputBar, { paddingBottom: 12 + espacoBotoes }]}>
        <TextInput
          style={st.input}
          value={texto}
          onChangeText={setTexto}
          placeholder={
            aba === 'geral' ? 'Escreve no chat geral...'
              : aba === 'equipa' ? 'Escreve para a tua equipa...'
                : 'Escreve para a administração...'
          }
          placeholderTextColor={C.text3}
          maxLength={300}
          multiline
        />
        <TouchableOpacity
          onPress={enviar}
          disabled={busy || !texto.trim()}
          style={[st.send, (busy || !texto.trim()) && { opacity: 0.4 }]}
        >
          <Text style={{ color: C.onAccent, fontSize: 16, fontWeight: 'bold' }}>➤</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const st = makeStyles(() => ({
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10 },
  h1: { color: C.text, fontSize: 26, fontWeight: '800', lineHeight: 30 },
  sub: { color: C.text3, fontSize: 13, marginTop: 4, fontWeight: '500' },
  abas: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 12, flexWrap: 'wrap' },
  aba: {
    flex: 1, minWidth: 70, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: 12,
    borderWidth: 1.5, borderColor: C.border2, backgroundColor: C.card,
    // O fundo tem de ser opaco: a sombra por baixo do texto ativo é a mancha
    // clara que aparecia dentro do separador "Geral".
    elevation: 0, shadowOpacity: 0, shadowRadius: 0, shadowOffset: { width: 0, height: 0 },
  },
  abaAtiva: { borderColor: C.amber, backgroundColor: C.amberSoft },
  // backgroundColor transparente: o texto não pinta o seu próprio retângulo.
  abaTxt: { color: C.text2, fontSize: 12, fontWeight: '600', backgroundColor: 'transparent', includeFontPadding: false, textAlign: 'center' },
  abaTxtAtiva: { color: C.amber, fontWeight: 'bold' },
  bubble: { borderRadius: 16, padding: 12, marginBottom: 10, maxWidth: '80%', elevation: 1, shadowColor: C.overlay, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: C.amber, marginLeft: 'auto' },
  other: { alignSelf: 'flex-start', backgroundColor: C.card, borderWidth: 1, borderColor: C.border2 },
  autor: { color: C.amber, fontSize: 11, fontWeight: '600', marginBottom: 4 },
  equipaTag: { color: C.blue, fontSize: 10, fontWeight: '700', marginBottom: 4 },
  msg: { color: C.text, fontSize: 14, lineHeight: 20 },
  when: { color: C.text3, fontSize: 10, marginTop: 6, textAlign: 'right', fontWeight: '500' },
  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 10,
    paddingHorizontal: 14, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.card,
  },
  input: {
    flex: 1, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border,
    borderRadius: 24, paddingHorizontal: 16, paddingVertical: 12,
    color: C.text, fontSize: 14, maxHeight: 100,
  },
  send: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: C.amber,
    alignItems: 'center', justifyContent: 'center',
    elevation: 2, shadowColor: C.amber, shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4, shadowRadius: 4,
  },
}));
