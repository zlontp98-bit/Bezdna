#!/usr/bin/env bash
# Две версии игры из одного кода, без Gradle. Нужны: JDK 17+, Android SDK (build-tools 36, platform 36).
#
#   android/build.sh            личная версия: android/build/bezdna.apk, кнопка «Обновить» качает её с GitHub
#   android/build.sh play       версия для Google Play: android/build/play/abyss.aab и abyss-test.apk для проверки
#
#   ANDROID_SDK=/путь/к/sdk     обязательно
#   KEYSTORE=/путь/к/ключу.jks  ключ личной версии; если его нет, создаётся новый
#   Для play ещё нужны node с esbuild (ESBUILD_FROM=/папка/где/он/стоит/) и BUNDLETOOL=/путь/к/bundletool.jar.
#   PLAY_KEYSTORE и PLAY_KEYSTORE_PASS — ключ загрузки в Google Play, алиас upload. Без него .aab остаётся без подписи.
# Ключи в репозиторий не кладём.
set -euo pipefail
cd "$(dirname "$0")/.."
EDITION="${1:-github}"
SDK="${ANDROID_SDK:?укажи ANDROID_SDK}"
BT="$SDK/build-tools/36.0.0"; JAR="$SDK/platforms/android-36/android.jar"
KS="${KEYSTORE:-android/build/debug.jks}"
case "$EDITION" in
  github) OUT=android/build; LINK=() ;;
  # имя приложения в Google Play навсегда; оно другое, поэтому обе версии живут на одном телефоне
  play) OUT=android/build/play; LINK=(--rename-manifest-package com.abysssurvival.plummet)
        : "${BUNDLETOOL:?укажи BUNDLETOOL}" ;;
  *) echo "Не знаю версию «$EDITION»: github или play"; exit 1 ;;
esac
rm -rf "$OUT/obj" "$OUT/stage" "$OUT/gen"; mkdir -p "$OUT/obj" "$OUT/stage/assets/game" "$OUT/gen"
CODE=$(git rev-list --count HEAD); SHA=$(git log -1 --format=%H -- game)

# игра, зашитая в приложение (работает без интернета)
cp -r game/. "$OUT/stage/assets/game/"
# Старые заставки остаются в исходниках. Текущее меню использует rim-dawn и camp-night.
rm -f "$OUT/stage/assets/game/assets/"{expedition-rim.png,title.jpg,title-stage.jpg,loading.jpg}
echo -n "$SHA" > "$OUT/stage/assets/game/version.txt"
# «Что нового» для окна после обновления: заголовки влитых PR (tools/news.py)
python3 tools/news.py > "$OUT/stage/assets/game/news.json"
if [ "$EDITION" = play ]; then node tools/play.mjs "$OUT/stage/assets/game"; fi

link() { # файл, дополнительные ключи
  local out=$1; shift
  "$BT/aapt2" link -o "$out" -I "$JAR" --manifest android/AndroidManifest.xml \
    --min-sdk-version 24 --target-sdk-version 36 --version-code "$CODE" --version-name "0.1.$CODE" \
    --java "$OUT/gen" -A "$OUT/stage/assets" ${LINK[@]+"${LINK[@]}"} "$@" "$OUT/res.zip" "$OUT/res-edition.zip"
}
"$BT/aapt2" compile --dir android/res -o "$OUT/res.zip"
"$BT/aapt2" compile --dir "android/$EDITION/res" -o "$OUT/res-edition.zip"
link "$OUT/base.apk"
javac -nowarn -source 8 -target 8 -cp "$JAR" -d "$OUT/obj" $(find android/src "android/$EDITION/src" "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT" $(find "$OUT/obj" -name '*.class')
(cd "$OUT" && zip -q -j base.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias key \
  -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Bezdna" >/dev/null 2>&1
APK="$OUT/bezdna.apk"; if [ "$EDITION" = play ]; then APK="$OUT/abyss-test.apk"; fi
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out "$APK" "$OUT/aligned.apk"
"$BT/apksigner" verify "$APK" && ls -la "$APK"
if [ "$EDITION" = github ]; then exit 0; fi

# В версии для Google Play не должно быть кода, который качает обновления
if grep -aqE 'githubusercontent|api\.github\.com|HttpURLConnection|GameArchive' "$OUT/classes.dex"; then echo "В версии для Google Play остался код обновления"; exit 1; fi

# .aab: те же ресурсы в формате protobuf, разложенные по папкам модуля base
AAB="$OUT/abyss.aab"; rm -rf "$OUT/module" "$OUT/base.zip" "$AAB"
link "$OUT/proto.apk" --proto-format
mkdir -p "$OUT/module/manifest" "$OUT/module/dex"
unzip -q "$OUT/proto.apk" -d "$OUT/module"
mv "$OUT/module/AndroidManifest.xml" "$OUT/module/manifest/"; cp "$OUT/classes.dex" "$OUT/module/dex/"
(cd "$OUT/module" && zip -q -r ../base.zip .)
java -jar "$BUNDLETOOL" build-bundle --modules="$OUT/base.zip" --output="$AAB"
java -jar "$BUNDLETOOL" validate --bundle="$AAB" > "$OUT/validate.txt"
if [ -n "${PLAY_KEYSTORE:-}" ]; then
  : "${PLAY_KEYSTORE_PASS:?укажи PLAY_KEYSTORE_PASS}"; export PLAY_KEYSTORE_PASS
  jarsigner -keystore "$PLAY_KEYSTORE" -storepass:env PLAY_KEYSTORE_PASS -sigalg SHA256withRSA -digestalg SHA-256 "$AAB" upload >/dev/null
  jarsigner -verify "$AAB" | head -1
else echo "Ключа загрузки нет: abyss.aab без подписи"; fi
ls -la "$AAB"
