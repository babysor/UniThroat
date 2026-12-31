/**
 * Pure audio/video clip trimming & waveform helpers for Animal Voice Cloning.
 * Zero DOM dependencies so every edge case is unit-testable.
 */

export const MAX_UPLOAD_VIDEO_SEC = 15.5; // 15 s nominal + 0.5 s mobile recorder grace
export const MAX_UPLOAD_BYTES = 64 * 1024 * 1024; // 64 MB memory guard
export const MIN_TRIM_SEC = 0.2;
export const MAX_TRIM_SEC = 6.0;

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|3gp|mkv|ogv)$/i;

export function isVideoFile(file: { type?: string; name?: string }): boolean {
  if (file.type && file.type.toLowerCase().startsWith("video/")) return true;
  if (file.name && VIDEO_EXT_RE.test(file.name)) return true;
  return false;
}

/** Downsample mono PCM into normalized [0, 1] peak bars for waveform rendering. */
export function computeWaveformPeaks(samples: Float32Array, bins = 120): number[] {
  const count = Math.max(8, Math.min(320, Math.round(bins)));
  if (samples.length === 0) return new Array(count).fill(0);
  const raw = new Float32Array(count);
  let maxPeak = 1e-6;
  for (let b = 0; b < count; b++) {
    const i0 = Math.floor((b * samples.length) / count);
    const i1 = Math.max(i0 + 1, Math.floor(((b + 1) * samples.length) / count));
    let p = 0;
    for (let i = i0; i < i1 && i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > p) p = a;
    }
    raw[b] = p;
    if (p > maxPeak) maxPeak = p;
  }
  const out = new Array<number>(count);
  for (let b = 0; b < count; b++) {
    // Perceptual compression (x^0.58) so quieter pet meows remain clearly visible beside louder human speech
    const norm = raw[b] / maxPeak;
    const vis = norm <= 1e-4 ? 0 : Math.pow(norm, 0.58);
    out[b] = Math.round(vis * 1000) / 1000;
  }
  return out;
}

/** Clamp a [startSec, endSec] trim range within [0, durationSec] respecting min/max span. */
export function clampTrimBounds(
  startSec: number,
  endSec: number,
  durationSec: number,
  mode: "start" | "end" | "move" = "end",
): { startSec: number; endSec: number } {
  const dur = Math.max(0.05, durationSec);
  const minSpan = Math.min(MIN_TRIM_SEC, dur);
  const maxSpan = Math.min(MAX_TRIM_SEC, dur);

  let s = Number.isFinite(startSec) ? startSec : 0;
  let e = Number.isFinite(endSec) ? endSec : dur;

  if (mode === "move") {
    const span = Math.max(minSpan, Math.min(maxSpan, e - s));
    s = Math.max(0, Math.min(dur - span, s));
    e = s + span;
  } else if (mode === "start") {
    e = Math.max(minSpan, Math.min(dur, e));
    s = Math.max(0, Math.min(e - minSpan, s));
    if (e - s > maxSpan) s = e - maxSpan;
  } else {
    s = Math.max(0, Math.min(dur - minSpan, s));
    e = Math.max(s + minSpan, Math.min(dur, e));
    if (e - s > maxSpan) e = s + maxSpan;
  }

  return {
    startSec: Math.round(s * 1000) / 1000,
    endSec: Math.round(e * 1000) / 1000,
  };
}

/**
 * Automatically locate the cleanest prominent vocalization window inside a raw clip
 * (up to 15 s) so the user's initial trim handles already sit near an active call.
 * When `species` is provided (`cat` / `songbird`), mildly favors higher-frequency vocal
 * bursts over low-pitched human speech ("嗯？" / background talk).
 */
export function suggestTrimWindow(
  samples: Float32Array,
  sampleRate: number,
  species?: "wolf" | "cat" | "songbird",
): { startSec: number; endSec: number } {
  const sr = Math.max(8000, sampleRate);
  const dur = samples.length / sr;
  if (dur <= 0.4) return { startSec: 0, endSec: Math.round(dur * 1000) / 1000 };

  const frameSec = 0.04; // 40 ms frames
  const frameLen = Math.max(64, Math.round(sr * frameSec));
  const nFrames = Math.max(1, Math.floor(samples.length / frameLen));
  const rms = new Float32Array(nFrames);
  const zcrHz = new Float32Array(nFrames);
  let peakRms = 1e-6;
  for (let f = 0; f < nFrames; f++) {
    let sumSq = 0;
    let crossings = 0;
    const base = f * frameLen;
    let prev = samples[base];
    for (let i = 0; i < frameLen; i++) {
      const v = samples[base + i];
      sumSq += v * v;
      if ((v >= 0 && prev < 0) || (v < 0 && prev >= 0)) crossings++;
      prev = v;
    }
    const r = Math.sqrt(sumSq / frameLen);
    rms[f] = r;
    zcrHz[f] = (crossings * 0.5) / frameSec;
    if (r > peakRms) peakRms = r;
  }

  // Estimate background noise floor from 25th percentile RMS
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const noiseFloor = sorted[Math.floor(sorted.length * 0.25)] ?? 0;
  // Use a modest floor-relative threshold so softer pet calls beside loud human speech stay detectable,
  // while guarding against digital-zero silence where noiseFloor === 0.
  const thresh = Math.max(
    1e-4,
    noiseFloor * 2.4,
    Math.min(peakRms * 0.14, Math.max(peakRms * 0.05, noiseFloor * 6.5)),
  );

  // Build contiguous active islands (bridging gaps <= 120 ms so nearby speech & pet call stay separate)
  const active = Array.from(rms, (r) => r >= thresh);
  const bridgeFrames = 3;
  for (let f = 0; f < nFrames; f++) {
    if (!active[f]) continue;
    for (let gap = 1; gap <= bridgeFrames && f + gap < nFrames; gap++) {
      if (active[f + gap]) {
        for (let k = f + 1; k < f + gap; k++) active[k] = true;
        break;
      }
    }
  }

  let bestStart = 0;
  let bestEnd = nFrames - 1;
  let bestScore = -1;
  let f = 0;
  while (f < nFrames) {
    if (!active[f]) {
      f++;
      continue;
    }
    const start = f;
    let maxInIsland = 0;
    let energy = 0;
    let zcrWeighted = 0;
    while (f < nFrames && active[f]) {
      if (rms[f] > maxInIsland) maxInIsland = rms[f];
      energy += rms[f];
      zcrWeighted += zcrHz[f] * rms[f];
      f++;
    }
    const end = f - 1;
    const islandDur = (end - start + 1) * frameSec;
    const avgZcr = energy > 1e-9 ? zcrWeighted / energy : 0;
    const durWeight = islandDur < 0.12 ? 0.35 : islandDur <= 3.5 ? 1.0 : 0.7;

    // Species spectral preference: cats (>900 Hz ZCR) & songbirds (>2000 Hz ZCR) have much brighter
    // harmonic energy than low-pitched adult speech (~200-650 Hz ZCR).
    let speciesWeight = 1.0;
    if (species === "cat") {
      speciesWeight = avgZcr >= 950 ? 2.4 : avgZcr >= 650 ? 1.35 : 0.45;
    } else if (species === "songbird") {
      speciesWeight = avgZcr >= 2000 ? 2.8 : avgZcr >= 1100 ? 1.4 : 0.35;
    }

    // Use compressed amplitude (sqrt) so a 4x louder human voice doesn't drown out a clean pet meow
    const ampScore = Math.sqrt(maxInIsland / peakRms);
    const score = ampScore * (0.65 + 0.35 * Math.min(1, energy / (peakRms * 6))) * durWeight * speciesWeight;
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
      bestEnd = end;
    }
  }

  if (bestScore <= 0) {
    return clampTrimBounds(0, Math.min(dur, 3.0), dur, "end");
  }

  const pad = 0.14;
  const rawStart = Math.max(0, bestStart * frameSec - pad);
  const rawEnd = Math.min(dur, (bestEnd + 1) * frameSec + pad);
  return clampTrimBounds(rawStart, rawEnd, dur, "end");
}

/** Extract trimmed PCM segment with a smooth 10 ms edge fade to avoid click artifacts. */
export function slicePcmRange(
  samples: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
): Float32Array {
  const sr = Math.max(8000, sampleRate);
  const dur = samples.length / sr;
  const { startSec: s, endSec: e } = clampTrimBounds(startSec, endSec, dur, "end");
  const i0 = Math.max(0, Math.min(samples.length - 1, Math.floor(s * sr)));
  const i1 = Math.max(i0 + 1, Math.min(samples.length, Math.ceil(e * sr)));
  const out = samples.slice(i0, i1);
  const fadeN = Math.min(Math.floor(sr * 0.01), Math.floor(out.length / 6));
  for (let i = 0; i < fadeN; i++) {
    const g = 0.5 * (1 - Math.cos((Math.PI * i) / fadeN));
    out[i] *= g;
    out[out.length - 1 - i] *= g;
  }
  return out;
}
