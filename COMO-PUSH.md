# Notificações push (gratuito via GitHub Actions)

A app grava o token Expo em `pushTokens/{uid}` após o login.
Este workflow envia as notificações novas da coleção `notifications` para todos os dispositivos registados, **sem Cloud Functions nem plano Blaze**.

## 1. Conta de serviço Firebase

1. Abre [Firebase Console](https://console.firebase.google.com/) → projeto **cira-a7570**
2. ⚙️ Definições do projeto → **Contas de serviço**
3. **Gerar nova chave privada** → descarrega o ficheiro JSON
4. No GitHub do repositório da app:
   - **Settings** → **Secrets and variables** → **Actions**
   - **New repository secret**
   - Nome: `FIREBASE_SERVICE_ACCOUNT`
   - Valor: **todo o conteúdo** do JSON (copiar/colar)

A conta de serviço ignora as regras do Firestore (é admin). Não partilhes este JSON.

## 2. Ficheiros no repositório

Já incluídos:

| Ficheiro | Função |
|----------|--------|
| `scripts/send-push.mjs` | Lê notificações sem `pushSentAt`, envia via API Expo, marca como enviadas |
| `.github/workflows/send-push.yml` | Cron a cada 5 min + botão “Run workflow” |

## 3. Ativar

1. Faz `git push` destes ficheiros para a branch `main` (ou a branch por omissão)
2. Em **Actions**, confirma que o workflow **Enviar push (Expo)** aparece
3. Opcional: **Run workflow** uma vez para testar

Na primeira corrida só entram notificações das **últimas 48 horas** e sem `pushSentAt` (não reenvia o histórico antigo).

## 4. Testar de ponta a ponta

1. Instala a app num telemóvel **físico** (emulador não recebe push Expo de forma fiável)
2. Entra com uma conta **aprovada** e aceita a permissão de notificações
3. No Firestore, confirma que existe `pushTokens/{teuUid}` com um `token` tipo `ExponentPushToken[...]`
4. No backoffice (site ou app), cria uma notificação / publica algo que chame `createNotification`
5. Espera até 5 minutos (ou corre o workflow manualmente)
6. O documento da notificação passa a ter `pushSentAt` e o telemóvel recebe o alerta

## 5. Custos

- **GitHub Actions**: grátis dentro dos minutos mensais da conta free (este job é ~10–30 s)
- **Expo Push API**: grátis para este volume
- **Firebase**: só leitura/escrita Firestore (Spark chega)

## 6. Problemas comuns

| Sintoma | Causa provável |
|---------|----------------|
| Workflow falha “Falta FIREBASE_SERVICE_ACCOUNT” | Secret não criado ou nome errado |
| “Sem tokens” | App ainda não registou o token (permissão negada ou conta não aprovada) |
| Token existe mas não chega push | App desinstalada / token antigo; volta a abrir a app |
| Notificação antiga não foi enviada | Só processa as de < 48 h sem `pushSentAt` |

## 7. Teste local (opcional)

```bash
# Na pasta do projeto
npm install firebase-admin
FIREBASE_SERVICE_ACCOUNT="$(cat caminho/para/serviceAccount.json)" node scripts/send-push.mjs
```
