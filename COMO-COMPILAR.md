# CIRA Airsoft — código-fonte da app Android

Esta pasta tem **tudo o que é preciso** para compilar uma nova versão da app.
Copia a pasta toda, muda a versão e compila — não é preciso mais nada do resto do projeto.

## O que está aqui

| Ficheiro/pasta | Para que serve |
|---|---|
| `App.js` | Ecrã principal: login, separadores, navegação |
| `index.js` | Ponto de entrada (regista o componente `App`) |
| `src/` | `screens/` (ecrãs), `data.js` (Firestore), `firebase.js`, `utils.js`, `theme.js`, `components.js` |
| `app.json` | Nome, versão, `versionCode`, ícones, plugins, `projectId` do EAS |
| `eas.json` | Perfis de build do EAS (`preview` gera APK) |
| `package.json` / `package-lock.json` | Dependências (Expo 58, React Native 0.88, Firebase 13) |
| `icon-square.png`, `icon.png` | Ícones da app |
| `.npmrc` | `legacy-peer-deps=true` (necessário para instalar) |

> `node_modules/` e `android/` **não** estão aqui: são gerados pelos passos 1 e 2 abaixo.

## Como compilar (Windows)

Pré-requisitos (já estão instalados neste PC):
- Node.js 20+ (ou o Node que vem com o Abacus Bot)
- JDK 17 ou 21 — **não** usar o 25, o Gradle do React Native 0.88 não o aceita
- Android SDK em `%LOCALAPPDATA%\Android\Sdk` (platforms + build-tools)

### 1. Instalar dependências (só na primeira vez, ou quando o `package.json` mudar)
```bat
npm ci
```
Se der erro de peer dependencies, o `.npmrc` já resolve; caso contrário: `npm install --legacy-peer-deps`.

### 2. Gerar o projeto Android nativo
```bat
npx expo prebuild --platform android
```
Isto cria a pasta `android/` a partir do `app.json`.

### 3. Compilar o APK
```bat
cd android
gradlew.bat assembleRelease
```
O APK fica em:
```
android\app\build\outputs\apk\release\app-release.apk
```

### 4. (Opcional) Mudar a versão antes de compilar
Em `app.json`:
- `expo.version` → versão visível (ex.: `1.5.3`)
- `expo.android.versionCode` → número inteiro, **sempre a subir** (8, 9, 10…)

O Android recusa instalar por cima se o `versionCode` não for maior que o da versão instalada.

## Alternativa sem Android SDK: EAS Build
```bat
npm i -g eas-cli
eas login
eas build --profile preview --platform android
```
O `preview` do `eas.json` já está configurado para gerar APK. O `projectId` em `app.json` é o do projeto EAS existente.

## Notas
- **Assinatura:** o APK gerado por `assembleRelease` é assinado com a chave de debug, a não ser que configures um keystore em `android/app/build.gradle`. Para a Play Store é preciso um keystore próprio.
- **Firebase:** a configuração está em `src/firebase.js` (projeto `cira-a7570`, a mesma base do site).
- **Login Google:** o client Android está registado no Google Cloud com o pacote `com.cira.airsoft` e o SHA-1 do keystore usado nos builds anteriores.
