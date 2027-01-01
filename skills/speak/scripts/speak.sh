#!/usr/bin/env bash
# UniThroat v2 — Agent Skill helper wrapper around native `chimera-cli` (zero Rust required).
#
# Usage:
#   bash skills/speak/scripts/speak.sh "Hello world." [out_stem] [male|female|child]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TEXT="${1:-Every sound comes from air and geometry.}"
OUT_STEM="${2:-$ROOT/out/speech}"
OUT_STEM="${OUT_STEM%.wav}"
BODY="${3:-female}"

mkdir -p "$(dirname "$OUT_STEM")"

BIN="$("$ROOT/tools/ensure-chimera.sh")"
export CHIMERA_ROOT="$ROOT"

(cd "$ROOT" && "$BIN" render text "$OUT_STEM" "$TEXT" "$BODY" --conformer)
echo "Wrote ${OUT_STEM}.wav"
