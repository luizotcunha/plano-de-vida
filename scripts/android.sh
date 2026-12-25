#!/usr/bin/env bash
# Gera o APK do Android. Uso: scripts/android.sh [debug|release]  (padrão: release)
set -euo pipefail
cd "$(dirname "$0")/.."
TIPO="${1:-release}"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
npx ng build --configuration android
npx cap sync android
cd android
if [ "$TIPO" = "debug" ]; then ./gradlew assembleDebug --no-daemon -q; else ./gradlew assembleRelease --no-daemon -q; fi
APK="app/build/outputs/apk/$TIPO/app-$TIPO.apk"
mkdir -p ../dist/apk
VERSAO=$(node -p "require('../package.json').version")
cp "$APK" "../dist/apk/plano-de-vida-$VERSAO-$TIPO.apk"
echo "APK: dist/apk/plano-de-vida-$VERSAO-$TIPO.apk"
