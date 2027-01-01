"""End-to-end ONNX Runtime + Rust FDTD engine CLI for Universal Throat EN v1.

Modes:
  - `tts`:   Text -> C1 Prosody Brain -> C2 Motor Renderer -> Rust FDTD Engine
  - `clone`: 3s Reference Audio -> MelVoiceEnroller -> C1 + C2 -> Rust FDTD Engine
  - `mimic`: Input Audio -> B2 STFT Analyzer -> Rust FDTD Engine

Examples:
  python -m universal_throat.infer --mode tts --text "Hello world." --voice en_01 --out out.wav
  python -m universal_throat.infer --mode clone --text "Hello world." --ref ref.wav --out out.wav
  python -m universal_throat.infer --mode mimic --in input.wav --out out.wav
"""
from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Dict, Optional, Tuple

import numpy as np
import onnxruntime as ort

from .features import (
    REF_SR,
    extract_b2_features,
    extract_f0_stats,
    extract_pitch_200hz,
    extract_ref_habits,
    extract_ref_mel,
    load_audio,
)
from .text_frontend import (
    encode_c1_tokens,
    encode_c2_frames,
    insert_boundary_pauses,
    text_to_phones,
)
from .voice_card import VoiceAssetCard, load_voice_card, save_voice_card_pair


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _default_weights_dir() -> Path:
    env = os.environ.get("UT_WEIGHTS_DIR")
    if env:
        return Path(env)
    return _repo_root() / "weights"


def _resolve_engine_bin(explicit: Optional[Path]) -> Path:
    if explicit is not None:
        p = Path(explicit)
        if not p.is_file():
            raise FileNotFoundError(f"Engine binary not found: {p}")
        return p
    env = os.environ.get("UT_CLEAN_BIN")
    if env and Path(env).is_file():
        return Path(env)
    for cand in (
        _repo_root() / "engine" / "target" / "release" / "ut-clean",
        _repo_root() / "engine" / "target" / "debug" / "ut-clean",
    ):
        if cand.is_file():
            return cand
    found = shutil.which("ut-clean")
    if found:
        return Path(found)
    raise FileNotFoundError(
        "Compiled `ut-clean` engine binary not found. Build it via:\n"
        "  cd engine && cargo build --release --bin ut-clean\n"
        "or pass --engine-bin /path/to/ut-clean."
    )


def _ort_session(path: Path, threads: int = 4) -> ort.InferenceSession:
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = max(1, int(threads))
    return ort.InferenceSession(str(path), sess_options=opts, providers=["CPUExecutionProvider"])


def _run_session(session: ort.InferenceSession, feeds: Dict[str, np.ndarray]) -> Dict[str, np.ndarray]:
    valid_feeds = {inp.name: feeds[inp.name] for inp in session.get_inputs()}
    out_names = [o.name for o in session.get_outputs()]
    vals = session.run(out_names, valid_feeds)
    return dict(zip(out_names, vals))


def enroll_voice(
    ref_audio_path: Path,
    weights_dir: Path,
    models_meta: dict,
    *,
    threads: int = 4,
) -> VoiceAssetCard:
    """Zero-shot voice enrollment from a ~3-10s reference speech recording."""
    audio_32k = load_audio(ref_audio_path, target_sr=REF_SR)
    ref_mel, ref_mask, power = extract_ref_mel(audio_32k)
    f0_200hz, voiced_200hz = extract_pitch_200hz(audio_32k, REF_SR)
    f0_stats = extract_f0_stats(f0_200hz, voiced_200hz)
    ref_habits = extract_ref_habits(audio_32k, power, f0_200hz, voiced_200hz)

    mel_file = models_meta["mel_enroll"]["file"]
    sess = _ort_session(weights_dir / mel_file, threads=threads)
    out = _run_session(sess, {"ref_mel": ref_mel, "ref_mask": ref_mask})

    f0_med_hz = float(math.exp(float(f0_stats[0])))
    return VoiceAssetCard(
        card_id=ref_audio_path.stem,
        label=f"Enrolled ({ref_audio_path.stem})",
        is_female=f0_med_hz >= 165.0,
        f0_med_hz=f0_med_hz,
        profile_u=np.clip(out["profile_u"][0].astype(np.float32), 0.0, 1.0),
        speaker=out["c2_speaker"][0].astype(np.float32),
        tokens=out["c2_tokens"][0].astype(np.float32),
        f0_stats=f0_stats.astype(np.float32),
        c1_speaker=out["c1_speaker"][0].astype(np.float32),
        c1_tokens=out["c1_tokens"][0].astype(np.float32),
        ref_habits=ref_habits.astype(np.float32),
    )


def synthesize_planes_tts(
    text: str,
    card: VoiceAssetCard,
    weights_dir: Path,
    models_meta: dict,
    *,
    nfe: int = 4,
    cfg_scale: Optional[float] = None,
    seed: int = 42,
    threads: int = 4,
) -> Tuple[Dict[str, np.ndarray], dict]:
    """Run C1 Prosody Brain + C2 Motor Renderer to produce physical solver planes."""
    c1_cfg = models_meta["c1"]
    c2_cfg = models_meta["c2"]
    cfg = float(c1_cfg.get("default_cfg_scale", 2.0) if cfg_scale is None else cfg_scale)

    phones = text_to_phones(text)
    paused = insert_boundary_pauses(phones)
    ipa_tokens = encode_c1_tokens(paused, c1_cfg["vocab"])

    c1_sess = _ort_session(weights_dir / c1_cfg["file"], threads=threads)
    c1_base = {
        "ipa_tokens": ipa_tokens,
        "speaker": card.c1_speaker[None, :].astype(np.float32),
        "tokens": card.c1_tokens[None, :, :].astype(np.float32),
        "f0_stats": card.f0_stats[None, :].astype(np.float32),
        "habits": card.ref_habits[None, :].astype(np.float32),
        "cfg_scale": np.asarray([cfg], dtype=np.float32),
    }

    # Discovery pass to read exact predicted phone durations before sampling noise.
    probe = _run_session(
        c1_sess,
        {
            **c1_base,
            "z": np.zeros((1, 1, 3), dtype=np.float32),
            "step": np.asarray([4], dtype=np.int64),
        },
    )
    phone_durs = probe["phone_durs"][0].astype(np.int64)
    total_frames = int(phone_durs.sum())
    if total_frames <= 0:
        raise RuntimeError("C1 predicted zero speech frames for input text")

    rng = np.random.default_rng(int(seed))
    track = rng.standard_normal((1, total_frames, 3)).astype(np.float32)
    steps = [4] if nfe == 1 else [0, 1, 2, 3]
    for step in steps:
        res = _run_session(
            c1_sess,
            {
                **c1_base,
                "z": track,
                "step": np.asarray([step], dtype=np.int64),
            },
        )
        track = res["track"].astype(np.float32)

    ipa_frames = encode_c2_frames(paused, phone_durs.tolist(), c2_cfg["vocab"])
    c2_sess = _ort_session(weights_dir / c2_cfg["file"], threads=threads)
    planes = _run_session(
        c2_sess,
        {
            "ipa": ipa_frames,
            "track": track,
            "profile_u": card.profile_u[None, :].astype(np.float32),
            "speaker": card.speaker[None, :].astype(np.float32),
            "tokens": card.tokens[None, :, :].astype(np.float32),
            "f0_stats": card.f0_stats[None, :].astype(np.float32),
            "habits": card.ref_habits[None, :].astype(np.float32),
        },
    )
    return planes, c2_cfg


def analyze_planes_mimic(
    in_audio_path: Path,
    weights_dir: Path,
    models_meta: dict,
    *,
    profile_delta: Optional[np.ndarray] = None,
    threads: int = 4,
) -> Tuple[Dict[str, np.ndarray], dict, int]:
    """Run B2 STFT-to-physical vocal-tract analyzer on an input speech recording."""
    b2_cfg = models_meta["b2"]
    tick_hz = int(b2_cfg.get("tick_hz", 64000))
    n_fft = int(b2_cfg.get("n_fft", 512))
    audio = load_audio(in_audio_path, target_sr=tick_hz // 2)
    feats = extract_b2_features(audio, tick_hz // 2, n_fft=n_fft, tick_hz=tick_hz)
    delta = (
        np.zeros((1, 78), dtype=np.float32)
        if profile_delta is None
        else np.asarray(profile_delta, dtype=np.float32).reshape(1, 78)
    )
    b2_sess = _ort_session(weights_dir / b2_cfg["file"], threads=threads)
    planes = _run_session(
        b2_sess,
        {
            "stft": feats["stft"],
            "power1024": feats["power1024"],
            "pitch_hz": feats["pitch_hz"],
            "profile_delta": delta,
        },
    )
    return planes, b2_cfg, int(feats["samples"])


def render_with_engine(
    planes: Dict[str, np.ndarray],
    physics_cfg: dict,
    out_wav: Path,
    engine_bin: Path,
    *,
    samples: Optional[int] = None,
    seed: int = 8421,
) -> None:
    """Invoke the compiled Rust FDTD `ut-clean` engine binary to synthesize WAV PCM."""
    body = np.ascontiguousarray(planes["body"][0], dtype="<f4")
    glot = np.ascontiguousarray(planes["glot"][0], dtype="<f4")
    prop = np.ascontiguousarray(planes["prop"][0], dtype="<f8")
    ctrl = np.ascontiguousarray(planes["ctrl"][0], dtype="<f4")
    spec = np.ascontiguousarray(planes["spec"][0], dtype="<f4")

    tick_hz = int(physics_cfg.get("tick_hz", 64000))
    hop_samples = tick_hz // 400
    n_samples = int(ctrl.shape[0] * hop_samples) if samples is None else int(samples)

    meta = {
        "tick_hz": tick_hz,
        "motion_pole_hz": float(physics_cfg.get("motion_pole_hz", 0.0)),
        "zero_mid_notches": bool(physics_cfg.get("zero_mid_notches", True)),
        "consistent_area_kinetic_loss": bool(physics_cfg.get("consistent_area_kinetic_loss", True)),
        "fold_fix": bool(physics_cfg.get("fold_fix", False)),
        "aero_fix": bool(physics_cfg.get("aero_fix", False)),
        "oral_jet_fix": bool(physics_cfg.get("oral_jet_fix", False)),
        "open_asp_low_order4": bool(physics_cfg.get("open_asp_low_order4", False)),
        "ctrl_frames": int(ctrl.shape[0]),
        "spec_frames": int(spec.shape[0]),
        "samples": n_samples,
        "has_white": False,
    }

    out_wav = Path(out_wav)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ut_clean_") as tmp:
        tmp_dir = Path(tmp)
        meta_path = tmp_dir / "stream.json"
        data_path = tmp_dir / "stream.bin"
        meta_path.write_text(json.dumps(meta), encoding="utf-8")
        with data_path.open("wb") as fh:
            fh.write(body.tobytes())
            fh.write(glot.tobytes())
            fh.write(prop.tobytes())
            fh.write(ctrl.tobytes())
            fh.write(spec.tobytes())

        cmd = [
            str(engine_bin),
            "--stream",
            str(meta_path),
            "--data",
            str(data_path),
            "--out-wav",
            str(out_wav),
            "--seed",
            str(int(seed)),
        ]
        subprocess.run(cmd, check=True)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Universal Throat EN v1 — Pure-Physical Speech CLI")
    p.add_argument("--mode", choices=("tts", "clone", "mimic"), required=True)
    p.add_argument("--text", type=str, help="Input English text (or 'ipa: ...') for tts/clone")
    p.add_argument("--voice", type=str, default="en_01", help="Preset voice card ID (en_01..en_08) for tts")
    p.add_argument("--ref", type=Path, help="Reference audio WAV/FLAC for zero-shot voice cloning")
    p.add_argument("--in", dest="in_audio", type=Path, help="Input audio WAV/FLAC for mimic mode")
    p.add_argument("--out", type=Path, required=True, help="Output WAV path (32 kHz float32)")
    p.add_argument("--weights-dir", type=Path, default=_default_weights_dir())
    p.add_argument("--engine-bin", type=Path, default=None)
    p.add_argument("--nfe", type=int, choices=(1, 4), default=4, help="CFM solver steps (1 or 4)")
    p.add_argument("--cfg", type=float, default=None, help="APG guidance scale (default from models.json)")
    p.add_argument("--seed", type=int, default=42, help="Random seed for prosody sampling")
    p.add_argument("--threads", type=int, default=4, help="ONNX Runtime intra-op CPU threads")
    p.add_argument("--save-card", type=Path, default=None, help="Optional dir to export enrolled voice card (.bin)")
    return p


def main(argv: Optional[list[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    weights_dir = Path(args.weights_dir)
    models_meta = json.loads((weights_dir / "models.json").read_text(encoding="utf-8"))
    engine_bin = _resolve_engine_bin(args.engine_bin)

    if args.mode == "tts":
        if not args.text:
            raise SystemExit("--mode tts requires --text")
        card = load_voice_card(weights_dir / "cards", args.voice)
        planes, phys_cfg = synthesize_planes_tts(
            args.text, card, weights_dir, models_meta, nfe=args.nfe, cfg_scale=args.cfg,
            seed=args.seed, threads=args.threads,
        )
        render_with_engine(planes, phys_cfg, args.out, engine_bin)
        print(f"Synthesized TTS ({card.label}) -> {args.out}")
    elif args.mode == "clone":
        if not args.text or not args.ref:
            raise SystemExit("--mode clone requires --text and --ref")
        card = enroll_voice(args.ref, weights_dir, models_meta, threads=args.threads)
        if args.save_card is not None:
            c2_p, c1_p = save_voice_card_pair(card, args.save_card)
            print(f"Saved enrolled voice cards: {c2_p}, {c1_p}")
        planes, phys_cfg = synthesize_planes_tts(
            args.text, card, weights_dir, models_meta, nfe=args.nfe, cfg_scale=args.cfg,
            seed=args.seed, threads=args.threads,
        )
        render_with_engine(planes, phys_cfg, args.out, engine_bin)
        print(f"Synthesized cloned voice ({args.ref.name}, F0~{card.f0_med_hz:.1f} Hz) -> {args.out}")
    else:
        if not args.in_audio:
            raise SystemExit("--mode mimic requires --in")
        planes, phys_cfg, samples = analyze_planes_mimic(
            args.in_audio, weights_dir, models_meta, threads=args.threads,
        )
        render_with_engine(planes, phys_cfg, args.out, engine_bin, samples=samples)
        print(f"Synthesized physical mimic ({args.in_audio.name}) -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
