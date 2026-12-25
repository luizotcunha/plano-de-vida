#!/usr/bin/env bash
# Publica a versão atual no GitHub: envia main e a tag, e cria o Release com o
# APK assinado. O app Android instalado encontra e baixa a versão nova sozinho.
# Uso: npm run publicar ["novidades desta versão"]
set -euo pipefail
cd "$(dirname "$0")/.."
VERSAO=$(node -p "require('./package.json').version")
NOTAS="${1:-Versão $VERSAO}"
grep -q "'$VERSAO'" src/app/versao.ts || { echo "src/app/versao.ts não está em $VERSAO"; exit 1; }
[ "$(git branch --show-current)" = main ] || { echo "Publique a partir do main"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Há mudanças sem commit"; exit 1; }
[ -f android/keystore.properties ] || { echo "Falta android/keystore.properties (assinatura)"; exit 1; }
git rev-parse -q --verify "refs/tags/v$VERSAO" >/dev/null || git tag -a "v$VERSAO" -m "Versão $VERSAO"
[ "$(git rev-parse "v$VERSAO^{commit}")" = "$(git rev-parse HEAD)" ] || { echo "A tag v$VERSAO não aponta para o commit atual; suba a versão"; exit 1; }
scripts/android.sh release
# O nome do arquivo é o que o app procura (src/app/dominio/atualizacao.ts).
APK="dist/apk/plano-de-vida-$VERSAO.apk"
cp "dist/apk/plano-de-vida-$VERSAO-release.apk" "$APK"
git push origin main "v$VERSAO"
gh release create "v$VERSAO" "$APK" --verify-tag --latest --title "Plano de Vida $VERSAO" --notes "$NOTAS"
