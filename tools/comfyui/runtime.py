"""Safe, SHA-256 verified binary resolution and execution for Universal Throat ComfyUI nodes.

Security & hygiene invariants:
- ZERO network, disk writes, or subprocess execution at Python import time.
- Local-first resolution: CHIMERA_BIN -> <repo>/target/release/chimera -> cached verified binary -> PATH.
- Optional first-run fetch uses ONLY hardcoded official GitHub Release URLs on
  `babysor/UniversalThroat` and verifies pinned 64-hex SHA-256 digests BEFORE extraction/chmod.
- Always invokes `subprocess.run(..., shell=False)` with bounded timeouts.
"""

from __future__ import annotations

import hashlib
import io
import os
import platform
import shutil
import subprocess
import tarfile
import tempfile
import threading
import urllib.request
import zipfile
from pathlib import Path

RELEASE_TAG = "v2.0.2"
RELEASE_BASE_URL = f"https://github.com/babysor/UniversalThroat/releases/download/{RELEASE_TAG}"

# Pinned official release archive metadata (filename, SHA-256 hex digest from v2.0.2 SHA256SUMS).
RELEASE_ASSETS: dict[str, tuple[str, str]] = {
    "linux-x86_64": (f"chimera-{RELEASE_TAG}-linux-x86_64.tar.gz", "d27e1e8a21eb3e40696d13e64cff9ff64c707824c3964a28662789b8f56e4812"),
    "macos-arm64": (f"chimera-{RELEASE_TAG}-macos-arm64.tar.gz", "265b247bb11b9ecf555cc8f671b31a14a5d64da89c57baf6bebe3357aaf892db"),
    "macos-x86_64": (f"chimera-{RELEASE_TAG}-macos-x86_64.tar.gz", "5e608d22fb97f8bfeddf3a83da5588d01f2c85f52831b4413086d4832cb2b068"),
    "windows-x86_64": (f"chimera-{RELEASE_TAG}-windows-x86_64.zip", "db7db1c65803b967b888518d90133b659b755199e98fd696f6fe4c751971057b"),
}

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
CACHE_DIR = Path(__file__).resolve().parent / ".bin"
_DOWNLOAD_LOCK = threading.Lock()


def detect_platform_key() -> str | None:
    sys_name = platform.system().lower()
    arch = platform.machine().lower()
    if sys_name == "linux" and arch in ("x86_64", "amd64"):
        return "linux-x86_64"
    if sys_name == "darwin":
        if arch in ("arm64", "aarch64"):
            return "macos-arm64"
        if arch in ("x86_64", "amd64"):
            return "macos-x86_64"
    if sys_name == "windows" and arch in ("x86_64", "amd64"):
        return "windows-x86_64"
    return None


def _bin_name() -> str:
    return "chimera.exe" if os.name == "nt" else "chimera"


def _cached_bin_path() -> Path:
    ext = ".exe" if os.name == "nt" else ""
    return CACHE_DIR / f"chimera-{RELEASE_TAG}{ext}"


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _extract_verified_binary(archive_name: str, data: bytes, dest: Path) -> None:
    target_bin = _bin_name()
    dest.parent.mkdir(parents=True, exist_ok=True)
    extracted: bytes | None = None

    if archive_name.endswith(".tar.gz"):
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
            for member in tf.getmembers():
                if not member.isfile():
                    continue
                if Path(member.name).name == target_bin and ".." not in Path(member.name).parts:
                    fobj = tf.extractfile(member)
                    if fobj is not None:
                        extracted = fobj.read()
                        break
    elif archive_name.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(data), mode="r") as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                if Path(info.filename).name == target_bin and ".." not in Path(info.filename).parts:
                    extracted = zf.read(info.filename)
                    break
    else:
        raise RuntimeError(f"Unsupported archive format: {archive_name}")

    if not extracted:
        raise RuntimeError(f"Archive {archive_name} did not contain {target_bin}")

    tmp_fd, tmp_name = tempfile.mkstemp(prefix=".chimera-", dir=str(dest.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(tmp_fd, "wb") as out:
            out.write(extracted)
        if os.name != "nt":
            os.chmod(tmp_path, 0o755)
        os.replace(tmp_path, dest)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def ensure_chimera_binary(allow_auto_download: bool = True) -> Path:
    """Resolve or provision the native `chimera` executable safely."""
    env_bin = os.environ.get("CHIMERA_BIN", "").strip()
    if env_bin:
        p = Path(env_bin)
        if p.is_file():
            return p
        raise RuntimeError(f"CHIMERA_BIN points to missing file: {p}")

    local_release = REPO_ROOT / "target" / "release" / _bin_name()
    if local_release.is_file():
        return local_release

    cached = _cached_bin_path()
    if cached.is_file():
        return cached

    on_path = shutil.which("chimera")
    if on_path:
        return Path(on_path)

    offline = os.environ.get("UT_COMFY_OFFLINE", "").strip() in ("1", "true", "TRUE", "yes")
    if not allow_auto_download or offline:
        raise RuntimeError(
            "Universal Throat `chimera` binary not found locally and auto-download is disabled.\n"
            f"Build locally with `cargo build --release -p chimera-cli` in {REPO_ROOT} "
            f"or place the {RELEASE_TAG} binary at {cached} (or set CHIMERA_BIN)."
        )

    plat = detect_platform_key()
    if plat and plat in RELEASE_ASSETS:
        archive_name, expected_sha = RELEASE_ASSETS[plat]
        if len(expected_sha) == 64 and all(c in "0123456789abcdef" for c in expected_sha.lower()):
            with _DOWNLOAD_LOCK:
                if cached.is_file():
                    return cached
                url = f"{RELEASE_BASE_URL}/{archive_name}"
                print(f"[UniversalThroat] Downloading prebuilt {RELEASE_TAG} CLI ({plat}) from {url}")
                req = urllib.request.Request(url, headers={"User-Agent": f"UniversalThroat-ComfyUI/{RELEASE_TAG}"})
                with urllib.request.urlopen(req, timeout=60) as resp:
                    payload = resp.read()
                actual_sha = _sha256_bytes(payload)
                if actual_sha.lower() != expected_sha.lower():
                    raise RuntimeError(
                        f"SHA-256 verification failed for {archive_name}: "
                        f"expected {expected_sha}, got {actual_sha}"
                    )
                _extract_verified_binary(archive_name, payload, cached)
                print(f"[UniversalThroat] Verified SHA-256 ({actual_sha[:12]}...) -> {cached}")
                return cached

    cargo = shutil.which("cargo")
    if cargo:
        print("[UniversalThroat] Building native Rust engine (`cargo build --release -p chimera-cli`)...")
        subprocess.run(
            [cargo, "build", "--release", "-p", "chimera-cli"],
            cwd=str(REPO_ROOT),
            shell=False,
            check=True,
            timeout=600,
        )
        if local_release.is_file():
            return local_release

    raise RuntimeError(
        f"No prebuilt Universal Throat binary available for platform ({platform.system()} {platform.machine()}) "
        "and `cargo` was not found on PATH. Install Rust (https://rustup.rs) or set CHIMERA_BIN."
    )


def run_chimera(args: list[str], allow_auto_download: bool = True, timeout: int = 120) -> subprocess.CompletedProcess[str]:
    """Execute `chimera` with CHIMERA_ROOT pinned to this repo and `shell=False`."""
    bin_path = ensure_chimera_binary(allow_auto_download=allow_auto_download)
    env = os.environ.copy()
    env["CHIMERA_ROOT"] = str(REPO_ROOT)
    proc = subprocess.run(
        [str(bin_path), *args],
        cwd=str(REPO_ROOT),
        env=env,
        shell=False,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"chimera exited with code {proc.returncode}: {detail}")
    return proc
