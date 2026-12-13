// Equipas e Galeria.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, Image, TouchableOpacity, Alert, FlatList, Dimensions,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Badge, Loading, Empty, SectionTitle, Chip, ModalSheet, Btn } from '../components';
import { fetchTeams, fetchGallery, fetchUsers } from '../data';
import { stripHtml, formatDate } from '../utils';

const { width } = Dimensions.get('window');
const TILE = (width - 32 - 20) / 3;

export function TeamsScreen() {
  const [teams, setTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    try {
      const [t, u] = await Promise.all([fetchTeams(), fetchUsers()]);
      setTeams(t);
      setUsers(u);
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading text="A carregar equipas..." />;

  const membersOf = (name) => users.filter((u) => u.team === name);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
      >
        <Text style={st.h1}>Equipas</Text>
        <Text style={st.sub}>{teams.length} equipa(s) no CIRA</Text>

        {teams.length === 0 ? (
          <Empty icon="🛡️" text="Ainda não há equipas registadas." />
        ) : (
          teams.map((t) => {
            const n = membersOf(t.name).length;
            return (
              <Card key={t.id} style={{ marginTop: 12 }}>
                <TouchableOpacity onPress={() => setOpen(t)} activeOpacity={0.7} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {t.logoUrl ? (
                    <Image source={{ uri: t.logoUrl }} style={st.logo} />
                  ) : (
                    <View style={[st.logo, st.logoEmpty]}>
                      <Text style={{ color: C.amber, fontWeight: 'bold', fontSize: 14 }}>
                        {(t.tag || t.name || '?').slice(0, 3).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={st.teamName}>{t.name}</Text>
                    <Text style={st.teamMeta}>{t.type || 'Airsoft'} · {n} operador(es)</Text>
                  </View>
                  <Text style={{ color: C.text3 }}>›</Text>
                </TouchableOpacity>
              </Card>
            );
          })
        )}
      </ScrollView>

      <ModalSheet visible={!!open} title={open?.name || ''} onClose={() => setOpen(null)}>
        {open && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              {open.logoUrl ? (
                <Image source={{ uri: open.logoUrl }} style={st.logoBig} />
              ) : (
                <View style={[st.logoBig, st.logoEmpty]}>
                  <Text style={{ color: C.amber, fontWeight: 'bold', fontSize: 20 }}>
                    {(open.tag || open.name || '?').slice(0, 3).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ marginLeft: 12, flex: 1 }}>
                {!!open.tag && <Badge label={open.tag} />}
                <Text style={[st.teamMeta, { marginTop: 6 }]}>{open.type || 'Airsoft'}</Text>
              </View>
            </View>
            {!!open.description && <Text style={st.desc}>{stripHtml(open.description)}</Text>}

            <SectionTitle>Operadores ({membersOf(open.name).length})</SectionTitle>
            {membersOf(open.name).length === 0 ? (
              <Text style={st.muted}>Sem operadores atribuídos.</Text>
            ) : (
              membersOf(open.name).map((u) => (
                <View key={u.id} style={st.row}>
                  <Text style={st.rowName}>{u.name || 'Sem nome'}</Text>
                  <Text style={st.rowMeta}>{u.rank || ''}</Text>
                </View>
              ))
            )}
          </>
        )}
      </ModalSheet>
    </View>
  );
}

export function GalleryScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [album, setAlbum] = useState('Tudo');
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems(await fetchGallery());
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading text="A carregar galeria..." />;

  const albums = ['Tudo', ...new Set(items.map((i) => i.album || 'Geral'))];
  const shown = items.filter((i) => album === 'Tudo' || (i.album || 'Geral') === album);
  const photos = shown.filter((i) => i.type !== 'youtube');

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
      >
        <Text style={st.h1}>Galeria</Text>
        <Text style={st.sub}>{shown.length} item(ns)</Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }}>
          {albums.map((a) => (
            <Chip key={a} label={a} active={album === a} onPress={() => setAlbum(a)} />
          ))}
        </ScrollView>

        {shown.length === 0 ? (
          <Empty icon="📷" text="Ainda não há fotos nem vídeos neste álbum." />
        ) : (
          <View style={st.grid}>
            {shown.map((it) => (
              <TouchableOpacity key={it.id} onPress={() => setOpen(it)} activeOpacity={0.8} style={st.tile}>
                {it.type === 'youtube' ? (
                  <View style={[st.tile, st.videoTile]}>
                    <Text style={{ fontSize: 24 }}>▶️</Text>
                    <Text style={st.videoLabel} numberOfLines={2}>{it.desc || 'Vídeo'}</Text>
                  </View>
                ) : (
                  <Image source={{ uri: it.url }} style={st.tile} />
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      <ModalSheet visible={!!open} title={open?.desc || open?.album || 'Galeria'} onClose={() => setOpen(null)}>
        {open && open.type !== 'youtube' && (
          <Image source={{ uri: open.url }} style={{ width: '100%', height: 340, borderRadius: 10 }} resizeMode="contain" />
        )}
        {open && open.type === 'youtube' && (
          <Text style={st.muted}>Vídeo: {open.url}</Text>
        )}
        {open && <Text style={[st.muted, { marginTop: 8 }]}>{open.album} · {formatDate(open.createdAt)}</Text>}
      </ModalSheet>
    </View>
  );
}

const st = makeStyles(() => ({
  h1: { color: C.text, fontSize: 26, fontWeight: '800', marginBottom: 4 },
  sub: { color: C.text3, fontSize: 14, marginTop: 2, fontWeight: '500' },
  logo: { width: 50, height: 50, borderRadius: 12, backgroundColor: C.surface },
  logoBig: { width: 80, height: 80, borderRadius: 16, backgroundColor: C.surface },
  logoEmpty: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: C.border2 },
  teamName: { color: C.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  teamMeta: { color: C.text3, fontSize: 12, marginTop: 4, fontWeight: '500' },
  desc: { color: C.text2, fontSize: 14, lineHeight: 20 },
  muted: { color: C.text3, fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 4 },
  rowName: { color: C.text, fontSize: 14, fontWeight: '600' },
  rowMeta: { color: C.text3, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, gap: 12 },
  tile: { width: TILE, height: TILE, borderRadius: 14, backgroundColor: C.card, overflow: 'hidden' },
  videoTile: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border2, padding: 6 },
  videoLabel: { color: C.text3, fontSize: 9, textAlign: 'center', marginTop: 6 },
}));
