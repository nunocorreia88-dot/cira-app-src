// Notificações push Android (Expo Push + Firestore pushTokens).
//
// Fluxo:
//  1. Após login, regista o token Expo e grava em pushTokens/{uid}.
//  2. Uma Cloud Function (ou backend) lê esses tokens e envia via
//     https://exp.host/--/api/v2/push/send quando há notificação nova.
//  3. A app recebe em foreground/background e mostra a notificação.
//
// Sem Cloud Function a enviar, o token fica guardado mas não chega
// push ao telemóvel — só as notificações internas (Firestore) no sino.
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { savePushToken, removePushToken } from './data';
import { isApproved } from './utils';

// Como mostrar notificações quando a app está aberta
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const CHANNEL_ID = 'cira-default';

async function garantirCanalAndroid() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'CIRA',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#f59e0b',
    sound: 'default',
    enableVibrate: true,
  });
}

/**
 * Pede permissão, obtém o Expo push token e grava em Firestore.
 * Devolve o token ou null se falhar / for recusado.
 */
export async function registarPushToken(uid, perfil = null) {
  if (!uid) return null;
  // As regras (v12.43) só deixam gravar o token de uma conta aprovada
  // (`isApproved()`); sem o perfil, decide-se depois de obter o token.
  if (perfil && !isApproved(perfil)) {
    console.warn('Push: conta pendente/Convidado — token não registado.');
    return null;
  }
  if (!Device.isDevice) {
    console.warn('Push: só funciona em dispositivo físico (não no emulador).');
    return null;
  }

  try {
    await garantirCanalAndroid();

    const { status: atual } = await Notifications.getPermissionsAsync();
    let final = atual;
    if (atual !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      final = status;
    }
    if (final !== 'granted') {
      console.warn('Push: permissão negada pelo utilizador.');
      return null;
    }

    // projectId do EAS (necessário para obter o token Expo)
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId
      || Constants?.easConfig?.projectId
      || '9f44f7fe-2084-4681-b326-3e6085723504';

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes?.data;
    if (!token) {
      console.warn('Push: não foi possível obter o token.');
      return null;
    }

    if (!perfil) {
      // Sem perfil à mão: não gravar às cegas (a regra recusaria uma conta
      // pendente). Quem chama volta a tentar quando tiver o perfil.
      console.warn('Push: perfil ainda não carregado — token não registado.');
      return token;
    }

    await savePushToken(uid, token, {
      projectId,
      platform: Platform.OS,
      deviceName: Device.deviceName || '',
      modelName: Device.modelName || '',
    });

    return token;
  } catch (e) {
    console.warn('Push: falha ao registar token:', e?.message || e);
    return null;
  }
}

/** Remove o token do Firestore (logout). */
export async function desregistarPushToken(uid) {
  if (!uid) return;
  try {
    await removePushToken(uid);
  } catch (e) {
    console.warn('Push: falha ao remover token:', e?.message || e);
  }
}

/**
 * Listeners de notificação recebida / tocada.
 * Devolve função de cleanup.
 */
export function escutarNotificacoes({ onRecebida, onTocada } = {}) {
  const subRecebida = Notifications.addNotificationReceivedListener((n) => {
    if (onRecebida) onRecebida(n);
  });
  const subTocada = Notifications.addNotificationResponseReceivedListener((r) => {
    if (onTocada) onTocada(r);
  });
  return () => {
    subRecebida.remove();
    subTocada.remove();
  };
}
