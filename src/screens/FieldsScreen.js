// Campos de jogo do CIRA.
// Mostra o campo, a equipa que o usa e abre a navegação nativa do telemóvel.
// O Comandante cria/edita todos; o Capitão edita o campo da sua equipa.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, TouchableOpacity,
  Alert, Linking, Platform,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Badge, Btn, Field, Loading, Empty, SectionTitle, Chip, ModalSheet } from '../components';
import { fetchFields, fetchTeams, createField, updateField, setFieldTeam, deleteField, writeAuditLog } from '../data';
import { canEditField, isAdmin, isAdminOrCommander, normRole } from '../utils';

/**
 * Abre a app de mapas na navegação até ao destino.
 * - Android: google.navigation:q=lat,lng  (abre o Google Maps em modo navegação)
 * - iOS:     maps://?daddr=lat,lng        (não usado, a app é só Android)
 * Sem coordenadas, cai no Maps por nome/morada.
 */
function abrirNavegacao(campo) {
  const lat = campo.lat;
  const lng = campo.lng;
  const temCoords = typeof lat === 'number' && typeof lng === 'number';

  let url;
  if (temCoords) {
    url = Platform.OS === 'ios'
      ? `maps://?daddr=${lat},${lng}&dirflg=d`
      : `google.navigation:q=${lat},${lng}&mode=d`;
  } else {
    const q = encodeURIComponent(campo.mapsUrl || campo.location || campo.name || '');
    url = `https://www.google.com/maps/search/?api=1&query=${q}`;
  }

  Linking.openURL(url).catch(() => {
    // fallback: Maps na web
    const q = encodeURIComponent(campo.mapsUrl || campo.location || campo.name || '');
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`)
      .catch(() => Alert.alert('Erro', 'Não foi possível abrir a app de mapas.'));
  });
}

/** "Ver no mapa" — abre o Google Maps a mostrar o local, sem navegação. */
function verNoMapa(campo) {
  const lat = campo.lat;
  const lng = campo.lng;
  const temCoords = typeof lat === 'number' && typeof lng === 'number';
  const url = temCoords
    ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(campo.mapsUrl || campo.location || campo.name || '')}`;
  Linking.openURL(url).catch(() => Alert.alert('Erro', 'Não foi possível abrir o mapa.'));
}

export default function FieldsScreen({ profile }) {
  const [fields, setFields] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [edit, setEdit] = useState(null); // null | {} (novo) | campo existente
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [f, t] = await Promise.all([fetchFields(), fetchTeams()]);
      setFields(f);
      setTeams(t);
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const teamName = (teamId) => (teams.find((t) => t.id === teamId) || {}).name || '';

  if (loading) return <Loading text="A carregar os campos..." />;

  // Regras: criar campos é do Comando; o Capitão cria/edita só os da sua equipa.
  const podeCriar = isAdminOrCommander(profile)
    || (normRole(profile?.role) === 'capitão' && !!String(profile?.team || '').trim());

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <Text style={st.h1}>Campos</Text>
            <Text style={st.sub}>{fields.length} campo(s) de jogo</Text>
          </View>
          {podeCriar && (
            <Btn title="Novo" icon="＋" small onPress={() => setEdit({})} />
          )}
        </View>

        {fields.length === 0 ? (
          <Empty icon="📍" text="Ainda não há campos registados." />
        ) : (
          fields.map((campo) => {
            // O site guarda o nome da equipa em `team`; a app antiga guardava `teamId`
            const equipa = (campo.team && campo.team !== 'Nenhuma') ? campo.team : teamName(campo.teamId);
            const podeEditar = canEditField(profile, campo, teams);
            return (
              <Card key={campo.id} style={{ marginTop: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={st.title}>{campo.name}</Text>
                    {!!campo.location && <Text style={st.loc}>📍 {campo.location}</Text>}
                  </View>
                  {!!equipa && <Badge label={equipa.toUpperCase()} color={C.blue} bg={C.blueSoft} />}
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Btn
                    title="Navegar"
                    icon="🧭"
                    small
                    color={C.amber}
                    onPress={() => abrirNavegacao(campo)}
                    style={{ flex: 1 }}
                  />
                  <Btn
                    title="Ver no mapa"
                    icon="🗺️"
                    small
                    outline
                    color={C.blue}
                    onPress={() => verNoMapa(campo)}
                    style={{ flex: 1 }}
                  />
                </View>

                {podeEditar && (
                  <TouchableOpacity onPress={() => setEdit(campo)} style={{ marginTop: 10 }}>
                    <Text style={{ color: C.amber, fontSize: 11, fontWeight: '700' }}>Editar campo</Text>
                  </TouchableOpacity>
                )}
              </Card>
            );
          })
        )}
      </ScrollView>

      <FieldForm
        campo={edit}
        teams={teams}
        profile={profile}
        busy={busy}
        setBusy={setBusy}
        onClose={() => setEdit(null)}
        onDone={() => { setEdit(null); load(); }}
      />
    </View>
  );
}

function FieldForm({ campo, teams, profile, busy, setBusy, onClose, onDone }) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [teamId, setTeamId] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');

  useEffect(() => {
    if (!campo) return;
    setName(campo.name || '');
    setLocation(campo.location || '');
    const porNome = teams.find((t) => campo.team && t.name === campo.team);
    setTeamId((porNome && porNome.id) || campo.teamId || '');
    setMapsUrl(campo.mapsUrl || '');
    setLat(campo.lat != null ? String(campo.lat) : '');
    setLng(campo.lng != null ? String(campo.lng) : '');
  }, [campo?.id, campo?.name]);

  if (!campo) return null;

  const eNovo = !campo.id;

  const guardar = async () => {
    if (!name.trim()) return Alert.alert('Atenção', 'Indica o nome do campo.');
    // Regras: Comandante cria qualquer campo; o Capitão só campos da sua equipa.
    if (eNovo && !isAdminOrCommander(profile)) {
      const equipa = teams.find((t) => t.id === teamId);
      if (!equipa || equipa.name !== String(profile?.team || '').trim()) {
        return Alert.alert('Sem permissão', 'Um Capitão só pode criar campos para a sua própria equipa.');
      }
    }
    setBusy(true);
    try {
      // Comandante/Site Admin escolhem a equipa; o Capitão só trabalha na sua.
      const comando = isAdminOrCommander(profile);
      const escolhida = teams.find((t) => t.id === teamId);
      const nomeEquipa = comando ? (escolhida ? escolhida.name : '') : String(profile?.team || '').trim();
      const idEquipa = comando
        ? (teamId || '')
        : ((teams.find((t) => t.name === nomeEquipa) || {}).id || '');
      const payload = {
        name: name.trim(),
        location: location.trim(),
        teamId: idEquipa,
        // O site lê o campo pela equipa em `team` (nome), não pelo id.
        team: nomeEquipa,
        mapsUrl: mapsUrl.trim(),
        lat: lat.trim() ? Number(lat.replace(',', '.')) : null,
        lng: lng.trim() ? Number(lng.replace(',', '.')) : null,
      };
      if (eNovo) {
        await createField(payload);
        await writeAuditLog('field_create', { name: payload.name }, profile);
      } else {
        // Auditoria M2: o `teamId` é só informativo — quem manda nas regras é
        // `team` (nome). Grava-se primeiro esse (com o id resolvido pelo nome),
        // para uma recusa não deixar o campo meio alterado.
        const { teamId: _ignorado, ...resto } = payload;
        await setFieldTeam(campo.id, resto.team);
        await updateField(campo.id, resto);
        await writeAuditLog('field_update', { name: payload.name }, profile);
      }
      onDone();
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setBusy(false);
    }
  };

  const apagar = () => {
    Alert.alert('Eliminar campo', `Queres eliminar "${campo.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteField(campo.id);
            await writeAuditLog('field_delete', { name: campo.name }, profile);
            onDone();
          } catch (e) {
            Alert.alert('Erro', e.message);
          }
        },
      },
    ]);
  };

  return (
    <ModalSheet
      visible
      title={eNovo ? 'Novo campo' : 'Editar campo'}
      onClose={onClose}
      footer={<Btn title={busy ? 'A guardar...' : 'Guardar'} onPress={guardar} disabled={busy} style={{ marginTop: 14 }} />}
    >
      <Field label="Nome do campo" value={name} onChangeText={setName} placeholder="Ex.: Campo da Brigada" />
      <Field label="Localidade / morada" value={location} onChangeText={setLocation} placeholder="Ex.: Santarém" />

      <Text style={st.label}>Equipa responsável</Text>
      {(isAdmin(profile) || String(profile?.role || '').toLowerCase() === 'comandante') ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
          <Chip label="Nenhuma" active={!teamId} onPress={() => setTeamId('')} />
          {teams.map((t) => (
            <Chip key={t.id} label={t.name} active={teamId === t.id} onPress={() => setTeamId(t.id)} />
          ))}
        </View>
      ) : (
        <Text style={{ color: C.text2, fontSize: 13, marginBottom: 10 }}>{profile?.team || 'Nenhuma'}</Text>
      )}

      <Field label="Link do mapa (opcional)" value={mapsUrl} onChangeText={setMapsUrl} placeholder="https://maps.app.goo.gl/..." />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Latitude" value={lat} onChangeText={setLat} placeholder="39.2362" keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Longitude" value={lng} onChangeText={setLng} placeholder="-8.6859" keyboardType="numbers-and-punctuation" />
        </View>
      </View>
      <Text style={{ color: C.text3, fontSize: 10, marginTop: -4, marginBottom: 10 }}>
        Com latitude e longitude, o botão "Navegar" abre o Google Maps em modo de navegação.
      </Text>

      {!eNovo && (isAdmin(profile) || normRole(profile?.role) === 'comandante') && (
        <Btn title="Eliminar campo" icon="🗑️" outline color={C.red} onPress={apagar} style={{ marginTop: 6 }} />
      )}
    </ModalSheet>
  );
}

const st = makeStyles(() => ({
  h1: { color: C.text, fontSize: 26, fontWeight: '800', marginBottom: 4 },
  sub: { color: C.text3, fontSize: 14, marginTop: 2, fontWeight: '500' },
  title: { color: C.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  loc: { color: C.text2, fontSize: 13, marginTop: 6 },
  label: { color: C.text2, fontSize: 13, fontWeight: '600', marginTop: 14, marginBottom: 8 },
}));
