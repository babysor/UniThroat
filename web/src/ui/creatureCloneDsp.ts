/**
 * Pure-browser DSP analyzer for simple animal voice & call cloning (`wolf`/Dog, `cat`, `songbird`).
 *
 * Extracts BOTH:
 *   1. Static individual timbre/anatomy (`CreatureBodyProfile`: tract scale, pitch register,
 *      brightness shelf, roughness bias, bounded 6-band LTAS residual EQ) for keyboard play and
 *      built-in calls.
 *   2. Editable keyframed call trajectory (`CallKey[]` + `pitchRef` + compact envelope preview)
 *      via multi-channel Douglas-Peucker simplification so users can replay, transpose, and edit
 *      cloned calls on a visual timeline.
 *
 * Zero external dependencies, zero raw audio retained, runs in <50 ms on CPU.
 */

import type { CallKey, CreatureBodyProfile } from "../wasm/types.ts";
import { matchClosestBreed } from "./creatureBreeds.ts";

export type CloneSpeciesId = "wolf" | "cat" | "songbird";

export const CLONE_SPECIES_IDS: readonly CloneSpeciesId[] = ["wolf", "cat", "songbird"] as const;

export function isCloneSpecies(id: string): id is CloneSpeciesId {
  return id === "wolf" || id === "cat" || id === "songbird";
}

export const CREATURE_EQ_BANDS_HZ = [120, 350, 900, 2200, 4800, 8500] as const;

/** Twelve finer log-spaced biological acoustic bands (Hz, mirrors Rust `CREATURE_FINE_EQ_BANDS_HZ`). */
export const CREATURE_FINE_EQ_BANDS_HZ = [
  75, 120, 190, 300, 470, 740, 1160, 1820, 2850, 4450, 6800, 9600,
] as const;

export const CREATURE_FINE_EQ_EDGES_HZ = [
  55, 95, 150, 240, 380, 595, 930, 1455, 2280, 3560, 5500, 8100, 11500,
] as const;

export const BIO_REF_EMB_DIM = 32;

export interface ExtractedAnimalClone {
  speciesId: CloneSpeciesId;
  body: CreatureBodyProfile;
  call: {
    pitchRef: number;
    duration: number;
    keys: CallKey[];
    wavePeaks: number[];
  };
  diagnostics: {
    voicedRatio: number;
    medianF0Hz: number;
    centroidHz: number;
    trimmedDurationSec: number;
    detectedRegime: string;
    matchedBreedId: string;
    matchedBreedConfidence: number;
    refLtas12: number[];
  };
}

interface SpeciesRef {
  f0Min: number;
  f0Max: number;
  nominalPitch: number;
  nominalCentroid: number;
  nominalRough: number;
  /** Primary & secondary editable parameter keys for the visual curve editor */
  primaryParam: string;
  secondaryParam: string;
  /** Default pressure range [min, max] */
  pressureLo: number;
  pressureHi: number;
}

const SPECIES_REFS: Record<CloneSpeciesId, SpeciesRef> = {
  // Minimal physical allometry anchors (individual spectral coloration is owned by CHBC0004 refEmb).
  wolf: {
    f0Min: 50,
    f0Max: 1800,
    nominalPitch: 467,
    nominalCentroid: 1120,
    nominalRough: 0.30,
    primaryParam: "mouth",
    secondaryParam: "rough",
    pressureLo: 7.5,
    pressureHi: 22.0,
  },
  cat: {
    f0Min: 170,
    f0Max: 1850,
    nominalPitch: 648,
    nominalCentroid: 1858,
    nominalRough: 0.28,
    primaryParam: "mouth",
    secondaryParam: "vowel",
    pressureLo: 5.5,
    pressureHi: 12.8,
  },
  songbird: {
    f0Min: 900,
    f0Max: 8800,
    nominalPitch: 3006,
    nominalCentroid: 3780,
    nominalRough: 0.32,
    primaryParam: "gape",
    secondaryParam: "drive",
    pressureLo: 0.45,
    pressureHi: 1.35,
  },
};

export function speciesTimelineMeta(speciesId: CloneSpeciesId): {
  f0Min: number;
  f0Max: number;
  primaryParam: string;
  secondaryParam: string;
} {
  const r = SPECIES_REFS[speciesId];
  return {
    f0Min: r.f0Min,
    f0Max: r.f0Max,
    primaryParam: r.primaryParam,
    secondaryParam: r.secondaryParam,
  };
}

export function defaultCreatureBody(): CreatureBodyProfile {
  return {
    tractScale: 1.0,
    muzzleRatio: 1.0,
    pitchScale: 1.0,
    brightnessDb: 0.0,
    roughnessBias: 0.0,
    nasalBias: 0.0,
    softness: 0.0,
    eqGainsDb: [0, 0, 0, 0, 0, 0],
    fineEqDb: new Array(12).fill(0),
    refEmb: new Array(BIO_REF_EMB_DIM).fill(0),
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundN(v: number, digits = 3): number {
  const p = Math.pow(10, digits);
  return Math.round(v * p) / p;
}

/** Linear-interpolated resampling to 24 kHz mono (covers 15 Hz .. 11.8 kHz biological band). */
export function resampleTo24k(samples: Float32Array, srcRate: number): Float32Array {
  const targetRate = 24000;
  if (samples.length === 0) return new Float32Array(0);
  if (Math.abs(srcRate - targetRate) < 1) {
    return samples.slice();
  }
  const ratio = srcRate / targetRate;
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[idx] ?? 0;
    const b = samples[Math.min(samples.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** In-place iterative radix-2 Cooley-Tukey FFT. */
function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

interface PitchCand {
  hz: number;
  voicing: number;
  score: number;
}

/**
 * Extract top-K YIN + Harmonic-Comb F0 candidates for one mammal frame (`wolf`/`cat`),
 * explicitly including 2x-lag subharmonics so rough canine barks never lose their true fundamental
 * before sequence-level Viterbi decoding.
 */
function extractPitchCandsYin(
  buf: Float32Array,
  offset: number,
  winSize: number,
  fs: number,
  fMin: number,
  fMax: number,
  mag?: Float32Array,
  nFft = 1024,
): PitchCand[] {
  const maxLag = Math.min(winSize >> 1, Math.floor(fs / fMin));
  const minLag = Math.max(2, Math.floor(fs / fMax));
  if (maxLag <= minLag + 2 || offset + winSize > buf.length) {
    return [{ hz: 0, voicing: 0, score: -1 }];
  }
  const cmnd = new Float32Array(maxLag + 1);
  const half = winSize >> 1;
  let running = 0;
  cmnd[0] = 1;
  for (let tau = 1; tau <= maxLag; tau++) {
    let s = 0;
    for (let i = 0; i < half; i++) {
      const d = buf[offset + i] - buf[offset + i + tau];
      s += d * d;
    }
    running += s;
    cmnd[tau] = running > 1e-12 ? (s * tau) / running : 1;
  }

  const rawTaus: number[] = [];
  let globTau = minLag;
  let globVal = 1.0;
  for (let tau = minLag; tau <= maxLag; tau++) {
    const v = cmnd[tau];
    if (v < globVal) {
      globVal = v;
      globTau = tau;
    }
    if (tau > minLag && tau < maxLag && v <= cmnd[tau - 1] && v < cmnd[tau + 1] && v < 0.62) {
      rawTaus.push(tau);
    }
  }
  if (rawTaus.length === 0) rawTaus.push(globTau);

  // Also ensure 2x-lag subharmonics of strong high candidates are in the Viterbi lattice
  const seen = new Set<number>(rawTaus);
  for (const tau of [...rawTaus]) {
    const t2 = tau * 2;
    if (t2 <= maxLag && cmnd[t2] < 0.72) {
      // Snap to nearest local minimum within ±2 lags
      let best = t2;
      for (let d = -2; d <= 2; d++) {
        const q = t2 + d;
        if (q >= minLag && q <= maxLag && cmnd[q] < cmnd[best]) best = q;
      }
      if (!seen.has(best)) {
        seen.add(best);
        rawTaus.push(best);
      }
    }
  }

  const binHz = fs / nFft;
  const maxBin = mag ? mag.length - 1 : 0;
  const specAt = (hz: number): number => {
    if (!mag || hz <= 0) return 0;
    const b = Math.round(hz / binHz);
    if (b < 1 || b > maxBin) return 0;
    return Math.max(mag[Math.max(1, b - 1)], mag[b], mag[Math.min(maxBin, b + 1)]);
  };

  let specPeak = 1e-8;
  if (mag) {
    const b0 = Math.max(1, Math.floor(fMin / binHz));
    const b1 = Math.min(maxBin, Math.ceil(Math.min(fMax * 2, 4500) / binHz));
    for (let b = b0; b <= b1; b++) if (mag[b] > specPeak) specPeak = mag[b];
  }

  const out: PitchCand[] = [];
  for (const tau of rawTaus) {
    let tauRef = tau;
    if (tau > minLag && tau < maxLag) {
      const y0 = cmnd[tau - 1];
      const y1 = cmnd[tau];
      const y2 = cmnd[tau + 1];
      const denom = y0 - 2 * y1 + y2;
      if (Math.abs(denom) > 1e-9) tauRef = tau + clamp((0.5 * (y0 - y2)) / denom, -0.5, 0.5);
    }
    const hz = fs / Math.max(1, tauRef);
    const val = cmnd[tau];
    const yinScore = 1.0 - val;
    let harmScore = 0;
    if (mag) {
      // Formant-invariant harmonic comb (H1..H5) minus continuous inter-harmonic energy
      // (0.5f0, 1.5f0, 2.5f0): when a dog's F1 (~520 Hz) boosts H2 above H1, odd harmonics
      // at 1.5*(2f0) = 3f0 cleanly disambiguate the true fundamental without brittle thresholds.
      const e1 = specAt(hz) / specPeak;
      const e2 = specAt(hz * 2) / specPeak;
      const e3 = specAt(hz * 3) / specPeak;
      const e4 = specAt(hz * 4) / specPeak;
      const e5 = specAt(hz * 5) / specPeak;
      const eHalf = hz * 0.5 >= fMin ? specAt(hz * 0.5) / specPeak : 0;
      const eOdd1 = hz * 0.5 >= fMin ? specAt(hz * 1.5) / specPeak : 0;
      const eOdd2 = hz * 0.5 >= fMin ? specAt(hz * 2.5) / specPeak : 0;
      const tau2 = tau * 2;
      const yinAt2 = tau2 <= maxLag ? cmnd[tau2] : 1.0;
      // Continuous subharmonic support factor (0 when 2x lag has no periodicity, 1 when equally periodic)
      const subYin = clamp((val + 0.28 - yinAt2) / 0.28, 0, 1);
      const subEv = Math.max(eHalf * 1.35, 0.70 * eOdd1 + 0.45 * eOdd2);
      const octavePenalty = subYin * clamp(subEv * 1.55, 0, 0.95);
      const eThird = hz / 3 >= fMin && hz > 450 ? specAt(hz / 3) / specPeak : 0;
      const eTwoThird = hz / 3 >= fMin && hz > 450 ? specAt((hz * 2) / 3) / specPeak : 0;
      const tau3 = tau * 3;
      const yinAt3 = tau3 <= maxLag ? cmnd[tau3] : 1.0;
      const thirdYin = hz > 450 ? clamp((val + 0.28 - yinAt3) / 0.28, 0, 1) : 0;
      const thirdPenalty = thirdYin * clamp(Math.max(eThird * 1.2, eTwoThird * 0.9) * 1.2, 0, 0.85);
      harmScore = 0.25 * e1 + 0.26 * e2 + 0.21 * e3 + 0.16 * e4 + 0.12 * e5 - Math.max(octavePenalty, thirdPenalty);
    }
    out.push({ hz, voicing: clamp(yinScore, 0, 1), score: yinScore * 1.15 + harmScore * 0.85 });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, 6);
}

/**
 * First-principles sequence-level Viterbi F0 decoder across each voiced burst:
 *   argmax_{f_{1:T}} [ sum_t E_t(f_t) - lambda * sum_t |log2(f_t / f_{t-1})| ]
 * Eliminates 5ms octave ping-pong (528 <-> 263 Hz) inside dog barks and pitch warble on cat meows
 * while permitting clean resets across silent gaps between separate barks.
 */
function decodePitchViterbi(
  candFrames: PitchCand[][],
  rms: Float32Array,
  maxRms: number,
  fPitchOut: Float32Array,
  fVoicingOut: Float32Array,
  lambda = 1.35,
): void {
  const n = candFrames.length;
  const active = new Uint8Array(n);
  for (let i = 0; i < n; i++) active[i] = rms[i] > maxRms * 0.10 ? 1 : 0;

  let i = 0;
  while (i < n) {
    if (!active[i]) {
      const top = candFrames[i][0];
      fPitchOut[i] = top ? top.hz : 0;
      fVoicingOut[i] = top ? top.voicing : 0;
      i++;
      continue;
    }
    let j = i;
    while (j < n && active[j]) j++;
    const len = j - i;
    const dp: number[][] = new Array(len);
    const back: number[][] = new Array(len);
    for (let t = 0; t < len; t++) {
      const cs = candFrames[i + t];
      dp[t] = new Array(cs.length).fill(-1e9);
      back[t] = new Array(cs.length).fill(0);
      if (t === 0) {
        for (let k = 0; k < cs.length; k++) dp[0][k] = cs[k].score;
      } else {
        const prev = candFrames[i + t - 1];
        for (let k = 0; k < cs.length; k++) {
          const lf = Math.log2(Math.max(20, cs[k].hz));
          let bestVal = -1e9;
          let bestP = 0;
          for (let p = 0; p < prev.length; p++) {
            const plf = Math.log2(Math.max(20, prev[p].hz));
            const jump = Math.abs(lf - plf);
            // Smooth glide up to ~2.5 semitones costs little; octave jumps pay full lambda penalty
            const pen = lambda * jump * (jump > 0.35 ? 1.45 : 0.75);
            const v = dp[t - 1][p] + cs[k].score - pen;
            if (v > bestVal) {
              bestVal = v;
              bestP = p;
            }
          }
          dp[t][k] = bestVal;
          back[t][k] = bestP;
        }
      }
    }
    let bestK = 0;
    for (let k = 1; k < dp[len - 1].length; k++) {
      if (dp[len - 1][k] > dp[len - 1][bestK]) bestK = k;
    }
    for (let t = len - 1; t >= 0; t--) {
      const c = candFrames[i + t][bestK];
      fPitchOut[i + t] = c.hz;
      fVoicingOut[i + t] = c.voicing;
      bestK = back[t][bestK];
    }
    i = j;
  }
}

/** Spectral-peak pitch tracker for high-frequency songbird syrinx calls (900..8800 Hz). */
function detectPitchSpectral(
  mag: Float32Array,
  fs: number,
  nFft: number,
  fMin: number,
  fMax: number,
): { hz: number; voicing: number; biphonic: number } {
  const binHz = fs / nFft;
  const bLo = Math.max(1, Math.floor(fMin / binHz));
  const bHi = Math.min((nFft >> 1) - 2, Math.ceil(fMax / binHz));
  let peakBin = bLo;
  let peakMag = 0;
  const bandMags: number[] = [];
  for (let b = bLo; b <= bHi; b++) {
    const m = mag[b];
    bandMags.push(m);
    if (m > peakMag) {
      peakMag = m;
      peakBin = b;
    }
  }
  if (peakMag <= 1e-8 || bandMags.length === 0) return { hz: 0, voicing: 0, biphonic: 0 };

  // Check if half-frequency subharmonic is strong (avoid tracking 2nd harmonic on buzzy bird calls)
  const halfBin = Math.round(peakBin / 2);
  if (halfBin >= bLo && mag[halfBin] > peakMag * 0.42) {
    peakBin = halfBin;
    peakMag = mag[halfBin];
  }

  // Parabolic interpolation in log-magnitude domain
  const m0 = Math.log(mag[Math.max(1, peakBin - 1)] + 1e-9);
  const m1 = Math.log(peakMag + 1e-9);
  const m2 = Math.log(mag[Math.min((nFft >> 1) - 1, peakBin + 1)] + 1e-9);
  const denom = m0 - 2 * m1 + m2;
  const shift = Math.abs(denom) > 1e-9 ? clamp((0.5 * (m0 - m2)) / denom, -0.5, 0.5) : 0;
  const hz = (peakBin + shift) * binHz;

  // Sweep-invariant tonal SNR: peak magnitude vs median background magnitude in the syrinx band
  bandMags.sort((a, b) => a - b);
  const medMag = bandMags[bandMags.length >> 1] + 1e-9;
  const snrDb = 20 * Math.log10(peakMag / medMag);
  const voicing = clamp((snrDb - 8) / 22, 0, 1);

  // Detect secondary independent peak (for two-voice songbird biphony)
  let secondMag = 0;
  for (let b = bLo; b <= bHi; b++) {
    if (Math.abs(b - peakBin) < 3 || Math.abs(b - peakBin * 2) < 3) continue;
    if (mag[b] > secondMag) secondMag = mag[b];
  }
  const biphonic = clamp(secondMag / Math.max(1e-9, peakMag), 0, 1);
  return { hz, voicing, biphonic };
}

function median3(arr: Float32Array): Float32Array {
  const n = arr.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = arr[Math.max(0, i - 1)];
    const b = arr[i];
    const c = arr[Math.min(n - 1, i + 1)];
    out[i] = a + b + c - Math.min(a, b, c) - Math.max(a, b, c);
  }
  return out;
}

function weightedMedian(values: number[], weights: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const pairs = values
    .map((v, i) => ({ v, w: Math.max(0, weights[i] ?? 0) }))
    .filter((p) => Number.isFinite(p.v) && p.w > 0)
    .sort((a, b) => a.v - b.v);
  if (pairs.length === 0) return fallback;
  const total = pairs.reduce((s, p) => s + p.w, 0);
  let acc = 0;
  for (const p of pairs) {
    acc += p.w;
    if (acc >= total * 0.5) return p.v;
  }
  return pairs[pairs.length - 1].v;
}

/** Detect 18..36 Hz purr amplitude modulation in frame RMS envelope (100 Hz frame rate). */
function detectPurrModulation(rms: Float32Array, frameHz: number): { strength: number; rateHz: number } {
  if (rms.length < 24) return { strength: 0, rateHz: 26 };
  let mean = 0;
  for (let i = 0; i < rms.length; i++) mean += rms[i];
  mean /= rms.length;
  let denom = 0;
  for (let i = 0; i < rms.length; i++) {
    const d = rms[i] - mean;
    denom += d * d;
  }
  if (denom < 1e-10) return { strength: 0, rateHz: 26 };
  const minLag = Math.max(2, Math.floor(frameHz / 36));
  const maxLag = Math.min(rms.length >> 1, Math.ceil(frameHz / 18));
  let bestCorr = 0;
  let bestLag = 4;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i < rms.length - lag; i++) {
      s += (rms[i] - mean) * (rms[i + lag] - mean);
    }
    const c = s / denom;
    if (c > bestCorr) {
      bestCorr = c;
      bestLag = lag;
    }
  }
  return { strength: clamp(bestCorr, 0, 1), rateHz: clamp(frameHz / bestLag, 18, 36) };
}

interface DenseFrame {
  t: number;
  gate: number;
  pitch: number;
  primary: number;
  secondary: number;
  extra: Record<string, number>;
}

/** Multi-channel Douglas-Peucker simplification keeping sharpest pitch/gate/articulation points. */
function simplifyFrames(frames: DenseFrame[], logF0Min: number, logF0Span: number, maxKeys = 44): DenseFrame[] {
  const n = frames.length;
  if (n <= 2) return frames.slice();

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  // Always preserve sharp gate onset/offset transitions, silence valley bottoms, and local burst peaks
  // so multi-bark & multi-chirp gaps stay razor-sharp without residual voicing.
  for (let i = 1; i < n - 1; i++) {
    const prev = frames[i - 1].gate;
    const cur = frames[i].gate;
    const next = frames[i + 1].gate;
    const isOnset = prev < 0.05 && cur >= 0.14;
    const isOffset = cur >= 0.14 && next < 0.05;
    const isSilentEdge = (cur < 0.03 && (prev >= 0.12 || next >= 0.12));
    const isLocalPeak = cur > 0.32 && cur >= prev && cur > next && cur - Math.min(prev, next) > 0.06;
    if (isOnset || isOffset || isSilentEdge || isLocalPeak) {
      keep[i] = 1;
    }
  }

  const dist = (i: number, a: number, b: number): number => {
    const fa = frames[a];
    const fb = frames[b];
    const fi = frames[i];
    // Never waste keyframes on silent interior room-noise jitter
    if (fi.gate < 0.02 && fa.gate < 0.02 && fb.gate < 0.02) return 0;
    const span = Math.max(1e-6, fb.t - fa.t);
    const u = (fi.t - fa.t) / span;
    const dGate = Math.abs(fi.gate - (fa.gate + (fb.gate - fa.gate) * u)) * 1.65;
    const la = Math.log(Math.max(20, fa.pitch));
    const lb = Math.log(Math.max(20, fb.pitch));
    const li = Math.log(Math.max(20, fi.pitch));
    const dPitch = (Math.abs(li - (la + (lb - la) * u)) / Math.max(0.25, logF0Span)) * (0.35 + 1.55 * fi.gate);
    const dPrim = Math.abs(fi.primary - (fa.primary + (fb.primary - fa.primary) * u)) * 0.85;
    const dSec = Math.abs(fi.secondary - (fa.secondary + (fb.secondary - fa.secondary) * u)) * 0.75;
    return Math.max(dGate, dPitch, dPrim, dSec);
  };

  let keptCount = 0;
  for (let i = 0; i < n; i++) keptCount += keep[i];

  // Iteratively insert the point with maximum deviation across all intervals up to maxKeys
  while (keptCount < maxKeys) {
    let bestIdx = -1;
    let bestErr = 0.032; // tight 3.2% fit for crisp bark bursts & chirp sweeps
    let a = 0;
    for (let b = 1; b < n; b++) {
      if (!keep[b]) continue;
      for (let i = a + 1; i < b; i++) {
        const e = dist(i, a, b);
        if (e > bestErr) {
          bestErr = e;
          bestIdx = i;
        }
      }
      a = b;
    }
    if (bestIdx < 0) break;
    keep[bestIdx] = 1;
    keptCount++;
  }

  const out: DenseFrame[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push(frames[i]);
  }
  if (out.length > maxKeys + 10) {
    const step = (out.length - 1) / (maxKeys - 1);
    const trimmed: DenseFrame[] = [];
    for (let k = 0; k < maxKeys; k++) {
      trimmed.push(out[Math.round(k * step)]);
    }
    return trimmed;
  }
  void logF0Min;
  return out;
}

/**
 * Analyze a real animal recording (`samples` @ `sampleRate`) for the chosen species (`wolf`, `cat`,
 * or `songbird`), returning BOTH a static `CreatureBodyProfile` and an editable `CallKey[]` plan.
 */
export function extractAnimalClone(
  rawSamples: Float32Array,
  sampleRate: number,
  speciesId: CloneSpeciesId,
): ExtractedAnimalClone {
  const ref = SPECIES_REFS[speciesId];
  const fs = 24000;
  const xFull = resampleTo24k(rawSamples, sampleRate);

  // DC remove + peak normalize
  let mean = 0;
  for (let i = 0; i < xFull.length; i++) mean += xFull[i];
  mean /= Math.max(1, xFull.length);
  let peak = 0;
  for (let i = 0; i < xFull.length; i++) {
    const v = xFull[i] - mean;
    xFull[i] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const inv = 0.92 / peak;
    for (let i = 0; i < xFull.length; i++) xFull[i] *= inv;
  }

  // 5 ms hop for crisp dog bark attacks; 10 ms for cat meows & fluid songbird chirps (avoids rapid labia re-ignition clicks)
  const hop = speciesId === "wolf" ? 120 : 240;
  // Songbird rapid FM chirps (45 ms) need a sharper 512-pt (21 ms) window; mammals use 1024-pt (43 ms)
  const nFft = speciesId === "songbird" ? 512 : 1024;
  const nRawFrames = Math.max(1, Math.floor((xFull.length - hop) / hop));
  const rawRms = new Float32Array(nRawFrames);
  let maxRms = 1e-6;
  for (let f = 0; f < nRawFrames; f++) {
    const s0 = f * hop;
    let e = 0;
    for (let k = 0; k < hop && s0 + k < xFull.length; k++) {
      const v = xFull[s0 + k];
      e += v * v;
    }
    const r = Math.sqrt(e / hop);
    rawRms[f] = r;
    if (r > maxRms) maxRms = r;
  }

  const vadThresh = maxRms * 0.025;
  let firstActive = 0;
  let lastActive = nRawFrames - 1;
  while (firstActive < nRawFrames - 1 && rawRms[firstActive] < vadThresh) firstActive++;
  while (lastActive > firstActive && rawRms[lastActive] < vadThresh) lastActive--;
  const padFrames = 4; // 40 ms lead/tail
  // Preserve natural short lead-in (<= 0.35 s) so cloned clips stay time-aligned with real recordings;
  // only trim long leading silence > 0.35 s.
  const leadSec = (firstActive * hop) / fs;
  const trimStart = leadSec <= 0.35 ? 0 : Math.max(0, (firstActive - padFrames) * hop);
  const maxSamples = Math.floor(4.0 * fs);
  const trimEnd = Math.min(xFull.length, Math.max(trimStart + nFft, Math.min((lastActive + padFrames + 1) * hop, trimStart + maxSamples)));
  const x = xFull.subarray(trimStart, trimEnd);
  const duration = Math.max(0.12, x.length / fs);

  // Extract 32-dim CHBC0004 reference timbre embedding & 12-band active-frame LTAS directly from trimmed 24 kHz audio
  const refEmb = extractRefTimbreEmb(x);
  const refLtas12 = computeFineLtas12(x);

  // Build Hann window + frame analysis
  const hann = new Float32Array(nFft);
  for (let i = 0; i < nFft; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (nFft - 1)));
  const nFrames = Math.max(3, Math.floor(Math.max(1, x.length - nFft) / hop) + 1);
  const re = new Float32Array(nFft);
  const im = new Float32Array(nFft);
  const mag = new Float32Array((nFft >> 1) + 1);

  const fRms = new Float32Array(nFrames);
  const fPitch = new Float32Array(nFrames);
  const fVoicing = new Float32Array(nFrames);
  const fCentroid = new Float32Array(nFrames);
  const fFlatness = new Float32Array(nFrames);
  const fHiRatio = new Float32Array(nFrames);
  const fBiphonic = new Float32Array(nFrames);
  const fFlux = new Float32Array(nFrames);
  const fVowelRatio = new Float32Array(nFrames);
  const prevMag = new Float32Array((nFft >> 1) + 1);
  const pitchCandFrames: PitchCand[][] = speciesId === "songbird" ? [] : new Array(nFrames);
  const binHz = fs / nFft;

  let frameMaxRms = 1e-6;
  for (let fi = 0; fi < nFrames; fi++) {
    const s0 = fi * hop;
    let e = 0;
    for (let k = 0; k < nFft; k++) {
      const sample = s0 + k < x.length ? x[s0 + k] : 0;
      e += sample * sample;
      re[k] = sample * hann[k];
      im[k] = 0;
    }
    const rms = Math.sqrt(e / nFft);
    fRms[fi] = rms;
    if (rms > frameMaxRms) frameMaxRms = rms;

    fftRadix2(re, im);
    let sumMag = 0;
    let sumFreqMag = 0;
    let sumLog = 0;
    let hiMag = 0;
    let f1Band = 0;
    let f2Band = 0;
    let fluxAcc = 0;
    const half = nFft >> 1;
    for (let b = 1; b <= half; b++) {
      const m = Math.hypot(re[b], im[b]);
      const dm = m - prevMag[b];
      if (dm > 0) fluxAcc += dm;
      prevMag[b] = m;
      mag[b] = m;
      sumMag += m;
      const hz = b * binHz;
      sumFreqMag += hz * m;
      sumLog += Math.log(m + 1e-9);
      if (hz >= 2500) hiMag += m;
      if (hz >= 450 && hz <= 1450) f1Band += m * m;
      else if (hz >= 1550 && hz <= 3800) f2Band += m * m;
    }
    fFlux[fi] = sumMag > 1e-8 ? clamp(fluxAcc / sumMag, 0, 1.5) : 0;
    // Log F2/F1 formant ratio (dB) drives true feline "ee <-> aa <-> oo" mouth/vowel glide
    fVowelRatio[fi] = 10 * Math.log10((f2Band + 1e-9) / (f1Band + 1e-9));
    fCentroid[fi] = sumMag > 1e-8 ? sumFreqMag / sumMag : ref.nominalCentroid;
    const geomMean = Math.exp(sumLog / half);
    const arithMean = sumMag / half;
    fFlatness[fi] = arithMean > 1e-9 ? clamp(geomMean / arithMean, 0, 1) : 0;
    fHiRatio[fi] = sumMag > 1e-8 ? clamp(hiMag / sumMag, 0, 1) : 0;

    if (speciesId === "songbird") {
      const sp = detectPitchSpectral(mag, fs, nFft, ref.f0Min, ref.f0Max);
      fPitch[fi] = sp.hz;
      fVoicing[fi] = sp.voicing;
      fBiphonic[fi] = sp.biphonic;
    } else {
      pitchCandFrames[fi] = extractPitchCandsYin(x, s0, Math.min(nFft, x.length - s0), fs, ref.f0Min, ref.f0Max, mag, nFft);
    }
  }

  // Sequence-level Viterbi F0 decoding across voiced events on mammals (eliminates mid-bark octave ping-pong!)
  if (speciesId !== "songbird") {
    decodePitchViterbi(pitchCandFrames, fRms, frameMaxRms, fPitch, fVoicing);
  }

  // Smooth pitch contour (3-frame median) + harmonic de-glitching around medianF0
  const pitchMed = median3(fPitch);
  const fGate = new Float32Array(nFrames);
  const activeF0s: number[] = [];
  const activeWeights: number[] = [];
  const activeCentroids: number[] = [];
  let voicedFrames = 0;
  let activeFrames = 0;
  let roughnessSum = 0;
  let hiHissFrames = 0;

  for (let fi = 0; fi < nFrames; fi++) {
    // Crisp noise-gate floor while preserving expressive descending meow/bark tails
    const gFloor = speciesId === "cat" ? 0.045 : 0.065;
    const gRaw = clamp((fRms[fi] / frameMaxRms - gFloor) / (1.0 - gFloor), 0, 1);
    fGate[fi] = gRaw < 0.015 ? 0 : Math.pow(gRaw, speciesId === "wolf" ? 0.72 : 0.76);
    if (fGate[fi] > 0.14) {
      activeFrames++;
      activeCentroids.push(fCentroid[fi]);
      const aper = clamp(1 - fVoicing[fi] + 0.5 * fFlatness[fi], 0, 1);
      roughnessSum += aper;
      if (fVoicing[fi] > 0.30 && pitchMed[fi] >= ref.f0Min && pitchMed[fi] <= ref.f0Max) {
        voicedFrames++;
        activeF0s.push(pitchMed[fi]);
        activeWeights.push(fGate[fi] * fVoicing[fi]);
      }
      if (fHiRatio[fi] > 0.42 && fVoicing[fi] < 0.35) hiHissFrames++;
    }
  }

  const medianF0 = clamp(weightedMedian(activeF0s, activeWeights, ref.nominalPitch), ref.f0Min, ref.f0Max);
  const medianCentroid = weightedMedian(
    activeCentroids,
    activeCentroids.map(() => 1),
    ref.nominalCentroid,
  );
  const voicedRatio = activeFrames > 0 ? voicedFrames / activeFrames : 0;
  const meanRough = activeFrames > 0 ? roughnessSum / activeFrames : ref.nominalRough;
  const purrDet = speciesId === "cat" ? detectPurrModulation(fRms, fs / hop) : { strength: 0, rateHz: 26 };
  const isCatHiss = speciesId === "cat" && activeFrames > 0 && hiHissFrames / activeFrames > 0.55 && voicedRatio < 0.35;
  const isCatPurr = speciesId === "cat" && purrDet.strength > 0.38 && medianCentroid < 1050 && voicedRatio < 0.45;

  // Fold occasional 2x/3x harmonic lock-ons back toward medianF0 on mammals
  if (speciesId !== "songbird") {
    for (let fi = 0; fi < nFrames; fi++) {
      let p = pitchMed[fi];
      if (p > medianF0 * 1.75) {
        const halfP = p * 0.5;
        const thirdP = p / 3;
        if (Math.abs(Math.log2(halfP / medianF0)) < 0.48 && halfP >= ref.f0Min) p = halfP;
        else if (Math.abs(Math.log2(thirdP / medianF0)) < 0.48 && thirdP >= ref.f0Min) p = thirdP;
        pitchMed[fi] = p;
      }
    }
  }

  // Fill unvoiced/silent frames smoothly while guarding low-SNR tails against spurious pitch jumps
  const cleanPitch = new Float32Array(nFrames);
  let lastGood = medianF0;
  const pAlpha = speciesId === "songbird" ? 0.52 : 0.68;
  const relGateMin = speciesId === "cat" ? 0.18 : 0.16;
  const relVoicMin = speciesId === "cat" ? 0.32 : 0.30;
  for (let fi = 0; fi < nFrames; fi++) {
    const pCand = pitchMed[fi];
    const inRange = pCand >= ref.f0Min && pCand <= ref.f0Max;
    const tailJump = fGate[fi] < 0.30 && inRange && Math.abs(Math.log2(pCand / Math.max(20, lastGood))) > 0.22;
    const reliable = fGate[fi] > relGateMin && fVoicing[fi] > relVoicMin && inRange && !tailJump;
    if (reliable) {
      lastGood = Math.exp(Math.log(lastGood) * (1 - pAlpha) + Math.log(pCand) * pAlpha);
      cleanPitch[fi] = lastGood;
    } else {
      cleanPitch[fi] = lastGood * (fGate[fi] > 0.03 ? 0.97 : 1.0);
    }
  }
  // Backward fill leading frames before first reliable voiced frame
  let nextGood = medianF0;
  for (let fi = nFrames - 1; fi >= 0; fi--) {
    if (fGate[fi] > relGateMin && fVoicing[fi] > relVoicMin && pitchMed[fi] >= ref.f0Min && pitchMed[fi] <= ref.f0Max) {
      nextGood = cleanPitch[fi];
    } else if (fi < nFrames / 3) {
      cleanPitch[fi] = nextGood;
    }
  }

  // ── 1. First-Principles Physical Anatomy & Reference Timbre Profile ───────────────────
  // Individual spectral coloration is owned by CHBC0004 `refEmb[32]` (plus optional clean
  // closed-loop residual `fineEqDb`), retiring all hardcoded `nominalLtas` / open-loop EQ hacks!
  // Segment active vocal bursts (RMS > 14% peak, bridging <55 ms micro-dips, keeping >=35 ms)
  // so multi-bark dog recordings (>1.25s) are ALWAYS recognized as barks rather than wolf howls.
  const frameSec = hop / fs;
  const gapMergeFrames = Math.max(1, Math.round(0.055 / frameSec));
  const minBurstFrames = Math.max(1, Math.round(0.035 / frameSec));
  const burstDursSec: number[] = [];
  const activeFluxes: number[] = [];
  for (let fi = 0; fi < nFrames; fi++) {
    if (fRms[fi] > frameMaxRms * 0.14) activeFluxes.push(fFlux[fi]);
  }
  activeFluxes.sort((a, b) => a - b);
  const p90Flux = activeFluxes.length > 0 ? activeFluxes[Math.floor(activeFluxes.length * 0.9)] : 0;
  for (let fi = 0; fi < nFrames; ) {
    if (fRms[fi] > frameMaxRms * 0.14) {
      let fj = fi + 1;
      while (fj < nFrames) {
        if (fRms[fj] > frameMaxRms * 0.14) {
          fj++;
          continue;
        }
        let bridged = false;
        for (let k = 1; k <= gapMergeFrames && fj + k < nFrames; k++) {
          if (fRms[fj + k] > frameMaxRms * 0.14) {
            fj += k;
            bridged = true;
            break;
          }
        }
        if (!bridged) break;
      }
      if (fj - fi >= minBurstFrames) {
        burstDursSec.push((fj - fi) * frameSec);
      }
      fi = fj;
    } else {
      fi++;
    }
  }
  const sortedBursts = [...burstDursSec].sort((a, b) => a - b);
  const maxBurstSec = sortedBursts.length > 0 ? sortedBursts[sortedBursts.length - 1] : duration;
  const medBurstSec = sortedBursts.length > 0 ? sortedBursts[sortedBursts.length >> 1] : duration;

  const isCanineBark =
    speciesId === "wolf" &&
    (burstDursSec.length >= 2 || maxBurstSec < 0.58 || medBurstSec < 0.48 || p90Flux > 0.24 || meanRough > 0.34);
  const effNominalCent = isCanineBark ? 1050 : ref.nominalCentroid;
  const effNominalPitch =
    speciesId === "wolf" ? (isCanineBark ? 255 : 465) : ref.nominalPitch;

  // Clean physical allometry: scale airway tract length from centroid & pitch register only
  const centRatio = effNominalCent / Math.max(200, medianCentroid);
  const pitchScale = roundN(clamp(medianF0 / effNominalPitch, 0.45, 2.15), 3);
  const centTract = Math.pow(centRatio, speciesId === "wolf" ? 1.12 : 0.62);
  const pitchTract = Math.pow(effNominalPitch / Math.max(80, medianF0), speciesId === "wolf" ? 0.90 : 0.42);
  const rawTract =
    speciesId === "cat"
      ? 0.58 * centTract + 0.42 * pitchTract
      : speciesId === "wolf"
        ? 0.68 * centTract + 0.32 * pitchTract
        : centTract;
  const tractScale = roundN(
    speciesId === "cat" ? clamp(rawTract, 0.60, 1.32) : clamp(rawTract, 0.42, 1.44),
    3,
  );
  const softness =
    speciesId === "songbird"
      ? roundN(clamp(0.36 * voicedRatio - 0.14 * (meanRough - 0.25), -0.10, 0.40), 3)
      : 0.0;

  const body: CreatureBodyProfile = {
    tractScale,
    muzzleRatio: 1.0,
    pitchScale,
    brightnessDb: 0.0,
    roughnessBias: 0.0,
    nasalBias: 0.0,
    softness,
    eqGainsDb: [0, 0, 0, 0, 0, 0],
    fineEqDb: new Array(12).fill(0),
    refEmb,
  };
  const matched = matchClosestBreed(speciesId, body);

  // ── 2. Build Dense Time-Varying Parameter Frames → Simplify to Editable CallKey[] ───────
  const dense: DenseFrame[] = [];
  for (let fi = 0; fi < nFrames; fi++) {
    const t = (fi * hop) / fs;
    const g = fGate[fi];
    const p = clamp(cleanPitch[fi], ref.f0Min, ref.f0Max);
    const cent = fCentroid[fi];
    const flat = fFlatness[fi];
    const voic = fVoicing[fi];
    const flux = fFlux[fi];

    if (speciesId === "wolf") {
      // Crisp canine bark & growl trajectories: rapid pressure/jaw snap with voiced-grit
      // roughness (0.16..0.72) so short barks preserve a forceful voiced core beneath throaty grit.
      const onsetKick = isCanineBark ? clamp((flux - 0.18) * 1.35, 0, 1) * g : 0;
      const smallDog = clamp((p - 460) / 320, 0, 1);
      const aper = clamp(1 - voic + 0.26 * flat, 0, 1);
      const mouth = isCanineBark
        ? clamp(0.24 + 0.50 * Math.pow(g, 0.74) + 0.14 * clamp((cent - 580) / 1900, 0, 1) + 0.10 * onsetKick, 0.16, 0.92)
        : clamp(0.18 + 0.28 * g + 0.14 * clamp((cent - 600) / 2000, 0, 1), 0.14, 0.62);
      const rough = isCanineBark
        ? clamp((0.24 - 0.08 * smallDog) + (0.40 - 0.12 * smallDog) * aper + 0.12 * onsetKick, 0.14, 0.70 - 0.14 * smallDog)
        : clamp(0.06 + 0.28 * aper, 0.04, 0.42);
      const tongue = isCanineBark
        ? clamp(0.18 + 0.46 * g + 0.22 * clamp((cent - 620) / 1800, 0, 1), 0.14, 0.88)
        : clamp(0.14 + 0.35 * clamp((cent - 650) / 1850, 0, 1), 0.10, 0.55);
      const nasal = isCanineBark
        ? clamp(0.10 - 0.05 * smallDog + 0.10 * clamp((cent - 900) / 1800, 0, 1), 0.04, 0.24)
        : clamp(0.10 + 0.20 * (1 - rough) * clamp((p - 460) / 550, 0, 1), 0.06, 0.32);
      const pHi = isCanineBark ? 27.0 - 2.0 * smallDog : 16.0;
      const pressure = clamp(ref.pressureLo + (pHi - ref.pressureLo) * Math.pow(g, 0.68) + 2.0 * onsetKick, ref.pressureLo, 27.8);
      dense.push({
        t,
        gate: g,
        pitch: p,
        primary: mouth,
        secondary: rough,
        extra: { mouth, rough, tongue, nasal, pressure },
      });
    } else if (speciesId === "cat") {
      const hissFrame = isCatHiss || (fHiRatio[fi] > 0.46 && voic < 0.30 && g > 0.15) ? clamp(0.65 + 0.35 * fHiRatio[fi], 0, 1) : 0;
      const purrFrame = isCatPurr ? 0.95 : purrDet.strength > 0.45 && cent < 1150 && p < 420 && g > 0.15 ? 0.48 : 0;
      // Sweet modal feline vowel glide ('m -> ee -> aa -> ow') without overblowing into metallic rasp
      const vowel = clamp(0.66 - fVowelRatio[fi] * 0.030, 0.18, 0.90);
      const gHold = Math.pow(g, 0.78);
      const mouth = hissFrame > 0.4 ? 0.78 : purrFrame > 0.7 ? 0.04 : clamp(0.10 + 0.44 * gHold + 0.15 * (1 - vowel), 0.10, 0.74);
      const nasal = hissFrame > 0.4 ? 0.02 : purrFrame > 0.7 ? 0.85 : clamp(0.22 + 0.52 * (1 - mouth), 0.14, 0.88);
      const pressure = clamp(ref.pressureLo + (13.4 - ref.pressureLo) * gHold, ref.pressureLo, 13.6);
      dense.push({
        t,
        gate: g,
        pitch: p,
        primary: mouth,
        secondary: vowel,
        extra: {
          mouth,
          vowel,
          nasal,
          hiss: hissFrame,
          purr: purrFrame,
          purrRate: purrFrame > 0.05 ? purrDet.rateHz : 26.0,
          pressure,
        },
      });
    } else {
      // songbird: pure liquid whistling chirps (low drive, high OEC purity, smooth open beak gape,
      // keeping 34 simplified keys so rapid chirps never fragment into dry clicking!)
      const drive = clamp(0.08 + 0.22 * clamp((1 - voic) * 0.60 + 0.50 * flat, 0, 1), 0.06, 0.36);
      const purity = clamp(0.96 - drive * 0.34, 0.68, 0.96);
      const gape = clamp(0.32 + 0.28 * g + 0.16 * clamp((p - 1400) / 4600, 0, 1), 0.22, 0.78);
      const voices = fBiphonic[fi] > 0.44 ? 0.5 : 0.22;
      const pressure = ref.pressureLo + (ref.pressureHi - ref.pressureLo) * g;
      dense.push({
        t,
        gate: g,
        pitch: p,
        primary: gape,
        secondary: drive,
        extra: {
          gape,
          drive,
          purity,
          voices,
          tension: clamp(0.28 + 0.18 * purity, 0.22, 0.50),
          pressure,
        },
      });
    }
  }

  const maxKeys =
    speciesId === "songbird" ? 34 : Math.min(72, Math.max(44, Math.round(duration * 26)));
  const simplified = simplifyFrames(
    dense,
    Math.log(ref.f0Min),
    Math.log(ref.f0Max / ref.f0Min),
    maxKeys,
  );

  const keys: CallKey[] = simplified.map((f, idx) => {
    const gVal = roundN(idx === 0 || idx === simplified.length - 1 ? 0 : f.gate, 3);
    const v: Record<string, number> = {
      gate: gVal,
      pitch: roundN(f.pitch, 1),
    };
    for (const [k, val] of Object.entries(f.extra)) {
      v[k] = roundN(val, 3);
    }
    // Use linear ramp across silence boundaries so swells/decays stay faithful instead of lagging concavely
    const prevGate = idx > 0 ? (idx - 1 === 0 ? 0 : simplified[idx - 1].gate) : 0;
    const curve = idx === 0 ? undefined : prevGate < 0.08 || gVal < 0.08 ? ("lin" as const) : ("exp" as const);
    return {
      t: roundN(f.t, 3),
      v,
      ...(curve ? { curve } : {}),
    };
  });

  // Ensure clean start at t=0 and clean gate=0 release tail
  if (keys.length > 0) {
    keys[0].t = 0;
    keys[0].v.gate = 0;
    const last = keys[keys.length - 1];
    if (last.v.gate > 0.02) {
      keys.push({
        t: roundN(last.t + 0.05, 3),
        v: { ...last.v, gate: 0 },
        curve: "exp",
      });
    }
  }

  // Compact 96-bar waveform amplitude preview for the visual timeline backdrop (zero raw audio!)
  const peakBars = 96;
  const wavePeaks: number[] = new Array(peakBars);
  for (let i = 0; i < peakBars; i++) {
    const a = Math.floor((i * x.length) / peakBars);
    const b = Math.max(a + 1, Math.floor(((i + 1) * x.length) / peakBars));
    let m = 0;
    for (let k = a; k < b && k < x.length; k++) {
      const av = Math.abs(x[k]);
      if (av > m) m = av;
    }
    wavePeaks[i] = roundN(m, 3);
  }

  const detectedRegime = isCatHiss
    ? "hiss"
    : isCatPurr
      ? "purr"
      : speciesId === "wolf"
        ? isCanineBark || meanRough > 0.45
          ? "bark/growl"
          : "howl/whine"
        : speciesId === "songbird"
          ? meanRough > 0.48
            ? "buzz"
            : "chirp/flute"
          : "meow";

  return {
    speciesId,
    body,
    call: {
      pitchRef: roundN(medianF0, 1),
      duration: roundN(keys.length > 0 ? keys[keys.length - 1].t : duration, 3),
      keys,
      wavePeaks,
    },
    diagnostics: {
      voicedRatio: roundN(voicedRatio, 2),
      medianF0Hz: roundN(medianF0, 1),
      centroidHz: roundN(medianCentroid, 0),
      trimmedDurationSec: roundN(duration, 2),
      detectedRegime,
      matchedBreedId: matched.breed.id,
      matchedBreedConfidence: matched.confidence,
      refLtas12,
    },
  };
}

/**
 * Compute the 12-band log-spaced active-frame LTAS (dB, zero-mean) on 24 kHz mono PCM,
 * matching Rust `compute_fine_ltas12` for closed-loop browser timbre matching.
 */
export function computeFineLtas12(pcm24: Float32Array): number[] {
  const nFft = 1024;
  const hop = 240;
  const fs = 24000;
  const half = nFft >> 1;
  const binHz = fs / nFft;
  if (pcm24.length < 256) return new Array(12).fill(0);

  const nFrames = pcm24.length >= nFft ? Math.floor((pcm24.length - nFft) / hop) + 1 : 1;
  const hann = new Float32Array(nFft);
  for (let i = 0; i < nFft; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (nFft - 1)));

  const rmsArr = new Float32Array(nFrames);
  let maxRms = 0;
  for (let fi = 0; fi < nFrames; fi++) {
    const s0 = fi * hop;
    let e = 0;
    for (let k = 0; k < nFft; k++) {
      const v = s0 + k < pcm24.length ? pcm24[s0 + k] : 0;
      e += v * v;
    }
    const r = Math.sqrt(e / nFft);
    rmsArr[fi] = r;
    if (r > maxRms) maxRms = r;
  }
  if (maxRms <= 1e-6) return new Array(12).fill(0);

  const thresh = maxRms * 0.14;
  const re = new Float32Array(nFft);
  const im = new Float32Array(nFft);
  const power = new Float64Array(12);
  let wSum = 0;
  for (let fi = 0; fi < nFrames; fi++) {
    if (rmsArr[fi] < thresh) continue;
    const s0 = fi * hop;
    for (let k = 0; k < nFft; k++) {
      re[k] = (s0 + k < pcm24.length ? pcm24[s0 + k] : 0) * hann[k];
      im[k] = 0;
    }
    fftRadix2(re, im);
    const w = rmsArr[fi] * rmsArr[fi];
    wSum += w;
    for (let bi = 0; bi < 12; bi++) {
      const bLo = clamp(Math.floor(CREATURE_FINE_EQ_EDGES_HZ[bi] / binHz), 1, half);
      const bHi = clamp(Math.ceil(CREATURE_FINE_EQ_EDGES_HZ[bi + 1] / binHz), bLo, half);
      let bp = 0;
      for (let b = bLo; b <= bHi; b++) bp += re[b] * re[b] + im[b] * im[b];
      power[bi] += w * (bp / Math.max(1, bHi - bLo + 1));
    }
  }
  if (wSum <= 1e-12) return new Array(12).fill(0);
  const db = new Array<number>(12);
  let avg = 0;
  for (let bi = 0; bi < 12; bi++) {
    db[bi] = 10 * Math.log10(power[bi] / wSum + 1e-12);
    avg += db[bi];
  }
  avg /= 12;
  for (let bi = 0; bi < 12; bi++) db[bi] = roundN(db[bi] - avg, 2);
  return db;
}

/**
 * Extract the exact 32-dim biological Reference Timbre Embedding (`CHBC0004`) from 24 kHz mono PCM,
 * matching Python `train_bio_cavity_v10_chbc4.py::extract_ref_timbre_emb_np`.
 */
export function extractRefTimbreEmb(pcm24: Float32Array): number[] {
  const out = new Array<number>(BIO_REF_EMB_DIM).fill(0);
  if (pcm24.length < 256) return out;
  const x = new Float32Array(pcm24.length);
  let mean = 0;
  for (let i = 0; i < pcm24.length; i++) mean += pcm24[i];
  mean /= pcm24.length;
  let pk = 0;
  for (let i = 0; i < pcm24.length; i++) {
    const v = pcm24[i] - mean;
    x[i] = v;
    const av = Math.abs(v);
    if (av > pk) pk = av;
  }
  if (pk > 1e-6) {
    const inv = 0.92 / pk;
    for (let i = 0; i < x.length; i++) x[i] *= inv;
  }

  const nFft = 1024;
  const hop = 240;
  const fs = 24000;
  const half = nFft >> 1;
  const binHz = fs / nFft;
  const nFrames = x.length >= nFft ? Math.floor((x.length - nFft) / hop) + 1 : 1;
  const hann = new Float32Array(nFft);
  for (let i = 0; i < nFft; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (nFft - 1)));

  const rmsArr = new Float32Array(nFrames);
  const mags: Float32Array[] = new Array(nFrames);
  const re = new Float32Array(nFft);
  const im = new Float32Array(nFft);
  let maxRms = 0;
  for (let fi = 0; fi < nFrames; fi++) {
    const s0 = fi * hop;
    let e = 0;
    for (let k = 0; k < nFft; k++) {
      const v = s0 + k < x.length ? x[s0 + k] : 0;
      e += v * v;
      re[k] = v * hann[k];
      im[k] = 0;
    }
    const r = Math.sqrt(e / nFft + 1e-16);
    rmsArr[fi] = r;
    if (r > maxRms) maxRms = r;
    fftRadix2(re, im);
    const mag = new Float32Array(half + 1);
    for (let b = 0; b <= half; b++) mag[b] = Math.hypot(re[b], im[b]);
    mags[fi] = mag;
  }
  if (maxRms <= 1e-6) return out;

  const thresh = maxRms * 0.14;
  const activeIdx: number[] = [];
  for (let fi = 0; fi < nFrames; fi++) {
    if (rmsArr[fi] > thresh) activeIdx.push(fi);
  }
  if (activeIdx.length === 0) {
    const sorted = Array.from(rmsArr).sort((a, b) => a - b);
    const p75 = sorted[Math.floor(sorted.length * 0.75)] ?? 0;
    for (let fi = 0; fi < nFrames; fi++) if (rmsArr[fi] >= p75) activeIdx.push(fi);
  }

  // 24 log-spaced edges from 50 Hz to 11500 Hz
  const edges24 = new Float64Array(25);
  const ratio = 11500.0 / 50.0;
  for (let k = 0; k <= 24; k++) edges24[k] = 50.0 * Math.pow(ratio, k / 24);

  const ltasPow = new Float64Array(24);
  let wSum = 0;
  let centSum = 0;
  let flatSum = 0;
  const actFlux: number[] = [];

  for (const fi of activeIdx) {
    const mag = mags[fi];
    const w = rmsArr[fi] * rmsArr[fi];
    wSum += w;
    for (let k = 0; k < 24; k++) {
      const bLo = clamp(Math.floor(edges24[k] / binHz), 1, half);
      const bHi = clamp(Math.ceil(edges24[k + 1] / binHz), bLo, half);
      let bp = 0;
      for (let b = bLo; b <= bHi; b++) bp += mag[b] * mag[b];
      ltasPow[k] += w * (bp / Math.max(1, bHi - bLo + 1));
    }
    let sumM = 1e-9;
    let sumFM = 0;
    let sumLog = 0;
    for (let b = 1; b <= half; b++) {
      const m = mag[b];
      sumM += m;
      sumFM += b * binHz * m;
      sumLog += Math.log(m + 1e-9);
    }
    centSum += w * (sumFM / sumM);
    const geom = Math.exp(sumLog / half);
    const arith = sumM / half;
    flatSum += w * clamp(geom / (arith + 1e-9), 0, 1);

    let fl = 0;
    if (fi > 0) {
      const prev = mags[fi - 1];
      let dmSum = 0;
      for (let b = 1; b <= half; b++) {
        const dm = mag[b] - prev[b];
        if (dm > 0) dmSum += dm;
      }
      fl = clamp(dmSum / sumM, 0, 1.5);
    }
    actFlux.push(fl);
  }
  wSum += 1e-12;
  const db = new Float64Array(24);
  let peakDb = -1e9;
  for (let k = 0; k < 24; k++) {
    db[k] = 10 * Math.log10(ltasPow[k] / wSum + 1e-12);
    if (db[k] > peakDb) peakDb = db[k];
  }
  // Floor dead/bandlimited bands at peak - 36 dB BEFORE centering so narrowband/phone recordings
  // never shift vocal-band features out-of-distribution (matches Python `extract_ref_timbre_emb_np`).
  const floorDb = peakDb - 36.0;
  let avg = 0;
  for (let k = 0; k < 24; k++) {
    if (db[k] < floorDb) db[k] = floorDb;
    avg += db[k];
  }
  avg /= 24;
  const z = new Float64Array(24);
  for (let k = 0; k < 24; k++) z[k] = db[k] - avg;

  const meanRange = (a: number, b: number) => {
    let s = 0;
    for (let k = a; k < b; k++) s += z[k];
    return s / Math.max(1, b - a);
  };
  actFlux.sort((a, b) => a - b);
  const p90Flux = actFlux.length > 0 ? actFlux[Math.min(actFlux.length - 1, Math.floor(actFlux.length * 0.9))] : 0;
  const meanCent = centSum / wSum;
  const meanFlat = flatSum / wSum;

  for (let k = 0; k < 24; k++) out[k] = roundN(clamp(z[k] / 14.0, -2.5, 2.5), 4);
  out[24] = roundN(clamp(Math.log(Math.max(120, meanCent) / 1000.0) / 1.5, -2.0, 2.0), 4);
  out[25] = roundN(clamp((meanFlat - 0.08) / 0.12, -2.0, 2.5), 4);
  out[26] = roundN(clamp((meanRange(14, 24) - meanRange(2, 14)) / 12.0, -2.5, 2.5), 4);
  out[27] = roundN(clamp((p90Flux - 0.20) / 0.25, -1.5, 2.5), 4);
  out[28] = roundN(clamp(meanRange(0, 9) / 12.0, -2.5, 2.5), 4);
  out[29] = roundN(clamp(meanRange(12, 18) / 12.0, -2.5, 2.5), 4);
  out[30] = roundN(clamp(meanRange(18, 23) / 12.0, -2.5, 2.5), 4);
  out[31] = 1.0;
  return out;
}

/**
 * Closed-loop browser analysis-by-synthesis refinement: given the real recording's 12-band LTAS
 * and the actual synthesized preview's 12-band LTAS (after FDTD + CHBC0004 Bio-Cavity), compute
 * smooth, bounded, sub-F0-safe residual `fineEqDb` gains so the cloned voice closely matches the
 * uploaded animal's timbre while staying 100% live-playable and keyframe-editable!
 */
export function refineBodyFineEq(
  body: CreatureBodyProfile,
  refLtas12: number[],
  synthLtas12: number[],
  speciesId: CloneSpeciesId,
  medianF0Hz: number,
): CreatureBodyProfile {
  if (refLtas12.length !== 12 || synthLtas12.length !== 12) return body;
  const activeMask = new Array<boolean>(12).fill(true);
  const rawDelta = new Array<number>(12).fill(0);
  const f0Cut = speciesId === "wolf" ? 65 : Math.max(120, medianF0Hz * 0.65);
  const refPeak = Math.max(...refLtas12);
  const synthPeak = Math.max(...synthLtas12);

  for (let k = 0; k < 12; k++) {
    const fc = CREATURE_FINE_EQ_BANDS_HZ[k];
    // Exclude strictly sub-F0 bands AND dead noise-floor bands (>30 dB below vocal peak, e.g. 8 kHz narrowband recordings)
    // so dead bands NEVER shift the zero-mean and overdrive vocal bands into the output limiter!
    const deadBand = refLtas12[k] < refPeak - 30 && synthLtas12[k] < synthPeak - 30;
    if (fc < f0Cut || deadBand) {
      activeMask[k] = false;
      rawDelta[k] = 0;
    } else {
      rawDelta[k] = clamp(refLtas12[k] - synthLtas12[k], -12, 12);
    }
  }
  let actSum = 0;
  let actCnt = 0;
  for (let k = 0; k < 12; k++) {
    if (activeMask[k]) {
      actSum += rawDelta[k];
      actCnt++;
    }
  }
  const actMean = actCnt > 0 ? actSum / actCnt : 0;
  for (let k = 0; k < 12; k++) {
    if (activeMask[k]) rawDelta[k] -= actMean;
  }

  const prevFine = body.fineEqDb && body.fineEqDb.length === 12 ? body.fineEqDb : new Array(12).fill(0);
  const nextFine = new Array<number>(12).fill(0);
  let finSum = 0;
  for (let k = 0; k < 12; k++) {
    if (!activeMask[k]) {
      nextFine[k] = 0;
      continue;
    }
    const l = k > 0 && activeMask[k - 1] ? rawDelta[k - 1] : rawDelta[k];
    const r = k < 11 && activeMask[k + 1] ? rawDelta[k + 1] : rawDelta[k];
    const sm = 0.18 * l + 0.64 * rawDelta[k] + 0.18 * r;
    // Keep high-frequency vocoder bands gently bounded so EQ shapes vocal resonance without amplifying hiss
    const maxGain = k >= 10 ? 2.5 : k === 9 ? 3.2 : 4.5;
    nextFine[k] = clamp(prevFine[k] + sm * 0.55, -maxGain, maxGain);
    finSum += nextFine[k];
  }
  // Strictly zero-mean across energized vocal bands -> 0.0 dB net headroom shift (zero limiter clipping!)
  const finMean = actCnt > 0 ? finSum / actCnt : 0;
  for (let k = 0; k < 12; k++) {
    nextFine[k] = activeMask[k] ? roundN(clamp(nextFine[k] - finMean, -6.0, 6.0), 2) : 0;
  }
  return {
    ...body,
    fineEqDb: nextFine,
  };
}
