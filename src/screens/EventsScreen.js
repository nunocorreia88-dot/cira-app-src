// Eventos: lista, resposta (RSVP) e balanceador ao vivo.
// O RSVP grava em events/{id}.rsvps — a mesma estrutura que o site usa,
// por isso quem responde na app aparece imediatamente no balanceador do site.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, TouchableOpacity, Alert, Linking,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Badge, Btn, Loading, Empty, SectionTitle, Chip, ModalSheet, Field } from '../components';
import { formatDate, isApproved, canPublish, stripHtml, linkSeguro } from '../utils';
import { fetchEvents, setRsvp, fetchUsers, fetchPublicRsvps, writeAuditLog } from '../data';

// Os rótulos são lidos no desenho (função), nunca congelados no arranque do
// módulo: assim não ficam presos ao idioma nem às cores de outro tema.
const STATUS = {
  active: { label: () => 'ATIVO', color: () => C.green, bg: () => C.greenSoft },
  postponed: { label: () => 'ADIADO', color: () => C.amber, bg: () => C.amberSoft },
  canceled: { label: () => 'CANCELADO', color: () => C.red, bg: () => C.redSoft },
};

/** Estado de um evento já resolvido (texto e cores do tema ativo). */
function estadoEvento(status) {
  const s = STATUS[status] || STATUS.active;
  return { label: s.label(), color: s.color(), bg: s.bg() };
}

export default function EventsScreen({ profile, onOpenBalancer }) {
  const [events, setEvents] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('proximos');
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [evs, us] = await Promise.all([fetchEvents(), fetchUsers()]);
      setEvents(evs);
      setUsers(us);
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const userMap = {};
  users.forEach((u) => { userMap[u.id] = u; });

  const today = new Date().toISOString().slice(0, 10);
  const shown = events.filter((ev) => {
    if (filter === 'proximos') return (ev.date || '') >= today && ev.status !== 'canceled';
    if (filter === 'passados') return (ev.date || '') < today;
    if (filter === 'quintal') return !!ev.yardGame;
    return true;
  });

  const respond = async (ev, status) => {
    if (!isApproved(profile)) {
      return Alert.alert('Conta pendente', 'A tua conta ainda não foi aprovada. Fala com o Comando.');
    }
    setBusy(true);
    try {
      const atual = ev.rsvps && ev.rsvps[profile.uid];
      const novo = atual === status ? null : status;
      await setRsvp(ev.id, profile.uid, novo, ev.rsvps || {});
      await writeAuditLog('rsvp_' + (novo || 'removido'), { eventId: ev.id, title: ev.title }, profile);
      setEvents((prev) => prev.map((x) => {
        if (x.id !== ev.id) return x;
        const r = { ...(x.rsvps || {}) };
        if (novo) r[profile.uid] = novo; else delete r[profile.uid];
        return { ...x, rsvps: r };
      }));
      if (detail && detail.id === ev.id) {
        const r = { ...(detail.rsvps || {}) };
        if (novo) r[profile.uid] = novo; else delete r[profile.uid];
        setDetail({ ...detail, rsvps: r });
      }
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setBusy(false);
    }
  };

  const going = (ev) => Object.entries(ev.rsvps || {}).filter(([, v]) => v === 'going');
  const myStatus = (ev) => (ev.rsvps || {})[profile?.uid];

  if (loading) return <Loading text="A carregar eventos..." />;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
      >
        <Text style={st.h1}>Eventos</Text>
        <Text style={st.sub}>{shown.length} evento(s)</Text>

        <View style={{ flexDirection: 'row', marginTop: 14, marginBottom: 4, flexWrap: 'wrap' }}>
          <Chip label="Próximos" active={filter === 'proximos'} onPress={() => setFilter('proximos')} />
          <Chip label="Passados" active={filter === 'passados'} onPress={() => setFilter('passados')} />
          <Chip label="Quintal" active={filter === 'quintal'} onPress={() => setFilter('quintal')} />
          <Chip label="Todos" active={filter === 'todos'} onPress={() => setFilter('todos')} />
        </View>

        {canPublish(profile) && (
          <Btn
            title="Balanceador de equipas"
            icon="⚖️"
            onPress={onOpenBalancer}
            outline
            color={C.amber}
            style={{ marginTop: 12 }}
          />
        )}

        {shown.length === 0 ? (
          <Empty icon="📅" text="Não há eventos nesta categoria." />
        ) : (
          shown.map((ev) => {
            const stt = estadoEvento(ev.status);
            const g = going(ev);
            const mine = myStatus(ev);
            return (
              <Card key={ev.id} style={{ marginTop: 12, opacity: ev.status === 'canceled' ? 0.65 : 1 }}>
                <TouchableOpacity onPress={() => setDetail(ev)} activeOpacity={0.7}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <View style={{ flex: 1, flexShrink: 1, paddingRight: 8, minWidth: 0 }}>
                      <Text style={[st.title, ev.status === 'canceled' && { textDecorationLine: 'line-through', color: C.text3 }]} numberOfLines={3}>
                        {ev.title}
                      </Text>
                      <Text style={st.date} numberOfLines={2}>
                        {formatDate(ev.date)}
                        {ev.yardGame ? '  ·  🎯 Quintal' : ''}
                      </Text>
                    </View>
                    <View style={{ flexShrink: 0 }}>
                      <Badge label={stt.label} color={stt.color} bg={stt.bg} />
                    </View>
                  </View>

                  {!!ev.statusNote && (
                    <Text style={{ color: C.amber, fontSize: 11, marginTop: 6 }}>{ev.statusNote}</Text>
                  )}

                  {!!ev.description && (
                    <Text style={st.desc} numberOfLines={2}>{stripHtml(ev.description)}</Text>
                  )}

                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                    <Text style={st.count}>👥 {g.length} confirmado(s)</Text>
                    {ev.yardGame && <Text style={[st.count, { color: C.amber, marginLeft: 12 }]}>Entra no balanceador</Text>}
                  </View>
                </TouchableOpacity>

                {ev.status !== 'canceled' && (
                  <View style={{ flexDirection: 'row', marginTop: 12, gap: 8 }}>
                    <RsvpBtn label="Vou" active={mine === 'going'} color={C.green} onPress={() => respond(ev, 'going')} disabled={busy} />
                    <RsvpBtn label="Talvez" active={mine === 'maybe'} color={C.amber} onPress={() => respond(ev, 'maybe')} disabled={busy} />
                    <RsvpBtn label="Não" active={mine === 'not_going'} color={C.red} onPress={() => respond(ev, 'not_going')} disabled={busy} />
                  </View>
                )}
              </Card>
            );
          })
        )}
      </ScrollView>

      <EventDetail
        ev={detail}
        onClose={() => setDetail(null)}
        userMap={userMap}
        profile={profile}
        onRespond={respond}
        busy={busy}
      />
    </View>
  );
}

function RsvpBtn({ label, active, color, onPress, disabled }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[st.rsvpBtn, active && { backgroundColor: color, borderColor: color }]}
    >
      <Text style={[st.rsvpText, active && { color: C.onAccent, fontWeight: 'bold' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function EventDetail({ ev, onClose, userMap, profile, onRespond, busy }) {
  const [externos, setExternos] = useState([]);

  useEffect(() => {
    if (!ev) return;
    fetchPublicRsvps(ev.id).then(setExternos).catch(() => {});
  }, [ev?.id]);

  if (!ev) return null;
  const stt = estadoEvento(ev.status);
  const goingList = Object.entries(ev.rsvps || {}).filter(([, v]) => v === 'going');
  const maybeList = Object.entries(ev.rsvps || {}).filter(([, v]) => v === 'maybe');

  return (
    <ModalSheet visible={!!ev} title={ev.title} onClose={onClose}>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        <Badge label={stt.label} color={stt.color} bg={stt.bg} />
        {ev.yardGame && <Badge label="QUINTAL" color={C.amber} bg={C.amberSoft} />}
      </View>
      <Text style={st.date}>{formatDate(ev.date)}</Text>
      {!!ev.statusNote && <Text style={{ color: C.amber, fontSize: 12, marginTop: 6 }}>{ev.statusNote}</Text>}
      {!!ev.description && <Text style={[st.desc, { marginTop: 10 }]}>{stripHtml(ev.description)}</Text>}

      {!!linkSeguro(ev.mapsUrl) && (
        <Btn title="Abrir no Maps" icon="📍" outline color={C.blue} small
          onPress={() => Linking.openURL(linkSeguro(ev.mapsUrl)).catch(() => Alert.alert('Erro', 'Não foi possível abrir o mapa.'))}
          style={{ marginTop: 12, alignSelf: 'flex-start' }} />
      )}

      {ev.status !== 'canceled' && (
        <>
          <SectionTitle>Responder</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <RsvpBtn label="Vou" active={(ev.rsvps || {})[profile?.uid] === 'going'} color={C.green} onPress={() => onRespond(ev, 'going')} disabled={busy} />
            <RsvpBtn label="Talvez" active={(ev.rsvps || {})[profile?.uid] === 'maybe'} color={C.amber} onPress={() => onRespond(ev, 'maybe')} disabled={busy} />
            <RsvpBtn label="Não" active={(ev.rsvps || {})[profile?.uid] === 'not_going'} color={C.red} onPress={() => onRespond(ev, 'not_going')} disabled={busy} />
          </View>
        </>
      )}

      <SectionTitle>Confirmados ({goingList.length})</SectionTitle>
      {goingList.length === 0 ? (
        <Text style={st.muted}>Ainda ninguém confirmou.</Text>
      ) : (
        goingList.map(([uid]) => {
          const u = userMap[uid];
          return (
            <View key={uid} style={st.personRow}>
              <Text style={st.personName}>{u?.name || 'Operador'}</Text>
              <Text style={st.personTeam}>{u?.team || ''}</Text>
            </View>
          );
        })
      )}

      {maybeList.length > 0 && (
        <>
          <SectionTitle>Talvez ({maybeList.length})</SectionTitle>
          {maybeList.map(([uid]) => {
            const u = userMap[uid];
            return (
              <View key={uid} style={st.personRow}>
                <Text style={[st.personName, { color: C.text2 }]}>{u?.name || 'Operador'}</Text>
                <Text style={st.personTeam}>{u?.team || ''}</Text>
              </View>
            );
          })}
        </>
      )}

      {externos.length > 0 && (
        <>
          <SectionTitle>Convidados externos ({externos.length})</SectionTitle>
          {externos.map((r) => (
            <View key={r.id} style={st.personRow}>
              <Text style={st.personName}>{r.name}</Text>
              <Text style={st.personTeam}>{r.contact || ''}</Text>
            </View>
          ))}
        </>
      )}
    </ModalSheet>
  );
}

const st = makeStyles(() => ({
  h1: { color: C.text, fontSize: 26, fontWeight: '800', marginBottom: 4 },
  sub: { color: C.text3, fontSize: 14, marginTop: 2, fontWeight: '500' },
  title: { color: C.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  date: { color: C.amber, fontSize: 13, marginTop: 4, fontWeight: '600' },
  desc: { color: C.text2, fontSize: 13, lineHeight: 20, marginTop: 8 },
  count: { color: C.text3, fontSize: 12 },
  muted: { color: C.text3, fontSize: 13, textAlign: 'center', paddingVertical: 20 },
  rsvpBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1.5,
    borderColor: C.border2, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center',
    elevation: 1, shadowColor: C.overlay, shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2, shadowRadius: 2,
  },
  rsvpText: { color: C.text2, fontSize: 13, fontWeight: '600' },
  personRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 4,
  },
  personName: { color: C.text, fontSize: 14, fontWeight: '600' },
  personTeam: { color: C.text3, fontSize: 12 },
}));
