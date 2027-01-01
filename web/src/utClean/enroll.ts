// Pure-TS browser-side voice enrollment matching the Universal Throat slaney80_50hz_fp16_v1 spec
// and brain/universal_throat/features.py (Slaney power filterbank, F0 moments, and speaking habits).

export const ENROLL_SR = 32000;
export const ENROLL_FFT = 1024;
export const ENROLL_HOP = 640; // 50 Hz
export const ENROLL_MELS = 80;
const PITCH_HOP = 320; // 100 Hz
const HALF_FFT = ENROLL_FFT / 2;
const BINS = HALF_FFT + 1; // 513

export interface EnrollmentFeatures {
  refMel: Float32Array; // [frames * 80] row-major float32
  refMask: Uint8Array;  // [frames] bool (1 = valid)
  frames: number;
  habits: Float32Array; // [4]: [voiced_frac, quiet_unvoiced_pause_frac, log_f0_std, breath]
  f0Stats: Float32Array; // [2]: [log_f0_mean, max(0.05, log_f0_std)]
  f0MedHz: number;
  isFemale: boolean;
  durationSec: number;
}

interface SparseBank {
  dense: Float32Array; // [BINS * ENROLL_MELS]
  starts: Int32Array;
  ends: Int32Array;
  weights: Float32Array[];
}

let cachedBank: SparseBank | null = null;
let cachedHann: Float64Array | null = null;
let cachedBitRev: Uint16Array | null = null;
let cachedTwiddleCos: Float64Array | null = null;
let cachedTwiddleSin: Float64Array | null = null;

function melScale(f: number): number {
  return f < 1000 ? 0.015 * f : 15 + 27 * Math.log(f / 1000) / Math.log(6.4);
}

function invMelScale(m: number): number {
  return m < 15 ? m / 0.015 : 1000 * Math.exp((m - 15) * Math.log(6.4) / 27);
}

// Exact port of slaney_power_bank(1024, 80, 32000).
export function slaneyPowerBank(n = ENROLL_FFT, count = ENROLL_MELS, sr = ENROLL_SR): Float32Array {
  if (n === ENROLL_FFT && count === ENROLL_MELS && sr === ENROLL_SR && cachedBank) {
    return cachedBank.dense;
  }
  const bins = (n >> 1) + 1;
  const mLo = melScale(20);
  const mHi = melScale(sr / 2);
  const edges = new Float64Array(count + 2);
  for (let i = 0; i < count + 2; i++) {
    edges[i] = invMelScale(mLo + (mHi - mLo) * i / (count + 1));
  }
  const diffs = new Float64Array(count + 1);
  for (let i = 0; i < count + 1; i++) diffs[i] = edges[i + 1] - edges[i];

  const dense = new Float32Array(bins * count);
  for (let k = 0; k < bins; k++) {
    const hz = k * sr / n;
    if (hz < 20) continue;
    for (let b = 0; b < count; b++) {
      const r0 = (hz - edges[b]) / diffs[b];
      const r1 = (hz - edges[b + 1]) / diffs[b + 1];
      let w = Math.max(0, Math.min(r0, 1 - r1));
      if (b === 0) w += Math.max(0, Math.min(1, 1 - r0));
      if (b === count - 1) w += Math.max(0, Math.min(1, r1));
      dense[k * count + b] = w; // f32 rounding matching bank.float()
    }
  }
  return dense;
}

function getSparseBank(): SparseBank {
  if (cachedBank) return cachedBank;
  const dense = slaneyPowerBank(ENROLL_FFT, ENROLL_MELS, ENROLL_SR);
  const starts = new Int32Array(ENROLL_MELS);
  const ends = new Int32Array(ENROLL_MELS);
  const weights: Float32Array[] = new Array(ENROLL_MELS);
  for (let b = 0; b < ENROLL_MELS; b++) {
    let s = BINS;
    let e = 0;
    for (let k = 0; k < BINS; k++) {
      if (dense[k * ENROLL_MELS + b] > 0) {
        if (k < s) s = k;
        if (k + 1 > e) e = k + 1;
      }
    }
    starts[b] = s;
    ends[b] = e;
    const w = new Float32Array(Math.max(0, e - s));
    for (let k = s; k < e; k++) w[k - s] = dense[k * ENROLL_MELS + b];
    weights[b] = w;
  }
  cachedBank = { dense, starts, ends, weights };
  return cachedBank;
}

function ensureFftTables() {
  if (cachedHann && cachedBitRev && cachedTwiddleCos && cachedTwiddleSin) return;
  // torch.hann_window(1024) defaults to periodic=True.
  const hann = new Float64Array(ENROLL_FFT);
  for (let i = 0; i < ENROLL_FFT; i++) {
    hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / ENROLL_FFT);
  }
  const bitRev = new Uint16Array(ENROLL_FFT);
  const bits = 10; // log2(1024)
  for (let i = 0; i < ENROLL_FFT; i++) {
    let rev = 0;
    let v = i;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (v & 1);
      v >>= 1;
    }
    bitRev[i] = rev;
  }
  const twCos = new Float64Array(HALF_FFT);
  const twSin = new Float64Array(HALF_FFT);
  for (let i = 0; i < HALF_FFT; i++) {
    const a = -2 * Math.PI * i / ENROLL_FFT;
    twCos[i] = Math.cos(a);
    twSin[i] = Math.sin(a);
  }
  cachedHann = hann;
  cachedBitRev = bitRev;
  cachedTwiddleCos = twCos;
  cachedTwiddleSin = twSin;
}

function fft1024(re: Float64Array, im: Float64Array, inverse = false) {
  const bitRev = cachedBitRev!;
  const twCos = cachedTwiddleCos!;
  const twSin = cachedTwiddleSin!;
  for (let i = 0; i < ENROLL_FFT; i++) {
    const j = bitRev[i];
    if (j > i) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  const sign = inverse ? -1 : 1;
  for (let len = 2; len <= ENROLL_FFT; len <<= 1) {
    const half = len >> 1;
    const step = ENROLL_FFT / len;
    for (let start = 0; start < ENROLL_FFT; start += len) {
      for (let k = 0; k < half; k++) {
        const w = k * step;
        const wr = twCos[w];
        const wi = sign * twSin[w];
        const i0 = start + k;
        const i1 = i0 + half;
        const vr = re[i1] * wr - im[i1] * wi;
        const vi = im[i1] * wr + re[i1] * wi;
        re[i1] = re[i0] - vr;
        im[i1] = im[i0] - vi;
        re[i0] += vr;
        im[i0] += vi;
      }
    }
  }
  if (inverse) {
    const invN = 1 / ENROLL_FFT;
    for (let i = 0; i < ENROLL_FFT; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

// Trim excessive leading/trailing dead silence while preserving natural pauses,
// and cap clips > 12 s to the highest-activity 10 s segment so mel_enroll stays < 0.5 s.
export function prepareEnrollmentAudio(mono32k: Float32Array): Float32Array {
  if (mono32k.length < ENROLL_SR * 0.5) {
    throw Error("Audio clip is too short — provide at least 1 second of speech.");
  }
  const win = ENROLL_HOP; // 20 ms
  const nWin = Math.ceil(mono32k.length / win);
  const rms = new Float32Array(nWin);
  let peakRms = 0;
  for (let i = 0; i < nWin; i++) {
    const s = i * win;
    const e = Math.min(mono32k.length, s + win);
    let sq = 0;
    for (let j = s; j < e; j++) sq += mono32k[j] * mono32k[j];
    const r = Math.sqrt(sq / Math.max(1, e - s));
    rms[i] = r;
    if (r > peakRms) peakRms = r;
  }
  if (peakRms < 1e-4) {
    throw Error("No speech detected in audio — check your microphone or file.");
  }
  const thresh = Math.max(1e-4, 0.03 * peakRms);
  let first = -1;
  let last = -1;
  for (let i = 0; i < nWin; i++) {
    if (rms[i] >= thresh) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first < 0 || last < first) {
    throw Error("No speech detected in audio — check your microphone or file.");
  }
  // Only trim leading/trailing dead silence > 240 ms, keeping 100 ms margin so natural pause stats stay intact.
  const marginWin = 5; // 100 ms
  const minTrimWin = 12; // 240 ms
  const startWin = first > minTrimWin ? Math.max(0, first - marginWin) : 0;
  const endWin = (nWin - 1 - last) > minTrimWin ? Math.min(nWin, last + 1 + marginWin) : nWin;
  let trimmed = mono32k.subarray(startWin * win, Math.min(mono32k.length, endWin * win));
  if (trimmed.length < ENROLL_SR * 0.5) {
    trimmed = mono32k;
  }

  // Cap > 12 s to best 10 s contiguous speech window.
  const maxSamples = ENROLL_SR * 12;
  const capSamples = ENROLL_SR * 10;
  if (trimmed.length > maxSamples) {
    const hop = ENROLL_SR / 2; // 0.5 s slide
    let bestStart = 0;
    let bestScore = -1;
    for (let s = 0; s + capSamples <= trimmed.length; s += hop) {
      let sq = 0;
      for (let j = s; j < s + capSamples; j += 4) sq += trimmed[j] * trimmed[j];
      if (sq > bestScore) {
        bestScore = sq;
        bestStart = s;
      }
    }
    trimmed = trimmed.subarray(bestStart, bestStart + capSamples);
  }
  return trimmed;
}

// Fast 16 kHz FFT-YIN (CMNDF) pitch + voicing tracker on the 100 Hz grid matching f0_100hz.
// Equivalent to librosa.yin(sr=32000, frame_length=2048, hop_length=320) via 1024-pt FFT at 16 kHz.
function extractPitch100Hz(audio: Float32Array): {
  hz: Float32Array;
  voiced: Uint8Array;
  energy: Float32Array;
  meanEnergy: number;
} {
  ensureFftTables();
  const nFrames = Math.ceil(audio.length / PITCH_HOP);
  const hz = new Float32Array(nFrames);
  const voiced = new Uint8Array(nFrames);
  const energy = new Float32Array(nFrames);

  // Exact per-frame mean-square energy matching brain/universal_throat/features.py.
  let sumE = 0;
  for (let t = 0; t < nFrames; t++) {
    const base = t * PITCH_HOP;
    let sq = 0;
    const end = Math.min(audio.length, base + PITCH_HOP);
    for (let j = base; j < end; j++) {
      const v = audio[j];
      sq += v * v;
    }
    const e = sq / PITCH_HOP;
    energy[t] = e;
    sumE += e;
  }
  const meanEnergy = nFrames > 0 ? sumE / nFrames : 0;
  const energyFloor = Math.max(1e-8, 0.002 * meanEnergy);

  // 2x boxcar downsample: 32 kHz -> 16 kHz (flat across vocal formants, hop = 160 samples).
  const dsLen = Math.ceil(audio.length / 2);
  const ds = new Float32Array(dsLen);
  for (let i = 0; i < dsLen; i++) {
    const k = i * 2;
    ds[i] = 0.5 * ((audio[k] ?? 0) + (audio[k + 1] ?? 0));
  }

  const dsRate = 16000;
  const dsHop = 160;
  const winW = 512; // 32 ms at 16 kHz (half of 1024-sample frame)
  const tauMin = 29; // ~551.7 Hz
  const tauMax = 356; // ~44.9 Hz

  const seg = new Float64Array(ENROLL_FFT);
  const cumSq = new Float64Array(ENROLL_FFT + 1);
  const aRe = new Float64Array(ENROLL_FFT);
  const aIm = new Float64Array(ENROLL_FFT);
  const bRe = new Float64Array(ENROLL_FFT);
  const bIm = new Float64Array(ENROLL_FFT);
  const cmndf = new Float64Array(tauMax + 1);

  for (let t = 0; t < nFrames; t++) {
    if (energy[t] < energyFloor) continue;

    const c = t * dsHop - HALF_FFT;
    seg.fill(0);
    const s0 = Math.max(0, c);
    const e0 = Math.min(dsLen, c + ENROLL_FFT);
    for (let i = s0; i < e0; i++) seg[i - c] = ds[i];

    cumSq[0] = 0;
    for (let i = 0; i < ENROLL_FFT; i++) cumSq[i + 1] = cumSq[i] + seg[i] * seg[i];
    const e0Sq = cumSq[winW];
    if (e0Sq <= 1e-12) continue;

    // Cross-correlation r[tau] = sum_{j=0}^{511} seg[j] * seg[j + tau] via FFT(conj(A) * B).
    aRe.fill(0);
    aIm.fill(0);
    bIm.fill(0);
    for (let i = 0; i < winW; i++) aRe[i] = seg[i];
    bRe.set(seg);
    fft1024(aRe, aIm, false);
    fft1024(bRe, bIm, false);
    for (let i = 0; i < ENROLL_FFT; i++) {
      // conj(A) * B = (aRe - j aIm)(bRe + j bIm)
      const rr = aRe[i] * bRe[i] + aIm[i] * bIm[i];
      const ri = aRe[i] * bIm[i] - aIm[i] * bRe[i];
      aRe[i] = rr;
      aIm[i] = ri;
    }
    fft1024(aRe, aIm, true);

    cmndf[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      const d = Math.max(0, e0Sq + (cumSq[tau + winW] - cumSq[tau]) - 2 * aRe[tau]);
      runningSum += d;
      cmndf[tau] = runningSum > 1e-12 ? (d * tau) / runningSum : 1;
    }

    // Standard YIN absolute threshold search (prevents subharmonic octave-down lock).
    let bestTau = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (cmndf[tau] < 0.25) {
        while (tau + 1 <= tauMax && cmndf[tau + 1] < cmndf[tau]) tau++;
        bestTau = tau;
        break;
      }
    }
    if (bestTau < 0) {
      let minVal = 0.55;
      for (let tau = tauMin; tau <= tauMax; tau++) {
        if (cmndf[tau] < minVal) {
          minVal = cmndf[tau];
          bestTau = tau;
        }
      }
    }
    if (bestTau < 0) continue;

    // Parabolic interpolation around bestTau.
    let betterTau = bestTau;
    if (bestTau > tauMin && bestTau < tauMax) {
      const s0v = cmndf[bestTau - 1];
      const s1v = cmndf[bestTau];
      const s2v = cmndf[bestTau + 1];
      const denom = 2 * (2 * s1v - s2v - s0v);
      if (Math.abs(denom) > 1e-12) {
        const shift = (s2v - s0v) / denom;
        if (Math.abs(shift) < 1) betterTau = bestTau + shift;
      }
    }
    const f0 = dsRate / betterTau;
    if (f0 >= 45 && f0 <= 550) {
      hz[t] = f0;
      voiced[t] = 1;
    }
  }

  // Remove isolated 1-frame voiced glitches.
  for (let t = 1; t < nFrames - 1; t++) {
    if (voiced[t] && !voiced[t - 1] && !voiced[t + 1]) {
      voiced[t] = 0;
      hz[t] = 0;
    }
  }
  return { hz, voiced, energy, meanEnergy };
}

function medianOf(values: number[]): number {
  if (!values.length) return 150;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

// Pure Python-parity feature extraction on 32 kHz mono PCM (no trimming applied).
export function extractEnrollmentFeatures(mono32k: Float32Array): EnrollmentFeatures {
  ensureFftTables();
  const bank = getSparseBank();
  const hann = cachedHann!;
  const size = mono32k.length;
  const frames = Math.max(1, Math.ceil(size / ENROLL_HOP));
  const refMel = new Float32Array(frames * ENROLL_MELS);
  const refMask = new Uint8Array(frames);
  refMask.fill(1);

  const re = new Float64Array(ENROLL_FFT);
  const im = new Float64Array(ENROLL_FFT);
  const power = new Float64Array(BINS);
  const spectrum = new Float64Array(BINS);

  for (let t = 0; t < frames; t++) {
    const center = t * ENROLL_HOP;
    for (let i = 0; i < ENROLL_FFT; i++) {
      const idx = center + i - HALF_FFT;
      re[i] = (idx >= 0 && idx < size ? mono32k[idx] : 0) * hann[i];
      im[i] = 0;
    }
    fft1024(re, im);
    for (let k = 0; k < BINS; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      power[k] = p;
      spectrum[k] += p;
    }
    const rowOff = t * ENROLL_MELS;
    for (let b = 0; b < ENROLL_MELS; b++) {
      const s = bank.starts[b];
      const e = bank.ends[b];
      const w = bank.weights[b];
      let acc = 0;
      for (let k = s; k < e; k++) acc += power[k] * w[k - s];
      refMel[rowOff + b] = Math.log1p(acc);
    }
  }

  // Exact breath ratio: 4-12 kHz power / 0-4 kHz power (split = 4000 * 1024 / 32000 = 128).
  const split = (4000 * ENROLL_FFT) / ENROLL_SR;
  let low = 0;
  let high = 0;
  for (let k = 0; k < split; k++) low += spectrum[k];
  for (let k = split; k < 3 * split; k++) high += spectrum[k];
  const breath = low > 0 ? high / low : 0;

  // Pitch, voicing, pauses, and f0_stats on 100 Hz grid.
  const { hz, voiced, energy, meanEnergy } = extractPitch100Hz(mono32k);
  const nPitch = hz.length;

  // Gather raw voiced F0 and softly reject gross >1.6-octave outlier glitches before moments.
  const rawVoicedHz: number[] = [];
  for (let t = 0; t < nPitch; t++) {
    if (voiced[t] && hz[t] > 0) rawVoicedHz.push(hz[t]);
  }
  const coarseLogMed = rawVoicedHz.length ? Math.log(medianOf(rawVoicedHz)) : Math.log(150);

  const liveHz: number[] = [];
  const liveLogHz: number[] = [];
  let liveCount = 0;
  let pauseCount = 0;
  for (let t = 0; t < nPitch; t++) {
    const isLive = Boolean(voiced[t] && hz[t] > 0 && Math.abs(Math.log(hz[t]) - coarseLogMed) <= 1.15);
    if (isLive) {
      liveCount++;
      liveHz.push(hz[t]);
      liveLogHz.push(Math.log(hz[t]));
    } else if (energy[t] <= meanEnergy) {
      pauseCount++;
    }
  }

  const voicedFrac = nPitch > 0 ? liveCount / nPitch : 0;
  const pauseFrac = nPitch > 0 ? pauseCount / nPitch : 1;

  let mu = Math.log(150);
  let spread = 0;
  if (liveLogHz.length > 0) {
    let sum = 0;
    for (let i = 0; i < liveLogHz.length; i++) sum += liveLogHz[i];
    mu = sum / liveLogHz.length;
    let varSum = 0;
    for (let i = 0; i < liveLogHz.length; i++) {
      const d = liveLogHz[i] - mu;
      varSum += d * d;
    }
    spread = Math.sqrt(varSum / liveLogHz.length);
  }
  const f0MedHz = liveHz.length ? medianOf(liveHz) : 150;
  const isFemale = f0MedHz >= 155;

  const habits = new Float32Array([voicedFrac, pauseFrac, spread, breath]);
  const f0Stats = new Float32Array([mu, Math.max(0.05, spread)]);
  return {
    refMel,
    refMask,
    frames,
    habits,
    f0Stats,
    f0MedHz,
    isFemale,
    durationSec: size / ENROLL_SR,
  };
}

// Decode any browser-supported audio (WAV/MP3/WebM/OGG/M4A) to exact 32 kHz mono Float32Array.
export async function decodeAudio32k(bytes: ArrayBuffer): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, ENROLL_SR);
  let buffer = await ctx.decodeAudioData(bytes.slice(0));
  if (buffer.sampleRate !== ENROLL_SR) {
    const length = Math.max(1, Math.round(buffer.duration * ENROLL_SR));
    const resampler = new OfflineAudioContext(buffer.numberOfChannels, length, ENROLL_SR);
    const src = resampler.createBufferSource();
    src.buffer = buffer;
    src.connect(resampler.destination);
    src.start(0);
    buffer = await resampler.startRendering();
  }
  const mono = new Float32Array(buffer.length);
  const scale = 1 / Math.max(1, buffer.numberOfChannels);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] * scale;
  }
  return mono;
}
