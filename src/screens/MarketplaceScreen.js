// Marketplace: anúncios de material entre membros do CIRA.
// Espelha o site (mesma coleção `marketplace`): título, categoria, estado,
// preço, descrição, foto e contacto WhatsApp opcional.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, TouchableOpacity,
  Alert, Image, Linking, TextInput,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Badge, Btn, Field, Loading, Empty, SectionTitle, Chip, ModalSheet } from '../components';
import {
  fetchMarketplace, createMarketplace, updateMarketplace,
  toggleMarketplaceSold, deleteMarketplace, writeAuditLog,
} from '../data';
import { pickImageBase64, timeAgo, isApproved, isAdmin } from '../utils';

const CATEGORIES = ['Réplicas', 'Equipamento', 'Acessórios', 'Peças', 'Outros'];
const CONDITIONS = ['Novo', 'Como novo', 'Usado', 'Para peças'];

/** Só números, com indicativo. Ex.: 351912345678 */
function normalizaTelefone(raw) {
  return String(raw || '').replace(/[^\d]/g, '');
}

export default function MarketplaceScreen({ profile }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('active');
  const [detail, setDetail] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await fetchMarketplace();
      list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      setItems(list);
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // O dono é o `sellerUid` (auditoria B2: o email saiu do documento). Anúncios
  // antigos ainda só têm `sellerEmail`, por isso compara-se também o email da
  // própria conta — que já vem no perfil e não precisa de sair do Firestore.
  const myEmail = (profile?.email || '').toLowerCase();
  const eMeuAnuncio = (it) => {
    if (!it) return false;
    if (it.sellerUid) return it.sellerUid === profile?.uid;
    return !!myEmail && String(it.sellerEmail || '').toLowerCase() === myEmail;
  };

  const shown = useMemo(() => items.filter((it) => {
    const isSold = it.status === 'sold' || it.sold === true;
    const mine = eMeuAnuncio(it);
    if (filter === 'mine') return mine;
    if (filter === 'archived') return isSold;
    return !isSold;
  }), [items, filter, myEmail, profile?.uid]);

  const marcarVendido = async (item) => {
    const isSold = item.status === 'sold' || item.sold === true;
    try {
      await toggleMarketplaceSold(item.id, !isSold);
      await writeAuditLog(isSold ? 'marketplace_reabrir' : 'marketplace_vendido', { itemId: item.id }, profile);
      setDetail(null);
      load();
    } catch (e) {
      Alert.alert('Erro', e.message);
    }
  };

  const apagar = (item) => {
    Alert.alert('Eliminar anúncio', `Queres eliminar "${item.title}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteMarketplace(item.id);
            await writeAuditLog('marketplace_delete', { itemId: item.id }, profile);
            setDetail(null);
            load();
          } catch (e) {
            Alert.alert('Erro', e.message);
          }
        },
      },
    ]);
  };

  const abrirWhatsApp = (item) => {
    const tel = normalizaTelefone(item.whatsapp);
    if (!tel) return Alert.alert('Sem contacto', 'Este anúncio não tem número de WhatsApp.');
    const msg = `Olá ${item.sellerName || ''}! Vi o teu anúncio "${item.title}" (${item.price}) no marketplace do CIRA. Ainda está disponível?`;
    const url = `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
    Linking.openURL(url).catch(() => Alert.alert('Erro', 'Não foi possível abrir o WhatsApp.'));
  };

  if (loading) return <Loading text="A carregar o marketplace..." />;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <Text style={st.h1}>Marketplace</Text>
            <Text style={st.sub}>{shown.length} anúncio(s)</Text>
          </View>
          <Btn
            title="Publicar"
            icon="＋"
            small
            onPress={() => {
              if (!isApproved(profile)) {
                return Alert.alert('Conta pendente', 'Só podes publicar depois de a conta ser aprovada.');
              }
              setShowForm(true);
            }}
          />
        </View>

        <View style={{ flexDirection: 'row', marginTop: 14, flexWrap: 'wrap' }}>
          <Chip label="À venda" active={filter === 'active'} onPress={() => setFilter('active')} />
          <Chip label="Meus" active={filter === 'mine'} onPress={() => setFilter('mine')} />
          <Chip label="Vendidos" active={filter === 'archived'} onPress={() => setFilter('archived')} />
        </View>

        {shown.length === 0 ? (
          <Empty icon="🛒" text="Ainda não há anúncios nesta categoria." />
        ) : (
          shown.map((item) => {
            const isSold = item.status === 'sold' || item.sold === true;
            return (
              <Card key={item.id} style={{ marginTop: 12, opacity: isSold ? 0.6 : 1 }}>
                <TouchableOpacity onPress={() => setDetail(item)} activeOpacity={0.7}>
                  <View style={{ flexDirection: 'row' }}>
                    {item.photoUrl ? (
                      <Image source={{ uri: item.photoUrl }} style={st.thumb} />
                    ) : (
                      <View style={[st.thumb, st.thumbEmpty]}><Text style={{ fontSize: 22 }}>📦</Text></View>
                    )}
                    <View style={{ flex: 1, marginLeft: 12, justifyContent: 'center' }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <Text style={st.title} numberOfLines={2}>{item.title}</Text>
                        {isSold && <Badge label="VENDIDO" color={C.red} bg={C.redSoft} />}
                      </View>
                      <Text style={st.price}>{item.price}</Text>
                      <Text style={st.meta} numberOfLines={1}>
                        {[item.category, item.condition].filter(Boolean).join(' · ')}
                      </Text>
                      <Text style={st.meta} numberOfLines={1}>
                        {item.sellerName || 'Membro'} · {timeAgo(item.createdAt)}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Detalhe */}
      <ModalSheet visible={!!detail} title={detail?.title || ''} onClose={() => setDetail(null)}>
        {detail && (
          <>
            {detail.photoUrl ? (
              <Image source={{ uri: detail.photoUrl }} style={st.photo} resizeMode="cover" />
            ) : null}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              {!!detail.category && <Badge label={detail.category.toUpperCase()} color={C.amber} bg={C.amberSoft} />}
              {!!detail.condition && <Badge label={detail.condition.toUpperCase()} color={C.blue} bg={C.blueSoft} />}
              {(detail.status === 'sold' || detail.sold) && <Badge label="VENDIDO" color={C.red} bg={C.redSoft} />}
            </View>

            <Text style={[st.price, { fontSize: 20, marginTop: 12 }]}>{detail.price}</Text>
            <Text style={st.meta}>{detail.sellerName || 'Membro'} · {timeAgo(detail.createdAt)}</Text>

            {!!detail.description && (
              <Text style={[st.desc, { marginTop: 10 }]}>{detail.description}</Text>
            )}

            {!!detail.showWhatsapp && !!normalizaTelefone(detail.whatsapp) && (
              <Btn
                title="Contactar no WhatsApp"
                icon="💬"
                color={C.green}
                onPress={() => abrirWhatsApp(detail)}
                style={{ marginTop: 14 }}
              />
            )}

            {(eMeuAnuncio(detail) || isAdmin(profile)) && (
              <>
                <SectionTitle>Gerir</SectionTitle>
                <Btn
                  title={(detail.status === 'sold' || detail.sold) ? 'Reativar anúncio' : 'Marcar como vendido'}
                  icon={(detail.status === 'sold' || detail.sold) ? '↩️' : '✅'}
                  outline
                  color={C.amber}
                  onPress={() => marcarVendido(detail)}
                />
                <Btn
                  title="Eliminar anúncio"
                  icon="🗑️"
                  outline
                  color={C.red}
                  onPress={() => apagar(detail)}
                  style={{ marginTop: 10 }}
                />
              </>
            )}
          </>
        )}
      </ModalSheet>

      {/* Publicar */}
      <MarketplaceForm
        visible={showForm}
        profile={profile}
        busy={busy}
        setBusy={setBusy}
        onClose={() => setShowForm(false)}
        onDone={() => { setShowForm(false); load(); }}
      />
    </View>
  );
}

function MarketplaceForm({ visible, profile, busy, setBusy, onClose, onDone }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [condition, setCondition] = useState(CONDITIONS[1]);
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [showWhatsapp, setShowWhatsapp] = useState(false);
  const [photo, setPhoto] = useState(null);

  const reset = () => {
    setTitle(''); setCategory(CATEGORIES[0]); setCondition(CONDITIONS[1]);
    setPrice(''); setDescription(''); setWhatsapp(''); setShowWhatsapp(false); setPhoto(null);
  };

  const escolherFoto = async (source) => {
    try {
      const img = await pickImageBase64({ source, quality: 0.6 });
      if (img) setPhoto(img);
    } catch (e) {
      Alert.alert('Foto', e.message);
    }
  };

  const publicar = async () => {
    if (!title.trim()) return Alert.alert('Atenção', 'Escreve o título do anúncio.');
    if (!price.trim()) return Alert.alert('Atenção', 'Indica o preço.');
    if (!photo) return Alert.alert('Atenção', 'Adiciona uma foto do artigo.');
    setBusy(true);
    try {
      await createMarketplace({
        title: title.trim(),
        category,
        condition,
        price: price.trim(),
        description: description.trim(),
        photoUrl: photo.uri,
        whatsapp: normalizaTelefone(whatsapp),
        showWhatsapp: showWhatsapp && !!normalizaTelefone(whatsapp),
        // Regras: o anúncio leva o uid de quem o publica (é por ele que o dono
        // o pode editar ou apagar); o email já não vai para o documento.
        sellerUid: profile?.uid,
        sellerName: profile?.name || 'Membro',
      });
      await writeAuditLog('marketplace_publish', { title: title.trim() }, profile);
      reset();
      onDone();
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalSheet
      visible={visible}
      title="Publicar anúncio"
      onClose={() => { reset(); onClose(); }}
      footer={<Btn title={busy ? 'A publicar...' : 'Publicar'} onPress={publicar} disabled={busy} style={{ marginTop: 14 }} />}
    >
      <Field label="Título" value={title} onChangeText={setTitle} placeholder="Ex.: M4A1 Tokyo Marui" />

      <Text style={st.label}>Categoria</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
        {CATEGORIES.map((c) => (
          <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
        ))}
      </View>

      <Text style={st.label}>Estado</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
        {CONDITIONS.map((c) => (
          <Chip key={c} label={c} active={condition === c} onPress={() => setCondition(c)} />
        ))}
      </View>

      <Field label="Preço" value={price} onChangeText={setPrice} placeholder="Ex.: 150€" />

      <Text style={st.label}>Descrição</Text>
      <TextInput
        style={st.textarea}
        value={description}
        onChangeText={setDescription}
        placeholder="Detalhes, defeitos, extras incluídos..."
        placeholderTextColor={C.text3}
        multiline
        numberOfLines={4}
        maxLength={600}
      />

      <Text style={st.label}>Foto do artigo (obrigatória)</Text>
      {photo ? (
        <View style={{ marginBottom: 10 }}>
          <Image source={{ uri: photo.uri }} style={st.preview} resizeMode="cover" />
          <TouchableOpacity onPress={() => setPhoto(null)}>
            <Text style={{ color: C.red, fontSize: 11, marginTop: 6, fontWeight: '700' }}>Remover foto</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        <Btn title="Câmara" icon="📷" small outline color={C.amber} onPress={() => escolherFoto('camera')} style={{ flex: 1 }} />
        <Btn title="Galeria" icon="🖼️" small outline color={C.blue} onPress={() => escolherFoto('gallery')} style={{ flex: 1 }} />
      </View>

      <Field
        label="WhatsApp (opcional)"
        value={whatsapp}
        onChangeText={setWhatsapp}
        placeholder="351912345678"
        keyboardType="phone-pad"
      />
      <TouchableOpacity
        onPress={() => setShowWhatsapp(!showWhatsapp)}
        style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}
      >
        <View style={[st.check, showWhatsapp && st.checkOn]}>
          {showWhatsapp && <Text style={{ color: C.onAccent, fontSize: 10, fontWeight: 'bold' }}>✓</Text>}
        </View>
        <Text style={{ color: C.text2, fontSize: 11, marginLeft: 8 }}>
          Mostrar botão de contacto WhatsApp
        </Text>
      </TouchableOpacity>
    </ModalSheet>
  );
}

const st = makeStyles(() => ({
  h1: { color: C.text, fontSize: 26, fontWeight: '800', marginBottom: 4 },
  sub: { color: C.text3, fontSize: 14, marginTop: 2, fontWeight: '500' },
  thumb: { width: 80, height: 80, borderRadius: 12, backgroundColor: C.surface, marginRight: 12 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: 200, borderRadius: 14, backgroundColor: C.surface, marginBottom: 12 },
  title: { color: C.text, fontSize: 16, fontWeight: '700', flex: 1, paddingRight: 8, lineHeight: 22 },
  price: { color: C.amber, fontSize: 18, fontWeight: '800', marginTop: 4 },
  meta: { color: C.text3, fontSize: 12, marginTop: 4, fontWeight: '500' },
  desc: { color: C.text2, fontSize: 14, lineHeight: 22 },
  label: { color: C.text2, fontSize: 13, fontWeight: '600', marginTop: 14, marginBottom: 8 },
  textarea: {
    backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 12, color: C.text, fontSize: 14,
    minHeight: 100, textAlignVertical: 'top',
  },
  preview: { width: '100%', height: 180, borderRadius: 14, backgroundColor: C.surface, marginBottom: 14 },
  check: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.border2,
    alignItems: 'center', justifyContent: 'center',
  },
  checkOn: { backgroundColor: C.amber, borderColor: C.amber },
}));
