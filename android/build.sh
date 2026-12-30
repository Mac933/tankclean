#!/bin/bash
set -e
cd "$(dirname "$0")"
TC=$HOME/workspace/android_toolchain
export JAVA_HOME=$TC/jdk; export PATH=$JAVA_HOME/bin:$PATH
BT=$TC/sdk/build-tools/android-14
AJAR=$TC/sdk/platforms/android-34/android.jar
rm -rf build; mkdir -p build/gen build/classes build/dex
$BT/aapt2 compile --dir res -o build/res.zip
$BT/aapt2 link -0 wav -o build/unsigned.apk -I $AJAR --manifest AndroidManifest.xml \
  -A assets --java build/gen --min-sdk-version 21 --target-sdk-version 30 \
  --version-code 12 --version-name 2.1 build/res.zip
javac -encoding UTF-8 -source 8 -target 8 -nowarn -cp $AJAR -d build/classes \
  $(find src build/gen -name '*.java')
$BT/d8 --lib $AJAR --min-api 21 --output build/dex $(find build/classes -name '*.class')
cd build && zip -q unsigned.apk -j dex/classes.dex && cd ..
$BT/zipalign -f 4 build/unsigned.apk build/aligned.apk
$BT/apksigner sign --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --ks $HOME/workspace/game_apk/debug.keystore --ks-pass pass:android --key-pass pass:android \
  --out $HOME/workspace/your_files/TankClean_v21.apk build/aligned.apk
$BT/apksigner verify $HOME/workspace/your_files/TankClean_v21.apk && echo APK_OK
ls -lh $HOME/workspace/your_files/TankClean_v21.apk
