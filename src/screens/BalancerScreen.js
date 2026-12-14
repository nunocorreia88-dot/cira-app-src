// Balanceador de equipas — mesmo algoritmo do site.
// Lê os RSVP "going" do evento escolhido (incluindo quem respondeu na app)
// e divide em duas fações sem separar equipas.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, Alert, TouchableOpacity,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Badge, Btn, Loading, Empty, SectionTitle, Chip } from '../components';
import { balanceIntoFactions } from '../utils';
import { fetchEvents, fetchUsers, fetchPublicRsvps, watchEvent } from '../data';

export default function BalancerScreen() {
  const [events, setEvents] = useState([]);
  const [users, setUsers] = useState([]);
  const [eventId, setEventId] = useState(null);
  const [event, setEvent] = useState(null);
  const [externos, setExternos] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [evs, us] = await Promise.all([fetchEvents(), fetchUsers()]);
      setEvents(evs);
      setUsers(us);
      const yard = evs.filter((e) => e.yardGame && e.status !== 'canceled');
      const pick = yard[0] || evs[0];
      if (pick) setEventId(pick.id);
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Escuta o evento em tempo real: se alguém responder na app ou no site, atualiza
  useEffect(() => {
    if (!eventId) return;
    setResult(null);
    const unsub = watchEvent(eventId, (ev) => setEvent(ev));
    fetchPublicRsvps(eventId).then(setExternos).catch(() => {});
    return () => unsub();
  }, [eventId]);

  const userMap = {};
  users.forEach((u) => { userMap[u.id] = u; });

  const goingList = event
    ? Object.entries(event.rsvps || {})
      .filter(([, v]) => v === 'going')
      .map(([uid]) => {
        const u = userMap[uid] || {};
        return { uid, name: u.name || 'Operador', team: u.team && u.team !== 'Nenhuma' ? u.team : '' };
      })
    : [];

  const externList = externos.map((r) => ({ uid: r.id, name: r.name, team: '' }));
  const participants = [...goingList, ...externList];

  const run = () => {
    if (participants.length < 2) {
      return Alert.alert('Poucos inscritos', 'São precisos pelo menos 2 confirmados para dividir.');
    }
    setResult(balanceIntoFactions(participants));
  };

  if (loading) return <Loading text="A carregar..." />;
  if (events.length === 0) return <Empty icon="⚖️" text="Ainda não há eventos para balancear." />;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <Text style={st.h1}>Balanceador</Text>
      <Text style={st.sub}>Equipas nunca se separam. Os livres entram depois, pela fação mais vazia.</Text>

      <SectionTitle>Evento</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {events.map((ev) => (
          <Chip
            key={ev.id}
            label={(ev.yardGame ? '🎯 ' : '') + ev.title + ' · ' + (ev.date || '')}
            active={eventId === ev.id}
            onPress={() => setEventId(ev.id)}
          />
        ))}
      </ScrollView>

      <Card style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={st.cardTitle}>Confirmados</Text>
          <Text style={{ color: C.amber, fontSize: 20, fontWeight: 'bold' }}>{participants.length}</Text>
        </View>
        <Text style={st.muted}>
          {goingList.length} do CIRA + {externList.length} convidado(s) externo(s)
        </Text>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <Badge label="EM TEMPO REAL" color={C.green} bg={C.greenSoft} />
          {event?.yardGame && <Badge label="QUINTAL" color={C.amber} bg={C.amberSoft} />}
        </View>
      </Card>

      <Btn title="Sortear fações" icon="⚖️" onPress={run} style={{ marginTop: 16 }} />

      {result && (
        <>
          <SectionTitle>Resultado</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <FactionCard title="ALFA" color={C.amber} members={result.alfa} />
            <FactionCard title="BRAVO" color={C.blue} members={result.bravo} />
          </View>
          <Text style={[st.muted, { marginTop: 10 }]}>
            Diferença: {Math.abs(result.alfa.length - result.bravo.length)} operador(es). Toca em "Sortear" para tentar outra combinação.
          </Text>
        </>
      )}

      <SectionTitle>Quem está inscrito</SectionTitle>
      {participants.length === 0 ? (
        <Text style={st.muted}>Ninguém confirmou este evento ainda.</Text>
      ) : (
        participants.map((p) => (
          <View key={p.uid} style={st.row}>
            <Text style={st.rowName}>{p.name}</Text>
            <Text style={st.rowTeam}>{p.team || 'livre'}</Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

function FactionCard({ title, color, members }) {
  return (
    <View style={[st.faction, { borderColor: color + '66' }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ color, fontSize: 12, fontWeight: 'bold', letterSpacing: 1 }}>{title}</Text>
        <Text style={{ color, fontSize: 12, fontWeight: 'bold' }}>{members.length}</Text>
      </View>
      {members.map((m, i) => (
        <View key={m.uid + i} style={{ marginBottom: 5 }}>
          <Text style={{ color: C.text, fontSize: 11 }} numberOfLines={1}>{m.name}</Text>
          {!!m.team && <Text style={{ color: C.text3, fontSize: 9 }} numberOfLines={1}>{m.team}</Text>}
        </View>
      ))}
    </View>
  );
}

const st = makeStyles(() => ({
  h1: { color: C.text, fontSize: 26, fontWeight: '800', marginBottom: 4 },
  sub: { color: C.text3, fontSize: 14, marginTop: 2, lineHeight: 20 },
  cardTitle: { color: C.text, fontSize: 16, fontWeight: '700' },
  muted: { color: C.text3, fontSize: 13, marginTop: 6 },
  faction: {
    flex: 1, backgroundColor: C.card, borderWidth: 1, borderRadius: 14, padding: 14, minHeight: 100,
    elevation: 1, shadowColor: C.overlay, shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15, shadowRadius: 3,
  },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 4,
  },
  rowName: { color: C.text, fontSize: 14, fontWeight: '600' },
  rowTeam: { color: C.text3, fontSize: 12 },
}));
