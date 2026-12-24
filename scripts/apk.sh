#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [[ -f "$sdk/platforms/android-35/android.jar" ]]; then
  export ANDROID_HOME="$sdk"
elif [[ ! -f native/local.properties && -f .tools/android/platforms/android-35/android.jar ]]; then
  # Reuse a project-local toolchain when no system Android SDK is configured.
  export ANDROID_HOME="$PWD/.tools/android"
  export ANDROID_USER_HOME="${ANDROID_USER_HOME:-$PWD/.tools/adb}"
  export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$PWD/.tools/gradle}"
  export GRADLE_OPTS="${GRADLE_OPTS:-} -Dorg.gradle.internal.instrumentation.agent=false -Dorg.gradle.jvmargs=-Xmx1152m -Dorg.gradle.vfs.watch=false"
elif [[ ! -f native/local.properties ]]; then
  echo '未找到 Android SDK Platform 35。请安装 Android SDK，设置 ANDROID_HOME 或 native/local.properties。' >&2
  exit 1
fi
if [[ -z "${JAVA_HOME:-}" ]]; then
  for home in "$HOME"/.pico/primer-cli/jdk/*/Contents/Home "$HOME"/.pico/primer-cli/jdk/*; do
    if [[ -x "$home/bin/java" ]]; then export JAVA_HOME="$home"; break; fi
  done
fi
npm run build
cd native
./gradlew --no-daemon --max-workers=2 -Pkotlin.compiler.execution.strategy=in-process -Pkotlin.incremental=false :app:assembleDebug
