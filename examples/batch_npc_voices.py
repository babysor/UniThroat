#!/usr/bin/env python3
"""UniThroat — Offline Batch Game NPC Dialogue & Creature Sound Pack Generator.

Demonstrates local-only capabilities the browser demo cannot replace:
  1. Multi-threaded pure-Rust batch rendering (`chimera render texts --conformer --jobs`)
     across distinct vocal-tract bodies (male, female, child) in one pass.
  2. Pure-FDTD cross-species creature audio synthesis (`chimera render creature`).

Zero API keys, zero GPU, zero audio samples, zero external Python packages required.

Usage:
  python3 examples/batch_npc_voices.py [--out out/npc_pack] [--jobs 4]
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
BIN = REPO / "target/release/chimera"

NPC_DIALOGUE = [
    {
        "stem": "01_captain_intro",
        "text": "Hold steady. Every signal on the ridge just went quiet.",
        "body": {"female": 0.0, "child": 0.0},
    },
    {
        "stem": "02_scout_reply",
        "text": "I see movement past the north gate. Ready on your mark.",
        "body": {"female": 1.0, "child": 0.0},
    },
    {
        "stem": "03_apprentice_warn",
        "text": "Wait! Did you hear that echo in the canyon?",
        "body": {"female": 0.0, "child": 1.0},
    },
    {
        "stem": "04_captain_order",
        "text": "Light the beacons. Nobody crosses before dawn.",
        "body": {"female": 0.0, "child": 0.0},
    },
]

CREATURES = ["wolf", "songbird", "cat"]


def ensure_binary() -> None:
    if BIN.is_file():
        return
    print("[setup] Building native Rust engine (chimera-cli --release)...")
    subprocess.run(["cargo", "build", "--release", "-p", "chimera-cli"], cwd=REPO, check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch-render offline NPC dialogue & creature WAVs.")
    parser.add_argument("--out", default="out/npc_pack", help="Output directory (default: out/npc_pack)")
    parser.add_argument("--jobs", type=int, default=4, help="Parallel render threads (default: 4)")
    args = parser.parse_args()

    ensure_binary()

    out_dir = (REPO / args.out) if not Path(args.out).is_absolute() else Path(args.out)
    dialogue_dir = out_dir / "dialogue"
    creatures_dir = out_dir / "creatures"
    dialogue_dir.mkdir(parents=True, exist_ok=True)
    creatures_dir.mkdir(parents=True, exist_ok=True)

    jobs_file = out_dir / "npc_jobs.json"
    jobs_file.write_text(json.dumps(NPC_DIALOGUE, indent=2) + "\n", encoding="utf-8")

    t0 = time.perf_counter()
    print(f"[1/2] Parallel batch-rendering {len(NPC_DIALOGUE)} NPC lines ({args.jobs} threads)...")
    subprocess.run(
        [
            str(BIN),
            "render",
            "texts",
            str(jobs_file),
            str(dialogue_dir),
            "--conformer",
            "--jobs",
            str(args.jobs),
        ],
        cwd=REPO,
        check=True,
    )
    t1 = time.perf_counter()

    print(f"[2/2] Synthesizing {len(CREATURES)} pure-FDTD creature vocalizations ({', '.join(CREATURES)})...")
    for species in CREATURES:
        subprocess.run(
            [str(BIN), "render", "creature", species, str(creatures_dir)],
            cwd=REPO,
            check=True,
        )
    t2 = time.perf_counter()

    wavs = sorted(out_dir.rglob("*.wav"))
    total_kb = sum(w.stat().st_size for w in wavs) / 1024.0
    print(f"\nDone! Generated {len(wavs)} WAV files ({total_kb:.1f} KB) in {t2 - t0:.2f}s (dialogue: {t1 - t0:.2f}s, creatures: {t2 - t1:.2f}s):")
    for w in wavs:
        print(f"  - {w.relative_to(out_dir)} ({w.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
