/**
 * UniThroat · Play the Voice (v1)
 *
 * Fixed score ("atlas-120-0": "You came back."), versioned 67-byte gesture format,
 * live hold/release gesture builders, deterministic offline WASM renderer, and
 * 3-voice choir WAV mixer.
 *
 * Timing convention:
 * - Reference grid: 48 kHz, 128-sample block, 3.0 s loop = 1,125 ticks (1 tick = 128/48000 s).
 * - Other device sample rates convert via absolute seconds (`tickToSec` / `secToTick`),
 *   never by counting device render callbacks.
 */
import { planSong } from "../wasm/engine.ts";
import { CONTROL_KEYS, writeGestures } from "../wasm/wire.ts";
import { TELE_HEADER, TELE_LABELS, decodeTelemetry, telemetryLength } from "../worklet/telemetry.ts";
import type { BodyMix, ControlKey, Gesture, Plan, SungNote, Syllable } from "../wasm/types.ts";

export const PERFORMANCE_VERSION = 1 as const;
export const ATLAS_SCORE_ID = "atlas-120-0" as const;
export const PERFORMANCE_REF_RATE = 48_000;
export const PERFORMANCE_BLOCK = 128;
export const PERFORMANCE_LOOP_SECONDS = 3.0;
/** 3.0 s at 48 kHz / 128-sample blocks = exactly 1,125 ticks. */
export const PERFORMANCE_TICKS = Math.round((PERFORMANCE_LOOP_SECONDS * PERFORMANCE_REF_RATE) / PERFORMANCE_BLOCK);

/** Reserved gesture tag space on the audio thread (well above singing.ts's dynamic tags). */
export const PERFORMANCE_TAG_BASE = 1_000_000;

export type PerformanceBody = "M" | "F";
/** 0 = release, 1 = M (closed-lip hum), 2 = O (rounded lip + retracted tongue), 3 = X (closed lips + shut velum). */
export type PerformanceAction = 0 | 1 | 2 | 3;
export type ActivePerformanceAction = 1 | 2 | 3;
export type PerformanceEvent = [number, PerformanceAction];
export type ChoirPart = "low" | "lead" | "high";

export interface PerformanceFile {
  v: typeof PERFORMANCE_VERSION;
  score: typeof ATLAS_SCORE_ID;
  body: PerformanceBody;
  events: PerformanceEvent[];
}

export const ATLAS_LYRICS = "You came back.";
export const ATLAS_BPM = 120;
export const ATLAS_T0 = 0.3;
export const ATLAS_VIBRATO = 35;

/** Fixed CMUdict syllables for "You came back." so offline fallback never alters "You"'s vowel. */
export const ATLAS_SYLLABLES: readonly Syllable[] = [
  { text: "You", onset: [{ ipa: "j", stress: 0 }], nucleus: { ipa: "u", stress: 1 }, coda: [], wordEnd: true, phraseEnd: false },
  { text: "came", onset: [{ ipa: "k", stress: 0 }], nucleus: { ipa: "eɪ", stress: 1 }, coda: [{ ipa: "m", stress: 0 }], wordEnd: true, phraseEnd: false },
  { text: "back.", onset: [{ ipa: "b", stress: 0 }], nucleus: { ipa: "æ", stress: 1 }, coda: [{ ipa: "k", stress: 0 }], wordEnd: true, phraseEnd: true },
];

/** Note lengths in beats at 120 BPM (0.25 s, 0.50 s, 1.25 s → 0.30..2.30 s). */
export const ATLAS_BEATS: readonly [number, number, number] = [0.5, 1.0, 2.5];

/** Built-in three-part choir MIDI pitches for "atlas-120-0". */
export const ATLAS_PARTS: Readonly<Record<ChoirPart, readonly [number, number, number]>> = {
  low: [52, 55, 60],
  lead: [57, 60, 64],
  high: [64, 67, 72],
};

/** Built-in 67-byte reference sample (`docs/examples/Atlas-Hum.json`). */
export const ATLAS_HUM_SAMPLE: PerformanceFile = {
  v: PERFORMANCE_VERSION,
  score: ATLAS_SCORE_ID,
  body: "M",
  events: [
    [480, 1],
    [660, 0],
  ],
};

export interface ActionGestureSpec {
  readonly code: ActivePerformanceAction;
  readonly key: "M" | "O" | "X";
  readonly label: string;
  readonly targets: Partial<Record<ControlKey, number>>;
  readonly strength: number;
  readonly speed: number;
  readonly rampIn: number;
  readonly rampOut: number;
}

export const ACTION_STRENGTH = 44;
export const ACTION_SPEED = 1.32;
export const ACTION_RAMP_IN = 0.032;
export const ACTION_RAMP_OUT = 0.040;

export const ACTION_SPECS: Readonly<Record<ActivePerformanceAction, ActionGestureSpec>> = {
  1: {
    code: 1,
    key: "M",
    label: "M",
    targets: { lipAp: -0.26, jaw: 0.34, velum: 0.58 },
    strength: ACTION_STRENGTH,
    speed: ACTION_SPEED,
    rampIn: ACTION_RAMP_IN,
    rampOut: ACTION_RAMP_OUT,
  },
  2: {
    code: 2,
    key: "O",
    label: "O",
    targets: { lipAp: 0.33, lipProt: 1.34, lipWidth: 0.10, jaw: 0.43, tbX: 2.45, tbY: 7.36, velum: -0.17 },
    strength: ACTION_STRENGTH,
    speed: ACTION_SPEED,
    rampIn: ACTION_RAMP_IN,
    rampOut: ACTION_RAMP_OUT,
  },
  3: {
    code: 3,
    key: "X",
    label: "X",
    targets: { lipAp: -0.26, jaw: 0.34, velum: -0.20 },
    strength: ACTION_STRENGTH,
    speed: ACTION_SPEED,
    rampIn: ACTION_RAMP_IN,
    rampOut: ACTION_RAMP_OUT,
  },
};

export const ACTION_FROM_KEY: Readonly<Record<string, ActivePerformanceAction>> = {
  m: 1,
  M: 1,
  o: 2,
  O: 2,
  x: 3,
  X: 3,
};

const LIP_AP_IDX = CONTROL_KEYS.indexOf("lipAp");
const VELUM_IDX = CONTROL_KEYS.indexOf("velum");

/** Convert a reference 48 kHz / 128-sample tick (0..1125) to absolute seconds. */
export function tickToSec(tick: number): number {
  return (tick * PERFORMANCE_BLOCK) / PERFORMANCE_REF_RATE;
}

/** Convert an absolute offset in seconds inside the 3.0 s loop to the nearest valid tick (0..1125). */
export function secToTick(sec: number): number {
  if (!Number.isFinite(sec)) return 0;
  const raw = Math.round((sec * PERFORMANCE_REF_RATE) / PERFORMANCE_BLOCK);
  return Math.max(0, Math.min(PERFORMANCE_TICKS, raw));
}

export function bodyMixForPerformance(body: PerformanceBody): BodyMix {
  return body === "F" ? { female: 1, child: 0 } : { female: 0, child: 0 };
}

export function performanceBodyFromMix(body: BodyMix): PerformanceBody {
  return body.female >= 0.5 ? "F" : "M";
}

function isValidTick(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= PERFORMANCE_TICKS;
}

function isValidAction(v: unknown): v is PerformanceAction {
  return v === 0 || v === 1 || v === 2 || v === 3;
}

/**
 * Collapse multiple events on the same tick so each tick keeps only its final state,
 * preserving strictly increasing tick order.
 */
export function canonicalizeEvents(events: readonly PerformanceEvent[]): PerformanceEvent[] {
  const out: PerformanceEvent[] = [];
  for (const [tick, action] of events) {
    if (!isValidTick(tick) || !isValidAction(action)) {
      throw new Error(`Invalid performance event [${String(tick)}, ${String(action)}]`);
    }
    if (out.length > 0 && tick < out[out.length - 1][0]) {
      throw new Error(`Out-of-order performance event tick ${tick} after ${out[out.length - 1][0]}`);
    }
    if (out.length > 0 && tick === out[out.length - 1][0]) {
      out[out.length - 1] = [tick, action];
    } else {
      out.push([tick, action]);
    }
  }
  return out;
}

/** Parse and strictly validate a version-1 performance JSON string or object. */
export function parsePerformance(input: string | unknown): PerformanceFile {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch (e) {
      throw new Error(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Performance must be a JSON object");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.v !== PERFORMANCE_VERSION) {
    throw new Error(`Unsupported performance version: ${String(obj.v)}`);
  }
  if (obj.score !== ATLAS_SCORE_ID) {
    throw new Error(`Unknown performance score: ${String(obj.score)}`);
  }
  if (obj.body !== "M" && obj.body !== "F") {
    throw new Error(`Invalid performance body: ${String(obj.body)}`);
  }
  if (!Array.isArray(obj.events)) {
    throw new Error("Performance events must be an array");
  }
  const parsed: PerformanceEvent[] = [];
  let prevTick = -1;
  for (let i = 0; i < obj.events.length; i++) {
    const entry = obj.events[i];
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new Error(`Event #${i} must be a [tick, action] pair`);
    }
    const [tick, action] = entry;
    if (!isValidTick(tick)) {
      throw new Error(`Event #${i} tick out of range (0..${PERFORMANCE_TICKS}): ${String(tick)}`);
    }
    if (!isValidAction(action)) {
      throw new Error(`Event #${i} action out of range (0..3): ${String(action)}`);
    }
    if (tick < prevTick) {
      throw new Error(`Event #${i} tick ${tick} is out of order (previous ${prevTick})`);
    }
    prevTick = tick;
    parsed.push([tick, action]);
  }
  return {
    v: PERFORMANCE_VERSION,
    score: ATLAS_SCORE_ID,
    body: obj.body,
    events: canonicalizeEvents(parsed),
  };
}

/** Deterministic compact JSON serialization (67 bytes for Atlas-Hum.json). */
export function serializePerformance(perf: PerformanceFile): string {
  const checked = parsePerformance(perf);
  return JSON.stringify({
    v: checked.v,
    score: checked.score,
    body: checked.body,
    events: checked.events,
  });
}

/** Encode a PerformanceFile into a compact URL-safe base64 token for `#g=...` sharing. */
export function encodePerformanceHash(perf: PerformanceFile): string {
  const json = serializePerformance(perf);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** Decode a `#g=...` URL hash (or raw token) back into a validated PerformanceFile, or null if absent/invalid. */
export function decodePerformanceHash(hashOrToken: string): PerformanceFile | null {
  try {
    const trimmed = hashOrToken.replace(/^#/, "");
    let token = trimmed;
    if (trimmed.includes("=")) {
      const params = new URLSearchParams(trimmed);
      token = params.get("g") ?? "";
    }
    if (!token) return null;
    const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    return parsePerformance(json);
  } catch {
    return null;
  }
}

/** Build an open-ended live action gesture (press M / O / X on the audio thread). */
export function buildLiveActionGesture(action: ActivePerformanceAction, tag: number): Gesture {
  const spec = ACTION_SPECS[action];
  return {
    // rampIn begins at t0 - rampIn = 0 (exact arrival + lead on the audio clock)
    t0: spec.rampIn,
    t1: 60,
    rampIn: spec.rampIn,
    rampOut: spec.rampOut,
    strength: spec.strength,
    speed: spec.speed,
    targets: { ...spec.targets },
    label: spec.label,
    tag,
  };
}

/**
 * Convert recorded `[tick, action]` events into finite engine Gestures on the 0..3 s score clock.
 * Crucially, `g.t0 = pressSec + effRampIn` so `activation(g, t) === 0` strictly for all `t <= pressSec`,
 * guaranteeing bit-identical audio prior to the first event tick (e.g. sample 61,440 at 48 kHz for tick 480).
 */
export function eventsToGestures(
  events: readonly PerformanceEvent[],
  opts: { endSec?: number; tagBase?: number } = {},
): Gesture[] {
  const endSec = opts.endSec ?? PERFORMANCE_LOOP_SECONDS;
  const tagBase = opts.tagBase ?? PERFORMANCE_TAG_BASE;
  const clean = canonicalizeEvents(events);
  const gestures: Gesture[] = [];

  let activeAction: ActivePerformanceAction | null = null;
  let activeStartSec = 0;
  let tagSeq = 0;

  const closeActive = (releaseSec: number) => {
    if (activeAction === null) return;
    const spec = ACTION_SPECS[activeAction];
    const start = activeStartSec;
    const end = Math.min(endSec, releaseSec);
    activeAction = null;
    if (end <= start) return;
    const dur = end - start;
    const effRampIn = Math.min(spec.rampIn, dur);
    gestures.push({
      t0: start + effRampIn,
      t1: end,
      rampIn: effRampIn,
      rampOut: spec.rampOut,
      strength: spec.strength,
      speed: spec.speed,
      targets: { ...spec.targets },
      label: spec.label,
      tag: tagBase + ++tagSeq,
    });
  };

  for (const [tick, action] of clean) {
    const t = tickToSec(tick);
    if (action === 0) {
      closeActive(t);
    } else if (activeAction !== action) {
      closeActive(t);
      activeAction = action;
      activeStartSec = t;
    }
  }
  closeActive(endSec);
  return gestures;
}

/** Fixed SungNote list for "atlas-120-0" ("You came back."). */
export function atlasSungNotes(part: ChoirPart = "lead"): SungNote[] {
  const pitches = ATLAS_PARTS[part];
  return ATLAS_SYLLABLES.map((syl, i) => ({
    syl,
    midi: pitches[i],
    beats: ATLAS_BEATS[i],
  }));
}

/** Build the complete singing Plan for "atlas-120-0", optionally overlaying recorded performance gestures. */
export function buildAtlasPlan(opts: {
  part?: ChoirPart;
  body?: PerformanceBody;
  vibrato?: number;
  events?: readonly PerformanceEvent[];
} = {}): Plan {
  const part = opts.part ?? "lead";
  const body = opts.body ?? "M";
  const vibrato = opts.vibrato ?? ATLAS_VIBRATO;
  const base = planSong(atlasSungNotes(part), {
    body: bodyMixForPerformance(body),
    bpm: ATLAS_BPM,
    t0: ATLAS_T0,
    vibrato,
  });
  const extra = opts.events && opts.events.length > 0 ? eventsToGestures(opts.events) : [];
  return {
    ...base,
    gestures: extra.length > 0 ? [...base.gestures, ...extra] : base.gestures,
    end: Math.max(base.end, PERFORMANCE_LOOP_SECONDS),
  };
}

// ------------------------------------------------------------------ Offline WASM render & Choir WAV

type WasmFn = (...a: number[]) => number;
type WasmExports = { memory: WebAssembly.Memory } & Record<string, WasmFn>;

export interface OfflineBlockTelemetry {
  timeSec: number;
  lipAp: number;
  velum: number;
  velumPort: number;
  f0: number;
  pLung: number;
  rms: number;
}

export interface OfflineRenderResult {
  pcm: Float32Array;
  sampleRate: number;
  telemetry: OfflineBlockTelemetry[];
}

/**
 * Deterministically render a performance file offline on a fresh isolated WASM Engine instance.
 * Works identically in browser (for choir replay & WAV export) and in headless Bun/Node tests.
 */
export function renderPerformanceOffline(
  module: WebAssembly.Module,
  perf: PerformanceFile,
  opts: {
    part?: ChoirPart;
    sampleRate?: number;
    durationSec?: number;
    vibrato?: number;
    captureTelemetry?: boolean;
  } = {},
): OfflineRenderResult {
  const checked = parsePerformance(perf);
  const sampleRate = opts.sampleRate ?? PERFORMANCE_REF_RATE;
  const durationSec = opts.durationSec ?? PERFORMANCE_LOOP_SECONDS;
  const part = opts.part ?? "lead";
  const captureTelemetry = opts.captureTelemetry ?? false;

  const inst = new WebAssembly.Instance(module, {});
  const x = inst.exports as unknown as WasmExports;
  const h = x.engine_new(sampleRate);
  try {
    const mix = bodyMixForPerformance(checked.body);
    x.engine_set_body(h, mix.female, mix.child);
    if (typeof x.engine_set_spoken_english === "function") {
      x.engine_set_spoken_english(h, 0);
    }
    const plan = buildAtlasPlan({
      part,
      body: checked.body,
      vibrato: opts.vibrato ?? ATLAS_VIBRATO,
      events: checked.events,
    });
    const written = writeGestures(x.memory.buffer, x.engine_records(h), plan.gestures, 4000);
    x.engine_schedule(h, written, 0.0, 1);

    const totalSamples = Math.round(durationSec * sampleRate);
    const pcm = new Float32Array(totalSamples);
    const telemetry: OfflineBlockTelemetry[] = [];
    const blockSize = PERFORMANCE_BLOCK;

    for (let pos = 0; pos < totalSamples; pos += blockSize) {
      const n = Math.min(blockSize, totalSamples - pos);
      const outPtr = x.engine_render(h, n);
      const chunk = new Float32Array(x.memory.buffer, outPtr, n);
      pcm.set(chunk, pos);

      if (captureTelemetry) {
        const ptr = x.engine_telemetry(h);
        const head = new Float64Array(x.memory.buffer, ptr, TELE_HEADER);
        const len = telemetryLength(head);
        const block = new Float64Array(x.memory.buffer, ptr, len);
        const labels = new Uint8Array(x.memory.buffer, x.engine_tele_labels(h), TELE_LABELS);
        const { t } = decodeTelemetry(block, labels);
        let sq = 0;
        for (let i = 0; i < n; i++) sq += chunk[i] * chunk[i];
        telemetry.push({
          timeSec: (pos + n) / sampleRate,
          lipAp: t.artic[LIP_AP_IDX] ?? 0,
          velum: t.artic[VELUM_IDX] ?? 0,
          velumPort: t.velumPort,
          f0: t.f0,
          pLung: t.pLung,
          rms: Math.sqrt(sq / n),
        });
      }
    }
    return { pcm, sampleRate, telemetry };
  } finally {
    x.engine_free(h);
  }
}

export interface ChoirRenderResult {
  sampleRate: number;
  tracks: Record<ChoirPart, Float32Array>;
  left: Float32Array;
  right: Float32Array;
  wav: Uint8Array;
}

/**
 * Render Low, Lead, and High parts separately with the exact same performance events,
 * mix into stereo (Lead center, Low left, High right) with gentle spatial separation,
 * and encode a 16-bit PCM WAV file.
 */
export function renderChoirOffline(
  module: WebAssembly.Module,
  perf: PerformanceFile,
  opts: { sampleRate?: number; durationSec?: number; vibrato?: number } = {},
): ChoirRenderResult {
  const sampleRate = opts.sampleRate ?? PERFORMANCE_REF_RATE;
  const durationSec = opts.durationSec ?? PERFORMANCE_LOOP_SECONDS;
  const low = renderPerformanceOffline(module, perf, { ...opts, part: "low", sampleRate, durationSec }).pcm;
  const lead = renderPerformanceOffline(module, perf, { ...opts, part: "lead", sampleRate, durationSec }).pcm;
  const high = renderPerformanceOffline(module, perf, { ...opts, part: "high", sampleRate, durationSec }).pcm;

  const n = lead.length;
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  // Subtle spatial spread without shifting per-track onset timing (each track stays sample-aligned)
  const gLead = 0.56;
  const gSide = 0.42;
  for (let i = 0; i < n; i++) {
    left[i] = lead[i] * gLead + low[i] * (gSide * 1.15) + high[i] * (gSide * 0.55);
    right[i] = lead[i] * gLead + low[i] * (gSide * 0.55) + high[i] * (gSide * 1.15);
  }
  // Peak-safe headroom scaling (only attenuate if peak exceeds 0.92)
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(left[i]);
    const b = Math.abs(right[i]);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  if (peak > 0.92) {
    const scale = 0.92 / peak;
    for (let i = 0; i < n; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }
  const wav = encodeWav16([left, right], sampleRate);
  return { sampleRate, tracks: { low, lead, high }, left, right, wav };
}

/** Encode 1 or 2 float PCM channels (-1..1) as a standard RIFF PCM 16-bit WAV Uint8Array. */
export function encodeWav16(channels: readonly Float32Array[], sampleRate: number): Uint8Array {
  const numChannels = channels.length;
  const numFrames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const dataBytes = numFrames * numChannels * bytesPerSample;
  const buf = new ArrayBuffer(44 + dataBytes);
  const dv = new DataView(buf);
  const writeAscii = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  dv.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, numChannels, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  dv.setUint16(32, numChannels * bytesPerSample, true);
  dv.setUint16(34, 16, true);
  writeAscii(36, "data");
  dv.setUint32(40, dataBytes, true);
  let o = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i] ?? 0));
      dv.setInt16(o, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
      o += 2;
    }
  }
  return new Uint8Array(buf);
}

/** Compute RMS (in linear amplitude) over a time window `[t0, t1)` in seconds. */
export function windowRms(pcm: Float32Array, sampleRate: number, t0: number, t1: number): number {
  const a = Math.max(0, Math.floor(t0 * sampleRate));
  const b = Math.min(pcm.length, Math.ceil(t1 * sampleRate));
  if (b <= a) return 0;
  let s = 0;
  for (let i = a; i < b; i++) s += pcm[i] * pcm[i];
  return Math.sqrt(s / (b - a));
}
