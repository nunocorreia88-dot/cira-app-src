// Regras do clube — só leitura.
// O texto vive em settings/rules (o mesmo documento que o site edita).
import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, RefreshControl, Alert,
} from 'react-native';
import { C, makeStyles } from '../theme';
import { Card, Loading, Empty, SectionTitle } from '../components';
import { fetchSettings } from '../data';
import { stripHtml } from '../utils';

/** Procura o documento de regras: settings/rules, ou um item com id 'rules'. */
function extrairRegras(settings) {
  const doc = settings.find((s) => s.id === 'rules') || settings.find((s) => s.key === 'rules');
  if (!doc) return null;
  return {
    titulo: doc.title || 'Regras do CIRA',
    atualizado: doc.updatedAt || doc.createdAt || '',
    corpo: doc.content || doc.text || doc.body || doc.html || '',
  };
}

export default function RulesScreen() {
  const [regras, setRegras] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const settings = await fetchSettings();
      setRegras(extrairRegras(settings));
    } catch (e) {
      Alert.alert('Erro', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading text="A carregar as regras..." />;

  const texto = regras ? stripHtml(regras.corpo) : '';

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, paddingBottom: 28 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.amber} />}
    >
      <Text style={st.h1}>Regras</Text>
      <Text style={st.sub}>Regulamento interno do clube</Text>

      {!regras || !texto ? (
        <Empty
          icon="📜"
          text="As regras ainda não foram publicadas. Assim que o Comando as escrever no site, aparecem aqui."
        />
      ) : (
        <Card style={{ marginTop: 14 }}>
          <Text style={st.titulo}>{regras.titulo}</Text>
          {!!regras.atualizado && (
            <Text style={st.meta}>Atualizado em {new Date(regras.atualizado).toLocaleDateString('pt-PT')}</Text>
          )}
          <View style={{ height: 1, backgroundColor: C.border, marginVertical: 12 }} />
          <Text style={st.corpo}>{texto}</Text>
        </Card>
      )}

      <Text style={st.rodape}>
        Este ecrã é só de leitura. As regras são editadas no site pelo Comando.
      </Text>
    </ScrollView>
  );
}

const st = makeStyles(() => ({
  h1: { color: C.text, fontSize: 26, fontWeight: '800', marginBottom: 4 },
  sub: { color: C.text3, fontSize: 14, marginTop: 2, fontWeight: '500' },
  titulo: { color: C.text, fontSize: 18, fontWeight: '700', lineHeight: 24 },
  meta: { color: C.text3, fontSize: 12, marginTop: 6, fontWeight: '500' },
  corpo: { color: C.text2, fontSize: 14, lineHeight: 22, marginTop: 10 },
  rodape: { color: C.text3, fontSize: 11, textAlign: 'center', marginTop: 24, lineHeight: 16 },
}));
