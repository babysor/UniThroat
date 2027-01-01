/**
 * Week 1 Acceptance Suite for UniThroat · Play the Voice (v1):
 * 1. Format & validation: Atlas-Hum.json is exact 67 bytes, round-trips byte-identically,
 *    rejects out-of-range ticks, out-of-order events, unknown versions/scores/actions.
 * 2. Acoustic physics: Original vs M vs X are bit-identical before sample 61,440 (1.28 s @ 48 kHz),
 *    share identical pitch & breath plans, M closes lips while keeping nasal port open,
 *    X closes both lips and velum (>= 40 dB quieter RMS than M in 1.40..1.70 s), and
 *    M returns within 0.05 cm of original lip aperture in 1.95..2.10 s after release.
 * 3. Determinism, voice switch & 3-voice choir WAV export: save -> reload produces bit-identical PCM;
 *    M -> F preserves timing while changing PCM; Low/Lead/High render separately into a valid 48 kHz WAV.
 * 4. Worklet live hold/release: reserved tag appends without replacing song, reports audio-thread clock
 *    via gestureAck, and rapid press/release leaves zero stuck gestures.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { initEngine, wasmModule } from "./harness.ts";
import { fromUtf8 } from "../src/wasm/wire.ts";
import type { PerformanceFile } from "../src/song/performance.ts";

await initEngine();
const {
  ATLAS_HUM_SAMPLE,
  ATLAS_SCORE_ID,
  PERFORMANCE_TICKS,
  PERFORMANCE_TAG_BASE,
  buildAtlasPlan,
  buildLiveActionGesture,
  decodePerformanceHash,
  encodePerformanceHash,
  parsePerformance,
  renderChoirOffline,
  renderPerformanceOffline,
  secToTick,
  serializePerformance,
  tickToSec,
  windowRms,
} = await import("../src/song/performance.ts");

describe("01 performance format & Atlas-Hum.json", () => {
  test("Atlas-Hum.json is 67 bytes and round-trips byte-identically", () => {
    const raw = readFileSync(new URL("../../docs/examples/Atlas-Hum.json", import.meta.url), "utf8");
    expect(Buffer.byteLength(raw, "utf8")).toBe(67);
    const parsed = parsePerformance(raw);
    expect(parsed).toEqual(ATLAS_HUM_SAMPLE);
    expect(serializePerformance(parsed)).toBe(raw);
    expect(tickToSec(480)).toBeCloseTo(1.28, 9);
    expect(tickToSec(660)).toBeCloseTo(1.76, 9);
    expect(secToTick(1.28)).toBe(480);
    expect(secToTick(1.76)).toBe(660);
  });

  test("rejects unknown version, unknown score, out-of-range ticks, out-of-order ticks, and bad actions", () => {
    expect(() => parsePerformance('{"v":2,"score":"atlas-120-0","body":"M","events":[]}')).toThrow();
    expect(() => parsePerformance('{"v":1,"score":"other-score","body":"M","events":[]}')).toThrow();
    expect(() => parsePerformance('{"v":1,"score":"atlas-120-0","body":"C","events":[]}')).toThrow();
    expect(() => parsePerformance('{"v":1,"score":"atlas-120-0","body":"M","events":[[-1,1]]}')).toThrow();
    expect(() => parsePerformance(`{"v":1,"score":"atlas-120-0","body":"M","events":[[${PERFORMANCE_TICKS + 1},1]]}`)).toThrow();
    expect(() => parsePerformance('{"v":1,"score":"atlas-120-0","body":"M","events":[[480.5,1]]}')).toThrow();
    expect(() => parsePerformance('{"v":1,"score":"atlas-120-0","body":"M","events":[[660,1],[480,0]]}')).toThrow();
    expect(() => parsePerformance('{"v":1,"score":"atlas-120-0","body":"M","events":[[480,4]]}')).toThrow();
    // Same tick collapses to final state
    const collapsed = parsePerformance('{"v":1,"score":"atlas-120-0","body":"M","events":[[480,1],[480,3],[660,0]]}');
    expect(collapsed.events).toEqual([
      [480, 3],
      [660, 0],
    ]);
  });
});

describe("02–04 physical acoustics, determinism & 3-voice choir WAV", () => {
  const basePerf: PerformanceFile = { v: 1, score: ATLAS_SCORE_ID, body: "M", events: [] };
  const mPerf: PerformanceFile = { v: 1, score: ATLAS_SCORE_ID, body: "M", events: [[480, 1], [660, 0]] };
  const xPerf: PerformanceFile = { v: 1, score: ATLAS_SCORE_ID, body: "M", events: [[480, 3], [660, 0]] };

  test("Original, M, and X are bit-identical before sample 61,440 and preserve identical pitch/breath score", () => {
    const planOrig = buildAtlasPlan({ body: "M", events: [] });
    const planM = buildAtlasPlan({ body: "M", events: mPerf.events });
    const planX = buildAtlasPlan({ body: "M", events: xPerf.events });
    const pitchBreath = (gs: typeof planOrig.gestures) =>
      gs.filter((g) => g.targets.f0 !== undefined || g.targets.breath !== undefined);
    expect(pitchBreath(planM.gestures)).toEqual(pitchBreath(planOrig.gestures));
    expect(pitchBreath(planX.gestures)).toEqual(pitchBreath(planOrig.gestures));

    const orig = renderPerformanceOffline(wasmModule, basePerf, { captureTelemetry: true });
    const m = renderPerformanceOffline(wasmModule, mPerf, { captureTelemetry: true });
    const x = renderPerformanceOffline(wasmModule, xPerf, { captureTelemetry: true });

    // 1.28 s * 48,000 Hz = 61,440 samples strictly bit-identical
    for (let i = 0; i < 61_440; i++) {
      if (orig.pcm[i] !== m.pcm[i] || orig.pcm[i] !== x.pcm[i]) {
        throw new Error(`Diverged early at sample ${i}: orig=${orig.pcm[i]}, m=${m.pcm[i]}, x=${x.pcm[i]}`);
      }
    }

    // Measure 1.40..1.70 s: M closes lips with positive velum port; X closes both and drops >= 40 dB
    const meanIn = (arr: typeof m.telemetry, t0: number, t1: number, fn: (b: (typeof m.telemetry)[number]) => number) => {
      const slice = arr.filter((b) => b.timeSec >= t0 && b.timeSec <= t1);
      expect(slice.length).toBeGreaterThan(0);
      return slice.reduce((a, b) => a + fn(b), 0) / slice.length;
    };

    const mLip = meanIn(m.telemetry, 1.40, 1.70, (b) => b.lipAp);
    const mVelumPort = meanIn(m.telemetry, 1.40, 1.70, (b) => b.velumPort);
    const xLip = meanIn(x.telemetry, 1.40, 1.70, (b) => b.lipAp);
    const xVelumPort = meanIn(x.telemetry, 1.40, 1.70, (b) => b.velumPort);

    expect(mLip).toBeLessThanOrEqual(0.02);
    expect(mVelumPort).toBeGreaterThan(0.05);
    expect(xLip).toBeLessThanOrEqual(0.02);
    expect(xVelumPort).toBeLessThanOrEqual(0.02);

    const rmsM = windowRms(m.pcm, 48_000, 1.40, 1.70);
    const rmsX = windowRms(x.pcm, 48_000, 1.40, 1.70);
    const dbDrop = 20 * Math.log10(Math.max(1e-12, rmsM) / Math.max(1e-12, rmsX));
    expect(dbDrop).toBeGreaterThanOrEqual(40);

    // Post-release 1.95..2.10 s: lip aperture recovers within 0.05 cm of original
    const origLipPost = meanIn(orig.telemetry, 1.95, 2.10, (b) => b.lipAp);
    const mLipPost = meanIn(m.telemetry, 1.95, 2.10, (b) => b.lipAp);
    expect(Math.abs(mLipPost - origLipPost)).toBeLessThan(0.05);
  });

  test("save -> reload produces bit-identical PCM; M -> F keeps timing and changes PCM; 3-voice choir exports valid WAV", () => {
    const saved = serializePerformance(mPerf);
    const reloaded = parsePerformance(saved);
    const r1 = renderPerformanceOffline(wasmModule, mPerf);
    const r2 = renderPerformanceOffline(wasmModule, reloaded);
    expect(r1.pcm.length).toBe(r2.pcm.length);
    for (let i = 0; i < r1.pcm.length; i++) {
      if (r1.pcm[i] !== r2.pcm[i]) throw new Error(`Non-deterministic PCM at sample ${i}`);
    }

    const femPerf: PerformanceFile = { ...reloaded, body: "F" };
    expect(femPerf.events).toEqual(reloaded.events);
    const rf = renderPerformanceOffline(wasmModule, femPerf);
    let diff = 0;
    for (let i = 0; i < r1.pcm.length; i++) diff += Math.abs(r1.pcm[i] - rf.pcm[i]);
    expect(diff / r1.pcm.length).toBeGreaterThan(1e-3);

    const choir = renderChoirOffline(wasmModule, reloaded);
    expect(choir.tracks.low.length).toBe(144_000);
    expect(choir.tracks.lead.length).toBe(144_000);
    expect(choir.tracks.high.length).toBe(144_000);
    // Standard 44-byte RIFF/WAVE header + 144,000 stereo 16-bit frames
    expect(choir.wav.byteLength).toBe(44 + 144_000 * 4);
    expect(String.fromCharCode(...choir.wav.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...choir.wav.slice(8, 12))).toBe("WAVE");
    expect(windowRms(choir.left, 48_000, 0.35, 2.20)).toBeGreaterThan(0.01);
    expect(windowRms(choir.right, 48_000, 0.35, 2.20)).toBeGreaterThan(0.01);
  });
});

describe("02 worklet live press/release ack & recovery", () => {
  test("press appends with reserved tag without replacing song, acks audio-thread clock, and release recovers cleanly", async () => {
    type Proc = { port: { onmessage: ((e: { data: unknown }) => void) | null }; process: (i: unknown, o: Float32Array[][]) => boolean };
    let Ctor: (new (o: unknown) => Proc) | null = null;
    const posted: { type: string; ack?: number; kind?: string; clock?: number; tag?: number; id?: number; t0?: number }[] = [];
    const g = globalThis as Record<string, unknown>;
    g.sampleRate = 48000;
    g.AudioWorkletProcessor = class {
      port = { onmessage: null as unknown, postMessage: (m: (typeof posted)[number]) => posted.push(m) };
    };
    g.registerProcessor = (_name: string, ctor: typeof Ctor) => (Ctor = ctor);
    await import("../src/worklet/processor.ts");
    const p = new Ctor!({ processorOptions: { module: wasmModule } });
    const send = (data: unknown) => p.port.onmessage!({ data });
    const block = () => p.process([], [[new Float32Array(128)]]);
    const { x, h } = p as unknown as { x: Record<string, (...a: number[]) => number> & { memory: WebAssembly.Memory }; h: number };
    const scoreJson = () => {
      x.engine_score_json(h);
      return JSON.parse(fromUtf8(new Uint8Array(x.memory.buffer, x.chimera_result_ptr(), x.chimera_result_len()))) as { tag?: number; t1: number }[];
    };

    const plan = buildAtlasPlan({ body: "M" });
    send({ type: "schedule", gestures: plan.gestures, segments: plan.segments, end: plan.end, id: 1, replace: true, lead: 0 });
    for (let i = 0; i < 480; i++) block(); // advance to 1.28 s
    // Expired score gestures have been retired during those 480 blocks.
    // Compare the live score on either side of the press at the same clock.
    const beforePress = scoreJson();
    expect(beforePress.length).toBeGreaterThan(0);
    const tag1 = PERFORMANCE_TAG_BASE + 1;
    send({ type: "schedule", gestures: [buildLiveActionGesture(1, tag1)], segments: [], end: 0, id: 2, replace: false, lead: 0, ack: 101 });
    const afterPress = scoreJson();
    expect(afterPress.filter(g => g.tag === tag1).length).toBe(1);
    expect(afterPress.filter(g => g.tag !== tag1)).toEqual(beforePress);

    const pressAck = posted.find((m) => m.type === "gestureAck" && m.ack === 101);
    expect(pressAck?.kind).toBe("press");
    expect(pressAck?.clock).toBeCloseTo(1.28, 3);

    for (let i = 0; i < 180; i++) block(); // advance to 1.76 s
    send({ type: "release", tag: tag1, ack: 102 });
    const relAck = posted.find((m) => m.type === "gestureAck" && m.ack === 102);
    expect(relAck?.kind).toBe("release");
    expect(relAck?.clock).toBeCloseTo(1.76, 3);

    // Rapid press/release burst leaves no open-ended (t1 > 30) stuck gestures
    for (let k = 0; k < 5; k++) {
      const tg = PERFORMANCE_TAG_BASE + 10 + k;
      send({ type: "schedule", gestures: [buildLiveActionGesture((k % 3 + 1) as 1 | 2 | 3, tg)], segments: [], end: 0, id: 10 + k, replace: false, lead: 0, ack: 200 + k });
      block();
      send({ type: "release", tag: tg, ack: 300 + k });
      block();
    }
    const openEnded = scoreJson().filter((g) => g.tag !== undefined && g.tag >= PERFORMANCE_TAG_BASE && g.t1 > 30);
    expect(openEnded.length).toBe(0);
  });

  test("5. URL hash sharing: 67-byte gesture round-trips via #g= token and rejects garbage", () => {
    const token = encodePerformanceHash(ATLAS_HUM_SAMPLE);
    expect(token.length).toBeGreaterThan(20);
    expect(token).not.toMatch(/[+/=]/);
    expect(decodePerformanceHash(`#g=${token}`)).toEqual(ATLAS_HUM_SAMPLE);
    expect(decodePerformanceHash(token)).toEqual(ATLAS_HUM_SAMPLE);
    expect(decodePerformanceHash("#g=not-valid-base64!!!")).toBeNull();
    expect(decodePerformanceHash("")).toBeNull();
  });
});
