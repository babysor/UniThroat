"""UniThroat custom nodes for ComfyUI.

Nodes:
- UniThroatCreature: 8 living species physical vocal tracts (calls + singing melodies, 0 VRAM)
- UniThroatSpeak: EN / ZH / JA speech with 6 character profiles, presets, emotions & speed (0 VRAM)
- UniThroatBeatbox: Pure-FDTD vocal beatbox sequencer (0 VRAM)

All nodes return standard ComfyUI AUDIO (`{"waveform": Tensor[1, 1, N], "sample_rate": 48000}`).
Zero extra pip dependencies; zero network or subprocess activity at import time.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from .audio import load_pcm16_wav_as_comfy_audio
from .runtime import REPO_ROOT, ensure_chimera_binary, run_chimera

MAX_TEXT_CHARS = 4000

CREATURE_SPECIES = [
    "wolf",
    "cat",
    "songbird",
    "elk",
    "elephant",
    "alligator",
    "seal",
    "frog",
]

SPECIES_CALLS: dict[str, tuple[str, ...]] = {
    "wolf": ("howl", "bark", "growl", "whine"),
    "cat": ("meow", "purr", "chirp", "hiss"),
    "songbird": ("flute", "trill", "chirps", "buzz"),
    "elk": ("bugle", "chuckle", "mew"),
    "elephant": ("trumpet", "rumble", "squeak"),
    "alligator": ("bellow", "growl", "hiss", "dance"),
    "seal": ("trill", "zap", "whistle", "chug"),
    "frog": ("jugorum", "croak", "scream"),
}

CREATURE_MELODIES = (
    "melody:twinkle",
    "melody:ode",
    "melody:jingle",
    "melody:birthday",
    "melody:lamb",
    "melody:penta",
)

ALL_CREATURE_TARGETS: list[str] = [
    "default",
    "howl",
    "bark",
    "growl",
    "whine",
    "meow",
    "purr",
    "chirp",
    "hiss",
    "flute",
    "trill",
    "chirps",
    "buzz",
    "bugle",
    "chuckle",
    "mew",
    "trumpet",
    "rumble",
    "squeak",
    "bellow",
    "dance",
    "zap",
    "whistle",
    "chug",
    "jugorum",
    "croak",
    "scream",
    *CREATURE_MELODIES,
]

SPEAK_VOICES = [
    "female",
    "male",
    "child",
    "iron_commander",
    "velvet_rogue",
    "arcane_scholar",
    "bright_companion",
    "cyber_dispatcher",
    "young_alchemist",
    "baritone",
    "warm_alto",
    "breathy_soprano",
    "nasal_narrator",
    "crisp_tenor",
]

ENGINE_PRESET_BODIES: dict[str, dict[str, float]] = {
    "baritone": {"female": 0.0, "child": 0.0},
    "crisp_tenor": {"female": 0.0, "child": 0.0},
    "nasal_narrator": {"female": 0.0, "child": 0.0},
    "warm_alto": {"female": 1.0, "child": 0.0},
    "breathy_soprano": {"female": 1.0, "child": 0.0},
}

BODY_MIXES: dict[str, dict[str, float]] = {
    "male": {"female": 0.0, "child": 0.0},
    "female": {"female": 1.0, "child": 0.0},
    "child": {"female": 0.0, "child": 1.0},
}

BEATBOX_PRESETS = [
    "Boom Bap",
    "Trap",
    "Breakbeat",
    "House",
    "Reggaeton",
    "DnB",
    "B . t . K . t B | B t t . K . t .",
]


def _detect_language(text: str, requested: str) -> str:
    if requested in ("en", "zh", "ja"):
        return requested
    has_kana = any(
        ("\u3040" <= ch <= "\u309f") or ("\u30a0" <= ch <= "\u30ff")
        for ch in text
    )
    if has_kana:
        return "ja"
    has_han = any("\u4e00" <= ch <= "\u9fff" for ch in text)
    if has_han:
        return "zh"
    return "en"


def _resolve_voice(voice: str) -> tuple[dict[str, float], dict[str, Any] | str | None, float | None]:
    if voice in BODY_MIXES:
        return dict(BODY_MIXES[voice]), None, None
    if voice in ENGINE_PRESET_BODIES:
        return dict(ENGINE_PRESET_BODIES[voice]), f"preset:{voice}", None
    prof_path = REPO_ROOT / "examples" / "character_voices" / f"{voice}.voice.json"
    if prof_path.is_file():
        obj = json.loads(prof_path.read_text(encoding="utf-8"))
        base = obj.get("base")
        if isinstance(base, dict):
            mix = {
                "female": float(base.get("female", 0.0)),
                "child": float(base.get("child", 0.0)),
            }
        else:
            mix = {"female": 0.0, "child": 0.0}
        f0 = float(obj["f0Hz"]) if isinstance(obj.get("f0Hz"), (int, float)) else None
        clean = {k: v for k, v in obj.items() if k not in ("base", "name")}
        return mix, clean, f0
    return dict(BODY_MIXES["female"]), None, None


def _run_daemon_tts(
    *,
    text: str,
    lang: str,
    voice: str,
    emotion: str,
    emotion_intensity: float,
    speed: float,
    use_conformer: bool,
    allow_auto_download: bool,
    out_dir: Path,
) -> Path:
    bin_path = ensure_chimera_binary(allow_auto_download=allow_auto_download)
    mix, profile, f0_hz = _resolve_voice(voice)
    rate = round(max(0.5, min(1.8, float(speed))), 4)

    cmd = [str(bin_path), "render", "daemon", "--jobs", "1", "--fs", "48000"]
    conformer_file = REPO_ROOT / "web" / "public" / "data" / "prosody-en.chcf.gz"
    if use_conformer and conformer_file.is_file():
        cmd.extend(["--conformer", str(conformer_file)])

    plan_item: dict[str, Any] = {
        "id": "req_0",
        "text": text,
        "body": mix,
        "rate": rate,
        "english_speech": lang == "en",
        "spoken_voice": True,
    }
    if lang in ("zh", "ja"):
        plan_item["lang"] = lang
        if f0_hz is not None and f0_hz > 40.0:
            plan_item["f0_hz"] = f0_hz
        else:
            female = mix.get("female", 0.0) >= 0.5
            plan_item["f0_hz"] = (195.0 if female else 108.0) if lang == "zh" else (168.0 if female else 84.5)
    elif f0_hz is not None and f0_hz > 40.0:
        plan_item["f0_hz"] = f0_hz

    if emotion != "neutral" and lang == "en":
        plan_item["emotion"] = emotion
        plan_item["emotion_intensity"] = round(max(0.0, min(1.5, float(emotion_intensity))), 3)

    job: dict[str, Any] = {"stem": "comfy_tts", "plan_id": "req_0"}
    if profile is not None:
        job["profile"] = profile

    render_req: dict[str, Any] = {
        "cmd": "render",
        "out_dir": str(out_dir),
        "disable_cavity": not use_conformer,
        "enable_cavity": use_conformer,
        "float": False,
        "jobs": [job],
    }
    if lang in ("zh", "ja") and use_conformer:
        render_req["cavity_lang"] = lang

    payload = (
        json.dumps({"cmd": "plan", "plans": [plan_item]}, ensure_ascii=False)
        + "\n"
        + json.dumps(render_req, ensure_ascii=False)
        + "\n"
    )
    env = os.environ.copy()
    env["CHIMERA_ROOT"] = str(REPO_ROOT)

    proc = subprocess.run(
        cmd,
        input=payload,
        cwd=str(REPO_ROOT),
        env=env,
        shell=False,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"chimera daemon failed (code {proc.returncode}): {detail}")

    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        resp = json.loads(line)
        if resp.get("ok") is False:
            raise RuntimeError(f"chimera daemon error: {resp.get('error')}")

    wav_path = out_dir / "comfy_tts.wav"
    if not wav_path.is_file():
        raise RuntimeError(f"chimera daemon did not produce WAV output: {proc.stdout} {proc.stderr}")
    return wav_path


class UniThroatCreature:
    """Synthesize living-species calls or animal singing melodies via 3D physical FDTD (0 VRAM)."""

    CATEGORY = "audio/UniThroat"
    RETURN_TYPES = ("AUDIO",)
    RETURN_NAMES = ("audio",)
    FUNCTION = "synthesize"

    @classmethod
    def INPUT_TYPES(cls) -> dict[str, Any]:
        return {
            "required": {
                "species": (CREATURE_SPECIES, {"default": "wolf"}),
                "call_or_melody": (ALL_CREATURE_TARGETS, {"default": "howl"}),
                "bio_cavity": ("BOOLEAN", {"default": True}),
                "gain": ("FLOAT", {"default": 1.0, "min": 0.1, "max": 2.0, "step": 0.05}),
                "tail_sec": ("FLOAT", {"default": 0.4, "min": 0.1, "max": 2.0, "step": 0.1}),
                "bpm": ("FLOAT", {"default": 100.0, "min": 40.0, "max": 220.0, "step": 2.0}),
                "key_shift": ("FLOAT", {"default": 0.0, "min": -12.0, "max": 12.0, "step": 1.0}),
                "allow_auto_download": ("BOOLEAN", {"default": True}),
            }
        }

    def synthesize(
        self,
        species: str,
        call_or_melody: str,
        bio_cavity: bool,
        gain: float,
        tail_sec: float,
        bpm: float,
        key_shift: float,
        allow_auto_download: bool,
    ) -> tuple[dict[str, Any]]:
        if species not in SPECIES_CALLS:
            raise ValueError(f"Unknown species {species!r}; expected one of {CREATURE_SPECIES}")

        target = call_or_melody
        if target == "default" or (
            not target.startswith("melody:") and target not in SPECIES_CALLS[species]
        ):
            fallback = SPECIES_CALLS[species][0]
            if target != "default":
                print(
                    f"[UniThroat] Call {target!r} is not defined for {species}; "
                    f"using {species}'s default call {fallback!r}."
                )
            target = fallback

        with tempfile.TemporaryDirectory(prefix="ut_creature_") as td:
            out_stem = Path(td) / "creature"
            args = [
                "render",
                "creature-call",
                species,
                target,
                str(out_stem),
                "--gain",
                f"{float(gain):.3f}",
                "--tail",
                f"{float(tail_sec):.3f}",
                "--bpm",
                f"{float(bpm):.2f}",
                "--key-shift",
                f"{float(key_shift):.2f}",
            ]
            if bio_cavity:
                args.append("--bio-cavity")
            run_chimera(args, allow_auto_download=allow_auto_download)
            audio = load_pcm16_wav_as_comfy_audio(Path(td) / "creature.wav")
        return (audio,)


class UniThroatSpeak:
    """Zero-VRAM physical vocal-tract speech synthesis (EN / ZH / JA + 6 character voices)."""

    CATEGORY = "audio/UniThroat"
    RETURN_TYPES = ("AUDIO",)
    RETURN_NAMES = ("audio",)
    FUNCTION = "synthesize"

    @classmethod
    def INPUT_TYPES(cls) -> dict[str, Any]:
        return {
            "required": {
                "text": (
                    "STRING",
                    {
                        "multiline": True,
                        "default": "Every sound here is air moving through a simulated throat.",
                    },
                ),
                "language": (["auto", "en", "zh", "ja"], {"default": "auto"}),
                "voice": (SPEAK_VOICES, {"default": "iron_commander"}),
                "emotion": (["neutral", "happy", "angry", "sad", "surprise"], {"default": "neutral"}),
                "emotion_intensity": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 1.5, "step": 0.1}),
                "speed": ("FLOAT", {"default": 1.0, "min": 0.5, "max": 1.8, "step": 0.05}),
                "use_conformer": ("BOOLEAN", {"default": True}),
                "allow_auto_download": ("BOOLEAN", {"default": True}),
            }
        }

    def synthesize(
        self,
        text: str,
        language: str,
        voice: str,
        emotion: str,
        emotion_intensity: float,
        speed: float,
        use_conformer: bool,
        allow_auto_download: bool,
    ) -> tuple[dict[str, Any]]:
        clean = (text or "").strip()
        if not clean:
            raise ValueError("Input text cannot be empty.")
        if len(clean) > MAX_TEXT_CHARS:
            raise ValueError(f"Input text exceeds {MAX_TEXT_CHARS} characters.")

        lang = _detect_language(clean, language)
        with tempfile.TemporaryDirectory(prefix="ut_speak_") as td:
            wav_path = _run_daemon_tts(
                text=clean,
                lang=lang,
                voice=voice,
                emotion=emotion,
                emotion_intensity=emotion_intensity,
                speed=speed,
                use_conformer=use_conformer,
                allow_auto_download=allow_auto_download,
                out_dir=Path(td),
            )
            audio = load_pcm16_wav_as_comfy_audio(wav_path)
        return (audio,)


class UniThroatBeatbox:
    """Pure-FDTD physical vocal beatbox loop generator (0 VRAM)."""

    CATEGORY = "audio/UniThroat"
    RETURN_TYPES = ("AUDIO",)
    RETURN_NAMES = ("audio",)
    FUNCTION = "synthesize"

    @classmethod
    def INPUT_TYPES(cls) -> dict[str, Any]:
        return {
            "required": {
                "preset_or_pattern": ("STRING", {"default": "Boom Bap"}),
                "body": (["male", "female", "child"], {"default": "male"}),
                "bpm": ("FLOAT", {"default": 96.0, "min": 60.0, "max": 180.0, "step": 1.0}),
                "bars": ("INT", {"default": 2, "min": 1, "max": 8, "step": 1}),
                "allow_auto_download": ("BOOLEAN", {"default": True}),
            }
        }

    def synthesize(
        self,
        preset_or_pattern: str,
        body: str,
        bpm: float,
        bars: int,
        allow_auto_download: bool,
    ) -> tuple[dict[str, Any]]:
        pattern = (preset_or_pattern or "Boom Bap").strip()
        with tempfile.TemporaryDirectory(prefix="ut_beatbox_") as td:
            proc = run_chimera(
                [
                    "render",
                    "beatbox",
                    td,
                    pattern,
                    body,
                    f"{float(bpm):.1f}",
                    str(int(bars)),
                ],
                allow_auto_download=allow_auto_download,
            )
            # `render beatbox` writes individual hit stems + kit.wav before the pattern WAV,
            # and prints: pattern "<name>": <sec> s, peak <pk> -> <path>
            wav_path: Path | None = None
            m = re.search(r"->\s*(.+\.wav)\s*$", proc.stdout, flags=re.MULTILINE)
            if m:
                cand = Path(m.group(1).strip())
                if cand.is_file():
                    wav_path = cand
            if wav_path is None:
                # Fallback: pick pattern.wav or largest non-kit WAV in temp dir
                candidates = [p for p in Path(td).glob("*.wav") if p.name != "kit.wav"]
                if not candidates:
                    raise RuntimeError("chimera render beatbox produced no pattern WAV")
                wav_path = max(candidates, key=lambda p: p.stat().st_size)
            audio = load_pcm16_wav_as_comfy_audio(wav_path)
        return (audio,)
