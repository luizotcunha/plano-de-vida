# Plano de Vida

Controle financeiro pessoal: web (computador) e Android, funcionando
offline. Angular + Firebase (plano gratuito). O plano completo está em
`Plano - app Plano de Vida.txt`.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run emulador` | Sobe o emulador do Firebase (Auth + Firestore) em http://localhost:4000, guardando os dados em `emulator-data/` |
| `npm start` | Abre o app em http://localhost:4200 usando o emulador. Login: e-mail `dono@teste.local` |
| `npm test` | Testes das regras de cálculo (`src/app/dominio`) |
| `npm run test:regras` | Testes das regras de segurança do Firestore (sobe o emulador sozinho) |
| `npm run e2e` | Testes de ponta a ponta no Chrome (offline, sincronização, outro usuário) |
| `npm run verificar` | Tudo acima + build. Rodar antes de cada commit |
| `npm run build` | Build de produção em `dist/` |

## Estrutura

- `src/app/dominio/` regras de cálculo puras (sem Angular nem Firebase)
- `src/app/core/` login, Firebase, sincronização, relógio
- `src/app/dados/` leitura e gravação no Firestore (sincronização incremental)
- `src/app/telas/` telas
- `src/app/ui/` componentes comuns
- `firestore.rules` regras de segurança; `regras_teste/` seus testes
- `e2e/` testes de ponta a ponta

## Requisitos

Node 26, npm, JDK 21 e Google Chrome.
