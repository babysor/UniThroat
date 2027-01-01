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

export const bases = "<unk> i ɪ eɪ ɛ æ ɑ ɔ oʊ ʊ u ʌ ə ɚ ɝ aɪ aʊ ɔɪ ɐ p b t d k g ɡ tʃ dʒ f v θ ð s z ʃ ʒ h m n ŋ l ɫ ɹ w j ɾ ʔ _".split(" ");
const manners = ["", bases.slice(1, 19).join(" "), "p b t d k g ɡ", "m n ŋ", "f v θ ð s z ʃ ʒ h",
  "tʃ dʒ", "ɹ w j", "l ɫ", "ɾ", "", "ʔ"];
export const isVowel = (base: string) => manners[1].split(" ").includes(base);
const diphthongs = ["eɪ", "oʊ", "aɪ", "aʊ", "ɔɪ"];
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

// A duration edit only stretches that phone's frame sequence.
export function resizePhone(plan: Plan, index: number, frames: number): Plan {
  const start = startFrame(plan, index), old = plan.phones[index].frames;
  const track = new Float32Array((duration(plan) - old + frames) * 3);
  track.set(plan.track.subarray(0, start * 3));
  for (let j = 0; j < frames; j++) {
    const from = 3 * (start + Math.floor(j * old / frames));
    track.set(plan.track.subarray(from, from + 3), 3 * (start + j));
  }
  track.set(plan.track.subarray((start + old) * 3), (start + frames) * 3);
  return { track, phones: plan.phones.map((p, i) => i === index ? { ...p, frames } : p) };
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
  const id = Math.max(0, bases.indexOf(p.base === "ɡ" ? "g" : p.base));
  const manner = Math.max(0, manners.findIndex(s => s.split(" ").includes(p.base)));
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
