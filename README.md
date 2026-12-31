# Plano de Vida

Controle financeiro pessoal: web (computador) e Android, funcionando
offline. Angular + Firebase (plano gratuito). O plano completo está em
`Plano - app Plano de Vida.txt`.

## Instalar no Android

Baixe o APK em [Releases](https://github.com/luizotcunha/plano-de-vida/releases/latest)
e abra no celular (o Android pede para permitir a instalação). A partir da
versão 1.9 o app procura e baixa as versões novas sozinho; basta tocar em
"Atualizar".

Para importar um extrato ou fatura, toque em "Compartilhar" no app do banco e
escolha o Plano de Vida.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run emulador` | Sobe o emulador do Firebase (Auth + Firestore) em http://localhost:4000, guardando os dados em `emulator-data/` |
| `npm start` | Abre o app em http://localhost:4200 usando o emulador. Login: e-mail `dono@teste.local` |
| `npm test` | Testes das regras de cálculo (`src/app/dominio`) |
| `npm run test:regras` | Testes das regras de segurança do Firestore (sobe o emulador sozinho) |
| `npm run e2e` | Testes de ponta a ponta no Chrome (offline, sincronização, outro usuário) |
| `npm run verificar` | Tudo acima + build. Rodar antes de cada commit |
| `npm run build` | Build de produção (web/PWA) em `dist/` |
| `npx firebase deploy --only hosting --project producao` | Publica o site em https://plano-de-vida-luizin.web.app |
| `npm run android` | Gera o APK assinado em `dist/apk/` (keystore em `~/plano-de-vida-chaves/`) |
| `npm run publicar "novidades"` | Envia o main e a tag ao GitHub e cria o Release com o APK; o app instalado se atualiza por ele |
| `npm run icones` | Regenera a fonte de ícones ao usar um ícone novo (requer fonttools) |

## Estrutura

- `src/app/dominio/` regras de cálculo puras (sem Angular nem Firebase)
- `src/app/core/` login, Firebase, sincronização, relógio
- `src/app/dados/` leitura e gravação no Firestore (sincronização incremental)
- `src/app/telas/` telas
- `src/app/ui/` componentes comuns
- `firestore.rules` regras de segurança; `regras_teste/` seus testes
- `e2e/` testes de ponta a ponta

## Requisitos

Node 26, npm, JDK 21, Google Chrome e, para o APK, o Android SDK em `~/Android/Sdk`.
