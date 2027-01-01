#!/usr/bin/env bash
# Package the 100% client-side Universal Throat 3D Web Studio as a zero-GPU Hugging Face Static Space.
#
# Usage:
#   ./tools/hf-space/build-space.sh [output-dir]
#   cd <output-dir> && git init && git remote add space https://huggingface.co/spaces/<user>/universal-throat && git push -f space main
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT_DIR="${1:-$ROOT/dist-hf-space}"

echo "[HF Space] Building web studio bundle..."
(cd "$ROOT/web" && npx vite build --base=./)

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"
cp -R "$ROOT/web/dist/." "$OUT_DIR/"
cp "$ROOT/tools/hf-space/README.md" "$OUT_DIR/README.md"
cat > "$OUT_DIR/.gitattributes" <<'EOF'
*.gz filter=lfs diff=lfs merge=lfs -text
*.wasm filter=lfs diff=lfs merge=lfs -text
*.bin filter=lfs diff=lfs merge=lfs -text
EOF

echo "[HF Space] Ready at: $OUT_DIR"
du -sh "$OUT_DIR"
echo "Next: cd $OUT_DIR && git init -b main && git lfs install && git add . && git commit -m 'Deploy Universal Throat Static Space' && git remote add space https://huggingface.co/spaces/<user>/universal-throat && git push -f space main"
