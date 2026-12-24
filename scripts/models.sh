#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
blender="${BLENDER_BIN:-.tools/blender-app/Blender.app/Contents/MacOS/Blender}"
if [ ! -x "$blender" ]; then
  blender="$(command -v blender || printf %s /Applications/Blender.app/Contents/MacOS/Blender)"
fi
if [ ! -x "$blender" ]; then echo "请先设置 BLENDER_BIN 为 Blender 可执行文件路径" >&2; exit 1; fi
exec "$blender" --background --factory-startup --python-exit-code 1 --python art/build.py -- "$@"
