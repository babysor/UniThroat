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

  test("blendPetBodyProfiles fuses multi-sample profiles smoothly", () => {
    const a = { ...defaultCreatureBody(), tractScale: 1.0, pitchScale: 0.9, refEmb: Array(32).fill(0.2) };
    const b = { ...defaultCreatureBody(), tractScale: 1.2, pitchScale: 1.1, refEmb: Array(32).fill(0.8) };
    const fused = blendPetBodyProfiles(a, b, 0.5);
    expect(fused.tractScale).toBeCloseTo(1.1, 2);
    expect(fused.pitchScale).toBeCloseTo(1.0, 2);
    expect(fused.refEmb?.[0]).toBeCloseTo(0.5, 2);
    expect(fused.refEmb?.[31]).toBe(1);
  });
});
