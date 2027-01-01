"""Audio decoding helpers for UniThroat ComfyUI nodes.

Uses only Python stdlib `wave` + lazy `torch` (zero torchaudio/soundfile/scipy dependency)
so it works identically on Windows Portable ComfyUI (`python_embeded`), Linux, and macOS.
"""

from __future__ import annotations

import wave
from pathlib import Path
from typing import Any

MAX_AUDIO_SECONDS = 300


def load_pcm16_wav_as_comfy_audio(path: Path) -> dict[str, Any]:
    """Read a mono 48 kHz 16-bit PCM WAV written by `chimera` into a ComfyUI AUDIO dict.

    Returns `{"waveform": torch.Tensor[1, 1, N] float32 in [-1, 1], "sample_rate": int}`.
    """
    import torch  # lazy import so package import never requires PyTorch

    with wave.open(str(path), "rb") as wf:
        if (
            wf.getnchannels() != 1
            or wf.getsampwidth() != 2
            or wf.getcomptype() != "NONE"
        ):
            raise ValueError(
                f"{path.name}: expected mono 16-bit PCM WAV, got "
                f"{wf.getnchannels()}ch {wf.getsampwidth()*8}-bit {wf.getcomptype()}"
            )
        sr = wf.getframerate()
        nframes = wf.getnframes()
        if not (0 < nframes <= sr * MAX_AUDIO_SECONDS):
            raise ValueError(f"{path.name}: invalid audio frame count {nframes} at {sr} Hz")
        raw = bytearray(wf.readframes(nframes))

    if len(raw) != nframes * 2:
        raise ValueError(f"{path.name}: truncated WAV payload ({len(raw)} != {nframes * 2})")

    waveform = torch.frombuffer(raw, dtype=torch.int16).to(torch.float32).div_(32768.0)
    return {
        "waveform": waveform.reshape(1, 1, -1),
        "sample_rate": sr,
    }
