// Chat interno do clube (coleção `club_chat`, a mesma do site).
// Basta a conta estar aprovada (o site v12.15 também deixa entrar membros
// independentes e de clubes externos).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity,
  Alert, KeyboardAvoidingView, Platform, RefreshControl,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Loading, Empty } from '../components';
import { fetchClubChat, sendClubChatMessage, deleteClubChatMessage } from '../data';
import { timeAgo, normRole, canPublish } from '../utils';

// Equipas que não contam como equipa: as regras do Firestore também as excluem do chat.
const SEM_EQUIPA = ['', 'independente', 'sem equipa', 'externo', 'clube externo'];

/** Quem pode usar o chat: conta aprovada (cargo != Convidado) e com equipa.
 *  É esta a regra do Firestore (`club_chat`), por isso a app tem de perguntar
 *  o mesmo — senão o envio é recusado pelas regras ("sem permissões"). */
function podeUsarChat(profile) {
  if (!profile) return false;
  if (profile.pendingApproval !== false) return false;
  if (normRole(profile.role) === 'convidado') return false;
  const equipa = String(profile.team || '').trim().toLowerCase();
  return !SEM_EQUIPA.includes(equipa);
}

export default function ChatScreen({ profile }) {
  const [msgs, setMsgs] = useState([]);
  const [texto, setTexto] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const list = await fetchClubChat();
      list.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
      setMsgs(list);
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    setBusy(true);
    try {
      await sendClubChatMessage({
        uid: profile.uid,
        authorName: profile.name || profile.email || 'Operador',
        authorTeam: profile.team || '',
        text: t,
      });
      setTexto('');
      await load();
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (e) {
      Alert.alert('Erro ao enviar', e.message);
    } finally {
      setBusy(false);
    }
  };

  const apagar = (m) => {
    const meu = m.uid === profile.uid;
    if (!meu && !canPublish(profile)) return;
    Alert.alert('Apagar mensagem', 'Queres apagar esta mensagem?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteClubChatMessage(m.id);
            load();
          } catch (e) {
            Alert.alert('Erro', e.message);
          }
        },
      },
    ]);
  };

  if (loading) return <Loading text="A carregar o chat..." />;

  if (!podeUsarChat(profile)) {
    return (
      <Empty
        icon="🔒"
        text={'O chat do clube é só para membros aprovados e com equipa atribuída.\n\n'
          + 'A tua conta: ' + (profile?.role || 'sem cargo') + ' · equipa: '
          + (String(profile?.team || '').trim() || 'sem equipa') + '.\n\n'
          + 'Fala com o Comando para te atribuírem uma equipa.'}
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
        <Text style={st.h1}>Chat do clube</Text>
        <Text style={st.sub}>{msgs.length} mensagem(ns)</Text>
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        {msgs.length === 0 ? (
          <Empty icon="💬" text="Ainda não há mensagens. Escreve a primeira." />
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
                <Text style={[st.msg, meu && { color: C.onAccent }]}>{m.text}</Text>
                <Text style={[st.when, meu && { color: C.onAccent, opacity: 0.6 }]}>{timeAgo(m.createdAt)}</Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <View style={st.inputBar}>
        <TextInput
          style={st.input}
          value={texto}
          onChangeText={setTexto}
          placeholder="Escreve uma mensagem..."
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
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  h1: { color: C.text, fontSize: 22, fontWeight: 'bold' },
  sub: { color: C.text3, fontSize: 12, marginTop: 2 },
  bubble: { borderRadius: 12, padding: 10, marginBottom: 8, maxWidth: '85%' },
  mine: { alignSelf: 'flex-end', backgroundColor: C.amber },
  other: { alignSelf: 'flex-start', backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  autor: { color: C.amber, fontSize: 10, fontWeight: 'bold', marginBottom: 3 },
  msg: { color: C.text, fontSize: 13, lineHeight: 19 },
  when: { color: C.text3, fontSize: 9, marginTop: 4, textAlign: 'right' },
  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: 12, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.card,
  },
  input: {
    flex: 1, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border,
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9,
    color: C.text, fontSize: 13, maxHeight: 100,
  },
  send: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.amber,
    alignItems: 'center', justifyContent: 'center',
  },
}));
