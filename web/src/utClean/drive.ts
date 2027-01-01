import { enV1, type Physics, type Stream } from "../wasm/utClean.ts";
import anatomy from "./anatomy.json";
import { duration, hz, isVowel, type Plan } from "./plan.ts";
import type { VoiceAssetCard } from "./voiceCards.ts";

export type Planes = { ctrl: Float32Array; spec: Float32Array; speaker: Stream["speaker"]; physics: Physics };

const VOICELESS_PHONES = new Set(["p", "t", "k", "f", "θ", "s", "ʃ", "h", "tʃ", "ʔ", "_"]);

// Apply pure physical glottal whisper directly on the FDTD control planes.
// Matches the solver's own unvoiced /h/ glottal state (voicing=0, abduct/k²=0.125,
// glottal aspiration spec[0..2]=[2.9, 42, 2150]) so vocal folds stop periodic
// oscillation and only turbulent breathy airflow excites the vocal tract.
export function applyPhysicalWhisper(planes: Planes, plan: Plan, forceAll: boolean): Planes {
  const T = planes.ctrl.length / 136;
  const rawMask = new Float32Array(T);
  const isPause = new Uint8Array(T);
  let anyWhisper = forceAll;
  let offset = 0;
  for (const p of plan.phones) {
    const end = Math.min(T, offset + p.frames);
    for (let t = offset; t < end; t++) {
      if (p.ipa === "_") isPause[t] = 1;
      if (forceAll || (p.ipa !== "_" && !VOICELESS_PHONES.has(p.ipa) && !VOICELESS_PHONES.has(p.base) && plan.track[3 * t + 1] < 0.25)) {
        rawMask[t] = 1;
        anyWhisper = true;
      }
    }
    offset += p.frames;
  }
  if (!anyWhisper) return planes;

  const mask = new Float32Array(T);
  if (forceAll) {
    mask.fill(1);
  } else {
    for (let t = 0; t < T; t++) {
      const a = rawMask[Math.max(0, t - 1)];
      const b = rawMask[t];
      const c = rawMask[Math.min(T - 1, t + 1)];
      mask[t] = (a + b + c) / 3;
    }
  }

  const ctrl = planes.ctrl.slice();
  const spec = planes.spec.slice();
  const k = planes.speaker.body[2];
  const k2 = k * k;
  const targetAb = 0.125 * k2;
  for (let t = 0; t < T; t++) {
    const w = mask[t];
    if (w <= 0) continue;
    ctrl[t * 136 + 118] *= 1 - w;
    if (!isPause[t]) {
      const origAb = ctrl[t * 136 + 119];
      ctrl[t * 136 + 119] = origAb + w * Math.max(0, targetAb - origAb);
    }
  }

  const hop = planes.physics.tick_hz / 200;
  const specHop = planes.physics.tick_hz === 64000 ? 160 : 128;
  const specRows = spec.length / 22;
  const trackFrames = plan.track.length / 3;
  for (let s = 0; s < specRows; s++) {
    const t = Math.min(T - 1, Math.floor((s * specHop) / hop));
    const w = mask[t];
    if (w <= 0 || isPause[t]) continue;
    const trIdx = Math.min(trackFrames - 1, t);
    const eScale = Math.max(0.25, Math.min(1.3, (plan.track[3 * trIdx + 2] + 2.0) / 2.5));
    const o = s * 22;
    spec[o + 0] += w * Math.max(0, 2.9 * eScale - spec[o + 0]);
    spec[o + 1] += w * Math.max(0, 42.0 * eScale - spec[o + 1]);
    spec[o + 2] += w * Math.max(0, 2150.0 * eScale - spec[o + 2]);
  }
  return { ...planes, ctrl, spec };
}

// V1 WHITE is prefiltered at tick rate, before entering the render thread.
// Restart the same excitation on edits so differences reflect control changes.
export function makeStream({ ctrl, spec, speaker, physics }: Planes, samples?: number): Stream {
  const rate = physics.tick_hz, hop = rate === 64000 ? 160 : 128;
  const ticks = samples === undefined ? ctrl.length / 136 * (rate / 200) : 2 * samples;
  const white = new Float32Array(ticks * 5);
  const sb = speaker.body[43], lo = Math.min(1.45, Math.max(.7, sb));
  const pole = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / rate);
  const high = [pole(1500 * sb), pole(320 * lo), pole(300)];
  const low = [pole(4500 * 1.48 * sb), pole(1650 * lo), pole(1.48 * speaker.body[41])];
  const memory = new Float64Array(15);
  const scale = 1.732 * Math.sqrt(rate / 96000);
  let state = 8421;
  function random() {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return ((state >>> 0) / 2147483648 - 1) * scale;
  }
  for (let i = 0; i < ticks; i++) {
    const pos = 5 * i, row = Math.floor(i / hop) * 22;
    white[pos + 3] = random();
    for (let b = 0; b < 3; b++) {
      const x = random(), k = b * 5;
      if ((b === 0 && spec[row] + spec[row + 1] <= 0) || (b === 1 && spec[row + 2] <= 0)) {
        memory.fill(0, k, k + 5);
        continue;
      }
      memory[k] += high[b] * (x - memory[k]);
      let y = x - memory[k];
      const order = b === 1 && !physics.open_asp_low_order4 ? 2 : 4;
      for (let j = k + 1; j <= k + order; j++) y = memory[j] += low[b] * (y - memory[j]);
      white[pos + b] = y;
    }
    white[pos + 4] = random();
  }
  return { speaker, physics, drive: { ctrl, spec, white }, samples };
}

// Synthetic cards provide an audible physical preview in a checkout without ONNX weights.
function decodePreview(u: Float32Array) {
  let i = 0;
  const [body, glot, prop] = anatomy.names.map(names => Object.fromEntries(names.map(name => {
    const [a, b] = anatomy.bounds[i], x = u[i++];
    return [name, a > 0 && b >= 2 * a ? a * (b / a) ** x : a + (b - a) * x];
  })));
  glot.k = body.k;
  Object.assign(body, { L_cm: 17.012 * body.k, sublingual: .35, mix: 0, stopMix: 0, buccal: 0, mod0_b2_scale: 0 });
  return {
    body: Float32Array.from(anatomy.wire[0], key => body[key]),
    glot: Float32Array.from(anatomy.wire[1], key => glot[key]),
    prop: Float64Array.from(anatomy.wire[2], key => prop[key]),
  };
}

export function preview(plan: Plan, card: VoiceAssetCard, profile: Float32Array): Planes {
  const speaker = decodePreview(profile);
  const [length, phi, k] = speaker.body, n = duration(plan);
  const ctrl = new Float32Array(n * 136), spec = new Float32Array(n * 2 * 22);
  let t = 0;
  for (const p of plan.phones) {
    const vowel = isVowel(p.base), rounded = "ouwʊɔ".includes(p.ipa);
    const place = "ltdsn".includes(p.ipa) ? 31 : "kgɡŋ".includes(p.ipa) ? 22 : 35;
    for (let i = 0; i < p.frames; i++, t++) {
      const off = 136 * t, voice = plan.track[3*t + 1];
      const env = Math.min(1, (t + 1) / 5, (n - t) / 6);
      const pressure = p.ipa === "_" ? 0 : env * (vowel ? 7100 : 4600);
      for (let cell = 0; cell < 36; cell++) {
        let area = 2.3 - 1.15 * Math.cos(cell * .31);
        if (rounded) area *= 1 - .86 * Math.exp(-(((cell - 35) / 3) ** 2));
        if (!vowel && p.ipa !== "h") area *= 1 - .96 * Math.exp(-(((cell - place) / 2) ** 2));
        if ("iɪɛ".includes(p.ipa)) area *= 1 - .8 * Math.exp(-(((cell - 28) / 5) ** 2));
        for (const shift of [0, 36, 72]) ctrl[off + cell + shift] = area * k * k;
      }
      ctrl.set([length * phi, length * (1 - phi), .006, .002, pressure,
        hz(card, plan.track[t * 3]), .54, .66, .62, pressure / 980.665, voice,
        (.015 + .16 * (1 - voice)) * k*k, 0, 0, 0, 0, 0, 1, +vowel, 0, 0, .004, 1, 1, 0, 0, 0, 0], off + 108);
      for (const s of [0, 22]) {
        spec.set([speaker.body[46] * speaker.body[42], 7 + 40 * (1 - voice), 85], 44*t + s);
      }
    }
  }
  return { ctrl, spec, speaker, physics: enV1 };
}
