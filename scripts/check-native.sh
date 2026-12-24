#!/usr/bin/env bash
# Source-level verification without an Android Studio/Gradle installation.
# This checks all app Kotlin against Android 35 and the real PICO SDK. It does
# not merge manifests or resources, run D8, sign an APK or connect to a headset.
set -euo pipefail
export LC_ALL=C
root=$(cd "$(dirname "$0")/.." && pwd)
source_root="$root/native/app/src/main/java/studio/slicelab/cake"
work="$root/.tools/compile"
mkdir -p "$work/compiler" "$work/api" "$work/aars"
cd "$work"
printf 'Verification incomplete\n' > verified.txt
if [[ -z "${JAVA_HOME:-}" ]]; then
    for candidate in "$HOME"/.pico/primer-cli/jdk/*/Contents/Home; do
        if [[ -x "$candidate/bin/java" ]]; then JAVA_HOME="$candidate"; break; fi
    done
fi
java="${JAVA_HOME:+$JAVA_HOME/bin/}java"
"$java" -version
central=https://repo.maven.apache.org/maven2
google=https://dl.google.com/dl/android/maven2
pico=https://artifact.bytedance.com/repository/Volcengine
kotlin=2.1.20
sdk=6.3.4

fetch() {
    local url=$1 out=$2
    if [[ ! -s "$out" ]]; then
        printf 'Downloading %s\n' "${url##*/}"
        curl -fsSL --retry 2 --max-time 150 --max-filesize 75000000 "$url" -o "$out.part"
        mv "$out.part" "$out"
    fi
}

artifact() {
    local repo=$1 group=$2 name=$3 ver=$4 kind=$5 target=$6
    fetch "$repo/${group//.//}/$name/$ver/$name-$ver.$kind" "$target"
}

aar() {
    local repo=$1 group=$2 name=$3 ver=$4 key=${5:-$3}
    local jar="api/$key-$ver.jar" archive="aars/$key-$ver.aar"
    if [[ -s "$jar" ]]; then return; fi
    artifact "$repo" "$group" "$name" "$ver" aar "$archive"
    unzip -p "$archive" classes.jar > "$jar.part"
    mv "$jar.part" "$jar"
}

if [[ ! -s api/android-35.jar ]]; then
    if [[ -n "${ANDROID_HOME:-}" && -s "$ANDROID_HOME/platforms/android-35/android.jar" ]]; then
        cp "$ANDROID_HOME/platforms/android-35/android.jar" api/android-35.jar
    else
        fetch https://dl.google.com/android/repository/platform-35_r02.zip platform-35_r02.zip
        # Digest published in Google's Android SDK repository2-1.xml.
        echo '0bb560a90a7a2cbd0dd8348224d518b638fe7949  platform-35_r02.zip' | shasum -a 1 -c -
        unzip -p platform-35_r02.zip '*/android.jar' > api/android-35.jar.part
        mv api/android-35.jar.part api/android-35.jar
    fi
fi

for module in kotlin-compiler-embeddable kotlin-daemon-embeddable kotlin-script-runtime kotlin-stdlib; do
    artifact "$central" org.jetbrains.kotlin "$module" "$kotlin" jar "compiler/$module-$kotlin.jar"
done
artifact "$central" org.jetbrains.kotlin kotlin-reflect 1.6.10 jar compiler/kotlin-reflect.jar
artifact "$central" org.jetbrains.kotlinx kotlinx-coroutines-core-jvm 1.8.0 jar compiler/coroutines.jar
artifact "$central" org.jetbrains.intellij.deps trove4j 1.0.20200330 jar compiler/trove.jar
artifact "$central" org.jetbrains annotations 13.0 jar compiler/annotations.jar
artifact "$central" org.jetbrains.kotlin kotlin-compose-compiler-plugin-embeddable "$kotlin" jar "compose-$kotlin.jar"
for module in kotlinx-coroutines-core-jvm kotlinx-coroutines-android; do
    artifact "$central" org.jetbrains.kotlinx "$module" 1.9.0 jar "api/$module-1.9.0.jar"
done
aar "$pico" com.pico.spatial.ml securemr "$sdk"
aar "$pico" com.pico.spatial.ml readback "$sdk"
aar "$pico" com.pico.spatial.foundation foundation "$sdk" math
aar "$pico" com.pico.spatial.core core "$sdk"
aar "$pico" com.pico.spatial.tracking tracking "$sdk"
for module in foundation platform design; do
    aar "$pico" com.pico.spatial.ui "$module" "$sdk"
done
aar "$pico" com.pico.spatial.ui ui-android 2.2.3
aar "$pico" com.pico.spatial.ui.foundation foundation-android 2.2.3
aar "$google" androidx.compose.runtime runtime-android 1.10.4
aar "$google" androidx.compose.foundation foundation-layout-android 1.10.4
aar "$google" androidx.compose.ui ui-unit-android 1.10.4
aar "$google" androidx.activity activity-compose 1.10.1
aar "$google" androidx.activity activity 1.10.1
aar "$google" androidx.fragment fragment 1.8.9
aar "$google" androidx.core core 1.15.0 androidx-core
aar "$google" androidx.lifecycle lifecycle-viewmodel-android 2.10.0
aar "$google" androidx.lifecycle lifecycle-viewmodel-savedstate-android 2.10.0
aar "$google" androidx.savedstate savedstate-android 1.3.3
aar "$google" androidx.lifecycle lifecycle-runtime-compose-android 2.9.4
artifact "$google" androidx.lifecycle lifecycle-common-jvm 2.10.0 jar api/lifecycle-common.jar

classpath="$work/compiler/kotlin-stdlib-$kotlin.jar"
for dep in api/*.jar; do classpath="$classpath:$work/$dep"; done
compile() {
    "$java" -Xmx350m -cp 'compiler/*' org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
        -no-stdlib -no-reflect -jvm-target 11 -classpath "$classpath" "$@"
}
echo 'Compiling camera, local assets, WebView bridge, and spatial cut'
compile -module-name cake_capture -d camera.jar \
    "$source_root/VstCamera.kt" "$source_root/content/LocalAssets.kt" "$source_root/content/GamePanel.kt" \
    "$source_root/content/SpatialCut.kt" "$source_root/content/Clockwork.kt"
classpath="$classpath:$work/camera.jar"
echo 'Compiling Compose UI, Mixed Stage, and platform entry points'
compile -module-name cake_stage "-Xfriend-paths=$work/camera.jar" "-Xplugin=$work/compose-$kotlin.jar" \
    -d stage.jar "$source_root/Main.kt" "$source_root/content/HomeStage.kt" "$source_root/platform/"*.kt \
    "$root/native/checks/CutCheck.kt"
result=$("$java" -Xmx128m -classpath "$classpath:$work/stage.jar" studio.slicelab.cake.checks.CutCheckKt)
printf '%s\n' "$result"
printf 'Kotlin %s + Compose, PICO Spatial SDK %s, Android 35\n' "$kotlin" "$sdk" > verified.txt
printf '%s\n' "$result" >> verified.txt
(cd "$root" && shasum -a 256 scripts/check-native.sh native/checks/CutCheck.kt \
    native/app/src/main/java/studio/slicelab/cake/{*.kt,content/*.kt,platform/*.kt}) >> verified.txt
echo "Kotlin validation passed. Results in $work/{camera.jar,stage.jar,verified.txt}"
