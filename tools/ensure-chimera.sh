#!/usr/bin/env bash
# Resolve or safely provision the native `chimera` CLI binary (no Rust required).
#
# Resolution order:
#   1. Explicit CHIMERA_BIN env var
#   2. Existing local release build (<repo>/target/release/chimera[.exe])
#   3. Verified cached prebuilt binary (<repo>/.cache/bin/chimera-v2.0.2[.exe])
#   4. Download pinned v2.0.2 release archive from babysor/UniversalThroat,
#      verify exact SHA-256 digest before extracting/chmod, unless --build or UT_OFFLINE=1
#   5. Fallback: `cargo build --release -p chimera-cli` if cargo is installed
#
# Prints the absolute path to the executable on stdout (status logs go to stderr).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RELEASE_TAG="v2.0.2"
RELEASE_BASE="https://github.com/babysor/UniversalThroat/releases/download/${RELEASE_TAG}"

# Pinned SHA-256 digests for v2.0.2 release archives (from official SHA256SUMS).
SHA_LINUX_X86_64="d27e1e8a21eb3e40696d13e64cff9ff64c707824c3964a28662789b8f56e4812"
SHA_MACOS_ARM64="265b247bb11b9ecf555cc8f671b31a14a5d64da89c57baf6bebe3357aaf892db"
SHA_MACOS_X86_64="5e608d22fb97f8bfeddf3a83da5588d01f2c85f52831b4413086d4832cb2b068"
SHA_WINDOWS_X86_64="db7db1c65803b967b888518d90133b659b755199e98fd696f6fe4c751971057b"

FORCE_BUILD=0
if [[ "${1:-}" == "--build" ]]; then
  FORCE_BUILD=1
fi

OS_RAW="$(uname -s)"
ARCH_RAW="$(uname -m)"
EXT=""
case "$OS_RAW" in
  MINGW*|MSYS*|CYGWIN*) EXT=".exe" ;;
esac

if [[ -n "${CHIMERA_BIN:-}" ]]; then
  if [[ -f "$CHIMERA_BIN" ]]; then
    printf '%s\n' "$CHIMERA_BIN"
    exit 0
  fi
  echo "Error: CHIMERA_BIN points to missing file: $CHIMERA_BIN" >&2
  exit 1
fi

LOCAL_BIN="$ROOT/target/release/chimera${EXT}"
if [[ "$FORCE_BUILD" -eq 0 && -x "$LOCAL_BIN" ]]; then
  printf '%s\n' "$LOCAL_BIN"
  exit 0
fi

CACHE_DIR="$ROOT/.cache/bin"
CACHED_BIN="$CACHE_DIR/chimera-${RELEASE_TAG}${EXT}"
if [[ "$FORCE_BUILD" -eq 0 && -x "$CACHED_BIN" ]]; then
  printf '%s\n' "$CACHED_BIN"
  exit 0
fi

sha256_file() {
  local f="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$f" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$f" | awk '{print $1}'
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$f"
  else
    return 1
  fi
}

PLATFORM=""
ARCHIVE=""
EXPECTED_SHA=""
if [[ "$OS_RAW" == "Linux" && ( "$ARCH_RAW" == "x86_64" || "$ARCH_RAW" == "amd64" ) ]]; then
  PLATFORM="linux-x86_64"
  ARCHIVE="chimera-${RELEASE_TAG}-linux-x86_64.tar.gz"
  EXPECTED_SHA="$SHA_LINUX_X86_64"
elif [[ "$OS_RAW" == "Darwin" && ( "$ARCH_RAW" == "arm64" || "$ARCH_RAW" == "aarch64" ) ]]; then
  PLATFORM="macos-arm64"
  ARCHIVE="chimera-${RELEASE_TAG}-macos-arm64.tar.gz"
  EXPECTED_SHA="$SHA_MACOS_ARM64"
elif [[ "$OS_RAW" == "Darwin" && ( "$ARCH_RAW" == "x86_64" || "$ARCH_RAW" == "amd64" ) ]]; then
  PLATFORM="macos-x86_64"
  ARCHIVE="chimera-${RELEASE_TAG}-macos-x86_64.tar.gz"
  EXPECTED_SHA="$SHA_MACOS_X86_64"
elif [[ "$EXT" == ".exe" && ( "$ARCH_RAW" == "x86_64" || "$ARCH_RAW" == "amd64" ) ]]; then
  PLATFORM="windows-x86_64"
  ARCHIVE="chimera-${RELEASE_TAG}-windows-x86_64.zip"
  EXPECTED_SHA="$SHA_WINDOWS_X86_64"
fi

is_valid_sha256() {
  [[ "$1" =~ ^[0-9a-fA-F]{64}$ ]]
}

if [[ "$FORCE_BUILD" -eq 0 && "${UT_OFFLINE:-0}" != "1" && -n "$PLATFORM" ]] && is_valid_sha256 "$EXPECTED_SHA"; then
  if command -v curl >/dev/null 2>&1; then
    mkdir -p "$CACHE_DIR"
    TMP_DIR="$(mktemp -d)"
    trap 'rm -rf "$TMP_DIR"' EXIT
    URL="${RELEASE_BASE}/${ARCHIVE}"
    echo "[UniversalThroat] Fetching prebuilt ${RELEASE_TAG} CLI (${PLATFORM}, zero Rust needed)..." >&2
    if curl -fsSL --connect-timeout 15 --max-time 90 -o "$TMP_DIR/$ARCHIVE" "$URL"; then
      ACTUAL_SHA="$(sha256_file "$TMP_DIR/$ARCHIVE" | tr '[:upper:]' '[:lower:]')"
      EXPECTED_LOWER="$(printf '%s' "$EXPECTED_SHA" | tr '[:upper:]' '[:lower:]')"
      if [[ "$ACTUAL_SHA" != "$EXPECTED_LOWER" ]]; then
        echo "Error: SHA-256 mismatch for $ARCHIVE (expected $EXPECTED_SHA, got $ACTUAL_SHA)" >&2
        exit 1
      fi
      if [[ "$ARCHIVE" == *.tar.gz ]]; then
        tar -xzf "$TMP_DIR/$ARCHIVE" -C "$TMP_DIR" "chimera${EXT}"
      else
        if command -v unzip >/dev/null 2>&1; then
          unzip -q -o "$TMP_DIR/$ARCHIVE" "chimera${EXT}" -d "$TMP_DIR"
        else
          python3 -c 'import zipfile,sys; zipfile.ZipFile(sys.argv[1]).extract(sys.argv[2], sys.argv[3])' "$TMP_DIR/$ARCHIVE" "chimera${EXT}" "$TMP_DIR"
        fi
      fi
      chmod +x "$TMP_DIR/chimera${EXT}" || true
      mv -f "$TMP_DIR/chimera${EXT}" "$CACHED_BIN"
      echo "[UniversalThroat] Verified SHA-256 (${ACTUAL_SHA:0:12}...) -> $CACHED_BIN" >&2
      printf '%s\n' "$CACHED_BIN"
      exit 0
    else
      echo "[UniversalThroat] Prebuilt download failed; falling back to local cargo build if available..." >&2
    fi
  fi
fi

if command -v cargo >/dev/null 2>&1; then
  echo "[UniversalThroat] Building native Rust FDTD engine (cargo build --release -p chimera-cli)..." >&2
  (cd "$ROOT" && cargo build --release --locked -p chimera-cli >&2)
  printf '%s\n' "$LOCAL_BIN"
  exit 0
fi

echo "Error: Could not fetch prebuilt chimera binary and Rust (cargo) is not installed." >&2
echo "Install Rust via https://rustup.rs or download ${RELEASE_TAG} manually from:" >&2
echo "  https://github.com/babysor/UniversalThroat/releases/tag/${RELEASE_TAG}" >&2
exit 1
