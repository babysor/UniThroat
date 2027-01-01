#!/usr/bin/env python3
"""Render the 6-character UniThroat voice pack + wolf howl cue into individual WAVs
and a single concatenated scene_mix.wav using only Python's standard library.

Usage:
    python3 examples/character_voices/render_scene.py
    python3 examples/character_voices/render_scene.py --out out/character_voices
"""

from __future__ import annotations

import argparse
import array
import json
import math
import os
import shutil
import subprocess
import sys
import time
import wave
from pathlib import Path

PACK_DIR = Path(__file__).resolve().parent
REPO_ROOT = PACK_DIR.parent.parent


def find_chimera_bin() -> Path:
    env_bin = os.environ.get("CHIMERA_BIN")
    if env_bin:
        p = Path(env_bin).expanduser()
        if p.is_file():
            return p
        raise SystemExit(f"CHIMERA_BIN not found: {p}")

    exe = "chimera.exe" if os.name == "nt" else "chimera"
    candidates = [
        REPO_ROOT / "target" / "release" / exe,
        REPO_ROOT / "target" / "prebuilt" / exe,
    ]
    for c in candidates:
        if c.is_file():
            return c

    which = shutil.which("chimera")
    if which:
        return Path(which)

    raise SystemExit(
        "chimera binary not found. Run `./tools/quickstart.sh` (downloads prebuilt binary or builds via cargo) "
        "or `cargo build --release -p chimera-cli` first."
    )


def analyze_wav(path: Path) -> tuple[float, float, float]:
    with wave.open(str(path), "rb") as w:
        assert w.getnchannels() == 1, f"{path}: expected mono"
        assert w.getsampwidth() == 2, f"{path}: expected 16-bit PCM"
        sr = w.getframerate()
        n = w.getnframes()
        raw = w.readframes(n)
    samples = array.array("h")
    samples.frombytes(raw)
    if sys.byteorder != "little":
        samples.byteswap()
    if not samples:
        raise RuntimeError(f"{path}: empty WAV")
    peak = max(abs(s) for s in samples) / 32768.0
    rms = math.sqrt(sum((s / 32768.0) ** 2 for s in samples) / len(samples))
    dur = len(samples) / sr
    if peak < 0.01:
        raise RuntimeError(f"{path}: audio appears silent (peak={peak:.5f})")
    return dur, peak, rms


def concat_wavs(wav_paths: list[Path], out_path: Path, gap_sec: float = 0.25) -> float:
    frames: list[bytes] = []
    sr = 48000
    for idx, p in enumerate(wav_paths):
        with wave.open(str(p), "rb") as w:
            if idx == 0:
                sr = w.getframerate()
            frames.append(w.readframes(w.getnframes()))
        if idx + 1 < len(wav_paths):
            frames.append(b"\x00\x00" * int(sr * gap_sec))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"".join(frames))
    return sum(len(b) for b in frames) / 2.0 / sr


def main() -> int:
    parser = argparse.ArgumentParser(description="Render 6-character physical vocal-tract demo scene.")
    parser.add_argument("--out", default=str(REPO_ROOT / "out" / "character_voices"), help="Output directory")
    args = parser.parse_args()

    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    bin_path = find_chimera_bin()
    scene = json.loads((PACK_DIR / "scene.json").read_text(encoding="utf-8"))

    env = os.environ.copy()
    env["CHIMERA_ROOT"] = str(REPO_ROOT)

    rendered: list[Path] = []
    t_total = time.perf_counter()

    print(f"Using binary: {bin_path}")
    print(f"Output dir:   {out_dir}\n")

    for i, item in enumerate(scene, 1):
        t0 = time.perf_counter()
        if "creature" in item:
            stem = out_dir / f"{i:02d}_{item['creature']}_{item['call']}"
            cmd = [
                str(bin_path),
                "render",
                "creature-call",
                item["creature"],
                item["call"],
                str(stem),
            ]
            if item.get("bio_cavity", True):
                cmd.append("--bio-cavity")
            tag = f"{item['creature']}/{item['call']}"
            size_note = "pure FDTD + bio-cavity"
        else:
            vid = item["voice"]
            profile_path = PACK_DIR / f"{vid}.voice.json"
            if not profile_path.is_file():
                raise SystemExit(f"Missing voice profile: {profile_path}")
            stem = out_dir / f"{i:02d}_{vid}"
            cmd = [
                str(bin_path),
                "render",
                "text",
                str(stem),
                item["line"],
                item.get("body", "male"),
                "--conformer",
                "--profile",
                str(profile_path),
            ]
            tag = vid
            size_note = f"{profile_path.stat().st_size} B .voice.json"

        res = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            sys.stderr.write(res.stdout + "\n" + res.stderr + "\n")
            raise SystemExit(f"Render failed for {tag} (exit {res.returncode})")

        wav_path = Path(f"{stem}.wav")
        dur, peak, rms = analyze_wav(wav_path)
        ms = (time.perf_counter() - t0) * 1000.0
        rendered.append(wav_path)
        print(
            f"[{i}/{len(scene)}] {item['character']:30s} ({size_note:22s}) "
            f"-> {dur:4.2f}s WAV in {ms:5.0f} ms (peak={peak:.2f}, rms={rms:.3f})"
        )

    mix_path = out_dir / "scene_mix.wav"
    total_dur = concat_wavs(rendered, mix_path)
    wall = time.perf_counter() - t_total
    print(f"\nDone! Mixed {len(rendered)} clips -> {mix_path} ({total_dur:.2f}s audio in {wall:.2f}s wall, {total_dur/wall:.1f}x realtime).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
