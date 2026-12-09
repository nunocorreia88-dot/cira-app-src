# CIRA — Como publicar uma versão nova

Guia do princípio ao fim: código → GitHub → compilação automática → site.

---

## Antes de começar: o mapa

```
1. Alteras o código (pasta "CIRA/Codigo fonte")
2. Sobe o número da versão no app.json
3. git push
4. O GitHub compila sozinho (10-20 min)
5. O APK aparece no link fixo do QR code
6. Nada a fazer no site — o QR já aponta para a versão nova
```

**Só há um sítio onde mexes no código:** `C:\Users\KuRuK\Desktop\CIRA\Codigo fonte\`

**Esquece o Expo.** Já não é preciso. O Expo EAS era o caminho antigo; o GitHub Actions substitui-o e faz tudo sozinho.

---

## Passo 1 — Abrir o terminal na pasta certa

`Win + R` → escreve `cmd` → Enter

```
cd C:\Users\KuRuK\Desktop\CIRA\Codigo fonte
```

**Confirma que estás no sítio certo:**
```
git status
```
Deve dizer `On branch main` e `Your branch is up to date with 'origin/main'`.

Se disser `not a git repository`, estás na pasta errada.

---

## Passo 2 — Subir o número da versão

Abre `app.json` (Bloco de Notas serve) e muda **duas** linhas:

```json
"version": "1.0.1",
"android": {
  "versionCode": 2,
  ...
}
```

### Como escolher o número

| O que fizeste | Versão nova | versionCode |
|---|---|---|
| Corrigiste um bug, mudaste um texto | 1.0.1 | +1 |
| Acrescentaste uma funcionalidade pequena | 1.0.2 | +1 |
| Reestruturaste uma parte grande da app | 1.1.0 | +1 |
| Mudaste o visual todo (facelift) | 2.0.0 | +1 |

**O `versionCode` sobe sempre +1**, nunca volta atrás. É o número que o Android usa para saber qual é mais recente — se não subir, o telemóvel recusa a instalação.

---

## Passo 3 — Ver o que mudou

```
git status
```

Vês os ficheiros alterados a vermelho. Se aparecerem ficheiros que **não** queres enviar (um `.zip`, um teste, um apk), avisa-me antes de continuares.

---

## Passo 4 — Enviar para o GitHub

```
git add -A
git commit -m "CIRA 1.0.1 — descrição curta do que mudou"
git push
```

Exemplo real:
```
git commit -m "CIRA 1.0.1 — corrigir botao de navegacao nos campos"
```

**O `git push` é o gatilho.** Assim que ele termina, a compilação arranca sozinha.

---

## Passo 5 — Ver a compilação

Abre: **https://github.com/nunocorreia88-dot/cira-app-src/actions**

Vês uma entrada com o nome do teu commit e um ícone:

| Ícone | Significa | O que fazer |
|---|---|---|
| 🟡 amarelo a girar | A compilar | Esperar 10-20 min |
| ✅ verde | Terminou bem | Passar ao passo 6 |
| ❌ vermelho | Falhou | Clicar, ver o passo vermelho, copiar o erro |

---

## Passo 6 — Descarregar e instalar

Quando estiver verde ✅, o APK está em:

**https://github.com/nunocorreia88-dot/cira-app/releases/latest/download/cira.apk**

Abre esse link **no telemóvel**, descarrega e instala por cima da versão antiga.

No PC: vai a **https://github.com/nunocorreia88-dot/cira-app/releases** → release **"latest"** → descarrega o `cira.apk`.

---

## Passo 7 — O site (normalmente não fazes nada)

O site **não precisa de ser tocado** quando lanças uma versão da app. O QR code aponta sempre para o mesmo link:

```
https://github.com/nunocorreia88-dot/cira-app/releases/latest/download/cira.apk
```

Como a compilação publica sempre nessa release `latest`, o QR passa a dar a versão nova automaticamente.

### Só mexes no site quando alteras o site

Aí é outra coisa: pegas na pasta mais recente de `CIRA\versoes\` (agora a **v12.5**), fazes as alterações, guardas como `v12.6`, e envias para o alojamento.

---

## Se a compilação falhar

1. Vai a **Actions**
2. Clica no commit vermelho
3. Clica no passo que tem ❌
4. Copia o texto do erro

**Erros mais comuns:**

| Erro | Causa | Solução |
|---|---|---|
| `npm ci can only install with an existing package-lock.json` | O `package-lock.json` não está no repositório ou está desatualizado | `npm install` local, depois commit do `package-lock.json` |
| `Execution failed for task ':app:...'` | Erro de código ou dependência | Ver as linhas acima no log |
| `Keystore file not found` | Falta a keystore de assinatura | Pedir-me para configurar os secrets |
| `Process completed with exit code 1` | Erro genérico | Ver 20 linhas acima no log |

---

## Resumo numa linha

**Mexes em `CIRA\Codigo fonte` → sobes o número no `app.json` → `git push` → esperas 15 min → instalar.**

O site fica quieto. O Expo fica quieto. O QR code nunca muda.

---

## Ficheiros importantes

| O quê | Onde |
|---|---|
| Código (mexes aqui) | `C:\Users\KuRuK\Desktop\CIRA\Codigo fonte\` |
| Versão atual | `Codigo fonte\app.json` → `version` e `versionCode` |
| Pipeline de compilação | `Codigo fonte\.github\workflows\android-apk.yml` |
| Histórico de versões | `C:\Users\KuRuK\Desktop\CIRA\CIRA_Controle_Versoes.xlsx` |
| Repositório (código) | https://github.com/nunocorreia88-dot/cira-app-src |
| Repositório (APK) | https://github.com/nunocorreia88-dot/cira-app |
| Compilações | https://github.com/nunocorreia88-dot/cira-app-src/actions |
| Site (versão mais recente) | `C:\Users\KuRuK\Desktop\CIRA\versoes\v12.5\` |
