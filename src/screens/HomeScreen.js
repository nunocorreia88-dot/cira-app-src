// Início: feed de comunicados + AAR, e notificações.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, TouchableOpacity, Alert,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Badge, Btn, Loading, Empty, SectionTitle, Chip, ModalSheet } from '../components';
import { formatDate, timeAgo, stripHtml } from '../utils';
import { fetchFeed, fetchNotifications, fetchEvents } from '../data';

export default function HomeScreen({ profile }) {
  const [feed, setFeed] = useState([]);
  const [notifs, setNotifs] = useState([]);
  const [nextEvent, setNextEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('tudo');
  const [open, setOpen] = useState(null);
  const [showNotifs, setShowNotifs] = useState(false);

  const load = useCallback(async () => {
    try {
      const [f, n, evs] = await Promise.all([fetchFeed(), fetchNotifications(30), fetchEvents()]);
      setFeed(f);
      setNotifs(n);
      const today = new Date().toISOString().slice(0, 10);
      const upcoming = evs.filter((e) => (e.date || '') >= today);
      upcoming.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      if (upcoming[0]) setNextEvent({ id: upcoming[0].id, title: upcoming[0].title, date: upcoming[0].date });
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const shown = feed.filter((i) => {
    if (filter === 'noticias') return i._kind === 'news';
    if (filter === 'aar') return i._kind === 'aar';
    return true;
  });

  if (loading) return <Loading text="A carregar o portal..." />;

  const unread = notifs.filter((n) => timeAgo(n.createdAt).includes('agora') || timeAgo(n.createdAt).includes('min') || timeAgo(n.createdAt).includes(' h')).length;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={st.eyebrow}>CIRA</Text>
            <Text style={st.h1}>Olá, {profile?.name?.split(' ')[0] || 'operador'}</Text>
            <Text style={st.sub}>{profile?.team || 'Sem equipa'} · {profile?.rank || ''}</Text>
          </View>
          <TouchableOpacity onPress={() => setShowNotifs(true)} style={st.bell}>
            <Text style={{ fontSize: 18 }}>🔔</Text>
            {unread > 0 && (
              <View style={st.bellBadge}><Text style={st.bellBadgeText}>{unread > 9 ? '9+' : unread}</Text></View>
            )}
          </TouchableOpacity>
        </View>

        {profile?.pendingApproval && (
          <Card style={{ marginTop: 14, borderColor: C.amber + '77', backgroundColor: C.amberSoft }}>
            <Text style={{ color: C.amber, fontSize: 12, fontWeight: '700' }}>⏳ Conta pendente de aprovação</Text>
            <Text style={{ color: C.text2, fontSize: 11, marginTop: 4, lineHeight: 16 }}>
              Podes ver tudo, mas responder aos eventos e publicar só fica disponível depois de um responsável aprovar.
            </Text>
          </Card>
        )}

        {nextEvent && (
          <Card style={{ marginTop: 16, backgroundColor: C.card2, borderColor: C.border2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ color: C.amber, fontSize: 11, fontWeight: 'bold' }}>Próximo evento</Text>
            </View>
            <Text style={{ color: C.text, fontSize: 15, fontWeight: 'bold' }}>{nextEvent.title}</Text>
            <Text style={{ color: C.text2, fontSize: 12, marginTop: 4 }}>
              {formatDate(nextEvent.date)}
            </Text>
          </Card>
        )}

        <View style={{ flexDirection: 'row', marginTop: 16, flexWrap: 'wrap' }}>
          <Chip label="Tudo" active={filter === 'tudo'} onPress={() => setFilter('tudo')} />
          <Chip label="Notícias" active={filter === 'noticias'} onPress={() => setFilter('noticias')} />
          <Chip label="AAR" active={filter === 'aar'} onPress={() => setFilter('aar')} />
          <Chip label="Próximo" active={filter === 'proximos'} onPress={() => setFilter('proximos')} />
        </View>

        {shown.length === 0 ? (
          <Empty icon="📰" text="Ainda não há publicações. Assim que o Comando publicar, aparece aqui." />
        ) : (
          shown.map((post) => (
            <Card key={post._kind + post.id} style={{ marginTop: 12 }}>
              <TouchableOpacity onPress={() => setOpen(post)} activeOpacity={0.7}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Badge
                    label={post._kind === 'news' ? 'NOTÍCIA' : 'AAR'}
                    color={post._kind === 'news' ? C.amber : C.blue}
                    bg={post._kind === 'news' ? C.amberSoft : C.blueSoft}
                  />
                  <Text style={st.when}>{timeAgo(post.createdAt) || formatDate(post.date)}</Text>
                </View>
                <Text style={st.postTitle}>{post.title}</Text>
                <Text style={st.postBody} numberOfLines={3}>
                  {stripHtml(post.content || post.description)}
                </Text>
                <Text style={st.readMore}>Ler tudo →</Text>
              </TouchableOpacity>
            </Card>
          ))
        )}
      </ScrollView>

      {/* Leitura completa */}
      <ModalSheet visible={!!open} title={open?.title || ''} onClose={() => setOpen(null)}>
        {open && (
          <>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <Badge
                label={open._kind === 'news' ? 'NOTÍCIA' : 'AAR'}
                color={open._kind === 'news' ? C.amber : C.blue}
                bg={open._kind === 'news' ? C.amberSoft : C.blueSoft}
              />
            </View>
            <Text style={st.meta}>
              {open.author || 'Comando'} · {formatDate(open.date) || timeAgo(open.createdAt)}
            </Text>
            <Text style={[st.postBody, { marginTop: 10, fontSize: 13, lineHeight: 21 }]} numberOfLines={0}>
              {stripHtml(open.content || open.description)}
            </Text>
          </>
        )}
      </ModalSheet>

      {/* Notificações */}
      <ModalSheet visible={showNotifs} title="Notificações" onClose={() => setShowNotifs(false)}>
        {notifs.length === 0 ? (
          <Text style={st.meta}>Sem notificações.</Text>
        ) : (
          notifs.map((n) => (
            <View key={n.id} style={st.notifRow}>
              <Text style={st.notifTitle}>{n.title}</Text>
              <Text style={st.notifText} numberOfLines={2}>{n.text}</Text>
              <Text style={st.notifWhen}>{timeAgo(n.createdAt)}</Text>
            </View>
          ))
        )}
      </ModalSheet>
    </View>
  );
}

const st = makeStyles(() => ({
  eyebrow: { color: C.amber, fontSize: 10, fontWeight: 'bold', letterSpacing: 2 },
  h1: { color: C.text, fontSize: 22, fontWeight: 'bold', marginTop: 2 },
  sub: { color: C.text3, fontSize: 12, marginTop: 2 },
  bell: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: C.card,
    borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute', top: -3, right: -3, backgroundColor: C.red,
    borderRadius: 9, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  bellBadgeText: { color: C.onAccent, fontSize: 9, fontWeight: 'bold' },
  when: { color: C.text3, fontSize: 10 },
  postTitle: { color: C.text, fontSize: 15, fontWeight: '700', marginTop: 8 },
  postBody: { color: C.text2, fontSize: 12, lineHeight: 18, marginTop: 6 },
  readMore: { color: C.amber, fontSize: 11, fontWeight: '700', marginTop: 8 },
  meta: { color: C.text3, fontSize: 11 },
  notifRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border },
  notifTitle: { color: C.text, fontSize: 13, fontWeight: '700' },
  notifText: { color: C.text2, fontSize: 11, marginTop: 2 },
  notifWhen: { color: C.text3, fontSize: 9, marginTop: 3 },
}));
