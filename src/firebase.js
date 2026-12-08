import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, initializeAuth, getReactNativePersistence } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Mesma configuração do site (cira-a7570)
const firebaseConfig = {
  apiKey: 'AIzaSyAwCiy7nRwX5jT3Fx-66hC89qJ5FSllTL0',
  authDomain: 'cira-a7570.firebaseapp.com',
  projectId: 'cira-a7570',
  storageBucket: 'cira-a7570.firebasestorage.app',
  messagingSenderId: '793141943358',
  appId: '1:793141943358:web:e6d6c9f29c1fb888d3456f',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Em React Native não há localStorage: a sessão é guardada em AsyncStorage,
// para o utilizador não ter de entrar sempre que abre a app.
let auth;
try {
  auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
} catch (e) {
  // initializeAuth atira se já estiver inicializado (Fast Refresh)
  auth = getAuth(app);
}

const db = getFirestore(app);

export { app, auth, db };
