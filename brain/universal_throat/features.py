"""Pure NumPy/SciPy acoustic feature extraction for enrollment and B2 STFT analysis.

Implements:
  - Exact Slaney 80-mel power log1p filterbank (`slaney80_50hz_fp16_v1` @ 32 kHz)
  - 200 Hz normalized autocorrelation F0 & voicing tracker
  - Speaker `f0_stats` `[log_f0_mean, log_f0_std]` and 4-D `ref_habits`
  - B2 complex STFT + 1024-pt power spectrum + 200 Hz F0 feature packer
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, Tuple

import numpy as np
from scipy.signal import resample_poly
import soundfile as sf

REF_SR = 32000
REF_FFT = 1024
REF_HOP = 640
REF_MELS = 80


def load_audio(path: Path | str, target_sr: int = REF_SR) -> np.ndarray:
    """Read an audio file as mono float32 resampled to `target_sr`."""
    audio, sr = sf.read(str(path), dtype="float32", always_2d=True)
    mono = audio.mean(axis=1).astype(np.float32, copy=False)
    if sr != target_sr:
        g = math.gcd(int(sr), int(target_sr))
        mono = resample_poly(mono, int(target_sr) // g, int(sr) // g).astype(np.float32)
    return np.ascontiguousarray(mono, dtype=np.float32)


def slaney_power_bank(n_fft: int = REF_FFT, n_mels: int = REF_MELS, sample_rate: int = REF_SR) -> np.ndarray:
    """Unnormalized Slaney triangular power filterbank matching the EN v1 models.

    Edge half-triangles are folded inward and bins below 20 Hz are zeroed.
    Returns float32 matrix of shape `[n_fft // 2 + 1, n_mels]`.
    """
    hz = np.arange(n_fft // 2 + 1, dtype=np.float64) * (float(sample_rate) / float(n_fft))

    def to_mel(f: np.ndarray) -> np.ndarray:
        return np.where(f < 1000.0, 0.015 * f, 15.0 + 27.0 * np.log(f / 1000.0) / math.log(6.4))

    mel_lo, mel_hi = to_mel(np.asarray([20.0, sample_rate / 2.0], dtype=np.float64))
    m = np.linspace(mel_lo, mel_hi, n_mels + 2, dtype=np.float64)
    edges = np.where(m < 15.0, m / 0.015, 1000.0 * np.exp((m - 15.0) * math.log(6.4) / 27.0))
    ramp = (hz[:, None] - edges[:-1]) / np.diff(edges)
    bank = np.maximum(np.minimum(ramp[:, :-1], 1.0 - ramp[:, 1:]), 0.0)
    bank[:, 0] += np.clip(1.0 - ramp[:, 0], 0.0, 1.0)
    bank[:, -1] += np.clip(ramp[:, -1], 0.0, 1.0)
    bank[hz < 20.0] = 0.0
    return bank.astype(np.float32)


def _periodic_hann(n_fft: int) -> np.ndarray:
    """Periodic Hann window matching `torch.hann_window(n_fft, periodic=True)`."""
    k = np.arange(n_fft, dtype=np.float64)
    return (0.5 - 0.5 * np.cos(2.0 * math.pi * k / float(n_fft))).astype(np.float32)


def _centered_rfft_frames(audio: np.ndarray, n_fft: int, hop: int, n_frames: int) -> np.ndarray:
    """Centered zero-padded real STFT (`pad_mode='constant'`) returning complex64 `[n_frames, n_fft//2+1]`."""
    audio = np.asarray(audio, dtype=np.float32)
    half = n_fft // 2
    need = (n_frames - 1) * hop + n_fft
    padded = np.zeros(max(need, len(audio) + 2 * half), dtype=np.float32)
    padded[half : half + len(audio)] = audio
    window = _periodic_hann(n_fft)
    starts = np.arange(n_frames, dtype=np.int64) * hop
    idx = starts[:, None] + np.arange(n_fft, dtype=np.int64)[None, :]
    frames = padded[idx] * window[None, :]
    return np.fft.rfft(frames, axis=-1).astype(np.complex64)


def extract_ref_mel(audio_32k: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Extract `slaney80_50hz_fp16_v1` reference mel features at 32 kHz.

    Returns:
        `ref_mel`: `float32[1, frames, 80]`
        `ref_mask`: `bool[1, frames]`
        `power`: `float32[frames, 513]` (1024-pt power spectrum for habit extraction)
    """
    audio_32k = np.asarray(audio_32k, dtype=np.float32).reshape(-1)
    if audio_32k.size == 0:
        raise ValueError("Reference audio is empty")
    n_frames = max(1, (audio_32k.size + REF_HOP - 1) // REF_HOP)
    spec = _centered_rfft_frames(audio_32k, REF_FFT, REF_HOP, n_frames)
    power = (spec.real * spec.real + spec.imag * spec.imag).astype(np.float32)
    bank = slaney_power_bank(REF_FFT, REF_MELS, REF_SR)
    mel = np.log1p(power @ bank).astype(np.float32)
    ref_mel = mel[None, :, :]
    ref_mask = np.ones((1, n_frames), dtype=bool)
    return ref_mel, ref_mask, power


def extract_pitch_200hz(
    audio: np.ndarray,
    sample_rate: int = REF_SR,
    *,
    f0_min: float = 45.0,
    f0_max: float = 550.0,
    voiced_thresh: float = 0.4,
    default_f0: float = 150.0,
) -> Tuple[np.ndarray, np.ndarray]:
    """Estimate 200 Hz F0 (Hz) and boolean voicing via normalized autocorrelation at 8 kHz."""
    audio = np.asarray(audio, dtype=np.float32).reshape(-1)
    hop = sample_rate // 200
    n_frames = max(1, (audio.size + hop - 1) // hop)
    step = sample_rate // 8000
    if sample_rate % 8000 != 0:
        g = math.gcd(int(sample_rate), 8000)
        ds = resample_poly(audio, 8000 // g, int(sample_rate) // g).astype(np.float32)
        ds_hop = 40
    else:
        ds = audio[::step]
        ds_hop = hop // step

    win = 400  # 50 ms at 8 kHz
    half = win // 2
    lag_min = int(math.ceil(8000.0 / f0_max))
    lag_max = int(math.floor(8000.0 / f0_min))
    lags = np.arange(lag_min, lag_max + 1, dtype=np.int64)
    penalty = 0.001 * lags.astype(np.float32)

    pad_len = max(n_frames * ds_hop + win, ds.size + win)
    padded = np.zeros(pad_len, dtype=np.float32)
    padded[half : half + ds.size] = ds

    f0_hz = np.empty(n_frames, dtype=np.float32)
    voiced = np.zeros(n_frames, dtype=bool)
    prev = float(default_f0)
    fft_n = 1024

    # Batch FFT autocorrelation over all frames for speed.
    starts = np.arange(n_frames, dtype=np.int64) * ds_hop
    frame_idx = starts[:, None] + np.arange(win, dtype=np.int64)[None, :]
    seg = padded[frame_idx].astype(np.float64)
    seg_sq = seg * seg
    csum = np.concatenate([np.zeros((n_frames, 1), dtype=np.float64), np.cumsum(seg_sq, axis=1)], axis=1)
    spec = np.fft.rfft(seg, n=fft_n, axis=1)
    ac = np.fft.irfft(spec * np.conj(spec), n=fft_n, axis=1)[:, lag_min : lag_max + 1]
    aa = csum[:, win - lags]
    bb = csum[:, win : win + 1] - csum[:, lags]
    scores = ac / np.sqrt(np.maximum(aa * bb, 0.0) + 1e-12) - penalty[None, :]
    best_idx = np.argmax(scores, axis=1)
    best_scores = scores[np.arange(n_frames), best_idx]
    best_lags = lags[best_idx]

    for t in range(n_frames):
        if best_scores[t] > voiced_thresh:
            prev = 8000.0 / float(best_lags[t])
            voiced[t] = True
        f0_hz[t] = prev
    return f0_hz, voiced


def extract_f0_stats(
    f0_hz: np.ndarray,
    voiced: np.ndarray | None = None,
    *,
    fallback_hz: float = 150.0,
) -> np.ndarray:
    """Compute `[log_f0_mean, max(0.05, log_f0_std)]` in float32."""
    hz = np.asarray(f0_hz, dtype=np.float64).reshape(-1)
    positive = np.isfinite(hz) & (hz > 0.0)
    mask = positive if voiced is None else (positive & np.asarray(voiced, dtype=bool).reshape(-1))
    if not np.any(mask):
        mask = positive
    if not np.any(mask):
        return np.asarray([math.log(fallback_hz), 0.23], dtype=np.float32)
    log_hz = np.log(hz[mask])
    mu = float(np.mean(log_hz))
    sd = float(max(0.05, np.std(log_hz)))
    return np.asarray([mu, sd], dtype=np.float32)


def extract_ref_habits(
    audio_32k: np.ndarray,
    power1024_50hz: np.ndarray,
    f0_200hz: np.ndarray,
    voiced_200hz: np.ndarray,
) -> np.ndarray:
    """Compute the 4-D reference speaking habits vector matching `models.json`.

    Elements: `[voiced_frac, quiet_unvoiced_pause_frac, log_f0_std, high_over_low_energy_4_12k_vs_0_4k]`
    """
    wave = np.asarray(audio_32k, dtype=np.float64).reshape(-1)
    spectrum = np.asarray(power1024_50hz, dtype=np.float64).sum(axis=0)
    split = 4000 * REF_FFT // REF_SR  # bin 128 at 32 kHz / 1024 FFT
    low = float(spectrum[:split].sum())
    high = float(spectrum[split : 3 * split].sum())
    breath = (high / low) if low > 0.0 else 0.0

    hop = REF_SR // 200
    n = max(1, (wave.size + hop - 1) // hop)
    hz = np.asarray(f0_200hz[:n], dtype=np.float64)
    v = np.asarray(voiced_200hz[:n], dtype=bool)
    if hz.size == 0:
        return np.asarray([0.0, 1.0, 0.0, breath], dtype=np.float32)

    live = np.isfinite(hz) & (hz > 0.0) & v
    padded = np.pad(wave * wave, (0, n * hop - wave.size))
    energy = padded.reshape(n, hop).mean(axis=1)[: hz.size]
    pauses = (~live) & (energy <= float(energy.mean()))
    spread = float(np.std(np.log(hz[live]))) if np.any(live) else 0.0
    return np.asarray(
        [float(live.mean()), float(pauses.mean()), spread, float(breath)],
        dtype=np.float32,
    )


def extract_b2_features(
    audio: np.ndarray,
    sample_rate: int = REF_SR,
    *,
    n_fft: int = 512,
    tick_hz: int = 64000,
) -> Dict[str, np.ndarray | int]:
    """Extract B2 STFT analyzer inputs (`stft`, `power1024`, `pitch_hz`) at `tick_hz // 2`."""
    target_sr = tick_hz // 2
    mono = np.asarray(audio, dtype=np.float32).reshape(-1)
    if sample_rate != target_sr:
        g = math.gcd(int(sample_rate), int(target_sr))
        mono = resample_poly(mono, int(target_sr) // g, int(sample_rate) // g).astype(np.float32)

    hop = target_sr // 200
    n_frames = max(1, (mono.size + hop - 1) // hop)
    stft_c = _centered_rfft_frames(mono, n_fft, hop, n_frames)
    stft = np.stack([stft_c.real, stft_c.imag], axis=-1).astype(np.float32)[None, :, :, :]

    mel_c = _centered_rfft_frames(mono, 1024, hop, n_frames)
    power1024 = (mel_c.real * mel_c.real + mel_c.imag * mel_c.imag).astype(np.float32)[None, :, :]

    f0_hz, _ = extract_pitch_200hz(mono, target_sr)
    return dict(
        stft=stft,
        power1024=power1024,
        pitch_hz=f0_hz[None, :].astype(np.float32),
        samples=int(mono.size),
    )
