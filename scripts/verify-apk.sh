#!/usr/bin/env bash
# Verify a local build without a device. Does not install or launch the APK.
set -euo pipefail
export LC_ALL=C
cd "$(dirname "$0")/.."
apk=${1:-native/app/build/outputs/apk/debug/app-debug.apk}
[[ -f "$apk" ]] || { echo "Missing APK: $apk" >&2; exit 1; }
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [[ -f native/local.properties ]]; then
  property=$(sed -n 's/^sdk.dir=//p' native/local.properties | head -1)
  if [[ -n "$property" ]]; then sdk=$property; fi
fi
if [[ ! -d "$sdk/build-tools" ]]; then sdk=.tools/android; fi
if [[ -z "${JAVA_HOME:-}" ]]; then
  for home in "$HOME"/.pico/primer-cli/jdk/*/Contents/Home "$HOME"/.pico/primer-cli/jdk/*; do
    if [[ -x "$home/bin/java" ]]; then export JAVA_HOME="$home"; break; fi
  done
fi
tools="$sdk/build-tools/35.0.0"
if [[ ! -x "$tools/apksigner" ]]; then
  for dir in "$sdk"/build-tools/*; do
    if [[ -x "$dir/apksigner" ]]; then tools=$dir; fi
  done
fi
"$tools/apksigner" verify --verbose "$apk"
"$tools/zipalign" -c 4 "$apk"
package=$("$tools/aapt2" dump badging "$apk")
printf '%s\n' "$package" | grep -E "^(package:|sdkVersion:|targetSdkVersion:|uses-permission:|launchable-activity:|native-code:)"
grep -Fq "package: name='studio.slicelab.cake'" <<<"$package"
grep -Fq "launchable-activity: name='studio.slicelab.cake.platform.LaunchActivity'" <<<"$package"
grep -Fq "android.permission.CAMERA" <<<"$package"
if grep -Fq "android.permission.INTERNET" <<<"$package"; then
  echo "Unexpected INTERNET permission in merged APK." >&2
  exit 1
fi
python3 - "$apk" <<'PY'
import sys
import zipfile
from pathlib import Path
with zipfile.ZipFile(sys.argv[1]) as z:
    assert not z.testzip(), "APK CRC check failed"
    files = {p.relative_to("dist").as_posix():p for p in Path("dist").rglob("*") if p.is_file()}
    assert "index.html" in files and "classes.dex" in z.namelist()
    assert any(n.startswith("lib/arm64-v8a/") and n.endswith(".so") for n in z.namelist())
    embedded = {n[len("assets/web/"):] for n in z.namelist() if n.startswith("assets/web/") and not n.endswith("/")}
    assert embedded == set(files), embedded.symmetric_difference(files)
    for name, f in files.items():
        assert z.read("assets/web/" + name) == f.read_bytes(), name
    print("All",len(files),"offline web assets match the production build.")
PY
shasum -a 256 "$apk"
