#!/usr/bin/env bash
# UniThroat — 5-second local quickstart (zero Rust required via verified v2.0.1 binaries)
#
# Usage:
#   ./tools/quickstart.sh                                  # Fetch/build chimera & synthesize ./quickstart.wav
#   ./tools/quickstart.sh "Hello from a physical throat."  # Synthesize custom text
#   ./tools/quickstart.sh --serve                          # Launch OpenAI-compatible API on 127.0.0.1:8780
#   ./tools/quickstart.sh --build                          # Force local cargo build instead of prebuilt binary
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BUILD_ARG=""
if [[ "${1:-}" == "--build" ]]; then
  BUILD_ARG="--build"
  shift
fi

echo "[1/2] Resolving native chimera engine..."
if [[ -n "$BUILD_ARG" ]]; then
  BIN="$("$ROOT/tools/ensure-chimera.sh" "$BUILD_ARG")"
else
  BIN="$("$ROOT/tools/ensure-chimera.sh")"
fi
echo "      Using: $BIN"
export CHIMERA_ROOT="$ROOT"

if [[ "${1:-}" == "--serve" ]]; then
  if ! command -v python3 >/dev/null 2>&1; then
    echo "Error: python3 not found." >&2
    exit 1
  fi
  if [[ ! -x "$ROOT/engine/target/release/ut-clean" ]] && command -v cargo >/dev/null 2>&1; then
    echo "[1b/2] Building Pure-Physical Route A EN v1 engine (ut-clean)..."
    cargo build --release --manifest-path "$ROOT/engine/Cargo.toml" --bin ut-clean
  fi
  if ! python3 -c "import fastapi, uvicorn, multipart, numpy, scipy, soundfile, onnxruntime" >/dev/null 2>&1; then
    echo "Installing API server Python dependencies (fastapi, uvicorn, numpy, scipy, soundfile, onnxruntime)..."
    python3 -m pip install -r tools/api-server/requirements.txt
  fi
  if ! command -v ffmpeg >/dev/null 2>&1; then
    echo "Warning: ffmpeg not found on PATH. WAV works out of the box, but MP3/Opus (used by SillyTavern & Open WebUI) requires ffmpeg." >&2
  fi
  HOST="${HOST:-127.0.0.1}"
  PORT="${PORT:-8780}"
  echo "[2/2] Starting OpenAI-compatible UniThroat API (Pure-Physical Route A EN v1) at http://${HOST}:${PORT}/docs"
  exec python3 tools/api-server/server.py --bin "$BIN" --host "$HOST" --port "$PORT"
fi

TEXT="${1:-Every sound here is air moving through a simulated throat.}"
OUT_STEM="${2:-quickstart}"
OUT_STEM="${OUT_STEM%.wav}"
BODY="${3:-female}"

echo "[2/2] Synthesizing 48 kHz studio physical-tract English WAV -> ${OUT_STEM}.wav"
"$BIN" render text "$OUT_STEM" "$TEXT" "$BODY" --conformer

OUT="${OUT_STEM}.wav"
echo ""
echo "Done! Wrote $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)."
echo "Next steps:"
echo "  • 6-character + wolf howl reel:       bash examples/character_voices/demo.sh"
echo "  • OpenAI-compatible local TTS server: ./tools/quickstart.sh --serve"
echo "  • Open WebUI zero-GPU stack:          docker compose -f tools/docker/docker-compose.openwebui.yml up --build"
echo "  • ComfyUI 0-VRAM custom nodes:        see docs/comfyui.md"
echo "  • Live 3D Studio & GitHub (Star/UGC): https://github.com/babysor/UniThroat"
