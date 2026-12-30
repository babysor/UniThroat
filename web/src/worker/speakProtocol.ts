/**
 * Protocol shared between the main thread (`AudioEngine` / `SpeakClient`), the Speak Web Worker
 * (`speakWorker.ts`), and the AudioWorklet (`processor.ts`) for asynchronous 48 kHz neural speech
 * synthesis (current streaming `CHCV0007`, with a reserved whole-phrase hook for `CHCV0008`).
 */
import type {
  BodyMix,
  Gesture,
  HumanArtic,
  PlannedSegment,
  SpeechTuning,
  VoiceProfile,
  VoiceSource,
  VoiceTelemetry,
} from "../wasm/types.ts";

/** Native synthesis rate for the Speak Web Worker (keeps CHCV0007/CHCV0008 active at 48 kHz). */
export const SPEAK_SAMPLE_RATE = 48_000;
/**
 * Render/telemetry quantum inside the worker: 768 = 3 × 256 (aligned to CHCV0007's 256-sample
 * 24 kHz hop boundary at 48 kHz and matching the worklet's 6 × 128 = 16 ms / 62.5 Hz telemetry rate).
 */
export const SPEAK_CHUNK_SAMPLES = 768;
/** Minimum buffered samples before AudioWorklet begins emitting PCM (15 ms @ 48 kHz: starts on the first post-latency chunk). */
export const SPEAK_PREBUFFER_SAMPLES = 720;
/** Worker backpressure high/low watermarks for whole-phrase pre-rendered playback (1.5 s / 0.75 s @ 48 kHz). */
export const SPEAK_MAX_BUFFERED_SAMPLES = SPEAK_SAMPLE_RATE * 1.5;
export const SPEAK_LOW_WATER_SAMPLES = SPEAK_SAMPLE_RATE * 0.75;
/** Tight live-streaming backpressure watermarks (64 ms / 32 ms @ 48 kHz) for real-time M/O/X & slider response. */
export const SPEAK_LIVE_MAX_BUFFERED_SAMPLES = SPEAK_CHUNK_SAMPLES * 4;
export const SPEAK_LIVE_LOW_WATER_SAMPLES = SPEAK_CHUNK_SAMPLES * 2;
/** Pre-allocated AudioWorklet PCM ring buffer capacity (4.0 s @ 48 kHz = 768 KB). */
export const SPEAK_RING_CAPACITY = SPEAK_SAMPLE_RATE * 4;
/** Fade-out ramp applied on instant cancellation (64 samples = 1.33 ms @ 48 kHz). */
export const SPEAK_STOP_FADE_SAMPLES = 64;
/** Default gesture lead-in and utterance release tail (matches CLI `render text`). */
export const SPEAK_LEAD_S = 0.03;
export const SPEAK_TAIL_S = 0.30;

export type SpeakRenderMode = "auto" | "stream" | "phrase";

export interface SpeakEngineState {
  body: BodyMix;
  source: Partial<VoiceSource>;
  artic: Partial<HumanArtic>;
  tipFree: boolean;
  spokenEnglish: boolean;
  useCavity: boolean;
  cavityLang?: number;
  cavityEmotion: number;
  cavityEmotionIntensity?: number;
  voiceProfile: VoiceProfile | null;
  speechTuning: Partial<SpeechTuning> | null;
  cavityVersion: number;
  /** Render English spoken utterance with pure-physics `CHV70001` V7 Unified (0 B post-filter). */
  useV7Unified?: boolean;
  /** Planning baseline F0 (Hz) used to rebase gesture targets into V7's physical trace. */
  v7PlanF0?: number;
  /** Optional pitch multiplier relative to sex default (e.g. voice card / pitch slider). */
  v7F0Ratio?: number;
}

export interface VoiceClonePackPayload {
  name: string;
  f0PriorHz: number;
  sex: "male" | "female";
  cSpk: Float32Array;
  rTot: Float32Array;
}

export interface EnrollPcmClipPayload {
  samples: Float32Array;
  sampleRate: number;
}

export interface SpeakRequestPayload {
  streamId: number;
  planId: number;
  state: SpeakEngineState;
  gestures: Gesture[];
  segments: PlannedSegment[];
  end: number;
  srcSpans?: number[][];
  cavitySpans?: number[][];
  lead?: number;
  tail?: number;
  renderMode?: SpeakRenderMode;
  /** Optional local WebGPU/CPU `CHVC0002` speaker pack for custom cloned voices (undefined for all built-in voices). */
  voiceClonePack?: VoiceClonePackPayload;
  /** Asset URL for lazy-loading `/data/voice-clone.chvc.gz` on first clone use. */
  voiceCloneModelUrl?: string;
}

export interface SpeakLiveControl {
  /** 0..1 close lips to hum (M gesture: seals lips, opens nasal velum port). */
  lipClose: number;
  /** 0..1 round & protrude lips (O gesture). */
  lipRound: number;
  /** 0..1 close lips & pinch nose shut (X gesture). */
  nasalPinch: number;
  /** Pitch multiplier relative to utterance baseline (0.60..1.60, neutral = 1.0). */
  f0Mul: number;
  /** Subglottal pressure / effort multiplier (0.30..1.60, neutral = 1.0). */
  pressureMul: number;
  /** Velopharyngeal nasal coupling gate (1.0 = normal, 0.0 = shut). */
  nasalOpen: number;
  /** Glottal open-quotient delta (-0.25..+0.25, neutral = 0.0). */
  oqDelta: number;
  /** Vocal tract length multiplier (0.80..1.25, neutral = 1.0). */
  tractScale: number;
}

export const DEFAULT_SPEAK_LIVE_CONTROL: Readonly<SpeakLiveControl> = {
  lipClose: 0,
  lipRound: 0,
  nasalPinch: 0,
  f0Mul: 1,
  pressureMul: 1,
  nasalOpen: 1,
  oqDelta: 0,
  tractScale: 1,
};

export type ToSpeakWorker =
  | { type: "init"; module: WebAssembly.Module; sampleRate: number }
  | { type: "attachPort"; port: MessagePort }
  | { type: "cavityWeights"; version: number; bytes: Uint8Array | null }
  | { type: "cavityWeightsCpu"; version: number; bytes: Uint8Array }
  | { type: "cavityCjkLora"; version: number; bytes: Uint8Array | null }
  | { type: "cavityZh"; version: number; bytes: Uint8Array | null }
  | { type: "cavityJa"; version: number; bytes: Uint8Array | null }
  | { type: "v7Weights"; version: number; bytes: Uint8Array | null }
  | { type: "liveControl"; control: SpeakLiveControl }
  | {
      type: "enrollVoiceClone";
      reqId: number;
      name: string;
      sexHint?: "male" | "female";
      clips: EnrollPcmClipPayload[];
      modelUrl: string;
    }
  | ({ type: "speak" } & SpeakRequestPayload)
  | { type: "stop"; streamId: number };

export interface SpeakStats {
  streamId: number;
  planId: number;
  firstChunkMs: number;
  rtf: number;
  latencySamples: number;
  renderMode: "stream" | "phrase";
  backend?: "webgpu" | "wasm-cpu" | "v7-pure-fdtd";
  renderedSamples: number;
  totalSamples: number;
  done: boolean;
}

export type FromSpeakWorker =
  | { type: "ready"; sampleRate: number; noncausal: boolean }
  | { type: "cavityLoaded"; version: number; ok: boolean; latencySamples: number }
  | { type: "v7Loaded"; version: number; ok: boolean }
  | { type: "needCpuCavityWeights"; version: number }
  | { type: "started"; streamId: number; planId: number; latencySamples: number; renderMode: "stream" | "phrase"; setupMs: number }
  | ({ type: "stats" } & SpeakStats)
  | {
      type: "voiceCloneEnrolled";
      reqId: number;
      ok: true;
      pack: VoiceClonePackPayload;
      backend: "webgpu" | "cpu";
      elapsedMs: number;
    }
  | { type: "voiceCloneEnrolled"; reqId: number; ok: false; error: string }
  | { type: "error"; streamId?: number; planId?: number; message: string };

export interface SpeakTeleFrame {
  /** Acoustic playback sample index (0 = start of post-latency audio). */
  sampleIdx: number;
  t: VoiceTelemetry;
  body: BodyMix;
  nPh: number;
  nOr: number;
}

export type WorkerToWorklet =
  | {
      type: "speakStart";
      streamId: number;
      planId: number;
      sampleRate: number;
      planOffset: number;
      planEnd: number;
      segments: PlannedSegment[];
      totalSamples: number;
      prebufferSamples: number;
    }
  | {
      type: "speakChunk";
      streamId: number;
      planId: number;
      pcm: Float32Array;
      tele: SpeakTeleFrame[];
    }
  | { type: "speakEnd"; streamId: number; planId: number };

export type WorkletToWorker = {
  type: "credit";
  streamId: number;
  bufferedSamples: number;
  playedSamples: number;
};
