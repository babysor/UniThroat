import { describe, expect, test } from "bun:test";
import {
  ETHOGRAM_LIBRARY,
  blendPetBodyProfiles,
  composeEthogramSequence,
  decodeAnimalVocalization,
  ethogramById,
  ethogramForSpecies,
  modulateEthogramKeys,
} from "../src/ui/creatureEthogram.ts";
import { defaultCreatureBody, extractAnimalClone } from "../src/ui/creatureCloneDsp.ts";
import { wasmModule } from "./harness.ts";

function makeTone(sr: number, dur: number, f0Start: number, f0End: number): Float32Array {
  const n = Math.floor(sr * dur);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / Math.max(1, n - 1);
    const f = f0Start * Math.pow(f0End / f0Start, u);
    phase += (2 * Math.PI * f) / sr;
    out[i] = Math.sin(Math.PI * u) * (0.6 * Math.sin(phase) + 0.25 * Math.sin(2 * phase));
  }
  return out;
}

function makeMultiBark(sr: number, count: number, f0 = 320): Float32Array {
  const step = Math.floor(sr * 0.42);
  const burst = Math.floor(sr * 0.16);
  const out = new Float32Array(count * step + Math.floor(sr * 0.1));
  for (let b = 0; b < count; b++) {
    let phase = 0;
    const base = b * step + Math.floor(sr * 0.04);
    for (let i = 0; i < burst; i++) {
      const u = i / Math.max(1, burst - 1);
      const env = Math.sin(Math.PI * u);
      const f = f0 * (1.15 - 0.35 * u);
      phase += (2 * Math.PI * f) / sr;
      out[base + i] = env * (0.55 * Math.sin(phase) + 0.3 * Math.sin(2 * phase) + 0.15 * Math.sin(3 * phase));
    }
  }
  return out;
}

describe("Open Pet Ethogram Library, Modulation, Sequencer & Decoder", () => {
  test("provides 26 expressive presets across cat (10), dog (10), and songbird (6)", () => {
    expect(ETHOGRAM_LIBRARY.length).toBe(26);
    expect(ethogramForSpecies("cat").length).toBe(10);
    expect(ethogramForSpecies("wolf").length).toBe(10);
    expect(ethogramForSpecies("songbird").length).toBe(6);
    // Verify new physical event triggers exist
    expect(ethogramById("cat_ekekek")?.keys.some((pt) => "!click" in pt.v)).toBe(true);
    expect(ethogramById("dog_play_sneeze")?.keys.some((pt) => "!sneeze" in pt.v)).toBe(true);
    expect(ethogramById("dog_happy_pant")?.keys.some((pt) => "!pant" in pt.v)).toBe(true);
    expect(ethogramById("dog_curious_sniff")?.keys.some((pt) => "!sniff" in pt.v)).toBe(true);
    expect(ethogramById("bird_mobbing_chak")?.keys.some((pt) => "!snap" in pt.v)).toBe(true);
  });

  test("modulateEthogramKeys scales pitch, pressure, and tempo while preserving !events", () => {
    const ek = ethogramById("cat_ekekek")!;
    const calm = modulateEthogramKeys(ek.keys, "cat", 0.1, 0.1);
    const urgent = modulateEthogramKeys(ek.keys, "cat", 0.95, 0.95);
    expect(urgent.duration).toBeLessThan(calm.duration);
    expect(urgent.keys.some((pt) => "!click" in pt.v)).toBe(true);
  });

  test("composeEthogramSequence chains multiple calls monotonically", () => {
    const a = ethogramById("cat_greeting_trill")!;
    const b = ethogramById("cat_feed_triple")!;
    const seq = composeEthogramSequence([a, b], 0.6, 0.7);
    expect(seq.keys.length).toBe(a.keys.length + b.keys.length);
    for (let i = 1; i < seq.keys.length; i++) {
      expect(seq.keys[i].t).toBeGreaterThanOrEqual(seq.keys[i - 1].t);
    }
  });

  test("decodeAnimalVocalization produces honest Top-2 ethogram matches + safe replies", () => {
    const pcm = makeTone(24000, 0.65, 440, 860);
    const cloned = extractAnimalClone(pcm, 24000, "cat");
    const report = decodeAnimalVocalization(cloned);
    expect(report.speciesId).toBe("cat");
    expect(report.matches.length).toBeGreaterThanOrEqual(2);
    expect(report.matches[0].confidence).toBeLessThan(1.0);
    expect(report.safeReplies.length).toBeGreaterThanOrEqual(2);
    for (const id of report.safeReplies) {
      expect(ethogramById(id)?.safeForPlayback).toBe(true);
    }
  });

  test("modulateEthogramKeys inherits cloned pet pitchScale and preserves !pant inhale/exhale split", () => {
    const yap = ethogramById("dog_play_yap")!;
    const base = modulateEthogramKeys(yap.keys, "wolf", 0.5, 0.5, 1.0);
    const chihuahua = modulateEthogramKeys(yap.keys, "wolf", 0.5, 0.5, 1.65);
    const mastiff = modulateEthogramKeys(yap.keys, "wolf", 0.5, 0.5, 0.58);
    expect(chihuahua.keys[1].v.pitch).toBeGreaterThan(base.keys[1].v.pitch * 1.45);
    expect(mastiff.keys[1].v.pitch).toBeLessThan(base.keys[1].v.pitch * 0.65);

    const pant = ethogramById("dog_happy_pant")!;
    const modPant = modulateEthogramKeys(pant.keys, "wolf", 0.9, 0.8, 1.2);
    const pantVals = modPant.keys.filter((pt) => "!pant" in pt.v).map((pt) => pt.v["!pant"]);
    expect(pantVals.some((v) => v >= 0.8)).toBe(true); // exhale HAAH preserved
    expect(pantVals.some((v) => v < 0.8)).toBe(true); // inhale huh preserved
  });

  test("decodeAnimalVocalization distinguishes multi-bark series, sustained howl, and single meow", () => {
    const multiBark = extractAnimalClone(makeMultiBark(24000, 4, 340), 24000, "wolf");
    const barkRep = decodeAnimalVocalization(multiBark);
    expect(["dog_play_yap", "dog_alert_boof"]).toContain(barkRep.matches[0].ethogramId);

    const howl = extractAnimalClone(makeTone(24000, 1.6, 480, 560), 24000, "wolf");
    const howlRep = decodeAnimalVocalization(howl);
    expect(howlRep.matches[0].ethogramId).toBe("dog_pack_howl");

    const singleMeow = extractAnimalClone(makeTone(24000, 0.55, 580, 620), 24000, "cat");
    const meowRep = decodeAnimalVocalization(singleMeow);
    expect(meowRep.matches[0].ethogramId).not.toBe("cat_feed_triple");
  });

  test("blendPetBodyProfiles fuses multi-sample profiles smoothly and preserves pitch on cross-regime Meow+Purr", () => {
    const a = { ...defaultCreatureBody(), tractScale: 1.0, pitchScale: 0.9, refEmb: Array(32).fill(0.2) };
    const b = { ...defaultCreatureBody(), tractScale: 1.2, pitchScale: 1.1, refEmb: Array(32).fill(0.8) };
    const fused = blendPetBodyProfiles(a, b, 0.5);
    expect(fused.tractScale).toBeCloseTo(1.1, 2);
    expect(fused.pitchScale).toBeCloseTo(1.0, 2);
    expect(fused.refEmb?.[0]).toBeCloseTo(0.5, 2);
    expect(fused.refEmb?.[31]).toBe(1);

    // Cross-regime Meow + Purr: preserves primary Meow pitchScale & upper harmonics while blending low chest body
    const meowBody = { ...defaultCreatureBody(), tractScale: 0.92, pitchScale: 1.18, refEmb: Array(32).fill(0.8) };
    const purrBody = { ...defaultCreatureBody(), tractScale: 1.32, pitchScale: 0.52, refEmb: Array(32).fill(0.1) };
    const cross = blendPetBodyProfiles(meowBody, purrBody, 0.42, { primaryRegime: "meow", addedRegime: "purr" });
    expect(cross.pitchScale).toBeGreaterThan(1.08);
    expect(cross.tractScale).toBeGreaterThan(0.98);
    expect(cross.refEmb![2]).toBeLessThan(0.65); // low-band chest warmth blended
    expect(cross.refEmb![20]).toBeGreaterThan(0.68); // upper-band meow brightness preserved
  });

  test("WASM renders audible, finite audio for all physical discrete events (!sneeze/!sniff/!pant/!click/!spit/!snap)", async () => {
    type Proc = { port: { onmessage: ((e: { data: unknown }) => void) | null }; process: (i: unknown, o: Float32Array[][]) => boolean };
    let Ctor: (new (o: unknown) => Proc) | null = null;
    const g = globalThis as Record<string, unknown>;
    g.sampleRate = 48000;
    g.AudioWorkletProcessor = class {
      port = { onmessage: null as unknown, postMessage: () => {} };
    };
    g.registerProcessor = (_name: string, ctor: typeof Ctor) => (Ctor = ctor);
    // @ts-expect-error cache-busting query for ethogram physical event verification test
    await import("../src/worklet/processor.ts?creature-ethogram-events");

    const eventIds = [
      "dog_play_sneeze",
      "dog_happy_pant",
      "dog_curious_sniff",
      "cat_ekekek",
      "cat_spit_hiss",
      "bird_mobbing_chak",
    ];
    const ch = new Float32Array(128);
    for (const id of eventIds) {
      const entry = ethogramById(id)!;
      const proc = new Ctor!({ processorOptions: { module: wasmModule } });
      const send = (d: unknown) => proc.port.onmessage!({ data: d });
      send({ type: "creature", id: entry.speciesId });
      send({ type: "customCall", id: `test:${id}`, keys: entry.keys, pitchRef: entry.pitchRef });
      const blocks = Math.ceil(((entry.keys[entry.keys.length - 1].t + 0.25) * 48000) / 128);
      let sumSq = 0;
      let peak = 0;
      for (let b = 0; b < blocks; b++) {
        proc.process([], [[ch]]);
        for (let i = 0; i < 128; i++) {
          const v = ch[i];
          expect(Number.isFinite(v)).toBe(true);
          sumSq += v * v;
          if (Math.abs(v) > peak) peak = Math.abs(v);
        }
      }
      const rms = Math.sqrt(sumSq / (blocks * 128));
      expect(rms).toBeGreaterThan(0.02);
      expect(peak).toBeLessThanOrEqual(1.0);
    }
  });
});
