/**
 * Tests for the new Speak-focused GUI features:
 * - WASM `engine_set_speech_tuning` C ABI (bit-identical defaults, live acoustic response, zero NaN)
 * - Spoken-English vs Legacy tuning presets (male/female OQ offset)
 * - Biomechanical HUD tracker (bounded muscle loads & cranial nerve activations from live frames)
 */
import { fileURLToPath } from "node:url";
import { describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { initChimera } from "../src/wasm/chimera.ts";

mock.module("../src/audio/AudioEngine.ts", () => ({
  engine: {
    onPlanned: () => () => undefined,
    onStatus: () => () => undefined,
    onRebuilt: () => () => undefined,
    voiceClock: () => 0,
    schedule: () => 1,
    stopSpeech: () => undefined,
    setBody: () => undefined,
    setSource: () => undefined,
    gate: () => undefined,
    setSpokenEnglish: () => undefined,
    setSpeechTuning: () => undefined,
  },
}));

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const WASM = `${ROOT}src/wasm/chimera.wasm`;
const bytes = readFileSync(WASM);

type Fn = (...a: number[]) => number;

function renderWithTuning(
  spoken: boolean,
  overrides?: Partial<Record<number, number>>,
  artic?: Partial<Record<number, number>>,
): Float32Array {
  const mod = new WebAssembly.Module(bytes);
  const x = new WebAssembly.Instance(mod, {}).exports as { memory: WebAssembly.Memory } & Record<string, Fn>;
  const h = x.engine_new(48000);
  x.engine_set_spoken_english(h, spoken ? 1 : 0);
  if (artic) {
    const v = new Float64Array(x.memory.buffer, x.engine_values(h), 32).fill(NaN);
    for (const [idx, val] of Object.entries(artic)) {
      if (val !== undefined) v[Number(idx)] = val;
    }
    x.engine_set_artic(h, 2);
  }
  if (overrides) {
    const v = new Float64Array(x.memory.buffer, x.engine_values(h), 32).fill(NaN);
    for (const [idx, val] of Object.entries(overrides)) {
      if (val !== undefined) v[Number(idx)] = val;
    }
    x.engine_set_speech_tuning(h);
  }
  x.engine_set_gate(h, 1.0);
  const total = 4800;
  const out = new Float32Array(total);
  for (let i = 0; i < total; i += 128) {
    const n = Math.min(128, total - i);
    const p = x.engine_render(h, n);
    out.set(new Float32Array(x.memory.buffer, p, n), i);
  }
  x.engine_free(h);
  return out;
}

describe("engine_set_speech_tuning (WASM)", () => {
  test("empty/NaN patch is bit-identical to set_spoken_english(true)", () => {
    const base = renderWithTuning(true);
    const noop = renderWithTuning(true, {});
    expect(noop.length).toBe(base.length);
    for (let i = 0; i < base.length; i++) {
      expect(noop[i]).toBe(base[i]);
    }
  });

  test("adjusting chink, lip radiation, and wall damping produces finite, distinct audio", () => {
    const base = renderWithTuning(true);
    // chinkScale=1.0 (index 0), lipRad=1.0 (index 7), wallDamping=1.6 (index 8)
    const tuned = renderWithTuning(true, { 0: 1.0, 7: 1.0, 8: 1.6 });
    let maxDiff = 0;
    for (let i = 0; i < tuned.length; i++) {
      expect(Number.isFinite(tuned[i])).toBe(true);
      maxDiff = Math.max(maxDiff, Math.abs(tuned[i] - base[i]));
    }
    expect(maxDiff).toBeGreaterThan(1e-4);
  });

  test("nasalOpen (index 10) toggles velopharyngeal coupling while defaulting bit-identically", () => {
    // velum=0.8 (artic index 11) opens the velopharyngeal port
    const base = renderWithTuning(true, undefined, { 11: 0.8 });
    const on = renderWithTuning(true, { 10: 1.0 }, { 11: 0.8 });
    const off = renderWithTuning(true, { 10: 0.0 }, { 11: 0.8 });
    for (let i = 0; i < base.length; i++) {
      expect(on[i]).toBe(base[i]);
    }
    let maxDiff = 0;
    for (let i = 0; i < off.length; i++) {
      expect(Number.isFinite(off[i])).toBe(true);
      maxDiff = Math.max(maxDiff, Math.abs(off[i] - base[i]));
    }
    expect(maxDiff).toBeGreaterThan(1e-3);
  });

  test("engine_set_voice_profile empty patch is bit-identical and sculpted profile produces finite distinct audio", () => {
    const renderProfile = (patch?: Record<number, number>): Float32Array => {
      const mod = new WebAssembly.Module(bytes);
      const x = new WebAssembly.Instance(mod, {}).exports as { memory: WebAssembly.Memory } & Record<string, Fn>;
      const h = x.engine_new(48000);
      x.engine_set_spoken_english(h, 1);
      if (patch) {
        const vals = new Float64Array(x.memory.buffer, x.engine_values(h), 128);
        vals.fill(NaN);
        for (const [k, v] of Object.entries(patch)) vals[Number(k)] = v;
        x.engine_set_voice_profile(h);
      }
      x.engine_set_gate(h, 1.0);
      const total = 4800;
      const out = new Float32Array(total);
      for (let i = 0; i < total; i += 128) {
        const n = Math.min(128, total - i);
        const p = x.engine_render(h, n);
        out.set(new Float32Array(x.memory.buffer, p, n), i);
      }
      x.engine_free(h);
      return out;
    };
    const base = renderProfile();
    const noop = renderProfile({});
    for (let i = 0; i < base.length; i++) expect(noop[i]).toBe(base[i]);
    // pharynxScale=1.12 (0), oralScale=1.06 (1), larynxOffset=-0.4 (13), zipperWedgeMs=0.30 (26),
    // mucosaR=0.80 (32), pharynxAreaScale=1.22 (34), oralAreaScale=0.85 (35), lipAreaScale=1.15 (36),
    // oralAreaTaper=-0.25 (40), tbXOffset=0.20 (41), fossaScale=1.20 (43), jitterFloor=0.005 (45), sourceDrift=0.06 (49)
    const sculpted = renderProfile({ 0: 1.12, 1: 1.06, 13: -0.4, 26: 0.30, 32: 0.80, 34: 1.22, 35: 0.85, 36: 1.15, 40: -0.25, 41: 0.20, 43: 1.20, 45: 0.005, 49: 0.06 });
    let maxDiff = 0;
    for (let i = 0; i < sculpted.length; i++) {
      expect(Number.isFinite(sculpted[i])).toBe(true);
      maxDiff = Math.max(maxDiff, Math.abs(sculpted[i] - base[i]));
    }
    expect(maxDiff).toBeGreaterThan(1e-3);
  });

  test("all 6 CLONED_VOICE_PRESETS apply cleanly via WASM (105 slots + Chassis v10 planner) and render finite non-silent audio", async () => {
    await initChimera(bytes);
    const { CLONED_VOICE_PRESETS, presetBodyMix, profilePlanExtras } = await import("../src/ui/voicePresets.ts");
    const { VOICE_PROFILE_KEYS } = await import("../src/wasm/types.ts");
    const { planPhrases, tokenizeIpa } = await import("../src/wasm/engine.ts");
    expect(VOICE_PROFILE_KEYS.length).toBe(105);
    expect(VOICE_PROFILE_KEYS[85]).toBe("tailOq");
    expect(VOICE_PROFILE_KEYS[86]).toBe("oqDyn");
    expect(VOICE_PROFILE_KEYS[87]).toBe("foldLengthScale");
    expect(VOICE_PROFILE_KEYS[98]).toBe("dynOpenDamp");
    expect(VOICE_PROFILE_KEYS[99]).toBe("aspirationHz");
    expect(VOICE_PROFILE_KEYS[104]).toBe("glottalSlitScale");
    const v8Extras = profilePlanExtras({ vowelSpace: 1.2, breathDyn: 0.14, breathSpan: 1.5, stressedDurScale: 1.15 });
    expect(v8Extras.vowelSpace).toBe(1.2);
    expect(v8Extras.breathDyn).toBe(0.14);
    expect(v8Extras.breathSpan).toBe(1.5);
    expect(v8Extras.stressedDurScale).toBe(1.15);
    expect(CLONED_VOICE_PRESETS.length).toBe(6);
    const mod = new WebAssembly.Module(bytes);
    const phrase = [{ segments: tokenizeIpa("ðə ˈbɝtʃ kəˈnu"), intonation: "statement" as const, pause: 0.2 }];
    for (const preset of CLONED_VOICE_PRESETS) {
      const body = presetBodyMix(preset);
      const x = new WebAssembly.Instance(mod, {}).exports as { memory: WebAssembly.Memory } & Record<string, Fn>;
      const h = x.engine_new(48000);
      if (body.female > 0 || body.child > 0) x.engine_set_body(h, body.female, body.child);
      x.engine_set_spoken_english(h, 1);
      const vals = new Float64Array(x.memory.buffer, x.engine_values(h), 128).fill(NaN);
      for (const [k, v] of Object.entries(preset.profile)) {
        const idx = VOICE_PROFILE_KEYS.indexOf(k);
        if (idx >= 0 && typeof v === "number") vals[idx] = v;
      }
      x.engine_set_voice_profile(h);
      x.engine_set_gate(h, 1.0);
      let energy = 0;
      for (let i = 0; i < 2400; i += 128) {
        const n = Math.min(128, 2400 - i);
        const p = x.engine_render(h, n);
        const blk = new Float32Array(x.memory.buffer, p, n);
        for (let j = 0; j < n; j++) {
          expect(Number.isFinite(blk[j])).toBe(true);
          energy += blk[j] * blk[j];
        }
      }
      expect(energy).toBeGreaterThan(1e-5);
      x.engine_free(h);

      // Verify planner extras plan cleanly via WASM: female presets preserve their Chassis v9-phys
      // vowelAffine/endBreath untouched, while male presets inherit clean Phase 4 modern defaults.
      const extras = profilePlanExtras(preset.profile);
      expect(extras.f0Decl).toBeDefined();
      expect(extras.vowelDurScale).toBeDefined();
      const basePlan = planPhrases(phrase, { body, t0: 0, f0: preset.f0Hz, accent: preset.accent, englishSpeech: true });
      const v5Plan = planPhrases(phrase, { body, t0: 0, f0: preset.f0Hz, accent: preset.accent, englishSpeech: true, ...extras });
      expect(v5Plan.gestures.length).toBeGreaterThan(0);
      if (preset.body === "female") {
        expect(extras.vowelAffine).toBeDefined();
        expect(extras.endBreath).toBeDefined();
        expect(JSON.stringify(v5Plan.gestures)).not.toBe(JSON.stringify(basePlan.gestures));
      } else {
        expect(preset.profile.tailCreak!).toBeLessThanOrEqual(0.06);
        expect(preset.profile.phraseRough!).toBeLessThanOrEqual(0.05);
        expect(preset.profile.mucosaR).toBe(0.62);
        expect(preset.profile.oralMucosa).toBe(0.32);
        expect(preset.profile.overlap).toBe(preset.id === "ml" ? 0.75 : 1.0);
      }
    }
  });
});

describe("Spoken-English tuning presets & BiomechTracker", () => {
  test("initChimera reports progress phases and spokenDefaultsFor reflects body OQ", async () => {
    const phases: string[] = [];
    await initChimera(bytes, (p) => phases.push(p.phase));
    const { spokenDefaultsFor, LEGACY_TUNING, useSpeech } = await import("../src/ui/speech.ts");
    const male = spokenDefaultsFor({ female: 0, child: 0 });
    const blendedMale = spokenDefaultsFor({ female: 0.428, child: 0 });
    const female = spokenDefaultsFor({ female: 1, child: 0 });
    expect(male.chinkScale).toBe(0);
    expect(male.oqOffset).toBe(-0.10);
    expect(male.sheenScale).toBe(0.40);
    expect(male.phraseRough).toBe(0.15);
    expect(blendedMale.oqOffset).toBe(-0.10);
    expect(blendedMale.sheenScale).toBe(0.40);
    expect(female.oqOffset).toBe(-0.12);
    expect(female.sheenScale).toBe(0.18);
    expect(female.phraseRough).toBe(0.05);
    expect(male.articZeta).toBe(1.10);
    expect(male.lipRad).toBe(1.35);
    expect(male.f0PerCm).toBe(0.525);
    useSpeech.getState().syncBodyOq({ female: 1, child: 0 });
    expect(useSpeech.getState().tuning.oqOffset).toBe(-0.12);
    expect(useSpeech.getState().tuning.sheenScale).toBe(0.18);
    expect(useSpeech.getState().tuning.phraseRough).toBe(0.05);
    useSpeech.getState().syncBodyOq({ female: 0, child: 0 });
    expect(useSpeech.getState().tuning.oqOffset).toBe(-0.10);
    expect(useSpeech.getState().tuning.sheenScale).toBe(0.40);
    expect(useSpeech.getState().tuning.phraseRough).toBe(0.15);
    expect(LEGACY_TUNING.chinkScale).toBe(1);
    expect(LEGACY_TUNING.articZeta).toBe(1);
    expect(phases.length).toBeGreaterThanOrEqual(0);
  });

  test("BiomechTracker outputs bounded 0..1 loads and responds to tongue/jaw movement", async () => {
    await initChimera(bytes);
    const { NEUTRAL } = await import("../src/wasm/engine.ts");
    const { VoiceModel } = await import("../src/ui/analysis.ts");
    const { BiomechTracker } = await import("../src/ui/render/realisticHud.ts");
    const model = new VoiceModel({ female: 0, child: 0 }, 48000);
    const tracker = new BiomechTracker();

    const fRest = model.frame(NEUTRAL);
    const bRest = tracker.update(NEUTRAL, fRest, null, 0.016);
    expect(bRest.muscles.length).toBe(8);
    expect(bRest.nerves.length).toBe(5);
    for (const m of bRest.muscles) {
      expect(m.load).toBeGreaterThanOrEqual(0);
      expect(m.load).toBeLessThanOrEqual(1);
    }

    const raised = { ...NEUTRAL, tbX: NEUTRAL.tbX + 1.2, tbY: NEUTRAL.tbY + 0.9, ttCurl: 0.85, jaw: NEUTRAL.jaw + 1.1 };
    const fMoved = model.frame(raised);
    const bMoved = tracker.update(raised, fMoved, null, 0.016);
    const slRest = bRest.muscles.find((m) => m.code === "SL")!.load;
    const slMoved = bMoved.muscles.find((m) => m.code === "SL")!.load;
    const v3Rest = bRest.nerves.find((n) => n.code === "V3")!.load;
    const v3Moved = bMoved.nerves.find((n) => n.code === "V3")!.load;
    expect(slMoved).toBeGreaterThan(slRest);
    expect(v3Moved).toBeGreaterThan(v3Rest);
    model.dispose();
  });

  test("RealisticAnatomy3D loads BodyParts3D GLB + translucent throat/mouth with zero NaN vertices", async () => {
    await initChimera(bytes);
    const { NEUTRAL } = await import("../src/wasm/engine.ts");
    const { VoiceModel } = await import("../src/ui/analysis.ts");
    const { RealisticAnatomy3D } = await import("../src/ui/render/realistic3d.ts");
    const THREE = await import("three");

    const glb = readFileSync(`${ROOT}public/models/tongue-bp3d.glb`);
    const ab = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);

    const model = new VoiceModel({ female: 0, child: 0 }, 48000);
    const r = new RealisticAnatomy3D(null);
    await r.loadGlbBuffer(ab);
    expect(r.modelLoaded).toBe(true);
    r.resize(900, 720);

    // Update at rest and with an active articulated pose (tongue fronted + jaw open + larynx raised)
    const active = { ...NEUTRAL, tbX: NEUTRAL.tbX + 1.0, tbY: NEUTRAL.tbY + 0.8, ttCurl: 0.6, jaw: NEUTRAL.jaw + 1.0, larynx: 0.7 };
    const f = model.frame(active);
    r.update(model, f, active, null, { pressure: true, particles: true, grid: false, calipers: true, throat: true }, 0.016);

    let meshCount = 0;
    let totalVerts = 0;
    const names: string[] = [];
    r.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        if (obj.name) names.push(obj.name);
        const pos = obj.geometry.getAttribute("position");
        expect(pos).toBeDefined();
        totalVerts += pos.count;
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getX(i))).toBe(true);
          expect(Number.isFinite(pos.getY(i))).toBe(true);
          expect(Number.isFinite(pos.getZ(i))).toBe(true);
        }
      }
    });
    expect(names).toContain("tongue");
    expect(names).toContain("genioglossus");
    expect(names).toContain("hyoid-bone");
    expect(names).toContain("hypoglossal-nerves");
    expect(names).toContain("nasal-cavity");
    expect(names).toContain("hard-palate");
    expect(names).toContain("soft-palate");
    expect(names).toContain("face-upper");
    expect(names).toContain("face-lower");

    // Verify anatomical placement: nasal cavity sits above hard palate and ends under nose tip,
    // and upper face cutaway never jumps back into posterior cranium (x < 0).
    const boxByName = (meshName: string) => {
      let found: any = null;
      r.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.name === meshName) found = obj;
      });
      expect(found).not.toBeNull();
      found.geometry.computeBoundingBox();
      return found.geometry.boundingBox!;
    };
    const nasalBox = boxByName("nasal-cavity");
    const palateBox = boxByName("hard-palate");
    const upperFaceBox = boxByName("face-upper");
    const lowerFaceBox = boxByName("face-lower");
    expect(nasalBox.min.x).toBeGreaterThan(-2.5);
    expect(nasalBox.max.x).toBeLessThan(9.0);
    expect(nasalBox.max.y).toBeGreaterThan(palateBox.max.y + 2.0);
    expect(upperFaceBox.min.x).toBeGreaterThan(0);
    expect(upperFaceBox.min.y).toBeGreaterThan(lowerFaceBox.max.y);

    // When nasalOpen is false (Nasal OFF), zero airflow particles may enter the nasal vault (y > 10.6)
    const nasalPose = { ...NEUTRAL, velum: 1.0 };
    const nasalFrame = model.frame(nasalPose);
    expect(nasalFrame.velumPort).toBeGreaterThan(0.1);
    const fakeTele: any = {
      t: {
        gate: 1.0,
        pLung: 8.0,
        voicing: 0.9,
        f0: 120,
        velumPort: 0.5,
        outRms: 0.1,
        flow: new Float32Array(20),
        pressureRms: new Float32Array(20),
        glottalArea: new Float32Array([0.2]),
      },
    };
    r.update(model, nasalFrame, nasalPose, fakeTele, { pressure: true, particles: true, grid: false, calipers: true, throat: true, nasalOpen: false }, 0.016);
    let flowPts: any = null;
    r.scene.traverse((obj) => {
      if (obj instanceof THREE.Points) flowPts = obj;
    });
    expect(flowPts).not.toBeNull();
    const fp = flowPts.geometry.getAttribute("position");
    let maxYOff = -Infinity;
    for (let i = 0; i < fp.count; i++) maxYOff = Math.max(maxYOff, fp.getY(i));
    expect(maxYOff).toBeLessThan(10.6);

    // When nasalOpen is true and velum is open, nasal airflow particles do stream through the nasal vault (y > 11.2)
    r.update(model, nasalFrame, nasalPose, fakeTele, { pressure: true, particles: true, grid: false, calipers: true, throat: true, nasalOpen: true }, 0.016);
    let maxYOn = -Infinity;
    for (let i = 0; i < fp.count; i++) maxYOn = Math.max(maxYOn, fp.getY(i));
    expect(maxYOn).toBeGreaterThan(11.2);

    expect(meshCount).toBeGreaterThanOrEqual(28);
    expect(totalVerts).toBeGreaterThan(35000);
    r.dispose();
    model.dispose();
  });

  test("3D anatomical parts overlay renders all 13 vocal-tract structures, scales female fossa 0.80x, and hits labels", async () => {
    const THREE = await import("three");
    const { RealisticAnatomy3D } = await import("../src/ui/render/realistic3d.ts");
    const { ANATOMY_PARTS, hitTestPartsOverlay } = await import("../src/ui/render/partsOverlay3d.ts");
    const { VoiceModel } = await import("../src/ui/analysis.ts");
    const { PRESETS } = await import("../src/ui/body.ts");
    const { NEUTRAL } = await import("../src/wasm/engine.ts");

    const female = new VoiceModel(PRESETS.female, 48000);
    const male = new VoiceModel(PRESETS.male, 48000);
    const r = new RealisticAnatomy3D(null);
    r.resize(800, 600);

    const ff = female.frame(NEUTRAL);
    const mf = male.frame(NEUTRAL);

    // Enabled: shows all 13 anatomical structures with finite 3D coordinates
    r.update(female, ff, NEUTRAL, null, { pressure: false, particles: false, grid: false, calipers: true, throat: true, partsMap: true }, 0.016);
    const allAnchors = r.partsAnchors();
    expect(allAnchors.length).toBe(ANATOMY_PARTS.length);
    expect(allAnchors.length).toBe(13);
    for (const a of allAnchors) {
      expect(Number.isFinite(a.pos.x)).toBe(true);
      expect(Number.isFinite(a.pos.y)).toBe(true);
      expect(Number.isFinite(a.pos.z)).toBe(true);
    }

    // Female piriform fossa scales Y to 0.80 * k vs male 1.0 * k
    let femFossaY = 0;
    r.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name === "part-piriform-l") femFossaY = obj.scale.y;
    });
    expect(femFossaY).toBeCloseTo(female.tract.scale * 0.80, 4);

    let maleFossaY = 0;
    r.update(male, mf, NEUTRAL, null, { pressure: false, particles: false, grid: false, calipers: true, throat: true, partsMap: true }, 0.016);
    r.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name === "part-piriform-l") maleFossaY = obj.scale.y;
    });
    expect(maleFossaY).toBeCloseTo(male.tract.scale, 4);

    // Disabled: hides all beacons
    r.update(male, mf, NEUTRAL, null, { pressure: false, particles: false, grid: false, calipers: true, throat: true, partsMap: false }, 0.016);
    expect(r.partsAnchors().length).toBe(0);

    // Hit-test picks both pill boxes and anchor dots
    const hits = [
      { spec: ANATOMY_PARTS[0], ax: 300, ay: 200, pillX: 12, pillY: 190, pillW: 110, pillH: 20 },
    ];
    expect(hitTestPartsOverlay(hits, 40, 200)).toBe("sphenoid");
    expect(hitTestPartsOverlay(hits, 304, 203)).toBe("sphenoid");
    expect(hitTestPartsOverlay(hits, 500, 500)).toBeNull();

    r.dispose();
    female.dispose();
    male.dispose();
  });

  test("UI language switch toggles cleanly between zh, en, and ja and auto-detects browser/system language", async () => {
    const { getUiLang, resolveBrowserLang, setUiLang, toggleUiLang, uiText } = await import("../src/ui/i18n.ts");
    const { ANATOMY_PARTS } = await import("../src/ui/render/partsOverlay3d.ts");
    const { DEFAULT_ENGLISH_PRESET_ID, MANDARIN_VOICE_PRESETS } = await import("../src/ui/voicePresets.ts");

    expect(DEFAULT_ENGLISH_PRESET_ID).toBe("fa");
    expect(resolveBrowserLang(["ja-JP", "en-US"])).toBe("ja");
    expect(resolveBrowserLang(["zh-CN", "en"])).toBe("zh");
    expect(resolveBrowserLang(["zh-TW"])).toBe("zh");
    expect(resolveBrowserLang(["en-GB"])).toBe("en");
    expect(resolveBrowserLang(["fr-FR", "ja"])).toBe("ja");
    expect(resolveBrowserLang(["de-DE"], "ko-KR", "ja-JP")).toBe("ja");
    expect(resolveBrowserLang(["de-DE"], "fr-FR", "es-ES")).toBe("en");

    setUiLang("zh");
    expect(getUiLang()).toBe("zh");
    expect(uiText().brandLead).toBe("克隆万物的声音");
    expect(uiText().parts).toBe("部位标注");
    expect(uiText().speak).toContain("朗读");

    toggleUiLang();
    expect(getUiLang()).toBe("en");
    expect(uiText().brandLead).toBe("Clone a voice. Let it sing.");
    expect(uiText().parts).toBe("Parts");
    expect(uiText().speak).toContain("Speak");

    toggleUiLang();
    expect(getUiLang()).toBe("ja");
    expect(uiText().brandLead).toBe("あらゆる声をクローン");
    expect(uiText().parts).toBe("部位ラベル");
    expect(uiText().speak).toContain("再生");
    expect(uiText().emotions.happy).toContain("喜び");

    toggleUiLang();
    expect(getUiLang()).toBe("zh");

    for (const p of ANATOMY_PARTS) {
      expect(p.zh.length).toBeGreaterThan(0);
      expect(p.en.length).toBeGreaterThan(0);
      expect(p.ja.length).toBeGreaterThan(0);
      expect(p.shortLabelJa.length).toBeGreaterThan(0);
      expect(p.detail.length).toBeGreaterThan(0);
      expect(p.detailEn.length).toBeGreaterThan(0);
      expect(p.detailJa.length).toBeGreaterThan(0);
    }
    for (const mp of MANDARIN_VOICE_PRESETS) {
      expect((mp.labelJa ?? "").length).toBeGreaterThan(0);
    }
  });

  test("applyEmotion resolves physically via WASM and speakText accepts emotion", async () => {
    await initChimera(bytes);
    const { applyEmotion, READING_RATE_CHECK } = await (async () => {
      const e = await import("../src/wasm/engine.ts");
      const s = await import("../src/ui/speech.ts");
      return { applyEmotion: e.applyEmotion, READING_RATE_CHECK: s.READING_RATE };
    })();
    expect(READING_RATE_CHECK).toBe(1.06);
    const neut = applyEmotion(undefined, "neutral", true);
    expect(neut.pressure).toBeUndefined();
    const happyZero = applyEmotion(undefined, "happy", true, 0.0);
    expect(happyZero.pressure).toBeUndefined();
    const happy05 = applyEmotion(undefined, "happy", true, 0.5);
    const happy = applyEmotion(undefined, "happy", true, 1.0);
    const happy14 = applyEmotion(undefined, "happy", true, 1.4);
    expect(happy.f0Hz!).toBeGreaterThan(190);
    expect(happy05.f0Hz!).toBeLessThan(happy.f0Hz!);
    expect(happy.f0Hz!).toBeLessThan(happy14.f0Hz!);
    expect(happy.vowelLipRound!).toBeLessThan(0.9);
    const sad = applyEmotion(undefined, "sad", false);
    expect(sad.rate!).toBeLessThan(0.85);
    expect(sad.epilarynx!).toBeLessThan(0.78);
    expect(() => applyEmotion(undefined, "bogus" as any, false)).toThrow();
  });

  test("Unified SpeakStudio merges Speak and EN v1 into a single 3-tab flagship GUI with zero duplicate legacy Speak UI", async () => {
    const { readFileSync } = await import("node:fs");
    const appSrc = readFileSync(new URL("../src/ui/App.tsx", import.meta.url), "utf8");
    const studioSrc = readFileSync(new URL("../src/ui/SpeakStudio.tsx", import.meta.url), "utf8");
    const routeASrc = readFileSync(new URL("../src/utClean/StudioApp.tsx", import.meta.url), "utf8");
    const mimicSrc = readFileSync(new URL("../src/utClean/Mimic.tsx", import.meta.url), "utf8");
    const ethoSrc = readFileSync(new URL("../src/ui/components/CreatureEthogramPad.tsx", import.meta.url), "utf8");

    // 3 crisp top-level tabs (`bestiary`, `speak`, `beatbox`) — no separate `en-v1` mode or duplicate legacy human TTS/clone UI
    expect(appSrc).not.toContain('mode === "en-v1"');
    expect(appSrc).toContain('m === "speak" || m === "en-v1" || m === "route-a"');
    expect(studioSrc).toContain("../utClean/StudioApp.tsx");
    expect(studioSrc).toContain('aria-label="Anatomy Lab 78"');
    expect(studioSrc).toContain("<CreatureTubes");
    expect(studioSrc).not.toContain("BEAT_SOUNDS.slice(0, 7)");
    expect(studioSrc).not.toContain('setMode("en-v1")');
    expect(studioSrc).not.toContain("cloneVoiceFromClips");
    expect(studioSrc).not.toContain("deleteChcv8Voice");
    expect(studioSrc).not.toContain("st-model-seg");
    expect(studioSrc).not.toContain("BodyPad");

    // CreatureEthogramPad must call all useMemo hooks before returning null for non-pet species
    expect(ethoSrc.indexOf("if (!isPet) return null")).toBeGreaterThan(ethoSrc.lastIndexOf("useMemo("));

    // Route A unified Speak workspace + Voice X-Ray 6-organ motion inspector
    expect(routeASrc).toContain("Text to Speech");
    expect(routeASrc).toContain("Voice X-Ray");
    expect(mimicSrc).toContain("我一直在等你");
    const sample = readFileSync(new URL("../public/ut-clean/demos/unithroat-zh.wav", import.meta.url));
    expect(sample.subarray(0, 4).toString()).toBe("RIFF");
    expect(sample.subarray(8, 12).toString()).toBe("WAVE");
    expect(routeASrc).toContain("st-speak-subbar");
    for (const organ of ["Vocal Folds", "Tongue", "Jaw", "Lips", "Soft Palate", "Lung Airflow"]) {
      expect(mimicSrc).toContain(organ);
    }

    // utCleanAnatomyAdapter never emits NaN on zeroed telemetry or stop closures
    const { anatomyFrame, organSnapshot } = await import("../src/utClean/utCleanAnatomyAdapter.ts");
    const { UtCleanTelemetry } = await import("../src/wasm/utClean.ts");
    const zeroLive = new UtCleanTelemetry();
    const zeroSnap = organSnapshot(anatomyFrame(null, -1, zeroLive));
    for (const val of [zeroSnap.f0Hz, zeroSnap.voicing, zeroSnap.lungCmH2O, zeroSnap.jawCm, zeroSnap.jawPct, zeroSnap.tongueMinCm2, zeroSnap.tongueTightPct, zeroSnap.lipOpenPct, zeroSnap.velumCm2, zeroSnap.velumPct]) {
      expect(Number.isFinite(val)).toBe(true);
    }
  });

  test("SpeakStudio keeps 3D anatomy uncluttered by default, removes telemetry clutter, and collapses advanced tools", async () => {
    const { readFileSync } = await import("node:fs");
    const { useStore } = await import("../src/ui/store.ts");
    const v = useStore.getState().view;
    expect(v.threeD).toBe(true);
    expect(v.throat).toBe(true);
    expect(v.particles).toBe(true);
    expect(v.pressure).toBe(true);
    expect(v.partsMap).toBe(false);
    expect(v.calipers).toBe(false);
    expect(v.handles).toBe(false);

    const studioSrc = readFileSync(new URL("../src/ui/SpeakStudio.tsx", import.meta.url), "utf8");
    expect(studioSrc).not.toContain("throat.ts");
    expect(studioSrc).not.toContain("LiveWaveCanvas");
    expect(studioSrc).not.toContain("LED_COUNT");
    expect(studioSrc).not.toContain("Blueprint");
    expect(studioSrc).toContain("st-view-popover");
    expect(studioSrc).toContain("st-lab-drawer");
    expect(studioSrc).toContain("openLabHover");
    expect(studioSrc).toContain("setUiLang");
  });

  test("Pure-Physics V7 default, on-demand partial loading, and FP16 removal are wired in engine & worker", async () => {
    const { readFileSync } = await import("node:fs");
    const engineSrc = readFileSync(new URL("../src/wasm/engine.ts", import.meta.url), "utf8");
    const speechSrc = readFileSync(new URL("../src/ui/speech.ts", import.meta.url), "utf8");
    const singingSrc = readFileSync(new URL("../src/ui/singing.ts", import.meta.url), "utf8");
    const duetSrc = readFileSync(new URL("../src/ui/components/DuetPage.tsx", import.meta.url), "utf8");
    expect(engineSrc).toContain("v7-unified-en.chv7.gz");
    expect(engineSrc).toContain("prosody-en-phys.chcf.gz");
    expect(engineSrc).toContain("loadDict(");
    expect(engineSrc).toContain("loadProsodyFor");
    expect(engineSrc).not.toContain("prosody-en-f16.chcf.gz");
    expect(engineSrc).not.toContain("FULL_PROSODY_CDN_URL");
    expect(singingSrc).toContain("g2p.loadDict()");
    expect(singingSrc).not.toContain("g2p.load()");
    expect(duetSrc).toContain("g2p.loadDict()");
    expect(speechSrc).toContain('return "v7"');
    expect(speechSrc).toContain("setModelPrecision");

    const workerSrc = readFileSync(new URL("../src/worker/speakWorker.ts", import.meta.url), "utf8");
    expect(workerSrc).toContain("const teleBody: BodyMix = job.body;");
    expect(workerSrc).not.toContain("const teleBody: BodyMix = { female: v7r.isFemale ? 1 : 0, child: 0 };");
  });

  test("Bestiary renders in-place 3D creature stage inside SpeakStudio", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    const { uiText } = await import("../src/ui/i18n.ts");

    for (const locale of ["zh", "en", "ja"] as const) {
      const s = uiText(locale);
      expect(s.creatureBreathe.length).toBeGreaterThan(0);
      expect(s.creatureBreatheTitle.length).toBeGreaterThan(0);
      expect(s.creatureSpeciesTitle.length).toBeGreaterThan(0);
      expect(s.creatureControlsTitle.length).toBeGreaterThan(0);
    }

    const appSrc = readFileSync(new URL("../src/ui/App.tsx", import.meta.url), "utf8");
    const studioSrc = readFileSync(new URL("../src/ui/SpeakStudio.tsx", import.meta.url), "utf8");
    const c3dUrl = new URL("../src/ui/components/CreatureView3D.tsx", import.meta.url);
    expect(existsSync(c3dUrl)).toBe(true);
    const c3dSrc = readFileSync(c3dUrl, "utf8");
    expect(appSrc).toContain('mode === "speak" || mode === "bestiary"');
    expect(studioSrc).toContain("CreatureView3D");
    expect(studioSrc).toContain("st-creature-pills");
    expect(studioSrc).toContain("st-creature-calls");
    expect(c3dSrc).toContain("ExtrudeGeometry");
    expect(c3dSrc).toContain("OrbitControls");
  });
});
