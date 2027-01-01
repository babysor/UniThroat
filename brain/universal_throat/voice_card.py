"""VoiceAssetCard binary `.bin` reader/writer and manifest loader.

Binary little-endian layouts (`VoiceAssetCard_v1_MP`):
  - C2 card (`11,072` bytes):
      offset     0: profile_u  float32[78]       (312 B)
      offset   312: speaker    float32[128]      (512 B)
      offset   824: tokens     float16[16, 320]  (10,240 B)
      offset 11064: f0_stats   float32[2]        (8 B)
  - C1 card (`6,976` bytes):
      offset     0: profile_u  float32[78]       (312 B)
      offset   312: speaker    float32[128]      (512 B)
      offset   824: tokens     float16[16, 192]  (6,144 B)
      offset  6968: f0_stats   float32[2]        (8 B)
"""
from __future__ import annotations

from dataclasses import dataclass
import json
import math
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np

from .physics_contract import neutral_profile_u

C2_CARD_BYTES = 11072
C1_CARD_BYTES = 6976

_OFFSET_PROFILE = 0
_OFFSET_SPEAKER = 312
_OFFSET_TOKENS = 824
_OFFSET_C2_F0 = 11064
_OFFSET_C1_F0 = 6968


@dataclass
class VoiceAssetCard:
    """In-memory representation of a VoiceAssetCard for C1 prosody and C2 motor control."""

    card_id: str
    label: str
    is_female: bool
    f0_med_hz: float
    profile_u: np.ndarray  # float32[78]
    speaker: np.ndarray  # float32[128] (C2 speaker embedding)
    tokens: np.ndarray  # float32[16, 320] (C2 cross-attention tokens)
    f0_stats: np.ndarray  # float32[2] ([log_f0_mean, log_f0_std])
    c1_speaker: np.ndarray  # float32[128] (C1 speaker embedding)
    c1_tokens: np.ndarray  # float32[16, 192] (C1 cross-attention tokens)
    ref_habits: np.ndarray  # float32[4]


def _validate_arrays(
    profile_u: np.ndarray,
    speaker: np.ndarray,
    tokens: np.ndarray,
    f0_stats: np.ndarray,
    expected_tokens_shape: tuple[int, int],
) -> None:
    if profile_u.shape != (78,) or not np.isfinite(profile_u).all():
        raise ValueError("profile_u must be finite float32[78]")
    if np.any((profile_u < 0.0) | (profile_u > 1.0)):
        raise ValueError("profile_u values must lie in [0, 1]")
    if speaker.shape != (128,) or not np.isfinite(speaker).all():
        raise ValueError("speaker must be finite float32[128]")
    if tokens.shape != expected_tokens_shape or not np.isfinite(tokens).all():
        raise ValueError(f"tokens must be finite float32{expected_tokens_shape}")
    if f0_stats.shape != (2,) or not np.isfinite(f0_stats).all() or f0_stats[1] < 0.0:
        raise ValueError("f0_stats must be finite float32[2] with nonnegative std")


def read_c2_card(data: bytes) -> Dict[str, np.ndarray]:
    """Decode a 11,072-byte C2 VoiceAssetCard buffer."""
    if len(data) != C2_CARD_BYTES:
        raise ValueError(f"Expected {C2_CARD_BYTES} bytes for C2 card, got {len(data)}")
    profile_u = np.frombuffer(data, dtype="<f4", count=78, offset=_OFFSET_PROFILE).copy()
    speaker = np.frombuffer(data, dtype="<f4", count=128, offset=_OFFSET_SPEAKER).copy()
    tokens = (
        np.frombuffer(data, dtype="<f2", count=16 * 320, offset=_OFFSET_TOKENS)
        .reshape(16, 320)
        .astype(np.float32)
    )
    f0_stats = np.frombuffer(data, dtype="<f4", count=2, offset=_OFFSET_C2_F0).copy()
    _validate_arrays(profile_u, speaker, tokens, f0_stats, (16, 320))
    return dict(profile_u=profile_u, speaker=speaker, tokens=tokens, f0_stats=f0_stats)


def read_c1_card(data: bytes) -> Dict[str, np.ndarray]:
    """Decode a 6,976-byte C1 VoiceAssetCard buffer."""
    if len(data) != C1_CARD_BYTES:
        raise ValueError(f"Expected {C1_CARD_BYTES} bytes for C1 card, got {len(data)}")
    profile_u = np.frombuffer(data, dtype="<f4", count=78, offset=_OFFSET_PROFILE).copy()
    speaker = np.frombuffer(data, dtype="<f4", count=128, offset=_OFFSET_SPEAKER).copy()
    tokens = (
        np.frombuffer(data, dtype="<f2", count=16 * 192, offset=_OFFSET_TOKENS)
        .reshape(16, 192)
        .astype(np.float32)
    )
    f0_stats = np.frombuffer(data, dtype="<f4", count=2, offset=_OFFSET_C1_F0).copy()
    _validate_arrays(profile_u, speaker, tokens, f0_stats, (16, 192))
    return dict(profile_u=profile_u, speaker=speaker, tokens=tokens, f0_stats=f0_stats)


def write_c2_card(
    profile_u: np.ndarray,
    speaker: np.ndarray,
    tokens: np.ndarray,
    f0_stats: np.ndarray,
) -> bytes:
    """Serialize a C2 VoiceAssetCard into 11,072 little-endian bytes."""
    p = np.asarray(profile_u, dtype="<f4").reshape(78)
    s = np.asarray(speaker, dtype="<f4").reshape(128)
    t = np.asarray(tokens, dtype=np.float32).reshape(16, 320)
    f = np.asarray(f0_stats, dtype="<f4").reshape(2)
    _validate_arrays(p, s, t, f, (16, 320))
    buf = p.tobytes() + s.tobytes() + t.astype("<f2").tobytes() + f.tobytes()
    assert len(buf) == C2_CARD_BYTES
    return buf


def write_c1_card(
    profile_u: np.ndarray,
    c1_speaker: np.ndarray,
    c1_tokens: np.ndarray,
    f0_stats: np.ndarray,
) -> bytes:
    """Serialize a C1 VoiceAssetCard into 6,976 little-endian bytes."""
    p = np.asarray(profile_u, dtype="<f4").reshape(78)
    s = np.asarray(c1_speaker, dtype="<f4").reshape(128)
    t = np.asarray(c1_tokens, dtype=np.float32).reshape(16, 192)
    f = np.asarray(f0_stats, dtype="<f4").reshape(2)
    _validate_arrays(p, s, t, f, (16, 192))
    buf = p.tobytes() + s.tobytes() + t.astype("<f2").tobytes() + f.tobytes()
    assert len(buf) == C1_CARD_BYTES
    return buf


def load_manifest(manifest_path: Path) -> List[dict]:
    """Load voice card entries from a sanitized manifest JSON file."""
    raw = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    if isinstance(raw, list):
        return raw
    if isinstance(raw, dict) and isinstance(raw.get("cards"), list):
        return raw["cards"]
    raise ValueError(f"Unsupported manifest structure in {manifest_path}")


def load_voice_card(cards_dir: Path, card_id: str) -> VoiceAssetCard:
    """Load a named VoiceAssetCard (`en_01`..`en_08`) from `cards_dir/manifest.json`."""
    cards_dir = Path(cards_dir)
    entries = load_manifest(cards_dir / "manifest.json")
    entry = next((c for c in entries if c.get("card_id") == card_id), None)
    if entry is None:
        available = ", ".join(c.get("card_id", "?") for c in entries)
        raise KeyError(f"Unknown voice card {card_id!r}. Available: {available}")

    c2_file = entry.get("bin_url") or entry.get("file")
    c1_file = entry.get("c1_bin_url") or entry.get("c1_file")
    if not c2_file or not c1_file:
        raise ValueError(f"Manifest entry for {card_id!r} must specify bin_url and c1_bin_url")

    c2 = read_c2_card((cards_dir / c2_file).read_bytes())
    c1 = read_c1_card((cards_dir / c1_file).read_bytes())
    habits = np.asarray(entry.get("ref_habits", [0.65, 0.30, 0.25, 0.04]), dtype=np.float32)
    if habits.shape != (4,) or not np.isfinite(habits).all():
        raise ValueError(f"Invalid ref_habits in manifest entry {card_id!r}")

    return VoiceAssetCard(
        card_id=str(entry["card_id"]),
        label=str(entry.get("label", entry["card_id"])),
        is_female=bool(entry.get("is_female", False)),
        f0_med_hz=float(entry.get("f0_med_hz", math.exp(float(c2["f0_stats"][0])))),
        profile_u=c2["profile_u"],
        speaker=c2["speaker"],
        tokens=c2["tokens"],
        f0_stats=c2["f0_stats"],
        c1_speaker=c1["speaker"],
        c1_tokens=c1["tokens"],
        ref_habits=habits,
    )


def neutral_card(f0_hz: float = 150.0) -> VoiceAssetCard:
    """Create a neutral synthetic VoiceAssetCard (useful for unit tests and inspection)."""
    return VoiceAssetCard(
        card_id="neutral",
        label="Neutral",
        is_female=f0_hz >= 165.0,
        f0_med_hz=float(f0_hz),
        profile_u=neutral_profile_u(),
        speaker=np.zeros(128, dtype=np.float32),
        tokens=np.zeros((16, 320), dtype=np.float32),
        f0_stats=np.asarray([math.log(f0_hz), 0.23], dtype=np.float32),
        c1_speaker=np.zeros(128, dtype=np.float32),
        c1_tokens=np.zeros((16, 192), dtype=np.float32),
        ref_habits=np.asarray([0.65, 0.30, 0.23, 0.04], dtype=np.float32),
    )


def save_voice_card_pair(
    card: VoiceAssetCard,
    out_dir: Path,
    stem: Optional[str] = None,
) -> tuple[Path, Path]:
    """Write `<stem>.bin` (C2) and `<stem>_c1.bin` (C1) to `out_dir`."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    name = stem or card.card_id
    c2_path = out_dir / f"{name}.bin"
    c1_path = out_dir / f"{name}_c1.bin"
    c2_path.write_bytes(write_c2_card(card.profile_u, card.speaker, card.tokens, card.f0_stats))
    c1_path.write_bytes(write_c1_card(card.profile_u, card.c1_speaker, card.c1_tokens, card.f0_stats))
    return c2_path, c1_path
