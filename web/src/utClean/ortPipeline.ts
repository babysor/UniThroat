import type { InferenceSession, Tensor } from "onnxruntime-web";
import ortMjs from "onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url";
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url";
import { cdnAssetUrl, fetchWithCdnFallback } from "../cdn.ts";
import type { Physics } from "../wasm/utClean.ts";
import type { Planes } from "./drive.ts";
import { ENROLL_MELS, decodeAudio32k, extractEnrollmentFeatures, prepareEnrollmentAudio } from "./enroll.ts";
import { highPass55Hz } from "./mic.ts";
import { duration, prosodyIds, rendererIds, type Plan } from "./plan.ts";
import { spectra } from "./spectrum.ts";
import { assetUrl, cardShape, decodeC1Card, type VoiceAssetCard } from "./voiceCards.ts";

// Default C1 prosody sampling temperature and seed (reduces F0 variance while preserving expressiveness).
export const DEFAULT_C1_TEMP = 0.5;
export const DEFAULT_C1_SEED = 303;

type TextConfig = { vocab: Record<string, number>; habits: number };
type ModelFiles = {
  b2: Physics & { file: string; n_fft: number };
  c1: TextConfig & { file: string; tokens: [number, number] | null; default_cfg_scale?: number; guidance?: string };
  c2: TextConfig & Physics & { file: string };
  mel_enroll?: { file: string };
};
type Feeds = Record<string, Tensor>;
type Features = ReturnType<typeof spectra>;

let ortWasmBlobPromise: Promise<string> | null = null;
let webGpuProbePromise: Promise<boolean> | null = null;
let webGpuDisabled = false;

/** Probe once whether a usable WebGPU adapter is available in this browser. */
function probeWebGpu(): Promise<boolean> {
  if (webGpuDisabled) return Promise.resolve(false);
  if (!webGpuProbePromise) {
    webGpuProbePromise = (async () => {
      try {
        const nav = navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } };
        if (!nav.gpu?.requestAdapter) return false;
        const adapter = await nav.gpu.requestAdapter();
        return Boolean(adapter);
      } catch {
        return false;
      }
    })();
  }
  return webGpuProbePromise;
}

function resolveOrtWasmUrl(onProgress?: ProgressCallback): Promise<string> {
  if (!ortWasmBlobPromise) {
    const localUrl = new URL(ortWasm, document.baseURI).href;
    const cdnUrl = cdnAssetUrl("ort", "ort-wasm-simd-threaded.jsep.wasm");
    if (!cdnUrl) {
      ortWasmBlobPromise = Promise.resolve(localUrl);
    } else {
      ortWasmBlobPromise = fetchWithCdnFallback(cdnUrl, localUrl, {
        contentType: "application/wasm",
        cacheStem: "ort-wasm-simd-threaded.jsep",
        onProgress: onProgress
          ? (loaded, total) => {
              const toMB = (bytes: number) => Math.max(0, Math.round(bytes / 1_048_576));
              onProgress(
                total > 0 && loaded <= total
                  ? `Loading ONNX runtime (${toMB(loaded)} / ${Math.max(1, toMB(total))} MB)…`
                  : `Loading ONNX runtime (${toMB(loaded)} MB)…`,
              );
            }
          : undefined,
      })
        .then((bytes) => {
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          return URL.createObjectURL(new Blob([copy], { type: "application/wasm" }));
        })
        .catch(() => {
          ortWasmBlobPromise = null;
          return localUrl;
        });
    }
  }
  return ortWasmBlobPromise;
}

async function runtime(onProgress?: ProgressCallback) {
  // Default JSEP bundle provides full float64 WASM kernels needed by C2/B2
  // decode_profile (asyncify build omits float64 Mul/Cast).
  // Automatically scale to multi-threaded WASM when COOP/COEP cross-origin isolation is active.
  const [ort, wasmUrl] = await Promise.all([import("onnxruntime-web"), resolveOrtWasmUrl(onProgress)]);
  ort.env.logLevel = "error";
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated
    ? Math.min(4, navigator.hardwareConcurrency || 2)
    : 1;
  ort.env.wasm.wasmPaths = {
    wasm: wasmUrl,
    mjs: new URL(ortMjs, document.baseURI).href,
  };
  return ort;
}

const f32 = (t: Tensor) => Float32Array.from(t.data as Float32Array);
function planes(o: Feeds, physics: Physics): Planes {
  return {
    ctrl: f32(o.ctrl), spec: f32(o.spec), physics,
    speaker: { body: f32(o.body), glot: f32(o.glot), prop: Float64Array.from(o.prop.data as Float64Array) },
  };
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(n: number, temp = DEFAULT_C1_TEMP, seed?: number) {
  const z = new Float32Array(3 * n);
  if (temp <= 0) return z;
  const rand = seed === undefined ? Math.random : mulberry32(seed);
  for (let i = 0; i < z.length; i += 2) {
    const u1 = Math.max(1e-7, 1 - rand());
    const r = temp * Math.sqrt(-2 * Math.log(u1));
    const t = 2 * Math.PI * rand();
    z[i] = r * Math.cos(t);
    if (i + 1 < z.length) z[i + 1] = r * Math.sin(t);
  }
  return z;
}

export async function models() {
  const res = await fetch(assetUrl("models.json"), { cache: "no-cache" });
  if (res.status === 404 || res.headers.get("content-type")?.includes("text/html")) return null;
  if (!res.ok) throw Error(`Model manifest returned HTTP ${res.status}`);
  const pipeline = new OrtPipeline(await res.json());
  pipeline.prefetchCore();
  return pipeline;
}

export type ProgressCallback = (message: string) => void;

export class OrtPipeline {
  private sessions = new Map<string, { session: InferenceSession; ep: "webgpu" | "wasm" }>();
  private downloads = new Map<string, Promise<Uint8Array>>();
  private lock: Promise<void> = Promise.resolve();
  constructor(readonly files: ModelFiles) {}

  get supportsCloning(): boolean {
    return Boolean(this.files.mel_enroll?.file);
  }

  /** Use full 4-step prosody flow when WebGPU or multi-threaded WASM is available; 1-step fast mode on 1T CPU. */
  async recommendedNfe(): Promise<1 | 4> {
    if (globalThis.crossOriginIsolated) return 4;
    return (await probeWebGpu()) ? 4 : 1;
  }

  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.lock.then(fn, fn);
    this.lock = next.then(() => undefined, () => undefined);
    return next;
  }

  private fetchModel(file: string, label: string, onProgress?: ProgressCallback): Promise<Uint8Array> {
    const inflight = this.downloads.get(file);
    if (inflight) return inflight;
    const localUrl = assetUrl(file);
    const cdnUrl = cdnAssetUrl("ut-clean", file);
    const stem = file.replace(/\.[^.]+$/, "");
    const toMB = (bytes: number) => Math.max(0, Math.round(bytes / 1_048_576));
    const promise = fetchWithCdnFallback(cdnUrl, localUrl, {
      contentType: "application/octet-stream",
      cacheStem: stem,
      onProgress: onProgress
        ? (loaded, total) =>
            onProgress(
              total > 0 && loaded <= total
                ? `Loading ${label} (${toMB(loaded)} / ${Math.max(1, toMB(total))} MB)…`
                : `Loading ${label} (${toMB(loaded)} MB)…`,
            )
        : undefined,
    }).finally(() => {
      this.downloads.delete(file);
    });
    this.downloads.set(file, promise);
    return promise;
  }

  /** Warm a model file into Cache Storage in the background without blocking active inference. */
  prefetchModel(file: string): void {
    if (!file || this.sessions.has(file) || this.downloads.has(file)) return;
    void this.fetchModel(file, file).catch(() => {});
  }

  /** Download ORT runtime + core synthesis models in parallel immediately on startup. */
  prefetchCore(): void {
    void runtime().catch(() => {});
    if (this.files.c1?.file) this.prefetchModel(this.files.c1.file);
    if (this.files.c2?.file) this.prefetchModel(this.files.c2.file);
  }

  private run(
    file: string,
    label: string,
    feeds: Feeds,
    onProgress?: ProgressCallback,
    runStatus?: string,
    allowWebGpu = false,
    onDownloaded?: () => void,
  ): Promise<Feeds> {
    // Kick off network fetch outside the ORT session lock so downloads run in parallel.
    const bytesPromise = this.sessions.has(file) ? null : this.fetchModel(file, label, onProgress);
    // Serialize all ORT-Web JSEP create/run calls so overlapping invocations
    // can never race or trigger "Session already started".
    // C1 prosody (0 float64 ops, verified maxAbsDiff=7e-7) accelerates on WebGPU with
    // automatic WASM fallback; C2/B2/mel_enroll stay strictly on WASM because their
    // float64 decode_profile and >8-output Split ops exceed WebGPU storage buffer limits.
    return this.serialize(async () => {
      const ort = await runtime(onProgress);
      const wantGpu = allowWebGpu && !webGpuDisabled && (await probeWebGpu());
      let entry = this.sessions.get(file);
      let modelBytes: Uint8Array | null = null;

      const createSession = async (useGpu: boolean) => {
        modelBytes ??= bytesPromise ? await bytesPromise : await this.fetchModel(file, label, onProgress);
        onDownloaded?.();
        onProgress?.(`Initializing ${label}${useGpu ? " (WebGPU)" : ""}…`);
        if (useGpu) {
          try {
            const s = await ort.InferenceSession.create(modelBytes, {
              executionProviders: ["webgpu", "wasm"],
              logSeverityLevel: 3,
            });
            return { session: s, ep: "webgpu" as const };
          } catch {
            webGpuDisabled = true;
          }
        }
        const s = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ["wasm"],
          logSeverityLevel: 3,
        });
        return { session: s, ep: "wasm" as const };
      };

      if (!entry) {
        entry = await createSession(wantGpu);
        this.sessions.set(file, entry);
      }

      if (runStatus) onProgress?.(runStatus);
      // Pruning removes optional inputs (e.g. habits) unused by this checkpoint.
      const pruned = Object.fromEntries(entry.session.inputNames.map(k => [k, feeds[k]]));
      try {
        return await entry.session.run(pruned) as Feeds;
      } catch (err) {
        if (entry.ep === "webgpu") {
          // Runtime WebGPU failure on a quirky driver — seamlessly fall back to WASM once.
          webGpuDisabled = true;
          void entry.session.release?.().catch(() => {});
          this.sessions.delete(file);
          const fallback = await createSession(false);
          this.sessions.set(file, fallback);
          if (runStatus) onProgress?.(runStatus);
          return await fallback.session.run(
            Object.fromEntries(fallback.session.inputNames.map(k => [k, feeds[k]])),
          ) as Feeds;
        }
        throw err;
      }
    });
  }

  private async conditioning(kind: "c1" | "c2", card: VoiceAssetCard) {
    const { Tensor } = await runtime();
    const shape = kind === "c1" ? this.files.c1.tokens : [16, 320];
    const isDistinctC1 = kind === "c1" && Boolean(shape && (shape[0] !== 16 || shape[1] !== 320));
    let speaker = card.speaker;
    let tokens = card.tokens;

    if (shape) {
      const count = shape[0] * shape[1];
      if (isDistinctC1) {
        if (card.c1_tokens && card.c1_tokens.length === count) {
          tokens = card.c1_tokens;
          speaker = card.c1_speaker ?? card.speaker;
        } else if (card.c1_bin_url || card.c1_tokens_url) {
          const url = card.c1_bin_url ?? card.c1_tokens_url!;
          const res = await fetch(assetUrl(url));
          if (!res.ok) throw Error(`Cannot load C1 voice card (${res.status})`);
          const decoded = decodeC1Card(await res.arrayBuffer(), count);
          card.c1_tokens = decoded.c1_tokens;
          if (decoded.c1_speaker) card.c1_speaker = decoded.c1_speaker;
          tokens = decoded.c1_tokens;
          speaker = decoded.c1_speaker ?? card.speaker;
        } else if (card.synthetic) {
          tokens = new Float32Array(count);
        } else {
          throw Error("This C1 checkpoint requires c1_bin_url or c1_tokens on the voice card");
        }
      }
    }

    const result: Feeds = {
      speaker: new Tensor("float32", speaker, [1, 128]),
      f0_stats: new Tensor("float32", card.f0_stats, [1, 2]),
    };
    if (shape) {
      result.tokens = new Tensor("float32", tokens, [1, ...shape]);
    }
    if (this.files[kind].habits) {
      if (!card.synthetic && card.habits?.length !== 4) throw Error("This checkpoint needs four reference habits");
      result.habits = new Tensor("float32", Float32Array.from(card.habits ?? [0, 0, 0, 0]), [1, 4]);
    }
    return result;
  }

  async enroll(audio: Blob | ArrayBuffer, label: string, onProgress?: ProgressCallback, cleanMic = false): Promise<VoiceAssetCard> {
    const melEnroll = this.files.mel_enroll;
    if (!melEnroll?.file) throw Error("Live voice cloning requires mel_enroll.onnx in models.json");
    onProgress?.("Decoding reference audio…");
    const raw = audio instanceof ArrayBuffer ? audio : await audio.arrayBuffer();
    const decoded = await decodeAudio32k(raw);
    const mono = cleanMic ? highPass55Hz(decoded, 32000) : decoded;
    const clipped = prepareEnrollmentAudio(mono);
    onProgress?.("Extracting voice acoustics…");
    const feat = extractEnrollmentFeatures(clipped);
    const { Tensor } = await runtime();
    const out = await this.run(melEnroll.file, "Voice encoder", {
      ref_mel: new Tensor("float32", feat.refMel, [1, feat.frames, ENROLL_MELS]),
      ref_mask: new Tensor("bool", feat.refMask, [1, feat.frames]),
    }, onProgress, "Enrolling voice…");
    const profile_u = f32(out.profile_u);
    const c1_speaker = f32(out.c1_speaker);
    const c1_tokens = f32(out.c1_tokens);
    const speaker = f32(out.c2_speaker);
    const tokens = f32(out.c2_tokens);
    for (let i = 0; i < profile_u.length; i++) {
      profile_u[i] = Math.max(0, Math.min(1, profile_u[i]));
    }
    if (!profile_u.every(Number.isFinite) || !speaker.every(Number.isFinite)
        || !c1_speaker.every(Number.isFinite) || !tokens.every(Number.isFinite)
        || !c1_tokens.every(Number.isFinite)) {
      throw Error("Voice enrollment produced non-finite parameters");
    }
    return {
      card_id: `clone_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4).toString(36)}`,
      label: label.trim() || "Cloned Voice",
      is_female: feat.isFemale,
      f0_med_hz: feat.f0MedHz,
      bin_url: "",
      shape: cardShape,
      cloned: true,
      habits: Array.from(feat.habits),
      profile_u,
      speaker,
      tokens,
      c1_speaker,
      c1_tokens,
      f0_stats: feat.f0Stats,
    };
  }

  async prosody(
    plan: Plan,
    card: VoiceAssetCard,
    nfe: 1 | 4,
    cfg = this.files.c1.default_cfg_scale ?? 2.0,
    onProgress?: ProgressCallback,
    seed?: number,
    temp = DEFAULT_C1_TEMP,
  ): Promise<Plan> {
    const { Tensor } = await runtime(onProgress), c1 = this.files.c1;
    const pause = { base: "_", ipa: "_", frames: 0, wordEnd: false, stress: 0, word: 0 };
    const phones = [pause, ...plan.phones.flatMap(p => p.wordEnd ? [p, pause] : [p])];
    const ipa_tokens = new Tensor("int64", prosodyIds(phones, c1.vocab), [1, phones.length, 14]);
    const cond = await this.conditioning("c1", card);
    const call = (x: Float32Array, step: number) => this.run(c1.file, "C1 prosody", {
      ipa_tokens, ...cond, z: new Tensor("float32", x, [1, x.length / 3, 3]),
      cfg_scale: new Tensor("float32", Float32Array.of(cfg), [1]),
      step: new Tensor("int64", BigInt64Array.of(BigInt(step)), [1]),
    }, onProgress, "Planning speech…", true, () => this.prefetchModel(this.files.c2.file));
    const first = await call(new Float32Array(3), 4);
    const frames = first.phone_durs.data as Int32Array;
    let track: Float32Array = noise(frames.reduce((a, b) => a + b, 0), temp, seed);
    for (const step of nfe === 1 ? [4] : [0, 1, 2, 3]) track = f32((await call(track, step)).track);
    return { track, phones: phones.map((p, i) => ({ ...p, frames: frames[i] })).filter(p => p.frames > 0) };
  }

  async render(plan: Plan, card: VoiceAssetCard, profile: Float32Array, onProgress?: ProgressCallback) {
    const { Tensor } = await runtime(onProgress), c2 = this.files.c2, t = duration(plan);
    const result = await this.run(c2.file, "C2 renderer", {
      ...await this.conditioning("c2", card),
      ipa: new Tensor("int64", rendererIds(plan, c2.vocab), [1, t, 11]),
      track: new Tensor("float32", plan.track, [1, t, 3]),
      profile_u: new Tensor("float32", profile, [1, 78]),
    }, onProgress, "Rendering vocal tract…");
    return planes(result, c2);
  }

  async decode(bytes: ArrayBuffer, cleanMic = false) {
    const { n_fft, tick_hz } = this.files.b2, rate = tick_hz / 2;
    const MAX_ANALYZE_SEC = 20;
    const ctx = new OfflineAudioContext(1, 1, rate);
    let buffer = await ctx.decodeAudioData(bytes.slice(0));
    if (buffer.length === 0) throw new Error("Audio file contains no samples");
    const dur = Math.min(buffer.duration, MAX_ANALYZE_SEC);
    if (buffer.sampleRate !== rate || buffer.duration > MAX_ANALYZE_SEC) {
      const targetLen = Math.max(1, Math.round(dur * rate));
      const resampler = new OfflineAudioContext(1, targetLen, rate);
      const src = resampler.createBufferSource();
      src.buffer = buffer;
      src.connect(resampler.destination);
      src.start(0, 0, dur);
      buffer = await resampler.startRendering();
    }
    const mono = new Float32Array(buffer.length);
    for (let j = 0; j < buffer.numberOfChannels; j++) {
      const ch = buffer.getChannelData(j);
      for (let i = 0; i < mono.length; i++) mono[i] += ch[i] / buffer.numberOfChannels;
    }
    return spectra(cleanMic ? highPass55Hz(mono, rate) : mono, rate, n_fft);
  }

  async analyze(input: Features, delta: Float32Array, onProgress?: ProgressCallback) {
    const { Tensor } = await runtime(), b2 = this.files.b2, t = input.f0.length;
    const o = await this.run(b2.file, "B2 analyzer", {
      stft: new Tensor("float32", input.stft, [1, t, b2.n_fft / 2 + 1, 2]),
      power1024: new Tensor("float32", input.power, [1, t, 513]),
      pitch_hz: new Tensor("float32", input.f0, [1, t]),
      profile_delta: new Tensor("float32", delta, [1, 78]),
    }, onProgress, "Analyzing recording…");
    const profile = f32(o.profile_u);
    for (let i = 0; i < profile.length; i++) profile[i] = Math.max(0, Math.min(1, profile[i]));
    return { ...planes(o, b2), profile };
  }
}
