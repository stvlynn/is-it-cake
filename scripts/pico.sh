#!/usr/bin/env bash
# Invoke through npm so the pinned PICO CLI is on PATH.
set -eu
export PICO_CLI_NO_TELEMETRY=1
pico-cli device list --format json
case "${1:-list}" in
  list) exit 0 ;;
  install|launch|disconnect) ;;
  *) echo "npm run pico -- install|launch|disconnect <PICO serial>" >&2; exit 2 ;;
esac
device="${2:?请指定 PICO 序列号}"
brand=$(adb -s "$device" shell getprop ro.product.manufacturer | tr -d '\r')
model=$(adb -s "$device" shell getprop ro.product.model | tr -d '\r')
if ! printf '%s %s' "$brand" "$model" | grep -Eiq 'pico|bytedance.*(swan|phoenix|eureka)'; then
  echo "无法确认 $brand $model 为 PICO，已停止。" >&2; exit 1
fi
if [ "$1" = install ]; then
  apk=native/app/build/outputs/apk/debug/app-debug.apk
  if [[ ! -s "$apk" ]]; then apk=release/Is-It-Cake-Space-Pro-debug.apk; fi
  if [[ ! -s "$apk" ]]; then echo "请先运行 npm run apk" >&2; exit 1; fi
  pico-cli app install "$apk" --replace -d "$device"
  pico-cli app launch studio.slicelab.cake -d "$device"
  exit 0
fi
if [ "$1" = disconnect ]; then
  adb -s "$device" reverse --remove tcp:5173
  exit 0
fi
curl --fail --silent http://127.0.0.1:5173/ | grep -qi 'Is It Cake' || { echo "请先启动 npm run dev"; exit 1; }
adb -s "$device" reverse tcp:5173 tcp:5173
pico-cli url launch -d "$device" --url http://localhost:5173/
