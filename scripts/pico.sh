#!/usr/bin/env bash
# Invoke through npm so the pinned PICO CLI is on PATH.
set -euo pipefail
cd "$(dirname "$0")/.."
export PICO_CLI_NO_TELEMETRY=1

usage() {
  echo 'npm run pico -- list | install|open|launch|disconnect <序列号> | record <序列号> [时长秒] [倒计时秒] [输出.mp4]' >&2
  exit 2
}
fail() { echo "$*" >&2; exit 1; }

action=${1:-list}
device=${2:-}
case "$action" in
  list) (( $# <= 1 )) || usage; pico-cli device list --long --format json; exit 0 ;;
  install|open|launch|disconnect) (( $# == 2 )) || usage ;;
  record)
    (( $# >= 2 && $# <= 5 )) || usage
    seconds=${3:-30}
    countdown=${4:-5}
    [[ "$seconds" =~ ^[1-9][0-9]{0,3}$ ]] && (( seconds <= 1800 )) || usage
    [[ "$countdown" =~ ^(0|[1-9][0-9]?)$ ]] && (( countdown <= 60 )) || usage
    output=${5:-recordings/Space-Pro-$(date +%Y%m%d-%H%M%S).mp4}
    [[ "$output" = /* ]] || output="$PWD/$output"
    [[ "$output" = *.mp4 && ! -e "$output" && ! -L "$output" ]] || fail '请使用未占用的 .mp4 输出路径。'
    command -v ffprobe >/dev/null || fail '请先安装 FFmpeg 提供的 ffprobe，用于验证录屏文件。'
    ;;
  *) usage ;;
esac

# CLI 1.0.1 calls any non-emulator "real-device", including ordinary Android phones.
# Require both a unique online serial and matching PICO hardware properties.
[[ "$device" =~ ^[[:alnum:]][[:alnum:]_.:-]*$ && "$device" != emulator-* ]] || usage
pico-cli device list --format json | node -e '
  const devices = JSON.parse(require("node:fs").readFileSync(0, "utf8")).data.devices
  const matches = devices.filter(d => d.id === process.argv[1])
  if (matches.length !== 1 || matches[0].state !== "device" || matches[0].type !== "real-device") {
    console.error("未找到唯一、在线并已授权的真机。请运行 npm run pico 检查序列号。")
    process.exit(1)
  }
' "$device"

prop() { adb -s "$device" shell getprop "$1" | tr -d '\r'; }
brand=$(prop ro.product.manufacturer)
model=$(prop ro.product.model)
hardware=$(prop ro.product.device)
shopt -s nocasematch
[[ "$brand" =~ ^(pico|bytedance)([[:space:]]|$) ]] || fail "无法确认 $brand $model 为 PICO，已停止。"
if [[ "$action" = launch || "$action" = disconnect ]]; then
  [[ "$model $hardware" =~ (pico|swan|phoenix|eureka) ]] || fail '未识别到 PICO 头显。'
else
  [[ "$model" =~ ^(pico[[:space:]_-]*)?space[[:space:]_-]*pro$ || "$model" =~ ^swan$ || "$hardware" =~ ^swan([_-]|$) ]] ||
    fail "原生应用需要 PICO Space Pro，检测到 $brand $model ($hardware)。"
fi
shopt -u nocasematch

case "$action" in
  install|open)
    if [[ "$action" = install ]]; then
      apk=native/app/build/outputs/apk/debug/app-debug.apk
      if [[ ! -s "$apk" ]]; then apk=release/Is-It-Cake-Space-Pro-debug.apk; fi
      [[ -s "$apk" ]] || fail '请先运行 npm run apk'
      pico-cli app install "$apk" --replace -d "$device"
    fi
    pico-cli app launch studio.slicelab.cake -d "$device"
    ;;
  record)
    umask 077
    mkdir -p "$(dirname "$output")"
    echo "即将录制 $model ($device) 当前视野 $seconds 秒。请保持游戏在前台，避免录入隐私信息。"
    echo '系统或受保护图层可能隐藏透视背景。建议先试录 5 秒并检查画面。'
    for ((i=countdown; i>0; i--)); do printf '录制倒计时 %d…\n' "$i"; sleep 1; done
    # The system recorder pulls the composed MP4 directly to --out. Plain ADB
    # screenrecord cannot substitute for the headset's mixed-reality compositor.
    pico-cli app-function record -d "$device" --time "$seconds" --out "$output"
    ffprobe -v error -select_streams v:0 -count_packets \
      -show_entries stream=codec_name,width,height,nb_read_packets:format=duration,size \
      -of json "$output" | node -e '
      const { streams, format } = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
      const video = streams?.[0], duration = Number(format?.duration), target = Number(process.argv[1])
      if (!(video?.width > 0 && video.height > 0 && video.nb_read_packets > 0 && format?.size > 0 &&
            duration > 0 && Math.abs(duration - target) <= 2)) {
        console.error("录屏校验失败。请检查视频流、画面尺寸、实际时长和剩余空间。")
        process.exit(1)
      }
      console.log(video.codec_name, video.width + "×" + video.height, duration.toFixed(2) + " 秒")
    ' "$seconds"
    echo "录屏已保存到 $output，请回放确认真实房间和虚拟切面均可见。"
    ;;
  disconnect) adb -s "$device" reverse --remove tcp:5173 ;;
  launch)
    page=$(curl --fail --silent http://127.0.0.1:5173/) || fail '请先启动 npm run dev'
    grep -qi 'Is It Cake' <<< "$page" || fail '5173 端口未运行本游戏。'
    adb -s "$device" reverse tcp:5173 tcp:5173
    pico-cli url launch -d "$device" --url http://localhost:5173/
    ;;
esac
