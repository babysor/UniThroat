"""In-process Pure-Physical Route A (EN v1) inference backend for UniThroat HTTP API.

Wraps `brain/universal_throat` + `engine/target/release/ut-clean` + `weights/*.onnx` with
persistent cached ONNX Runtime sessions so `/v1/audio/speech`, `/v1/voices/clone`, and
`/v1/audio/mimic` run 100% locally on CPU with zero neural vocoder and zero external clone server.
"""
from __future__ import annotations

import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
BRAIN_DIR = REPO / "brain"
if str(BRAIN_DIR) not in sys.path:
    sys.path.insert(0, str(BRAIN_DIR))

PRESET_LABELS: dict[str, str] = {
    "en_01": "Maya",
    "en_02": "Arthur",
    "en_03": "Clara",
    "en_04": "Owen",
    "en_05": "Iris",
    "en_06": "Leo",
    "en_07": "Elena",
    "en_08": "Reid",
}

PRESET_NAME_TO_ID: dict[str, str] = {name.lower(): cid for cid, name in PRESET_LABELS.items()}

OPENAI_TO_ROUTE_A: dict[str, str] = {
    "alloy": "en_01",
    "nova": "en_01",
    "coral": "en_01",
    "default": "en_01",
    "female": "en_01",
    "fa": "en_01",
    "echo": "en_02",
    "onyx": "en_02",
    "male": "en_02",
    "ml": "en_02",
    "shimmer": "en_03",
    "fc": "en_03",
    "fable": "en_04",
    "mf": "en_04",
    "sage": "en_05",
    "fi": "en_05",
    "ash": "en_06",
    "mh": "en_06",
}


def _find_ut_clean_bin() -> Path | None:
    env = os.environ.get("UT_CLEAN_BIN")
    if env and Path(env).is_file():
        return Path(env)
    for cand in (
        REPO / "engine" / "target" / "release" / "ut-clean",
        REPO / "engine" / "target" / "debug" / "ut-clean",
    ):
        if cand.is_file():
            return cand
    found = shutil.which("ut-clean")
    return Path(found) if found else None


def _ensure_wav_32k(raw_bytes: bytes, filename: str, tmp_dir: Path) -> Path:
    """Write uploaded bytes and transcode non-WAV audio via ffmpeg if needed."""
    suffix = Path(filename or "audio.wav").suffix.lower() or ".wav"
    raw_path = tmp_dir / f"input{suffix}"
    raw_path.write_bytes(raw_bytes)
    if suffix == ".wav" and raw_bytes[:4] == b"RIFF":
        return raw_path
    wav_path = tmp_dir / "input_32k.wav"
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(raw_path),
            "-ac",
            "1",
            "-ar",
            "32000",
            "-c:a",
            "pcm_s16le",
            str(wav_path),
        ],
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode != 0 or not wav_path.exists():
        if raw_bytes[:4] == b"RIFF":
            return raw_path
        raise RuntimeError(f"Audio decode failed (ffmpeg): {(proc.stderr or proc.stdout).strip()[:300]}")
    return wav_path


class RouteABackend:
    """Thread-safe in-process Route A EN v1 ONNX + Rust FDTD engine."""

    def __init__(
        self,
        voice_store: Path,
        weights_dir: Path | None = None,
        engine_bin: Path | None = None,
        threads: int = 4,
    ) -> None:
        self.voice_store = Path(voice_store)
        self.voice_store.mkdir(parents=True, exist_ok=True)
        self.weights_dir = Path(weights_dir or os.environ.get("UT_WEIGHTS_DIR") or (REPO / "weights"))
        self.engine_bin = Path(engine_bin) if engine_bin else _find_ut_clean_bin()
        self.threads = max(1, int(threads))
        self._lock = threading.Lock()
        self._sessions: dict[str, Any] = {}
        self._models_meta: dict[str, Any] | None = None
        self._preset_cards: dict[str, Any] = {}
        self._custom_cards: dict[str, Any] = {}
        self._ut: Any = None
        self._error: str | None = None
        self._init()

    def _init(self) -> None:
        models_json = self.weights_dir / "models.json"
        if not models_json.is_file():
            self._error = f"Missing weights/models.json at {models_json}"
            return
        if self.engine_bin is None or not self.engine_bin.is_file():
            self._error = "Compiled `ut-clean` binary not found (run `cd engine && cargo build --release --bin ut-clean`)."
            return
        try:
            import numpy as np  # noqa: F401
            import onnxruntime as ort  # noqa: F401
            import scipy  # noqa: F401
            from universal_throat import infer as ut_infer
            from universal_throat import voice_card as ut_vc
            from universal_throat import features as ut_feat
            from universal_throat import text_frontend as ut_text
        except Exception as e:
            self._error = f"Route A Python deps unavailable ({e}); install `pip install -e brain`."
            return

        self._ut = (ut_infer, ut_vc, ut_feat, ut_text)
        self._models_meta = json.loads(models_json.read_text(encoding="utf-8"))
        cards_dir = self.weights_dir / "cards"
        manifest_path = cards_dir / "manifest.json"
        if manifest_path.is_file():
            for entry in ut_vc.load_manifest(manifest_path):
                cid = str(entry["card_id"])
                card = ut_vc.load_voice_card(cards_dir, cid)
                card.label = PRESET_LABELS.get(cid, card.label)
                self._preset_cards[cid] = card
        self._reload_custom_cards()

    def _reload_custom_cards(self) -> None:
        if not self._ut:
            return
        _, ut_vc, _, _ = self._ut
        for meta_path in sorted(self.voice_store.glob("*.card.json")):
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                cid = str(meta["card_id"])
                c2_path = self.voice_store / f"{cid}.bin"
                c1_path = self.voice_store / f"{cid}_c1.bin"
                if not c2_path.is_file() or not c1_path.is_file():
                    continue
                import numpy as np

                c2 = ut_vc.read_c2_card(c2_path.read_bytes())
                c1 = ut_vc.read_c1_card(c1_path.read_bytes())
                habits = np.asarray(meta.get("ref_habits", [0.0, 0.0, 0.0, 0.0]), dtype=np.float32)
                card = ut_vc.VoiceAssetCard(
                    card_id=cid,
                    label=str(meta.get("label", cid)),
                    is_female=bool(meta.get("is_female", False)),
                    f0_med_hz=float(meta.get("f0_med_hz", 150.0)),
                    profile_u=c2["profile_u"],
                    speaker=c2["speaker"],
                    tokens=c2["tokens"],
                    f0_stats=c2["f0_stats"],
                    c1_speaker=c1["speaker"],
                    c1_tokens=c1["tokens"],
                    ref_habits=habits,
                )
                self._custom_cards[cid] = card
            except Exception:
                continue

    @property
    def available(self) -> bool:
        return self._ut is not None and self._models_meta is not None and self.engine_bin is not None

    def status(self) -> dict[str, Any]:
        return {
            "ready": self.available,
            "engine": "unithroat-route-a-fdtd",
            "sample_rate": 32000,
            "tick_hz": 64000,
            "weights_dir": str(self.weights_dir),
            "engine_bin": str(self.engine_bin) if self.engine_bin else None,
            "models": sorted(self._models_meta.keys()) if self._models_meta else [],
            "preset_cards": len(self._preset_cards),
            "custom_cards": len(self._custom_cards),
            "error": self._error,
        }

    def _session(self, filename: str):
        with self._lock:
            sess = self._sessions.get(filename)
            if sess is None:
                import onnxruntime as ort

                opts = ort.SessionOptions()
                opts.intra_op_num_threads = self.threads
                sess = ort.InferenceSession(
                    str(self.weights_dir / filename),
                    sess_options=opts,
                    providers=["CPUExecutionProvider"],
                )
                self._sessions[filename] = sess
            return sess

    @staticmethod
    def _run(sess, feeds: dict[str, Any]) -> dict[str, Any]:
        valid = {inp.name: feeds[inp.name] for inp in sess.get_inputs()}
        out_names = [o.name for o in sess.get_outputs()]
        return dict(zip(out_names, sess.run(out_names, valid)))

    def resolve_card(self, voice_id: str) -> tuple[str, Any] | None:
        if not self.available:
            return None
        raw = (voice_id or "en_01").strip()
        low = raw.lower()
        mapped = PRESET_NAME_TO_ID.get(low) or OPENAI_TO_ROUTE_A.get(low) or low
        if mapped in self._preset_cards:
            return mapped, self._preset_cards[mapped]
        if raw in self._custom_cards:
            return raw, self._custom_cards[raw]
        if low in self._custom_cards:
            return low, self._custom_cards[low]
        return None

    def list_voices(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for cid, card in sorted(self._preset_cards.items()):
            out.append(
                {
                    "voice_id": cid,
                    "name": card.label,
                    "kind": "route_a_preset",
                    "engine": "unithroat-route-a-fdtd",
                    "body": "female" if card.is_female else "male",
                    "label": f"{card.label} ({cid} · Pure-Physical EN v1)",
                    "f0_hz": round(float(card.f0_med_hz), 1),
                    "card_bytes": 18048,
                }
            )
        for cid, card in sorted(self._custom_cards.items()):
            out.append(
                {
                    "voice_id": cid,
                    "name": card.label,
                    "kind": "route_a_clone",
                    "engine": "unithroat-route-a-fdtd",
                    "body": "female" if card.is_female else "male",
                    "label": card.label,
                    "f0_hz": round(float(card.f0_med_hz), 1),
                    "card_bytes": 18048,
                }
            )
        return out

    def get_voice_info(self, voice_id: str) -> dict[str, Any] | None:
        resolved = self.resolve_card(voice_id)
        if not resolved:
            return None
        cid, card = resolved
        return {
            "id": cid,
            "label": card.label,
            "kind": "route_a_preset" if cid in self._preset_cards else "route_a_clone",
            "engine": "unithroat-route-a-fdtd",
            "body": "female" if card.is_female else "male",
            "is_female": bool(card.is_female),
            "f0_hz": round(float(card.f0_med_hz), 2),
            "profile_u": [round(float(x), 6) for x in card.profile_u.tolist()],
            "ref_habits": [round(float(x), 6) for x in card.ref_habits.tolist()],
            "card_bytes": 18048,
        }

    def delete_custom_voice(self, voice_id: str) -> bool:
        removed = self._custom_cards.pop(voice_id, None) or self._custom_cards.pop(voice_id.lower(), None)
        if removed is None:
            return False
        for suffix in (".bin", "_c1.bin", ".card.json"):
            p = self.voice_store / f"{removed.card_id}{suffix}"
            if p.exists():
                p.unlink()
        return True

    def enroll(self, audio_bytes: bytes, filename: str, name: str | None = None) -> dict[str, Any]:
        if not self.available:
            raise RuntimeError(self._error or "Route A backend unavailable")
        import numpy as np

        _, ut_vc, ut_feat, _ = self._ut
        with tempfile.TemporaryDirectory(prefix="ut_enroll_") as tmp:
            wav_path = _ensure_wav_32k(audio_bytes, filename, Path(tmp))
            audio_32k = ut_feat.load_audio(wav_path, target_sr=ut_feat.REF_SR)
            duration_sec = float(len(audio_32k)) / float(ut_feat.REF_SR)
            ref_mel, ref_mask, power = ut_feat.extract_ref_mel(audio_32k)
            f0_200hz, voiced_200hz = ut_feat.extract_pitch_200hz(audio_32k, ut_feat.REF_SR)
            f0_stats = ut_feat.extract_f0_stats(f0_200hz, voiced_200hz)
            ref_habits = ut_feat.extract_ref_habits(audio_32k, power, f0_200hz, voiced_200hz)

            mel_file = self._models_meta["mel_enroll"]["file"]
            out = self._run(self._session(mel_file), {"ref_mel": ref_mel, "ref_mask": ref_mask})

        f0_med_hz = float(math.exp(float(f0_stats[0])))
        raw_stem = (name or Path(filename or "voice").stem or "voice").strip()
        slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", raw_stem).strip("_").lower()[:32] or "voice"
        cid = f"clone_{slug}_{uuid.uuid4().hex[:6]}"
        label = (name or raw_stem or cid).strip()
        card = ut_vc.VoiceAssetCard(
            card_id=cid,
            label=label,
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
        ut_vc.save_voice_card_pair(card, self.voice_store)
        meta = {
            "card_id": cid,
            "label": label,
            "is_female": card.is_female,
            "f0_med_hz": card.f0_med_hz,
            "ref_habits": card.ref_habits.tolist(),
        }
        (self.voice_store / f"{cid}.card.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        self._custom_cards[cid] = card
        return {
            "voice_id": cid,
            "label": label,
            "body": "female" if card.is_female else "male",
            "is_female": card.is_female,
            "f0_hz": round(f0_med_hz, 2),
            "audio_duration_sec": round(duration_sec, 3),
            "card_bytes": 18048,
            "profile_u": [round(float(x), 6) for x in card.profile_u.tolist()],
            "engine": "unithroat-route-a-fdtd",
        }

    def synthesize_tts(
        self,
        text: str,
        voice_id: str,
        out_wav: Path,
        *,
        nfe: int = 4,
        cfg_scale: float | None = None,
        seed: int = 303,
        temp: float = 0.5,
        profile_u: list[float] | None = None,
    ) -> str:
        if not self.available:
            raise RuntimeError(self._error or "Route A backend unavailable")
        import numpy as np

        ut_infer, _, _, ut_text = self._ut
        resolved = self.resolve_card(voice_id)
        if resolved is None:
            raise KeyError(f"Unknown Route A voice {voice_id!r}")
        cid, card = resolved
        c1_cfg = self._models_meta["c1"]
        c2_cfg = self._models_meta["c2"]
        cfg = float(c1_cfg.get("default_cfg_scale", 2.0) if cfg_scale is None else cfg_scale)

        phones = ut_text.text_to_phones(text)
        paused = ut_text.insert_boundary_pauses(phones)
        ipa_tokens = ut_text.encode_c1_tokens(paused, c1_cfg["vocab"])

        c1_sess = self._session(c1_cfg["file"])
        c1_base = {
            "ipa_tokens": ipa_tokens,
            "speaker": card.c1_speaker[None, :].astype(np.float32),
            "tokens": card.c1_tokens[None, :, :].astype(np.float32),
            "f0_stats": card.f0_stats[None, :].astype(np.float32),
            "habits": card.ref_habits[None, :].astype(np.float32),
            "cfg_scale": np.asarray([cfg], dtype=np.float32),
        }
        probe = self._run(
            c1_sess,
            {**c1_base, "z": np.zeros((1, 1, 3), dtype=np.float32), "step": np.asarray([4], dtype=np.int64)},
        )
        phone_durs = probe["phone_durs"][0].astype(np.int64)
        total_frames = int(phone_durs.sum())
        if total_frames <= 0:
            raise RuntimeError("C1 predicted zero speech frames for input text")

        rng = np.random.default_rng(int(seed))
        track = (rng.standard_normal((1, total_frames, 3)) * float(temp)).astype(np.float32)
        for step in ([4] if int(nfe) == 1 else [0, 1, 2, 3]):
            track = self._run(c1_sess, {**c1_base, "z": track, "step": np.asarray([step], dtype=np.int64)})["track"].astype(np.float32)

        u_vec = card.profile_u
        if profile_u is not None:
            if len(profile_u) != 78:
                raise ValueError("profile_u must contain exactly 78 values in [0, 1]")
            u_vec = np.clip(np.asarray(profile_u, dtype=np.float32), 0.0, 1.0)

        ipa_frames = ut_text.encode_c2_frames(paused, phone_durs.tolist(), c2_cfg["vocab"])
        c2_sess = self._session(c2_cfg["file"])
        planes = self._run(
            c2_sess,
            {
                "ipa": ipa_frames,
                "track": track,
                "profile_u": u_vec[None, :].astype(np.float32),
                "speaker": card.speaker[None, :].astype(np.float32),
                "tokens": card.tokens[None, :, :].astype(np.float32),
                "f0_stats": card.f0_stats[None, :].astype(np.float32),
                "habits": card.ref_habits[None, :].astype(np.float32),
            },
        )
        ut_infer.render_with_engine(planes, c2_cfg, out_wav, self.engine_bin)
        return cid

    def mimic(
        self,
        audio_bytes: bytes,
        filename: str,
        out_wav: Path,
        *,
        profile_delta: list[float] | None = None,
    ) -> dict[str, Any]:
        if not self.available:
            raise RuntimeError(self._error or "Route A backend unavailable")
        import numpy as np

        ut_infer, _, ut_feat, _ = self._ut
        b2_cfg = self._models_meta["b2"]
        tick_hz = int(b2_cfg.get("tick_hz", 64000))
        n_fft = int(b2_cfg.get("n_fft", 512))
        with tempfile.TemporaryDirectory(prefix="ut_mimic_") as tmp:
            wav_path = _ensure_wav_32k(audio_bytes, filename, Path(tmp))
            audio = ut_feat.load_audio(wav_path, target_sr=tick_hz // 2)
            feats = ut_feat.extract_b2_features(audio, tick_hz // 2, n_fft=n_fft, tick_hz=tick_hz)

        if profile_delta is not None:
            if len(profile_delta) != 78:
                raise ValueError("profile_delta must contain exactly 78 values")
            delta = np.asarray(profile_delta, dtype=np.float32).reshape(1, 78)
        else:
            delta = np.zeros((1, 78), dtype=np.float32)

        b2_sess = self._session(b2_cfg["file"])
        planes = self._run(
            b2_sess,
            {
                "stft": feats["stft"],
                "power1024": feats["power1024"],
                "pitch_hz": feats["pitch_hz"],
                "profile_delta": delta,
            },
        )
        samples = int(feats["samples"])
        ut_infer.render_with_engine(planes, b2_cfg, out_wav, self.engine_bin, samples=samples)
        profile_u = planes["profile_u"][0].astype(np.float32).tolist()
        return {
            "samples": samples,
            "sample_rate": tick_hz // 2,
            "ctrl_frames": int(planes["ctrl"].shape[1]),
            "profile_u": [round(float(x), 6) for x in profile_u],
        }
