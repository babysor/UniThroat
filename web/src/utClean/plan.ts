import type { VoiceAssetCard } from "./voiceCards.ts";

export interface Phone {
  ipa: string;
  frames: number;
  wordEnd: boolean;
  stress: number;
  base: string;
  word: number;
  intonation?: number;
  punct?: number;
  pos?: number;
}
export interface WordMeta {
  intonation: number;
  punct: number;
  pos: number;
}
export interface Plan {
  phones: Phone[];
  track: Float32Array; // [T, 3] on the 200 Hz grid. Keep C1's continuous voicing and z_rms.
}

export interface PlanTransform {
  rate: number;
  smartRate: boolean;
  pitchSemi: number;
  pitchRange: number;
  whisper: boolean;
}
export const DEFAULT_TRANSFORM: PlanTransform = {
  rate: 1,
  smartRate: true,
  pitchSemi: 0,
  pitchRange: 1,
  whisper: false,
};

export interface IpaGroup {
  label: string;
  items: readonly string[];
}
// All 42 in-vocab C2/C1 IPA phonemes plus pause "_".
export const IPA_GROUPS: readonly IpaGroup[] = [
  { label: "Vowels", items: ["i", "ɪ", "e", "ɛ", "æ", "ɑ", "ɔ", "o", "ʊ", "u", "ʌ", "ə", "ɝ", "a", "ɐ"] },
  { label: "Plosives", items: ["p", "b", "t", "d", "k", "g", "ʔ"] },
  { label: "Affricates", items: ["tʃ", "dʒ"] },
  { label: "Fricatives", items: ["f", "v", "θ", "ð", "s", "z", "ʃ", "ʒ", "h"] },
  { label: "Nasals", items: ["m", "n", "ŋ"] },
  { label: "Liquids & Glides", items: ["l", "ɫ", "ɹ", "w", "j", "ɾ"] },
  { label: "Pause", items: ["_"] },
];

export const bases = "<unk> i ɪ eɪ ɛ æ ɑ ɔ oʊ ʊ u ʌ ə ɚ ɝ aɪ aʊ ɔɪ ɐ p b t d k g ɡ tʃ dʒ f v θ ð s z ʃ ʒ h m n ŋ l ɫ ɹ w j ɾ ʔ _".split(" ");
const manners = ["", bases.slice(1, 19).join(" ") + " a e o", "p b t d k g ɡ", "m n ŋ", "f v θ ð s z ʃ ʒ h",
  "tʃ dʒ", "ɹ w j", "l ɫ", "ɾ", "", "ʔ"];
const VOICELESS_SET = new Set(["p", "t", "k", "f", "θ", "s", "ʃ", "h", "tʃ", "ʔ", "_"]);
const STOP_SET = new Set(["p", "b", "t", "d", "k", "g", "ɡ", "tʃ", "dʒ", "ɾ", "ʔ"]);
export const isVowel = (base: string) => manners[1].split(" ").includes(base);
const diphthongs = ["eɪ", "oʊ", "aɪ", "aʊ", "ɔɪ"];
function canonicalBase(ipa: string) {
  if (ipa === "ɡ") return "g";
  if (ipa === "e") return "eɪ";
  if (ipa === "o") return "oʊ";
  if (ipa === "a") return "aɪ";
  return ipa;
}
export const sampleIPA = "h ə l ˈoʊ | w ˈɝ l d";
export const duration = (p: Plan) => p.track.length / 3;
export function startFrame(p: Plan, index: number) {
  return p.phones.slice(0, index).reduce((n, phone) => n + phone.frames, 0);
}
export function hz(card: VoiceAssetCard, z: number) {
  return Math.max(45, Math.min(550, Math.exp(card.f0_stats[0] + Math.max(0.05, card.f0_stats[1]) * z)));
}
export function zPitch(card: VoiceAssetCard, hz: number) {
  return (Math.log(hz) - card.f0_stats[0]) / Math.max(0.05, card.f0_stats[1]);
}

export function defaultPlan(text: string, meta?: WordMeta[]): Plan {
  const phones: Phone[] = [];
  for (const [word, line] of text.split("|").entries()) {
    const symbols = line.trim().split(/\s+/).filter(Boolean);
    const info = meta?.[word];
    for (const [i, token] of symbols.entries()) {
      const base = token.replace(/^[ˈˌ]/, "");
      const stress = token.startsWith("ˈ") ? 1 : token.startsWith("ˌ") ? 2 : 0;
      const parts = diphthongs.includes(base) ? [...base] : [base];
      for (const [j, ipa] of parts.entries()) {
        const frames = isVowel(base) ? (stress ? 40 : 24) / parts.length : 17;
        phones.push({
          ipa, frames, wordEnd: i === symbols.length - 1 && j === parts.length - 1,
          base, stress, word,
          ...(info ? { intonation: info.intonation, punct: info.punct, pos: info.pos } : {}),
        });
      }
    }
  }
  if (!phones.length) throw Error("Enter space-separated IPA phones");
  const n = phones.reduce((a, b) => a + b.frames, 0);
  const track = new Float32Array(n * 3);
  let t = 0;
  for (const p of phones) {
    const voiced = !"p t k f θ s ʃ h tʃ _".split(" ").includes(p.base);
    for (let j = 0; j < p.frames; j++, t++) {
      const x = t / n;
      track.set([.69 * Math.sin(3 * Math.PI * x - .82) - 1.1 * x + .32, +voiced,
        isVowel(p.base) ? .55 : -.5], t * 3);
    }
  }
  return { phones, track };
}

function resampleSpan(
  src: Float32Array,
  srcStart: number,
  oldLen: number,
  dst: Float32Array,
  dstStart: number,
  newLen: number,
) {
  if (newLen <= 0 || oldLen <= 0) return;
  if (newLen === 1) {
    const mid = 3 * (srcStart + Math.floor(oldLen / 2));
    dst.set(src.subarray(mid, mid + 3), 3 * dstStart);
    return;
  }
  if (oldLen === 1) {
    const s = 3 * srcStart;
    for (let j = 0; j < newLen; j++) dst.set(src.subarray(s, s + 3), 3 * (dstStart + j));
    return;
  }
  for (let j = 0; j < newLen; j++) {
    const u = j * (oldLen - 1) / (newLen - 1);
    const i0 = Math.floor(u);
    const i1 = Math.min(oldLen - 1, i0 + 1);
    const frac = u - i0;
    const s0 = 3 * (srcStart + i0);
    const s1 = 3 * (srcStart + i1);
    const d = 3 * (dstStart + j);
    dst[d] = src[s0] + frac * (src[s1] - src[s0]);
    dst[d + 1] = src[s0 + 1] + frac * (src[s1 + 1] - src[s0 + 1]);
    dst[d + 2] = src[s0 + 2] + frac * (src[s1 + 2] - src[s0 + 2]);
  }
}

export function isDefaultTransform(t: PlanTransform) {
  return Math.abs(t.rate - 1) < 1e-4 && Math.abs(t.pitchSemi) < 1e-4 && Math.abs(t.pitchRange - 1) < 1e-4 && !t.whisper;
}

export function phoneRateFactor(phone: Phone, rate: number, smartRate: boolean): number {
  const baseScale = 1 / Math.max(0.5, Math.min(2.0, rate));
  let factor = baseScale;
  if (smartRate) {
    const w = (phone.ipa === "_" || isVowel(phone.base)) ? 1.0
      : (STOP_SET.has(phone.base) || STOP_SET.has(phone.ipa)) ? 0.25
      : 0.65;
    factor = Math.max(0.35, Math.min(3.0, 1 + w * (baseScale - 1)));
  }
  return factor;
}

export function applyPlanTransform(plan: Plan, card: VoiceAssetCard, xform: PlanTransform): Plan {
  if (isDefaultTransform(xform)) return plan;
  const phones = plan.phones.map(p => ({
    ...p,
    frames: p.frames === 1 ? 1 : Math.max(2, Math.round(p.frames * phoneRateFactor(p, xform.rate, xform.smartRate))),
  }));
  const newTotal = phones.reduce((sum, p) => sum + p.frames, 0);
  const track = new Float32Array(newTotal * 3);
  let srcOff = 0, dstOff = 0;
  for (let i = 0; i < plan.phones.length; i++) {
    const oldLen = plan.phones[i].frames;
    const newLen = phones[i].frames;
    resampleSpan(plan.track, srcOff, oldLen, track, dstOff, newLen);
    srcOff += oldLen;
    dstOff += newLen;
  }

  const sigma = Math.max(0.05, card.f0_stats[1]);
  const zLo = zPitch(card, 45);
  const zHi = zPitch(card, 550);
  if (Math.abs(xform.pitchSemi) >= 1e-4 || Math.abs(xform.pitchRange - 1) >= 1e-4) {
    const voicedZ: number[] = [];
    for (let t = 0; t < newTotal; t++) {
      if (track[3 * t + 1] >= 0.5) voicedZ.push(track[3 * t]);
    }
    voicedZ.sort((a, b) => a - b);
    const zMed = voicedZ.length ? voicedZ[Math.floor(voicedZ.length / 2)] : 0;
    const deltaZ = (xform.pitchSemi * Math.LN2 / 12) / sigma;
    for (let t = 0; t < newTotal; t++) {
      const z = zMed + (track[3 * t] - zMed) * xform.pitchRange + deltaZ;
      track[3 * t] = Math.max(zLo, Math.min(zHi, z));
    }
  }
  if (xform.whisper) {
    for (let t = 0; t < newTotal; t++) track[3 * t + 1] = 0;
  }
  return { phones, track };
}

export function isWordWhispered(plan: Plan, phoneIndex: number): boolean {
  const target = plan.phones[phoneIndex];
  if (!target || target.ipa === "_") return false;
  let offset = 0, voicedFrames = 0, voicingSum = 0;
  for (const p of plan.phones) {
    if (p.word === target.word && p.ipa !== "_" && !VOICELESS_SET.has(p.ipa) && !VOICELESS_SET.has(p.base)) {
      for (let t = offset; t < offset + p.frames; t++) {
        voicingSum += plan.track[3 * t + 1];
        voicedFrames++;
      }
    }
    offset += p.frames;
  }
  return voicedFrames > 0 && voicingSum / voicedFrames < 0.35;
}

export function toggleWordWhisper(plan: Plan, phoneIndex: number): Plan {
  const target = plan.phones[phoneIndex];
  if (!target || target.ipa === "_") return plan;
  const unwhisper = isWordWhispered(plan, phoneIndex);
  const track = plan.track.slice();
  let offset = 0;
  for (const p of plan.phones) {
    if (p.word === target.word && p.ipa !== "_") {
      const nextV = unwhisper ? (VOICELESS_SET.has(p.ipa) || VOICELESS_SET.has(p.base) ? 0 : 1) : 0;
      for (let t = offset; t < offset + p.frames; t++) track[3 * t + 1] = nextV;
    }
    offset += p.frames;
  }
  return { ...plan, track };
}

// A duration edit only stretches that phone's frame sequence with linear interpolation.
export function resizePhone(plan: Plan, index: number, frames: number): Plan {
  const safeFrames = Math.max(1, Math.round(frames));
  const start = startFrame(plan, index), old = plan.phones[index].frames;
  if (safeFrames === old) return plan;
  const track = new Float32Array((duration(plan) - old + safeFrames) * 3);
  track.set(plan.track.subarray(0, start * 3));
  resampleSpan(plan.track, start, old, track, start, safeFrames);
  track.set(plan.track.subarray((start + old) * 3), (start + safeFrames) * 3);
  return { track, phones: plan.phones.map((p, i) => i === index ? { ...p, frames: safeFrames } : p) };
}

export function replacePhoneIpa(plan: Plan, index: number, ipa: string): Plan {
  const prev = plan.phones[index];
  if (!prev || prev.ipa === ipa) return plan;
  const base = canonicalBase(ipa);
  const start = startFrame(plan, index);
  const track = plan.track.slice();
  const prevWasPause = prev.ipa === "_";
  const prevWasVoiceless = VOICELESS_SET.has(prev.ipa) || VOICELESS_SET.has(prev.base);
  const nextIsPause = ipa === "_";
  const nextIsVoiceless = VOICELESS_SET.has(ipa) || VOICELESS_SET.has(base);
  for (let t = start; t < start + prev.frames; t++) {
    const o = 3 * t;
    if (nextIsPause) {
      track[o + 1] = 0;
      track[o + 2] = -2.5;
    } else if (nextIsVoiceless) {
      track[o + 1] = 0;
      if (prevWasPause) track[o + 2] = 0;
    } else {
      if (prevWasVoiceless) track[o + 1] = 1;
      if (prevWasPause) track[o + 2] = 0;
    }
  }
  const stress = isVowel(base) ? prev.stress : 0;
  const nextPhone: Phone = { ...prev, ipa, base, stress };
  return { track, phones: plan.phones.map((p, i) => i === index ? nextPhone : p) };
}

export function setPhoneStress(plan: Plan, index: number, stress: 0 | 1 | 2): Plan {
  const prev = plan.phones[index];
  if (!prev || prev.ipa === "_" || prev.stress === stress) return plan;
  return { ...plan, phones: plan.phones.map((p, i) => i === index ? { ...p, stress } : p) };
}

export function insertPhoneAfter(plan: Plan, index: number, ipa: string, frames: number): Plan {
  const safeFrames = Math.max(2, Math.round(frames));
  const clamped = Math.max(0, Math.min(plan.phones.length - 1, index));
  const prev = plan.phones[clamped];
  const next = plan.phones[clamped + 1];
  const insertAt = startFrame(plan, clamped) + prev.frames;
  const total = duration(plan);
  const track = new Float32Array((total + safeFrames) * 3);
  track.set(plan.track.subarray(0, insertAt * 3));
  track.set(plan.track.subarray(insertAt * 3), (insertAt + safeFrames) * 3);

  const leftF = Math.max(0, insertAt - 1);
  const rightF = Math.min(total - 1, insertAt);
  const zL = plan.track[3 * leftF];
  const zR = next ? plan.track[3 * rightF] : zL;
  const isPause = ipa === "_";
  const base = canonicalBase(ipa);
  const voiced = !VOICELESS_SET.has(ipa) && !VOICELESS_SET.has(base);
  for (let j = 0; j < safeFrames; j++) {
    const frac = safeFrames > 1 ? j / (safeFrames - 1) : 0.5;
    const o = 3 * (insertAt + j);
    track[o] = zL + frac * (zR - zL);
    track[o + 1] = isPause ? 0 : +voiced;
    track[o + 2] = isPause ? -2.5 : (isVowel(base) ? 0.2 : -0.3);
  }
  const phone: Phone = {
    ipa,
    base,
    frames: safeFrames,
    wordEnd: false,
    stress: 0,
    word: prev.word,
    ...(prev.intonation !== undefined ? { intonation: prev.intonation } : {}),
    ...(prev.pos !== undefined ? { pos: prev.pos } : {}),
  };
  const phones = [...plan.phones.slice(0, clamped + 1), phone, ...plan.phones.slice(clamped + 1)];
  return { phones, track };
}

export function deletePhoneAt(plan: Plan, index: number): Plan {
  if (plan.phones.length <= 1 || index < 0 || index >= plan.phones.length) return plan;
  const start = startFrame(plan, index);
  const len = plan.phones[index].frames;
  const track = new Float32Array((duration(plan) - len) * 3);
  track.set(plan.track.subarray(0, start * 3));
  track.set(plan.track.subarray((start + len) * 3), start * 3);
  const phones = plan.phones.filter((_, i) => i !== index);
  return { phones, track };
}

export function shiftPhoneEnergy(plan: Plan, index: number, targetZrms: number): Plan {
  const n = duration(plan), p = plan.phones[index];
  if (!p) return plan;
  const x = startFrame(plan, index) + Math.floor(p.frames / 2);
  const clamped = Math.max(-3.5, Math.min(3.5, targetZrms));
  const delta = clamped - plan.track[3 * x + 2];
  if (Math.abs(delta) < 1e-4) return plan;
  const track = plan.track.slice();
  for (let t = 0; t < n; t++) {
    const width = t < x ? p.frames / 2 + (plan.phones[index - 1]?.frames ?? p.frames) / 2
      : p.frames / 2 + (plan.phones[index + 1]?.frames ?? p.frames) / 2;
    if (Math.abs(t - x) < width) {
      const next = track[3 * t + 2] + delta * (0.5 + 0.5 * Math.cos((t - x) * Math.PI / width));
      track[3 * t + 2] = Math.max(-3.5, Math.min(3.5, next));
    }
  }
  return { ...plan, track };
}

type Vocab = Record<string, number>;
const DIACRITICS = /[\u0318\u0319\u031d\u031e\u031f\u0320]/g;
const vocabIndexCache = new WeakMap<Vocab, Map<string, number>>();
function vocabId(vocab: Vocab, key: string, prefix = "") {
  const exact = vocab[prefix + key];
  if (exact !== undefined) return exact;
  let index = vocabIndexCache.get(vocab);
  if (!index) {
    index = new Map();
    for (const [k, id] of Object.entries(vocab)) {
      const norm = k.replace(DIACRITICS, "");
      if (!index.has(norm)) index.set(norm, id);
    }
    vocabIndexCache.set(vocab, index);
  }
  const clean = key.replace(DIACRITICS, "");
  const alt = clean === "ɡ" ? "g" : clean === "ɚ" ? "ɝ" : clean;
  return index.get(prefix + clean) ?? index.get(prefix + alt) ?? 2;
}

function categories(p: Phone) {
  const base = canonicalBase(p.base);
  const id = Math.max(0, bases.indexOf(base));
  const manner = Math.max(0, manners.findIndex(s => s.split(" ").includes(base)));
  // cat.2 = clause tone (1..3), cat.5 = 1-based POS id (1=Noun..15=Ex, never 0/<unk>).
  return [id, manner, p.intonation ?? 1, p.stress, 0, p.pos ?? 1];
}

export function prosodyIds(phones: Phone[], vocab: Vocab) {
  const hasExplicitPunct = phones.some(p => p.punct !== undefined);
  const rows = phones.map((p, i) => p.ipa === "_" ? [1, ...Array(13).fill(0)] : [
    vocabId(vocab, p.ipa),
    p.stress,
    p.intonation ?? 1,
    p.wordEnd ? (hasExplicitPunct ? (p.punct ?? 0) : (i === phones.length - 2 ? 4 : 0)) : 0,
    +p.wordEnd,
    +isVowel(p.base),
    +diphthongs.includes(p.base),
    ...categories(p),
    p.word,
  ]);
  return BigInt64Array.from(rows.flat(), BigInt);
}

export function rendererIds(plan: Plan, vocab: Vocab) {
  const data = new BigInt64Array(duration(plan) * 11);
  let offset = 0;
  for (const p of plan.phones) {
    const keys = [
      vocabId(vocab, p.ipa, "ipa="),
      vocab[`stress=${p.stress}`] ?? 2,
      vocab[`intonation=${p.intonation ?? 1}`] ?? vocab["intonation=1"] ?? 2,
      vocab["punct="] ?? 2,
      vocab[`wordEnd=${+p.wordEnd}`] ?? 2,
      ...categories(p).map((v, i) => vocab[`cat.${i}=${v}`] ?? 2),
    ];
    const row = p.ipa === "_" ? [1n] : keys.map(BigInt);
    for (let j = 0; j < p.frames; j++, offset += 11) data.set(row, offset);
  }
  return data;
}
