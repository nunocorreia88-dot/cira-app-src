// Componentes reutilizáveis da app CIRA
import React from 'react';
import {
  View, Text, TouchableOpacity, ActivityIndicator,
  TextInput, ScrollView,
} from 'react-native';
import { C, S, makeStyles } from './theme';

export function Card({ children, style }) {
  return <View style={[st.card, style]}>{children}</View>;
}

export function Badge({ label, color = C.amber, bg = C.amberSoft }) {
  return (
    // A cor já chega com transparência (greenSoft, amberSoft...): a borda usa a cor
    // sólida. Antes juntava-se "66" a um rgba() e a cor da borda era inválida.
    <View style={[st.badge, { backgroundColor: bg, borderColor: color }]}>
      <Text style={[st.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function Btn({ title, onPress, color = C.amber, textColor = C.onAccent, outline, disabled, small, icon, style }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
      style={[
        st.btn,
        small && st.btnSmall,
        outline
          ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: color }
          : { backgroundColor: color },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <Text style={[st.btnText, small && { fontSize: 11 }, { color: outline ? color : textColor }]}>
        {icon ? icon + '  ' : ''}{title}
      </Text>
    </TouchableOpacity>
  );
}

export function Field({ label, value, onChangeText, placeholder, multiline, keyboardType, secureTextEntry, maxLength }) {
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Text style={st.label}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.text3}
        multiline={multiline}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        maxLength={maxLength}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
        style={[st.input, multiline && { height: 110, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

export function Loading({ text = 'A carregar...' }) {
  return (
    <View style={st.center}>
      <ActivityIndicator color={C.amber} size="large" />
      <Text style={st.muted}>{text}</Text>
    </View>
  );
}

export function Empty({ icon = '📭', text, action, actionLabel }) {
  return (
    <View style={st.center}>
      <Text style={{ fontSize: 34, marginBottom: 8 }}>{icon}</Text>
      <Text style={[st.muted, { textAlign: 'center', paddingHorizontal: 24, lineHeight: 18 }]}>{text}</Text>
      {action ? <Btn title={actionLabel} onPress={action} small style={{ marginTop: 14 }} /> : null}
    </View>
  );
}

export function SectionTitle({ children, right }) {
  return (
    <View style={st.sectionRow}>
      <Text style={st.sectionTitle}>{children}</Text>
      {right}
    </View>
  );
}

export function Chip({ label, active, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[st.chip, active && { backgroundColor: C.amberSoft, borderColor: C.amber }]}
    >
      <Text style={[st.chipText, active && { color: C.amber, fontWeight: '700' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function ModalSheet({ visible, title, onClose, children, footer }) {
  if (!visible) return null;
  return (
    <View style={st.sheetOverlay}>
      <View style={st.sheet}>
        <View style={st.sheetHead}>
          <Text style={st.sheetTitle} numberOfLines={2}>{title}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ marginLeft: 10, flexShrink: 0 }}>
            <Text style={{ color: C.text2, fontSize: 20 }}>✕</Text>
          </TouchableOpacity>
        </View>
        <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        {footer}
      </View>
    </View>
  );
}

const st = makeStyles(() => ({
  card: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.radius,
    padding: 14,
  },
  badge: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, alignSelf: 'flex-start',
    // Texto curto e maiúsculo (ATIVO, OK, QUINTAL): nunca encolhe nem corta.
    flexShrink: 0,
  },
  badgeText: { fontSize: 9, fontWeight: 'bold', letterSpacing: 0.4, includeFontPadding: false },
  btn: {
    borderRadius: S.radiusSm, paddingVertical: 12, paddingHorizontal: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  btnSmall: { paddingVertical: 7, paddingHorizontal: 11, borderRadius: 8 },
  btnText: { fontWeight: '700', fontSize: 13 },
  label: { color: C.text2, fontSize: 11, fontWeight: '700', marginBottom: 5 },
  input: {
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: S.radiusSm,
    paddingHorizontal: 12, paddingVertical: 10, color: C.text, fontSize: 14,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  muted: { color: C.text3, fontSize: 12, marginTop: 8 },
  sectionRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 20, marginBottom: 10,
  },
  sectionTitle: { color: C.amber, fontSize: 12, fontWeight: 'bold', letterSpacing: 0.8, textTransform: 'uppercase' },
  chip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.card,
    marginRight: 8, marginBottom: 8,
  },
  chipText: { color: C.text2, fontSize: 11 },
  sheetOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: C.overlay, justifyContent: 'center', padding: 16, zIndex: 100,
  },
  sheet: {
    backgroundColor: C.card, borderRadius: S.radius, borderWidth: 1,
    borderColor: C.border2, padding: 16,
  },
  sheetHead: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 14, borderBottomWidth: 1, borderBottomColor: C.border, paddingBottom: 10,
  },
  sheetTitle: { color: C.amber, fontSize: 15, fontWeight: 'bold', flex: 1, flexShrink: 1 },
}));
