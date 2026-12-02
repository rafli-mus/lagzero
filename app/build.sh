#!/usr/bin/env bash
# Membangun APK LAGZERO yang ditandatangani → app/dist/LAGZERO-<versi>.apk
# Kebutuhan: openjdk, aapt, dalvik-exchange (dx)/d8, zipalign, apksigner, android-sdk-platform-23
set -euo pipefail
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
BT=$(ls -d /usr/lib/android-sdk/build-tools/*/ | tail -1)
VERSION=$(grep -o 'android:versionName="[^"]*"' AndroidManifest.xml | cut -d'"' -f2)
OUT=dist/LAGZERO-$VERSION.apk

rm -rf build && mkdir -p build/gen build/classes dist

# Kunci penandatangan dibuat sekali. SIMPAN — update APK wajib pakai kunci yang sama.
if [ ! -f release.keystore ]; then
  PASS=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)
  keytool -genkeypair -keystore release.keystore -alias lagzero -keyalg RSA -keysize 3072 -validity 36500 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=LAGZERO" >/dev/null 2>&1
  printf 'storePassword=%s\nkeyAlias=lagzero\n' "$PASS" > keystore.properties
  chmod 600 release.keystore keystore.properties
  echo "✓ kunci penandatangan baru dibuat (app/release.keystore)"
fi
PASS=$(grep storePassword keystore.properties | cut -d= -f2)

echo "→ resources";  aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -A assets -I "$JAR" -F build/app.unsigned.apk
echo "→ compile";    javac -source 8 -target 8 -Xlint:-options -encoding UTF-8 -bootclasspath "$JAR" -classpath "$JAR" \
                       -d build/classes $(find src build/gen -name '*.java')
echo "→ dex";        "$BT/dx" --dex --min-sdk-version=21 --output=build/classes.dex build/classes
(cd build && aapt add -f app.unsigned.apk classes.dex >/dev/null)
echo "→ align";      zipalign -f -p 4 build/app.unsigned.apk build/app.aligned.apk
echo "→ sign";       apksigner sign --ks release.keystore --ks-key-alias lagzero --ks-pass "pass:$PASS" --key-pass "pass:$PASS" \
                       --min-sdk-version 21 --max-sdk-version 34 --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
                       --out "$OUT" build/app.aligned.apk
apksigner verify "$OUT" >/dev/null
echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"
