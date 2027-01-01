#!/usr/bin/env bash
# UniThroat — Render all 6 character voices + wolf howl into out/character_voices/scene_mix.wav
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

if [[ -x "$ROOT/tools/ensure-chimera.sh" ]]; then
  BIN="$("$ROOT/tools/ensure-chimera.sh")"
else
  BIN="$ROOT/target/release/chimera"
  if [[ ! -x "$BIN" ]]; then
    cargo build --release -p chimera-cli
  fi
fi

exec python3 examples/character_voices/render_scene.py --bin "$BIN" "$@"
