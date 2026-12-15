// Backoffice: notícias, AAR, eventos, galeria, equipas e utilizadores.
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, Alert, TouchableOpacity, Image, TextInput,
} from 'react-native';
import { C, ALL_RANKS, ACCESS_ROLES, makeStyles } from '../theme';
import QuotasScreen from './QuotasScreen';
import { Card, Badge, Btn, Field, Loading, Empty, SectionTitle, Chip, ModalSheet } from '../components';
import {
  fetchNews, fetchAar, fetchEvents, fetchGallery, fetchTeams, fetchUsers,
  createNews, updateNews, createAar, updateAar, deletePost,
  createEvent, updateEvent, deleteEvent,
  addGalleryPhoto, addGalleryVideo, deleteGalleryItem,
  createTeam, updateTeam, deleteTeam, approveUser, deleteUser, updateUser,
  createNotification, writeAuditLog, fetchPublicRsvps,
} from '../data';
import {
  canPublish, canManageTeams, canManageUsers, isAdmin, isCommander, todayISO, pickImageBase64,
  stripHtml, truncate, canApproveUser, canDeleteUser, canAssignRank, canAssignRole,
  isAdminOrCommander, normRole,
} from '../utils';

const SECTIONS = [
  { key: 'pending', label: 'Aprovações', icon: '✅' },
  { key: 'news', label: 'Notícias', icon: '📰' },
  { key: 'aar', label: 'AAR', icon: '📖' },
  { key: 'events', label: 'Eventos', icon: '📅' },
  { key: 'gallery', label: 'Galeria', icon: '📷' },
  { key: 'teams', label: 'Equipas', icon: '🛡️' },
  { key: 'users', label: 'Utilizadores', icon: '👥' },
  // As cotas são só do Comandante / Site Admin (as regras não deixam mais ninguém).
  { key: 'quotas', label: 'Cotas', icon: '💳' },
];

export default function BackofficeScreen({ profile }) {
  const [section, setSection] = useState('pending');

  if (!canPublish(profile) && !canManageUsers(profile)) {
    return <Empty icon="🔒" text="O backoffice está reservado a Tenentes, Capitães, Comandante e Site Admin." />;
  }

  const allowed = SECTIONS.filter((s) => {
    if (s.key === 'pending' || s.key === 'users') return canManageUsers(profile);
    if (s.key === 'teams') return canManageTeams(profile);
    if (s.key === 'quotas') return isCommander(profile); // só Comandante e Site Admin
    return canPublish(profile);
  });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.tabs} contentContainerStyle={{ paddingHorizontal: 16 }}>
        {allowed.map((s) => (
          <TouchableOpacity
            key={s.key}
            onPress={() => setSection(s.key)}
            style={[st.tab, section === s.key && st.tabActive]}
            activeOpacity={0.8}
          >
            {/* Icone e nome em Textos separados: num só, a altura de linha curta
                cortava o texto em baixo (Equipas, Utilizadores, Cotas) e os
                separadores sem icone ficavam sem texto (AAR, Galeria). */}
            <Text style={st.tabIcon} numberOfLines={1}>{s.icon}</Text>
            <Text
              style={[st.tabText, section === s.key && { color: C.amber, fontWeight: 'bold' }]}
              numberOfLines={1}
            >
              {s.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {section === 'pending' && <PendingAdmin profile={profile} />}
      {section === 'news' && <NewsSection profile={profile} kind="news" />}
      {section === 'aar' && <NewsSection profile={profile} kind="aar" />}
      {section === 'events' && <EventsAdmin profile={profile} />}
      {section === 'gallery' && <GalleryAdmin profile={profile} />}
      {section === 'teams' && <TeamsAdmin profile={profile} />}
      {section === 'users' && <UsersAdmin profile={profile} />}
      {section === 'quotas' && <QuotasScreen profile={profile} />}
    </View>
  );
}

/* ================= APROVAÇÕES ================= */

function PendingAdmin({ profile }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setUsers(await fetchUsers()); }
    catch (e) { Alert.alert('Erro', e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pendentes = users.filter((u) => u.pendingApproval === true || u.role === 'Convidado');
  const visiveis = pendentes.filter((u) => canApproveUser(profile, u));

  const aprovar = async (u) => {
    setBusyId(u.id);
    try {
      await approveUser(u.id);
      await writeAuditLog('approve_user', { name: u.name, team: u.team }, profile);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setBusyId(null); }
  };

  const rejeitar = (u) => {
    Alert.alert('Recusar conta', `Remover o registo de ${u.name}? A conta de login mantém-se no Firebase.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover', style: 'destructive', onPress: async () => {
          try {
            await deleteUser(u.id);
            await writeAuditLog('reject_user', { name: u.name, team: u.team }, profile);
            load();
          } catch (e) { Alert.alert('Erro', e.message); }
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <Text style={st.h1}>Aprovações</Text>
      <Text style={st.sub}>
        {visiveis.length} conta(s) à espera de aprovação
        {pendentes.length !== visiveis.length ? ` · ${pendentes.length} no total` : ''}
      </Text>

      {loading ? <Loading /> : visiveis.length === 0 ? (
        <Empty icon="✅" text="Não há contas pendentes que possas aprovar." />
      ) : (
        visiveis.map((u) => (
          <Card key={u.id} style={{ marginTop: 12, borderColor: C.amber + '55' }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={[st.avatar, { alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={{ color: C.amber, fontWeight: 'bold', fontSize: 12 }}>
                  {(u.name || 'U').slice(0, 2).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, flexShrink: 1, marginLeft: 10, minWidth: 0 }}>
                <Text style={st.itemTitle} numberOfLines={2}>{u.name || 'Sem nome'}</Text>
                <Text style={st.itemMeta} numberOfLines={2}>{u.email || ''}</Text>
                <Text style={st.itemMeta} numberOfLines={2}>Equipa pedida: {u.team || 'Nenhuma'}</Text>
                {!!u.createdAt && (
                  <Text style={st.muted}>
                    Registo em {new Date(u.createdAt).toLocaleDateString('pt-PT')}
                  </Text>
                )}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Btn
                title={busyId === u.id ? 'A aprovar...' : 'Aprovar'}
                small
                color={C.green}
                textColor={C.onGreen}
                onPress={() => aprovar(u)}
                disabled={busyId === u.id}
                style={{ flex: 1, minWidth: 100 }}
              />
              <Btn title="Recusar" small outline color={C.red} onPress={() => rejeitar(u)} style={{ flex: 1, minWidth: 100 }} />
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

/* ================= NOTÍCIAS / AAR ================= */

function NewsSection({ profile, kind }) {
  const isNews = kind === 'news';
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(isNews ? await fetchNews() : await fetchAar());
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setLoading(false); }
  }, [isNews]);

  useEffect(() => { load(); }, [load]);

  const openNew = () => {
    setEditing(null); setTitle(''); setBody(''); setDate(todayISO()); setShowForm(true);
  };

  const openEdit = (it) => {
    setEditing(it);
    setTitle(it.title || '');
    setBody(stripHtml(it.content || it.description || ''));
    setDate(it.date || todayISO());
    setShowForm(true);
  };

  const save = async () => {
    if (!title.trim() || !body.trim()) return Alert.alert('Atenção', 'Preenche o título e o texto.');
    setBusy(true);
    try {
      if (isNews) {
        if (editing) await updateNews(editing.id, { title: title.trim(), content: body.trim() });
        else {
          await createNews({
            title: title.trim(), content: body.trim(),
            author: profile?.name, authorUid: profile?.uid,
          });
          // Se a notificação for recusada, o comunicado fica publicado na
          // mesma — mas o utilizador tem de saber que o aviso não saiu.
          const avisou = await createNotification({
            type: 'news', title: 'Novo comunicado: ' + title.trim(),
            text: truncate(body, 140), link: 'tab:news', createdBy: profile?.name,
          });
          if (!avisou) Alert.alert('Atenção', 'O comunicado foi publicado, mas a notificação (e o push) não saiu.');
        }
        await writeAuditLog(editing ? 'update_news' : 'create_news', { title }, profile);
      } else {
        if (editing) await updateAar(editing.id, { title: title.trim(), date, description: body.trim() });
        else {
          await createAar({
            title: title.trim(), date, description: body.trim(),
            author: profile?.name, authorUid: profile?.uid,
          });
          const avisou = await createNotification({
            type: 'aar', title: 'Nova crónica: ' + title.trim(),
            text: truncate(body, 140), link: 'tab:news', createdBy: profile?.name,
          });
          if (!avisou) Alert.alert('Atenção', 'A crónica foi publicada, mas a notificação (e o push) não saiu.');
        }
        await writeAuditLog(editing ? 'update_aar' : 'add_aar', { title }, profile);
      }
      setShowForm(false);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setBusy(false); }
  };

  const remove = (it) => {
    Alert.alert('Apagar', `Apagar "${it.title}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar', style: 'destructive', onPress: async () => {
          try {
            await deletePost(kind, it.id);
            await writeAuditLog('delete_' + kind, { title: it.title }, profile);
            load();
          } catch (e) { Alert.alert('Erro', e.message); }
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={st.h1}>{isNews ? 'Notícias' : 'AAR'}</Text>
        <Btn title={isNews ? 'Nova' : 'Nova crónica'} small onPress={openNew} />
      </View>

      {loading ? <Loading /> : items.length === 0 ? (
        <Empty icon={isNews ? '📰' : '📖'} text={`Ainda não há ${isNews ? 'notícias' : 'crónicas'}.`} action={openNew} actionLabel="Criar a primeira" />
      ) : (
        items.map((it) => (
          <Card key={it.id} style={{ marginTop: 12 }}>
            <Text style={st.itemTitle} numberOfLines={3}>{it.title}</Text>
            <Text style={st.itemMeta} numberOfLines={2}>{it.date || ''} · {it.author || 'Comando'}</Text>
            <Text style={st.itemBody} numberOfLines={3}>{stripHtml(it.content || it.description)}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <Btn title="Editar" small outline color={C.amber} onPress={() => openEdit(it)} />
              <Btn title="Apagar" small outline color={C.red} onPress={() => remove(it)} />
            </View>
          </Card>
        ))
      )}

      <ModalSheet
        visible={showForm}
        title={editing ? 'Editar' : (isNews ? 'Nova notícia' : 'Nova crónica')}
        onClose={() => setShowForm(false)}
        footer={<Btn title={busy ? 'A guardar...' : 'Guardar'} onPress={save} disabled={busy} style={{ marginTop: 14 }} />}
      >
        <Field label="Título" value={title} onChangeText={setTitle} placeholder="Título" />
        {!isNews && <Field label="Data (AAAA-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-03-14" />}
        <Field label="Texto" value={body} onChangeText={setBody} multiline placeholder="Escreve aqui..." />
        <Text style={st.muted}>O texto é simples na app. Formatação avançada faz-se no site.</Text>
      </ModalSheet>
    </ScrollView>
  );
}

/* ================= EVENTOS ================= */

function EventsAdmin({ profile }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayISO());
  const [desc, setDesc] = useState('');
  const [maps, setMaps] = useState('');
  const [yard, setYard] = useState(false);
  const [status, setStatus] = useState('active');
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await fetchEvents()); }
    catch (e) { Alert.alert('Erro', e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openNew = () => {
    setEditing(null); setTitle(''); setDate(todayISO()); setDesc(''); setMaps('');
    setYard(false); setStatus('active'); setStatusNote(''); setShowForm(true);
  };

  const openEdit = (ev) => {
    setEditing(ev);
    setTitle(ev.title || ''); setDate(ev.date || todayISO());
    setDesc(stripHtml(ev.description)); setMaps(ev.mapsUrl || '');
    setYard(!!ev.yardGame); setStatus(ev.status || 'active'); setStatusNote(ev.statusNote || '');
    setShowForm(true);
  };

  const save = async () => {
    if (!title.trim()) return Alert.alert('Atenção', 'Indica o nome do evento.');
    if (!date) return Alert.alert('Atenção', 'Indica a data.');
    setBusy(true);
    try {
      const payload = {
        title: title.trim(), date, description: desc.trim(),
        mapsUrl: maps.trim(), yardGame: yard, status, statusNote: statusNote.trim(),
        author: profile?.name, authorUid: profile?.uid,
      };
      if (editing) {
        await updateEvent(editing.id, payload);
        await writeAuditLog('update_event', { title, date, status }, profile);
      } else {
        await createEvent(payload);
        await writeAuditLog('create_event', { title, date, yardGame: yard, status }, profile);
        const avisou = await createNotification({
          type: 'evento', title: 'Novo evento: ' + title.trim(),
          text: `${date}${yard ? ' · Jogo de quintal' : ''}`, link: 'tab:eventos',
          createdBy: profile?.name,
        });
        if (!avisou) Alert.alert('Atenção', 'O evento foi criado, mas a notificação (e o push) não saiu.');
      }
      setShowForm(false);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setBusy(false); }
  };

  const setStatusQuick = async (ev, novo) => {
    try {
      await updateEvent(ev.id, { status: novo });
      await writeAuditLog('update_event_status', { title: ev.title, status: novo }, profile);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
  };

  const duplicar = async (ev) => {
    try {
      await createEvent({
        title: (ev.title || 'Evento') + ' (cópia)',
        date: todayISO(),
        description: stripHtml(ev.description || ''),
        mapsUrl: ev.mapsUrl || '',
        yardGame: !!ev.yardGame,
        status: 'active',
        statusNote: '',
        author: profile?.name, authorUid: profile?.uid,
      });
      await writeAuditLog('duplicate_event', { title: ev.title }, profile);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
  };

  const remove = (ev) => {
    Alert.alert('Apagar evento', `Apagar "${ev.title}"? As respostas perdem-se.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar', style: 'destructive', onPress: async () => {
          try { await deleteEvent(ev.id); await writeAuditLog('delete_event', { title: ev.title }, profile); load(); }
          catch (e) { Alert.alert('Erro', e.message); }
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={st.h1}>Eventos</Text>
        <Btn title="Novo" small onPress={openNew} />
      </View>

      {loading ? <Loading /> : items.length === 0 ? (
        <Empty icon="📅" text="Sem eventos criados." action={openNew} actionLabel="Criar evento" />
      ) : (
        items.map((ev) => {
          const n = Object.values(ev.rsvps || {}).filter((v) => v === 'going').length;
          return (
            <Card key={ev.id} style={{ marginTop: 12 }}>
              <Text style={st.itemTitle} numberOfLines={3}>{ev.title}</Text>
              <Text style={st.itemMeta} numberOfLines={2}>
                {ev.date} · {n} confirmado(s){ev.yardGame ? ' · 🎯 quintal' : ''}
              </Text>
              {!!ev.statusNote && <Text style={{ color: C.amber, fontSize: 11, marginTop: 4 }} numberOfLines={3}>{ev.statusNote}</Text>}
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                <Badge label={(ev.status || 'active').toUpperCase()} color={ev.status === 'canceled' ? C.red : ev.status === 'postponed' ? C.amber : C.green}
                  bg={ev.status === 'canceled' ? C.redSoft : ev.status === 'postponed' ? C.amberSoft : C.greenSoft} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Btn title="Editar" small outline color={C.amber} onPress={() => openEdit(ev)} />
                {ev.status !== 'postponed' && <Btn title="Adiar" small outline color={C.amber} onPress={() => setStatusQuick(ev, 'postponed')} />}
                {ev.status !== 'canceled' && <Btn title="Cancelar" small outline color={C.red} onPress={() => setStatusQuick(ev, 'canceled')} />}
                {ev.status && ev.status !== 'active' && <Btn title="Reativar" small outline color={C.green} onPress={() => setStatusQuick(ev, 'active')} />}
                <Btn title="Duplicar" small outline color={C.blue} onPress={() => duplicar(ev)} />
                <Btn title="Apagar" small outline color={C.red} onPress={() => remove(ev)} />
              </View>
            </Card>
          );
        })
      )}

      <ModalSheet
        visible={showForm}
        title={editing ? 'Editar evento' : 'Novo evento'}
        onClose={() => setShowForm(false)}
        footer={<Btn title={busy ? 'A guardar...' : 'Guardar'} onPress={save} disabled={busy} style={{ marginTop: 14 }} />}
      >
        <Field label="Nome do evento" value={title} onChangeText={setTitle} placeholder="Operação ..." />
        <Field label="Data (AAAA-MM-DD)" value={date} onChangeText={setDate} placeholder="2026-03-14" />
        <Field label="Descrição" value={desc} onChangeText={setDesc} multiline placeholder="Briefing, horário, material..." />
        <Field label="Link do Google Maps" value={maps} onChangeText={setMaps} placeholder="https://maps.app.goo.gl/..." />

        <Text style={st.label}>Jogo de quintal</Text>
        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          <Chip label="Sim — entra no balanceador" active={yard} onPress={() => setYard(true)} />
          <Chip label="Não" active={!yard} onPress={() => setYard(false)} />
        </View>

        <Text style={st.label}>Estado</Text>
        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          <Chip label="Ativo" active={status === 'active'} onPress={() => setStatus('active')} />
          <Chip label="Adiado" active={status === 'postponed'} onPress={() => setStatus('postponed')} />
          <Chip label="Cancelado" active={status === 'canceled'} onPress={() => setStatus('canceled')} />
        </View>

        {status !== 'active' && (
          <Field label="Nota de estado" value={statusNote} onChangeText={setStatusNote} placeholder="Ex.: adiado por chuva para 21/03" />
        )}
      </ModalSheet>
    </ScrollView>
  );
}

/* ================= GALERIA ================= */

function GalleryAdmin({ profile }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [album, setAlbum] = useState('Geral');
  const [ytUrl, setYtUrl] = useState('');
  const [ytTitle, setYtTitle] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await fetchGallery()); }
    catch (e) { Alert.alert('Erro', e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const addPhoto = async () => {
    setBusy(true);
    try {
      const img = await pickImageBase64({ quality: 0.55 });
      if (!img) { setBusy(false); return; }
      await addGalleryPhoto({ album, url: img.uri, desc: '' });
      await writeAuditLog('add_gallery_photo', { album }, profile);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setBusy(false); }
  };

  const addVideo = async () => {
    if (!ytUrl.trim()) return Alert.alert('Atenção', 'Cola o link do YouTube.');
    const m = ytUrl.match(/(?:youtu\.be\/|v=)([\w-]{11})/);
    if (!m) return Alert.alert('Link inválido', 'Não encontrei o ID do vídeo no link.');
    setBusy(true);
    try {
      await addGalleryVideo({ album, youtubeUrl: `https://www.youtube.com/embed/${m[1]}`, desc: ytTitle.trim() });
      await writeAuditLog('add_gallery_video', { album }, profile);
      setYtUrl(''); setYtTitle('');
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setBusy(false); }
  };

  const remove = (it) => {
    Alert.alert('Remover', 'Remover este item da galeria?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover', style: 'destructive', onPress: async () => {
          try { await deleteGalleryItem(it.id); load(); } catch (e) { Alert.alert('Erro', e.message); }
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <Text style={st.h1}>Galeria</Text>

      <Card style={{ marginTop: 12 }}>
        <Field label="Álbum" value={album} onChangeText={setAlbum} placeholder="Geral" />
        <Btn title={busy ? 'A carregar...' : 'Adicionar foto'} icon="🖼️" onPress={addPhoto} disabled={busy} />
        <Text style={[st.muted, { marginTop: 6 }]}>A foto é comprimida e guardada em Base64, como no site.</Text>

        <View style={{ height: 1, backgroundColor: C.border, marginVertical: 14 }} />

        <Field label="Vídeo do YouTube (link)" value={ytUrl} onChangeText={setYtUrl} placeholder="https://youtu.be/..." />
        <Field label="Título do vídeo" value={ytTitle} onChangeText={setYtTitle} placeholder="Opcional" />
        <Btn title="Adicionar vídeo" icon="▶️" outline color={C.amber} onPress={addVideo} disabled={busy} />
      </Card>

      {loading ? <Loading /> : (
        <>
          <SectionTitle>Existentes ({items.length})</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {items.map((it) => (
              <TouchableOpacity key={it.id} onLongPress={() => remove(it)} style={{ width: 96, height: 96, borderRadius: 10, overflow: 'hidden', backgroundColor: C.card }}>
                {it.type === 'youtube' ? (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <Text>▶️</Text>
                  </View>
                ) : (
                  <Image source={{ uri: it.url }} style={{ width: 96, height: 96 }} />
                )}
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[st.muted, { marginTop: 10 }]}>Toca sem soltar numa foto para a remover.</Text>
        </>
      )}
    </ScrollView>
  );
}

/* ================= EQUIPAS ================= */

function TeamsAdmin({ profile }) {
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [type, setType] = useState('Airsoft');
  const [desc, setDesc] = useState('');
  const [logo, setLogo] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setTeams(await fetchTeams()); }
    catch (e) { Alert.alert('Erro', e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pickLogo = async () => {
    try {
      const img = await pickImageBase64({ quality: 0.6 });
      if (img) setLogo(img.uri);
    } catch (e) { Alert.alert('Erro', e.message); }
  };

  const openNew = () => {
    setEditing(null); setName(''); setTag(''); setType('Airsoft'); setDesc(''); setLogo(null);
    setShowForm(true);
  };

  const openEdit = (t) => {
    setEditing(t);
    setName(t.name || '');
    setTag(t.tag || '');
    setType(t.type || 'Airsoft');
    setDesc(stripHtml(t.description));
    setLogo(t.logoUrl || null);
    setShowForm(true);
  };

  const save = async () => {
    if (!name.trim()) return Alert.alert('Atenção', 'Indica o nome da equipa.');
    // Regras: criar equipas é só do Comandante/Site Admin e o Capitão não pode
    // renomear a sua — o nome tem de ficar igual.
    if (!editing && !isAdminOrCommander(profile)) {
      return Alert.alert('Sem permissão', 'Só o Comandante e o Site Admin podem criar equipas.');
    }
    if (editing && normRole(profile?.role) === 'capitão' && name.trim() !== String(editing.name || '').trim()) {
      return Alert.alert('Sem permissão', 'Um Capitão pode editar a sua equipa, mas não pode mudar-lhe o nome.');
    }
    setBusy(true);
    try {
      const payload = { name: name.trim(), tag: tag.trim(), type, description: desc.trim() };
      if (logo && logo !== editing?.logoUrl) payload.logoUrl = logo;
      if (editing) {
        await updateTeam(editing.id, payload);
        await writeAuditLog('update_team', { name: name.trim() }, profile);
      } else {
        await createTeam({ ...payload, logoUrl: logo });
        await writeAuditLog('create_team', { name: name.trim() }, profile);
      }
      setName(''); setTag(''); setDesc(''); setLogo(null); setEditing(null);
      setShowForm(false);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setBusy(false); }
  };

  const remove = (t) => {
    Alert.alert('Apagar equipa', `Apagar "${t.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar', style: 'destructive', onPress: async () => {
          try { await deleteTeam(t.id); load(); } catch (e) { Alert.alert('Erro', e.message); }
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={st.h1}>Equipas</Text>
        {isAdminOrCommander(profile) && <Btn title="Nova" small onPress={openNew} />}
      </View>

      {loading ? <Loading /> : teams.map((t) => (
        <Card key={t.id} style={{ marginTop: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {t.logoUrl ? <Image source={{ uri: t.logoUrl }} style={st.logo} /> : (
              <View style={[st.logo, { alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={{ color: C.amber, fontWeight: 'bold' }}>{(t.tag || t.name || '?').slice(0, 3).toUpperCase()}</Text>
              </View>
            )}
            <View style={{ flex: 1, flexShrink: 1, marginLeft: 10, minWidth: 0 }}>
              <Text style={st.itemTitle} numberOfLines={2}>{t.name}</Text>
              <Text style={st.itemMeta} numberOfLines={2}>{t.type || 'Airsoft'}{t.tag ? ' · ' + t.tag : ''}</Text>
            </View>
          </View>
          {canManageTeams(profile) && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <Btn title="Editar" small outline color={C.amber} onPress={() => openEdit(t)} />
              <Btn title="Apagar" small outline color={C.red} onPress={() => remove(t)} />
            </View>
          )}
        </Card>
      ))}

      <ModalSheet
        visible={showForm}
        title={editing ? 'Editar equipa' : 'Nova equipa'}
        onClose={() => setShowForm(false)}
        footer={<Btn title={busy ? 'A guardar...' : (editing ? 'Guardar alterações' : 'Criar equipa')} onPress={save} disabled={busy} style={{ marginTop: 14 }} />}
      >
        <Field label="Nome" value={name} onChangeText={setName} placeholder="Ex.: Lobos do Tejo" />
        <Field label="Sigla" value={tag} onChangeText={setTag} placeholder="Ex.: LT" maxLength={5} />
        <Field label="Tipo" value={type} onChangeText={setType} placeholder="Airsoft" />
        <Field label="Descrição" value={desc} onChangeText={setDesc} multiline placeholder="História, estilo de jogo..." />
        <Btn title={logo ? 'Trocar brasão' : 'Escolher brasão'} icon="🖼️" outline color={C.amber} onPress={pickLogo} />
        {logo && <Image source={{ uri: logo }} style={{ width: 72, height: 72, borderRadius: 12, marginTop: 10 }} />}
      </ModalSheet>
    </ScrollView>
  );
}

/* ================= UTILIZADORES ================= */

function UsersAdmin({ profile }) {
  const [users, setUsers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ativos');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [role, setRole] = useState('');
  const [rank, setRank] = useState('');
  const [team, setTeam] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [us, ts] = await Promise.all([fetchUsers(), fetchTeams()]);
      setUsers(us);
      setTeams(ts);
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const termo = search.trim().toLowerCase();

  const shown = users.filter((u) => {
    const pend = u.pendingApproval === true || u.role === 'Convidado';
    if (filter === 'pendentes' && !pend) return false;
    if (filter === 'ativos' && pend) return false;
    if (!termo) return true;
    return `${u.name || ''} ${u.email || ''} ${u.team || ''}`.toLowerCase().includes(termo);
  }).sort((a, b) => {
    const pa = a.pendingApproval === true || a.role === 'Convidado' ? 0 : 1;
    const pb = b.pendingApproval === true || b.role === 'Convidado' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return String(a.name || '').localeCompare(String(b.name || ''), 'pt');
  });

  const aprovar = async (u) => {
    try {
      await approveUser(u.id);
      await writeAuditLog('approve_user', { name: u.name, team: u.team }, profile);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
  };

  const apagar = (u) => {
    Alert.alert('Apagar utilizador', `Remover o registo de ${u.name}? A conta de login mantém-se no Firebase.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar', style: 'destructive', onPress: async () => {
          try { await deleteUser(u.id); await writeAuditLog('delete_user', { name: u.name }, profile); load(); }
          catch (e) { Alert.alert('Erro', e.message); }
        },
      },
    ]);
  };

  const openEdit = (u) => {
    setEditing(u);
    setRole(u.role || 'Convidado');
    setRank(u.rank || '10. Recruta');
    setTeam(u.team || 'Nenhuma');
  };

  /** Equipas que EU posso dar a este utilizador (Capitão/Tenente: só a sua). */
  const equipasQuePossoAtribuir = (actor, alvo, lista) => {
    const nomes = ['Nenhuma', ...lista.map((t) => t.name)];
    if (isAdminOrCommander(actor)) return nomes;
    const minha = String(actor?.team || '').trim();
    const atual = String(alvo?.team || '').trim();
    if (['capitão', 'tenente'].includes(normRole(actor?.role))) {
      return nomes.filter((n) => n === minha || (!!atual && n === atual));
    }
    return [atual || 'Nenhuma'];
  };

  /** Cargos que EU posso atribuir a este utilizador (teto hierárquico). */
  const cargosPermitidos = editing
    ? ACCESS_ROLES.filter((r) => r === (editing.role || '') || canAssignRole(profile, r))
    : [];

  /** Patentes que EU posso atribuir a este utilizador (teto hierárquico). */
  const patentesPermitidas = editing
    ? ALL_RANKS.filter((r) => r === (editing.rank || '') || canAssignRank(profile, r))
    : [];

  const saveEdit = async () => {
    setBusy(true);
    try {
      // Auditoria M3: nunca gravar `teamName` — as regras comparam `team` e o
      // site lê `team`; dois nomes diferentes no mesmo documento confundiam as
      // permissões por equipa. O `teamName` antigo é limpo em `updateUser`.
      await updateUser(editing.id, { role, rank, team });
      await writeAuditLog('update_user', { name: editing.name, role, rank, team }, profile);
      setEditing(null);
      load();
    } catch (e) { Alert.alert('Erro', e.message); }
    finally { setBusy(false); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
      <Text style={st.h1}>Utilizadores</Text>
      <Text style={st.sub}>{shown.length} de {users.length}</Text>

      {/* Pesquisa por nome, email ou equipa */}
      <TextInput
        style={st.search}
        value={search}
        onChangeText={setSearch}
        placeholder="Pesquisar por nome, email ou equipa..."
        placeholderTextColor={C.text3}
        autoCorrect={false}
        autoCapitalize="none"
      />

      <View style={{ flexDirection: 'row', marginTop: 10, flexWrap: 'wrap' }}>
        <Chip label="Pendentes" active={filter === 'pendentes'} onPress={() => setFilter('pendentes')} />
        <Chip label="Ativos" active={filter === 'ativos'} onPress={() => setFilter('ativos')} />
        <Chip label="Todos" active={filter === 'todos'} onPress={() => setFilter('todos')} />
      </View>

      {loading ? <Loading /> : shown.length === 0 ? (
        <Empty icon="👥" text="Nenhum utilizador encontrado." />
      ) : (
        shown.map((u) => {
          const pend = u.pendingApproval === true || u.role === 'Convidado';
          return (
            <Card key={u.id} style={{ marginTop: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                {u.photoUrl ? <Image source={{ uri: u.photoUrl }} style={st.avatar} /> : (
                  <View style={[st.avatar, { alignItems: 'center', justifyContent: 'center' }]}>
                    <Text style={{ color: C.amber, fontWeight: 'bold', fontSize: 12 }}>{(u.name || 'U').slice(0, 2).toUpperCase()}</Text>
                  </View>
                )}
                <View style={{ flex: 1, flexShrink: 1, marginLeft: 10, minWidth: 0 }}>
                  <Text style={st.itemTitle} numberOfLines={2}>{u.name || 'Sem nome'}</Text>
                  <Text style={st.itemMeta} numberOfLines={2}>{u.email || ''}</Text>
                  <Text style={st.itemMeta} numberOfLines={3}>{u.team || 'Sem equipa'} · {u.rank || 'Recruta'} · {u.role || 'Convidado'}</Text>
                </View>
                <View style={{ marginLeft: 8, flexShrink: 0 }}>
                  <Badge label={pend ? 'PENDENTE' : 'OK'} color={pend ? C.amber : C.green} bg={pend ? C.amberSoft : C.greenSoft} />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Btn title="Editar" small outline color={C.amber} onPress={() => openEdit(u)} />
                {pend && canApproveUser(profile, u) && (
                  <Btn title="Aprovar" small color={C.green} textColor={C.onGreen} onPress={() => aprovar(u)} />
                )}
                {canDeleteUser(profile, u) && (
                  <Btn title="Apagar" small outline color={C.red} onPress={() => apagar(u)} />
                )}
              </View>
            </Card>
          );
        })
      )}

      <ModalSheet
        visible={!!editing}
        title={editing?.name || ''}
        onClose={() => setEditing(null)}
        footer={<Btn title={busy ? 'A guardar...' : 'Guardar'} onPress={saveEdit} disabled={busy} style={{ marginTop: 14 }} />}
      >
        <Text style={st.label}>Cargo</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
          {cargosPermitidos.map((r) => (
            <Chip key={r} label={r} active={role === r} onPress={() => setRole(r)} />
          ))}
        </View>
        {cargosPermitidos.length <= 1 && (
          <Text style={{ color: C.text3, fontSize: 10, marginTop: -6, marginBottom: 10 }}>
            Não podes atribuir mais cargos além do atual — o teu teto hierárquico não o permite.
          </Text>
        )}

        <Text style={st.label}>Patente</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
          {patentesPermitidas.map((r) => (
            <Chip key={r} label={r} active={rank === r} onPress={() => setRank(r)} />
          ))}
        </View>
        {patentesPermitidas.length <= 1 && (
          <Text style={{ color: C.text3, fontSize: 10, marginTop: -6, marginBottom: 10 }}>
            Não podes atribuir mais patentes além da atual — o teu teto hierárquico não o permite.
          </Text>
        )}

        <Text style={st.label}>Equipa</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
          {/* Regras: Capitão e Tenente só mexem em quem é da equipa deles. */}
          {equipasQuePossoAtribuir(profile, editing, teams).map((n) => (
            <Chip key={n} label={n} active={team === n} onPress={() => setTeam(n)} />
          ))}
        </View>
      </ModalSheet>
    </ScrollView>
  );
}

const st = makeStyles(() => ({
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: C.border, paddingVertical: 10 },
  tab: {
    // flexDirection 'row' + alignItems 'center': sem isto os Textos ficavam lado a
    // lado com a altura esticada e o texto era cortado em baixo.
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    minHeight: 40, paddingHorizontal: 14, paddingVertical: 10, marginRight: 6,
    borderRadius: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.border2,
  },
  tabActive: { backgroundColor: C.amberSoft, borderColor: C.amber },
  tabIcon: { fontSize: 13, marginRight: 6, backgroundColor: 'transparent' },
  tabText: {
    color: C.text2, fontSize: 12, fontWeight: '600',
    backgroundColor: 'transparent', includeFontPadding: false,
  },
  h1: { color: C.text, fontSize: 24, fontWeight: '800', marginBottom: 4 },
  sub: { color: C.text3, fontSize: 14, marginTop: 2, fontWeight: '500' },
  label: { color: C.text2, fontSize: 13, fontWeight: '600', marginBottom: 8 },
  itemTitle: { color: C.text, fontSize: 15, fontWeight: '700', lineHeight: 22, flexShrink: 1 },
  itemMeta: { color: C.text3, fontSize: 12, marginTop: 4, lineHeight: 17, flexShrink: 1 },
  itemBody: { color: C.text2, fontSize: 13, lineHeight: 20, marginTop: 8 },
  muted: { color: C.text3, fontSize: 11, lineHeight: 16 },
  logo: { width: 48, height: 48, borderRadius: 12, backgroundColor: C.surface, flexShrink: 0 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, flexShrink: 0 },
  search: {
    backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, color: C.text, fontSize: 14, marginTop: 14,
  },
}));
