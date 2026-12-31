/**
 * Open Pet Ethogram Dictionary (26 Expressive Vocalizations for Cat, Dog, Songbird),
 * Continuous Arousal/Urgency Modulator, Composable Sentence Sequencer,
 * Explainable Acoustic X-Ray Decoder, and Multi-Sample Profile Fusion (Meow + Purr).
 *
 * Pure TypeScript (zero DOM/WASM deps) so it can be shared across Web Studio, Agent CLI, and tests.
 */

import type { CallKey, CreatureBodyProfile } from "../wasm/types.ts";
import type { CloneSpeciesId, extractAnimalClone } from "./creatureCloneDsp.ts";
import type { UiLang } from "./i18n.ts";

type ExtractedAnimalResult = ReturnType<typeof extractAnimalClone>;

export type EthogramSceneId = "greeting" | "affection" | "need" | "alert";

export interface EthogramEntry {
  id: string;
  speciesId: CloneSpeciesId;
  scene: EthogramSceneId;
  emoji: string;
  /** True when safe/non-stressful to play near real pets. */
  safeForPlayback: boolean;
  /** Optional cautionary flag for defensive/high-arousal calls (hiss/yowl/guard bark). */
  caution?: boolean;
  name: Record<UiLang, string>;
  acousticNote: Record<UiLang, string>;
  pitchRef: number;
  keys: CallKey[];
}

export const ETHOGRAM_SCENES: readonly { id: EthogramSceneId; emoji: string; label: Record<UiLang, string> }[] = [
  { id: "greeting", emoji: "👋", label: { zh: "打招呼 / 玩耍", en: "Greeting & Play", ja: "挨拶・遊び" } },
  { id: "affection", emoji: "🍗", label: { zh: "撒娇 / 讨食", en: "Affection & Food", ja: "甘え・ごはん" } },
  { id: "need", emoji: "🥺", label: { zh: "委屈 / 求助", en: "Need & Attention", ja: "お願い・寂しい" } },
  { id: "alert", emoji: "⚡", label: { zh: "警觉 / 狩猎", en: "Alert & Hunt", ja: "警戒・狩り" } },
];

const k = (t: number, v: Record<string, number>, curve?: "exp" | "lin" | "step"): CallKey =>
  curve ? { t, v, curve } : { t, v };

function buildCatEkekekKeys(): CallKey[] {
  // Authentic feline bird-watching chatter: crisp quiet staccato bursts ("k-ek-ek! ... k-ek-ek-ek!")
  // Short clipped breathy throat pulses (26-30 ms, low pressure + subtle hiss edge) letting the
  // dry anterior !click jaw/tooth snaps lead the rhythm (zero rubbery duck quack).
  const keys: CallKey[] = [
    k(0.0, { gate: 0, pitch: 540, vowel: 0.34, mouth: 0.14, nasal: 0.34, purr: 0, hiss: 0.12, pressure: 7.5 }),
  ];
  const syllables: readonly [number, number, number][] = [
    [0.03, 585, 0.028],
    [0.14, 640, 0.026],
    [0.245, 605, 0.024],
    // brief alert breath pause
    [0.435, 660, 0.028],
    [0.54, 710, 0.026],
    [0.64, 665, 0.024],
    [0.765, 615, 0.030],
  ];
  for (let i = 0; i < syllables.length; i++) {
    const [t, p, dur] = syllables[i];
    keys.push(k(t - 0.012, { gate: 0.0, pitch: p, vowel: 0.30 + (i % 3) * 0.06, mouth: 0.14, hiss: 0.14, pressure: 8.2 }, "step"));
    keys.push(k(t, { gate: 0.64, pitch: p, mouth: 0.50, hiss: 0.12, pressure: 8.8, "!click": i % 2 === 0 ? 1.0 : 0.88 }, "step"));
    keys.push(k(t + dur, { gate: 0.0, pitch: p * 0.90, mouth: 0.08, hiss: 0.10, pressure: 3.8, "!click": 0.62 }, "step"));
  }
  keys.push(k(0.88, { gate: 0, pitch: 500, mouth: 0.12, hiss: 0.0, pressure: 3.0 }, "lin"));
  return keys;
}

function buildDogHappyPantKeys(): CallKey[] {
  // Natural relaxed open-mouth dog panting: organic varying pace & mouth/tongue articulation
  // across alternating warm Exhale ("HAAH", amt>=0.80) and tighter Inhale ("huh", amt<0.80).
  const keys: CallKey[] = [
    k(0.0, { gate: 0, pitch: 220, mouth: 0.86, tongue: 0.86, rough: 0.05, nasal: 0.24, pressure: 4.0 }),
  ];
  const cycles: readonly [number, number, number, number][] = [
    // [t, !pant amount, mouth, tongue]
    [0.04, 0.92, 0.94, 0.92], // Exhale HAAH
    [0.20, 0.70, 0.72, 0.66], // Inhale huh
    [0.37, 0.88, 0.88, 0.85], // Exhale HAAH
    [0.54, 0.68, 0.68, 0.62], // Inhale huh
    [0.72, 0.98, 0.96, 0.94], // Fuller excited Exhale HAAH
    [0.90, 0.74, 0.74, 0.68], // Inhale huh
    [1.09, 0.85, 0.84, 0.80], // Relaxing Exhale HAAH
  ];
  for (const [t, amt, mouth, tongue] of cycles) {
    keys.push(k(t, { gate: 0, mouth, tongue, "!pant": amt }, "step"));
  }
  keys.push(k(1.30, { gate: 0, mouth: 0.45 }, "lin"));
  return keys;
}

function buildBirdSelfDuetKeys(): CallKey[] {
  return [
    k(0.0, { gate: 0, voices: 0.0, pitch: 3800, interval: -5.0, drive: 0.3, tension: 0.52, purity: 0.92, gape: 0.55, pressure: 0.9 }),
    // Left syrinx asks
    k(0.04, { gate: 0.9, voices: 0.0, pitch: 4100, pressure: 1.05 }, "exp"),
    k(0.22, { gate: 0.85, voices: 0.0, pitch: 5200, gape: 0.72 }, "exp"),
    k(0.30, { gate: 0.0, voices: 0.0, pitch: 4600 }, "exp"),
    // Right syrinx answers a fifth lower
    k(0.38, { gate: 0.9, voices: 1.0, pitch: 3900, interval: -7.0, pressure: 1.0 }, "step"),
    k(0.58, { gate: 0.82, voices: 1.0, pitch: 3400, interval: -5.0, gape: 0.45 }, "exp"),
    k(0.68, { gate: 0.0, voices: 1.0 }, "exp"),
    // Both syrinx tubes lock in harmony
    k(0.76, { gate: 0.95, voices: 0.5, pitch: 4300, interval: 4.0, pressure: 1.15, gape: 0.75 }, "step"),
    k(1.06, { gate: 0.9, voices: 0.5, pitch: 4950, interval: 7.0, pressure: 1.1 }, "exp"),
    k(1.24, { gate: 0.0, voices: 0.5, pitch: 4400, pressure: 0.4 }, "exp"),
  ];
}

function buildBirdMobbingKeys(): CallKey[] {
  const keys: CallKey[] = [
    k(0.0, { gate: 0, voices: 0.5, pitch: 1850, interval: 0.65, drive: 0.92, tension: 0.14, purity: 0.08, gape: 0.88, pressure: 1.35 }),
  ];
  let t = 0.03;
  for (let i = 0; i < 5; i++) {
    keys.push(k(t, { gate: 0.95, pitch: 1920 + i * 40, interval: 0.72, "!snap": i % 2 === 0 ? 0.9 : 0.65 }, "step"));
    keys.push(k(t + 0.075, { gate: 0.0, pitch: 1580 }, "exp"));
    t += 0.145;
  }
  keys.push(k(t + 0.04, { gate: 0 }, "lin"));
  return keys;
}

export const ETHOGRAM_LIBRARY: readonly EthogramEntry[] = [
  // ────────────────────────────── CAT (10) ──────────────────────────────
  {
    id: "cat_greeting_trill",
    speciesId: "cat",
    scene: "greeting",
    emoji: "👋",
    safeForPlayback: true,
    name: { zh: "打招呼颤音", en: "Greeting Trill", ja: "挨拶トリル" },
    acousticNote: { zh: "29Hz 闭口软腭颤音上挑", en: "29 Hz rolled trill rising upward", ja: "29Hz閉口トリル上昇" },
    pitchRef: 680,
    keys: [
      // Distinct 300 ms closed-mouth rolled "brrrrrr-" trill before a warm upward "-mrrp?" pop (no electronic squeal)
      k(0.0, { gate: 0, pitch: 345, purr: 0.66, purrRate: 28, mouth: 0.02, vowel: 0.22, nasal: 0.92, hiss: 0, pressure: 9.2 }),
      k(0.06, { gate: 0.88, pitch: 390, purr: 0.66, mouth: 0.03, nasal: 0.90, pressure: 11.2 }, "exp"),
      k(0.30, { gate: 0.94, pitch: 465, purr: 0.62, mouth: 0.08, vowel: 0.28, nasal: 0.80, pressure: 11.8 }, "exp"),
      k(0.44, { gate: 0.96, pitch: 695, purr: 0.18, mouth: 0.56, vowel: 0.46, nasal: 0.24, pressure: 11.6 }, "exp"),
      k(0.53, { gate: 0.74, pitch: 735, purr: 0.04, mouth: 0.60, vowel: 0.48, nasal: 0.20, pressure: 9.2 }, "exp"),
      k(0.64, { gate: 0, pitch: 640, mouth: 0.22, pressure: 3.5 }, "exp"),
    ],
  },
  {
    id: "cat_question_meow",
    speciesId: "cat",
    scene: "greeting",
    emoji: "❓",
    safeForPlayback: true,
    name: { zh: "疑问喵？", en: "Question Meow?", ja: "疑問ニャ？" },
    acousticNote: { zh: "尾音 0.18s 急挑高 + 元音变亮", en: "Sharp rising tail pitch + bright vowel", ja: "語尾急上昇ピッチ" },
    pitchRef: 720,
    keys: [
      // Warm nasal "m" -> open mid "aa" -> unmistakable rising questioning hook that lifts cleanly to release!
      k(0.0, { gate: 0, pitch: 415, vowel: 0.20, mouth: 0.04, nasal: 0.88, purr: 0.26, hiss: 0, pressure: 7.4 }),
      k(0.11, { gate: 0.86, pitch: 485, vowel: 0.44, mouth: 0.48, nasal: 0.34, purr: 0.08, pressure: 10.4 }, "exp"),
      k(0.28, { gate: 0.94, pitch: 540, vowel: 0.48, mouth: 0.74, nasal: 0.16, purr: 0, pressure: 11.6 }, "exp"),
      k(0.45, { gate: 0.96, pitch: 835, vowel: 0.26, mouth: 0.78, nasal: 0.14, pressure: 12.6 }, "exp"),
      k(0.55, { gate: 0.66, pitch: 895, vowel: 0.22, mouth: 0.62, pressure: 8.6 }, "exp"),
      k(0.65, { gate: 0, pitch: 850, mouth: 0.20, pressure: 3.2 }, "exp"),
    ],
  },
  {
    id: "cat_maternal_mrrp",
    speciesId: "cat",
    scene: "greeting",
    emoji: "🍼",
    safeForPlayback: true,
    name: { zh: "母猫唤崽双颤", en: "Maternal Mrrp-Mrrp", ja: "母猫の呼びかけ" },
    acousticNote: { zh: "高鼻音两连短颤（真猫极易回头）", en: "Double nasal chirp (high pet-response)", ja: "鼻音2連トリル" },
    pitchRef: 760,
    keys: [
      k(0.0, { gate: 0, pitch: 420, purr: 0.56, purrRate: 32, mouth: 0.04, vowel: 0.18, nasal: 0.95, hiss: 0, pressure: 9.2 }),
      k(0.06, { gate: 0.9, pitch: 560, mouth: 0.08, pressure: 11.5 }, "exp"),
      k(0.18, { gate: 0.94, pitch: 840, purr: 0.25, mouth: 0.22, pressure: 11.8 }, "exp"),
      k(0.26, { gate: 0.0, pitch: 620, pressure: 4.0 }, "exp"),
      k(0.38, { gate: 0.0, pitch: 440, purr: 0.56, mouth: 0.04, pressure: 9.2 }, "step"),
      k(0.45, { gate: 0.92, pitch: 610, mouth: 0.08, pressure: 12.0 }, "exp"),
      k(0.58, { gate: 0.96, pitch: 900, purr: 0.18, mouth: 0.26, pressure: 12.2 }, "exp"),
      k(0.68, { gate: 0.0, pitch: 680, pressure: 3.5 }, "exp"),
    ],
  },
  {
    id: "cat_feed_triple",
    speciesId: "cat",
    scene: "affection",
    emoji: "🍗",
    safeForPlayback: true,
    name: { zh: "催饭急促三连", en: "Feed-Me Triple", ja: "ごはん催促3連" },
    acousticNote: { zh: "高肺压敞口三连短喵，间隔渐短", en: "3 bright urgent meows, tightening pace", ja: "高圧・明るい3連鳴き" },
    pitchRef: 720,
    keys: [
      // Three genuinely varied escalating meows: 1) polite trill-meow, 2) impatient rising clip, 3) dramatic pleading glide
      k(0.0, { gate: 0, pitch: 440, vowel: 0.28, mouth: 0.08, nasal: 0.76, purr: 0.28, hiss: 0, pressure: 8.8 }),
      k(0.06, { gate: 0.90, pitch: 615, vowel: 0.44, mouth: 0.68, nasal: 0.24, purr: 0.04, pressure: 11.6 }, "exp"),
      k(0.22, { gate: 0.62, pitch: 490, vowel: 0.66, mouth: 0.38, nasal: 0.36, pressure: 8.8 }, "exp"),
      k(0.29, { gate: 0.0, pitch: 440, mouth: 0.14, pressure: 4.2 }, "exp"),
      k(0.39, { gate: 0.0, pitch: 500, vowel: 0.34, mouth: 0.24, nasal: 0.34, purr: 0, pressure: 10.0 }, "step"),
      k(0.44, { gate: 0.96, pitch: 740, vowel: 0.42, mouth: 0.86, nasal: 0.12, pressure: 13.8 }, "exp"),
      k(0.60, { gate: 0.78, pitch: 670, vowel: 0.50, mouth: 0.62, pressure: 11.2 }, "exp"),
      k(0.67, { gate: 0.0, pitch: 530, mouth: 0.18, pressure: 4.6 }, "exp"),
      k(0.75, { gate: 0.0, pitch: 530, vowel: 0.26, mouth: 0.22, nasal: 0.38, pressure: 11.0 }, "step"),
      k(0.82, { gate: 1.0, pitch: 805, vowel: 0.46, mouth: 0.92, nasal: 0.10, pressure: 14.8 }, "exp"),
      k(1.06, { gate: 0.78, pitch: 610, vowel: 0.74, mouth: 0.50, nasal: 0.24, pressure: 10.2 }, "exp"),
      k(1.22, { gate: 0.36, pitch: 455, vowel: 0.90, mouth: 0.16, nasal: 0.52, pressure: 6.0 }, "exp"),
      k(1.32, { gate: 0.0, pitch: 410, mouth: 0.10, pressure: 3.2 }, "exp"),
    ],
  },
  {
    id: "cat_purr_meow",
    speciesId: "cat",
    scene: "affection",
    emoji: "💛",
    safeForPlayback: true,
    name: { zh: "边呼噜边撒娇", en: "Solicitation Purr-Meow", ja: "ゴロゴロ甘え声" },
    acousticNote: { zh: "25Hz 纯呼噜底座 + 呼噜中涌出甜美撒娇喵", en: "25 Hz purr bed with embedded solicitation cry", ja: "25Hzゴロゴロ＋埋め込み甘え鳴き" },
    pitchRef: 580,
    keys: [
      // Gentle, cozy McComb solicitation purr-meow: soft intimate 24.5 Hz purr bed (low pressure 7.6,
      // never a loud motor drone) organically lifting into a sweet trill-coupled cry and settling back.
      k(0.0, { gate: 0, pitch: 410, purr: 0.94, purrRate: 24.5, vowel: 0.30, mouth: 0.0, nasal: 0.92, hiss: 0, pressure: 6.4 }),
      k(0.14, { gate: 0.90, pitch: 415, purr: 0.94, purrRate: 24.8, mouth: 0.0, nasal: 0.92, pressure: 7.6 }, "lin"),
      k(0.46, { gate: 0.92, pitch: 445, purr: 0.88, purrRate: 25.8, mouth: 0.04, nasal: 0.86, pressure: 8.4 }, "lin"),
      k(0.72, { gate: 0.94, pitch: 615, purr: 0.54, purrRate: 26.8, vowel: 0.44, mouth: 0.46, nasal: 0.40, pressure: 11.2 }, "exp"),
      k(1.02, { gate: 0.88, pitch: 480, purr: 0.62, purrRate: 25.5, vowel: 0.64, mouth: 0.16, nasal: 0.78, pressure: 9.8 }, "exp"),
      k(1.22, { gate: 0.88, pitch: 420, purr: 0.94, purrRate: 24.6, mouth: 0.0, nasal: 0.92, pressure: 7.6 }, "lin"),
      k(1.58, { gate: 0.78, pitch: 405, purr: 0.94, purrRate: 24.2, mouth: 0.0, nasal: 0.92, pressure: 6.4 }, "lin"),
      k(1.74, { gate: 0.0, pitch: 395, purr: 0.94, pressure: 3.4 }, "lin"),
    ],
  },
  {
    id: "cat_long_plea",
    speciesId: "cat",
    scene: "affection",
    emoji: "🥹",
    safeForPlayback: true,
    name: { zh: "拖长音讨抱软喵", en: "Long Plea Meow", ja: "長めの甘えニャー" },
    acousticNote: { zh: "1.5s 完整 ee→aa→ow 软糯拖音", en: "1.5s expressive ee→aa→ow vocal glide", ja: "1.5秒の滑らかな甘え鳴き" },
    pitchRef: 650,
    keys: [
      k(0.0, { gate: 0, pitch: 430, vowel: 0.06, mouth: 0.05, nasal: 0.88, purr: 0.12, hiss: 0, pressure: 6.5 }),
      k(0.18, { gate: 0.85, pitch: 590, vowel: 0.22, mouth: 0.46, nasal: 0.36, purr: 0, pressure: 10.2 }, "exp"),
      k(0.55, { gate: 0.98, pitch: 745, vowel: 0.48, mouth: 0.86, nasal: 0.14, pressure: 12.2 }, "exp"),
      k(1.02, { gate: 0.86, pitch: 635, vowel: 0.72, mouth: 0.64, nasal: 0.24, pressure: 10.0 }, "exp"),
      k(1.36, { gate: 0.48, pitch: 470, vowel: 0.92, mouth: 0.2, nasal: 0.56, pressure: 6.4 }, "exp"),
      k(1.56, { gate: 0.0, pitch: 410, mouth: 0.08, pressure: 3.0 }, "exp"),
    ],
  },
  {
    id: "cat_closed_door",
    speciesId: "cat",
    scene: "need",
    emoji: "🚪",
    safeForPlayback: true,
    name: { zh: "关门委屈哀鸣", en: "Closed-Door Plaintive Mew", ja: "ドア前の寂しい鳴き" },
    acousticNote: { zh: "小张嘴高鼻音下行滑落", en: "Nasal downward glide (isolation cue)", ja: "鼻音下降グライド" },
    pitchRef: 580,
    keys: [
      k(0.0, { gate: 0, pitch: 690, vowel: 0.18, mouth: 0.18, nasal: 0.84, purr: 0, hiss: 0, pressure: 8.5 }),
      k(0.14, { gate: 0.9, pitch: 750, vowel: 0.26, mouth: 0.28, nasal: 0.78, pressure: 10.6 }, "exp"),
      k(0.54, { gate: 0.82, pitch: 540, vowel: 0.64, mouth: 0.24, nasal: 0.82, pressure: 8.8 }, "exp"),
      k(0.92, { gate: 0.52, pitch: 380, vowel: 0.88, mouth: 0.14, nasal: 0.88, pressure: 6.0 }, "exp"),
      k(1.12, { gate: 0.0, pitch: 340, pressure: 3.0 }, "exp"),
    ],
  },
  {
    id: "cat_ekekek",
    speciesId: "cat",
    scene: "alert",
    emoji: "🐦",
    safeForPlayback: true,
    name: { zh: "看鸟咔咔叫 (Ekekek)", en: "Bird-Watch Ekekek", ja: "クラッキング (ケケケ)" },
    acousticNote: { zh: "触发 !click 口腔磕牙脉冲 + 12Hz 断续喉音", en: "Physical !click jaw-tap + 12 Hz chatter", ja: "!click歯鳴り＋12Hz断続発声" },
    pitchRef: 680,
    keys: buildCatEkekekKeys(),
  },
  {
    id: "cat_yowl",
    speciesId: "cat",
    scene: "alert",
    emoji: "⚡",
    safeForPlayback: false,
    caution: true,
    name: { zh: "领地破音长嚎", en: "Territorial Yowl", ja: "縄張りうなり長鳴き" },
    acousticNote: { zh: "高压 + hiss=0.18 喉部沙哑破音大揉音", en: "High pressure + 0.18 rasp yowl sweep", ja: "高圧＋喉の擦れ長鳴き" },
    pitchRef: 460,
    keys: [
      // Expressive resonant territorial yowl: subtle throat rasp (hiss 0.07..0.11, pressure <= 15.6) so
      // underlying voice stays rich & organic with zero harsh buzzsaw clipping!
      k(0.0, { gate: 0, pitch: 255, vowel: 0.74, mouth: 0.34, nasal: 0.22, purr: 0.16, purrRate: 22, hiss: 0.06, pressure: 11.5 }),
      k(0.32, { gate: 0.92, pitch: 490, vowel: 0.56, mouth: 0.78, purr: 0.08, hiss: 0.09, pressure: 14.8 }, "exp"),
      k(0.84, { gate: 0.98, pitch: 585, vowel: 0.48, mouth: 0.86, purr: 0.04, hiss: 0.11, pressure: 15.6 }, "exp"),
      k(1.38, { gate: 0.90, pitch: 385, vowel: 0.76, mouth: 0.62, purr: 0.14, hiss: 0.09, pressure: 13.8 }, "exp"),
      k(1.86, { gate: 0.58, pitch: 250, vowel: 0.90, mouth: 0.32, purr: 0.20, hiss: 0.06, pressure: 9.4 }, "exp"),
      k(2.08, { gate: 0.0, pitch: 225, purr: 0.0, hiss: 0.0, pressure: 4.0 }, "exp"),
    ],
  },
  {
    id: "cat_spit_hiss",
    speciesId: "cat",
    scene: "alert",
    emoji: "🔥",
    safeForPlayback: false,
    caution: true,
    name: { zh: "炸毛爆破哈气", en: "Explosive Spit-Hiss", ja: "威嚇シャー (破裂音付)" },
    acousticNote: { zh: "!spit 硬腭爆破前奏 + 宽带湍流哈气", en: "!spit palatal burst + broadband hiss", ja: "!spit破裂音＋広帯域威嚇" },
    pitchRef: 600,
    keys: [
      // Seamless connected defensive spit-hiss ("KHHSSSSSS!"): !spit fires right into the explosive
      // open-mouth hiss onset inside one continuous feline acoustic space (zero detached click).
      k(0.0, { gate: 0, hiss: 1.0, purr: 0, mouth: 0.30, nasal: 0, pressure: 13.5 }),
      k(0.032, { gate: 0.25, hiss: 1.0, mouth: 0.96, pressure: 21.0, "!spit": 0.92 }, "step"),
      k(0.056, { gate: 1.0, hiss: 1.0, mouth: 0.98, pressure: 21.5 }, "lin"),
      k(0.28, { gate: 0.92, hiss: 1.0, mouth: 0.92, pressure: 18.5 }, "exp"),
      k(0.62, { gate: 0.48, hiss: 1.0, mouth: 0.72, pressure: 10.8 }, "exp"),
      k(0.82, { gate: 0.0, hiss: 1.0, mouth: 0.48, pressure: 4.5 }, "exp"),
    ],
  },

  // ────────────────────────────── DOG (10) ──────────────────────────────
  {
    id: "dog_play_yap",
    speciesId: "wolf",
    scene: "greeting",
    emoji: "🎾",
    safeForPlayback: true,
    name: { zh: "邀玩双短汪", en: "Play-Bow Double Yap", ja: "遊び誘い短ワン" },
    acousticNote: { zh: "清亮轻脆双短吠（友好零威胁）", en: "Lively bouncing double play bark with natural tail", ja: "明るい2連遊びワン" },
    pitchRef: 460,
    keys: [
      k(0.0, { gate: 0, pitch: 440, mouth: 0.34, tongue: 0.72, rough: 0.20, nasal: 0.08, pressure: 16.0 }),
      k(0.025, { gate: 0.96, pitch: 540, mouth: 0.90, tongue: 0.78, rough: 0.22, pressure: 22.0 }, "exp"),
      k(0.115, { gate: 0.65, pitch: 405, mouth: 0.52, rough: 0.18, pressure: 14.0 }, "exp"),
      k(0.17, { gate: 0.0, pitch: 350, mouth: 0.24, pressure: 6.0 }, "exp"),
      k(0.275, { gate: 0.0, pitch: 545, mouth: 0.34, tongue: 0.78, rough: 0.22, pressure: 18.0 }, "step"),
      k(0.298, { gate: 0.98, pitch: 595, mouth: 0.94, tongue: 0.82, rough: 0.25, pressure: 23.2 }, "exp"),
      k(0.41, { gate: 0.64, pitch: 425, mouth: 0.52, rough: 0.18, pressure: 13.5 }, "exp"),
      k(0.51, { gate: 0.0, pitch: 325, mouth: 0.22, pressure: 4.5 }, "exp"),
    ],
  },
  {
    id: "dog_play_sneeze",
    speciesId: "wolf",
    scene: "greeting",
    emoji: "🤧",
    safeForPlayback: true,
    name: { zh: "邀玩打喷嚏", en: "Canine Play-Sneeze", ja: "遊びくしゃみ" },
    acousticNote: { zh: "触发 !sneeze 鼻腔压缩+口腔喷气（犬类“我在闹着玩”信号）", en: "!sneeze nasal snort + explosive play burst", ja: "!sneeze鼻口噴気(遊びの合図)" },
    pitchRef: 340,
    keys: [
      k(0.0, { gate: 0, pitch: 300, mouth: 0.68, tongue: 0.58, rough: 0.05, nasal: 0.94, pressure: 5.0 }),
      k(0.05, { gate: 0, mouth: 0.76, nasal: 0.96, "!sneeze": 0.98 }, "step"),
      k(0.37, { gate: 0, mouth: 0.72, nasal: 0.94, "!sneeze": 0.86 }, "step"),
      k(0.68, { gate: 0, mouth: 0.42, nasal: 0.45 }, "lin"),
    ],
  },
  {
    id: "dog_happy_pant",
    speciesId: "wolf",
    scene: "greeting",
    emoji: "😛",
    safeForPlayback: true,
    name: { zh: "开心吐舌喘气", en: "Happy Panting", ja: "うれしいハァハァ" },
    acousticNote: { zh: "!pant 交替呼气 HAAH / 吸气 huh 开口感喘息", en: "Alternating exhale-HAAH / inhale-huh !pant cycles", ja: "!pant呼気・吸気交互リラックス呼吸" },
    pitchRef: 240,
    keys: buildDogHappyPantKeys(),
  },
  {
    id: "dog_husky_talk",
    speciesId: "wolf",
    scene: "greeting",
    emoji: "🐺",
    safeForPlayback: true,
    name: { zh: "二哈顶嘴 Woo-wah-roo", en: "Husky Talking Woo-wah-roo", ja: "ハスキーのおしゃべり" },
    acousticNote: { zh: "喉音颗粒 + 快速 oo↔aa 口型切换顶嘴", en: "Throaty canine grit + crisp oo↔aa jaw articulation", ja: "喉の質感＋oo↔aa高速口型トーク" },
    pitchRef: 380,
    keys: [
      // Organic husky vocal grit (rough 0.26..0.42) + crisp oo->AAH->oo->WAH-roo mouth/tongue articulation
      k(0.0, { gate: 0, pitch: 225, mouth: 0.14, tongue: 0.06, rough: 0.34, nasal: 0.22, pressure: 12.0 }),
      k(0.11, { gate: 0.92, pitch: 355, mouth: 0.18, tongue: 0.06, rough: 0.30, pressure: 16.5 }, "exp"),
      k(0.28, { gate: 0.96, pitch: 430, mouth: 0.22, tongue: 0.10, rough: 0.26, pressure: 17.5 }, "exp"),
      // Snappy jaw drop into "WAH!"
      k(0.41, { gate: 0.98, pitch: 370, mouth: 0.96, tongue: 0.94, rough: 0.42, pressure: 19.8 }, "lin"),
      k(0.55, { gate: 0.34, pitch: 265, mouth: 0.14, tongue: 0.08, rough: 0.32, pressure: 11.0 }, "lin"),
      // Second complaining "wah-ROOO!"
      k(0.69, { gate: 0.98, pitch: 445, mouth: 0.94, tongue: 0.92, rough: 0.40, pressure: 19.5 }, "lin"),
      k(0.95, { gate: 0.94, pitch: 410, mouth: 0.20, tongue: 0.08, rough: 0.24, pressure: 16.8 }, "exp"),
      k(1.26, { gate: 0.78, pitch: 265, mouth: 0.16, tongue: 0.10, rough: 0.28, pressure: 12.5 }, "exp"),
      k(1.48, { gate: 0.0, pitch: 205, mouth: 0.14, pressure: 4.5 }, "exp"),
    ],
  },
  {
    id: "dog_curious_sniff",
    speciesId: "wolf",
    scene: "affection",
    emoji: "👃",
    safeForPlayback: true,
    name: { zh: "凑近闻味吸鼻", en: "Curious Sniffing", ja: "クンクン匂い嗅ぎ" },
    acousticNote: { zh: "高频短促 !sniff 鼻腔气流探测", en: "Rapid discrete nasal !sniff inhalations", ja: "!sniff鼻腔エアバースト" },
    pitchRef: 260,
    keys: [
      k(0.0, { gate: 0, mouth: 0.06, tongue: 0.28, nasal: 0.96, rough: 0, pressure: 4.0 }),
      k(0.04, { gate: 0, "!sniff": 0.88 }, "step"),
      k(0.17, { gate: 0, "!sniff": 0.98 }, "step"),
      k(0.29, { gate: 0, "!sniff": 0.84 }, "step"),
      k(0.43, { gate: 0, "!sniff": 0.94 }, "step"),
      k(0.62, { gate: 0 }, "lin"),
    ],
  },
  {
    id: "dog_whimper_yawn",
    speciesId: "wolf",
    scene: "affection",
    emoji: "🥱",
    safeForPlayback: true,
    name: { zh: "撒娇哼唧接打哈欠", en: "Whimper → Yawn Squeak", ja: "甘え鼻鳴き→あくび声" },
    acousticNote: { zh: "闭口鼻哼后大张嘴哈欠滑落 + 清晰呼气叹息", en: "Nasal whimper into wide-mouth yawn + breathy exhale", ja: "鼻鳴きから大口あくび＋吐息" },
    pitchRef: 640,
    keys: [
      // Continuous connected nasal whimper -> stretching open-mouth yawn glide -> soft natural release
      // (no detached terminal puff transient!).
      k(0.0, { gate: 0, pitch: 520, mouth: 0.05, tongue: 0.25, rough: 0.03, nasal: 0.92, pressure: 7.4 }),
      k(0.10, { gate: 0.86, pitch: 690, mouth: 0.08, pressure: 9.8 }, "exp"),
      k(0.28, { gate: 0.0, pitch: 500, pressure: 4.0 }, "exp"),
      k(0.41, { gate: 0.90, pitch: 430, mouth: 0.24, tongue: 0.45, nasal: 0.44, pressure: 11.4 }, "exp"),
      k(0.74, { gate: 0.96, pitch: 825, mouth: 0.96, tongue: 0.90, nasal: 0.14, rough: 0.08, pressure: 13.8 }, "exp"),
      k(1.18, { gate: 0.62, pitch: 235, mouth: 0.80, tongue: 0.62, rough: 0.18, pressure: 7.6 }, "exp"),
      k(1.44, { gate: 0.0, pitch: 180, mouth: 0.30, pressure: 3.2 }, "exp"),
    ],
  },
  {
    id: "dog_content_sigh",
    speciesId: "wolf",
    scene: "affection",
    emoji: "😌",
    safeForPlayback: true,
    name: { zh: "满足趴下长叹咕哝", en: "Contented Grumble-Sigh", ja: "満足のため息グルル" },
    acousticNote: { zh: "暖喉低频 155→90Hz 咕哝 + 舒缓呼气", en: "Warm 155→90 Hz grumble into relaxed exhale sigh", ja: "温かな低音グルル＋ため息" },
    pitchRef: 135,
    keys: [
      k(0.0, { gate: 0, pitch: 158, mouth: 0.18, tongue: 0.26, rough: 0.34, nasal: 0.72, pressure: 9.8 }),
      k(0.16, { gate: 0.88, pitch: 145, mouth: 0.22, pressure: 12.8 }, "exp"),
      k(0.64, { gate: 0.76, pitch: 112, rough: 0.38, pressure: 10.2 }, "exp"),
      k(1.02, { gate: 0.28, pitch: 90, mouth: 0.45, rough: 0.24, pressure: 5.5 }, "exp"),
      k(1.12, { gate: 0.0, mouth: 0.78, tongue: 0.72, pressure: 3.5, "!pant": 0.88 }, "step"),
      k(1.34, { gate: 0.0, mouth: 0.28, pressure: 2.5 }, "lin"),
    ],
  },
  {
    id: "dog_head_tilt_whine",
    speciesId: "wolf",
    scene: "need",
    emoji: "🥺",
    safeForPlayback: true,
    name: { zh: "委屈歪头杀呜咽", en: "Head-Tilt Whine", ja: "首かしげクーン" },
    acousticNote: { zh: "600→880Hz 鼻音上扬（全犬种歪头杀频段）", en: "600→880 Hz rising nasal whine (head-tilt trigger)", ja: "600→880Hz高音鼻鳴き" },
    pitchRef: 760,
    keys: [
      k(0.0, { gate: 0, pitch: 580, mouth: 0.06, tongue: 0.28, rough: 0.02, nasal: 0.88, pressure: 7.5 }),
      k(0.12, { gate: 0.92, pitch: 880, pressure: 10.8 }, "exp"),
      k(0.38, { gate: 0.84, pitch: 750, pressure: 9.2 }, "exp"),
      k(0.64, { gate: 0.42, pitch: 540, pressure: 5.5 }, "exp"),
      k(0.78, { gate: 0.0, pressure: 3.5 }, "exp"),
    ],
  },
  {
    id: "dog_alert_boof",
    speciesId: "wolf",
    scene: "alert",
    emoji: "🛡️",
    safeForPlayback: false,
    caution: true,
    name: { zh: "警觉闷噗转警告吠", en: "Alert Boof → WOOF!", ja: "警戒ボフッ→ワン！" },
    acousticNote: { zh: "闭口低频闷噗停顿后炸开清晰共鸣双吠", en: "Closed-mouth boof → resonant double warning bark", ja: "閉口ボフッから明瞭な2連警戒吠え" },
    pitchRef: 260,
    keys: [
      // Subdued closed-mouth "boof" -> forceful crisp canine warning crack with Bark 1 vs Bark 2 variation!
      k(0.0, { gate: 0, pitch: 172, mouth: 0.08, tongue: 0.16, rough: 0.40, nasal: 0.65, pressure: 14.0 }),
      k(0.032, { gate: 0.82, pitch: 158, mouth: 0.16, pressure: 16.5 }, "lin"),
      k(0.14, { gate: 0.0, pitch: 136, mouth: 0.10, pressure: 5.0 }, "exp"),
      // Pre-position before Bark 1: sharper, higher warning crack
      k(0.39, { gate: 0.0, pitch: 315, mouth: 0.26, tongue: 0.84, rough: 0.60, nasal: 0.06, pressure: 23.5 }, "step"),
      k(0.412, { gate: 1.0, pitch: 280, mouth: 0.98, tongue: 0.86, rough: 0.64, nasal: 0.05, pressure: 27.0 }, "lin"),
      k(0.535, { gate: 0.76, pitch: 152, mouth: 0.64, rough: 0.50, pressure: 18.5 }, "exp"),
      k(0.61, { gate: 0.0, pitch: 138, mouth: 0.24, pressure: 6.5 }, "exp"),
      // Pre-position before Bark 2: deeper, heavier assertive follow-up bark
      k(0.75, { gate: 0.0, pitch: 270, mouth: 0.26, tongue: 0.82, rough: 0.66, nasal: 0.06, pressure: 24.0 }, "step"),
      k(0.772, { gate: 1.0, pitch: 242, mouth: 0.98, tongue: 0.84, rough: 0.70, pressure: 27.8 }, "lin"),
      k(0.905, { gate: 0.70, pitch: 130, mouth: 0.60, rough: 0.52, pressure: 17.5 }, "exp"),
      k(0.99, { gate: 0.0, pitch: 120, mouth: 0.20, pressure: 5.5 }, "exp"),
    ],
  },
  {
    id: "dog_pack_howl",
    speciesId: "wolf",
    scene: "alert",
    emoji: "🌙",
    safeForPlayback: true,
    name: { zh: "群居呼应长嚎", en: "Contagious Pack Howl", ja: "みんなで遠吠え" },
    acousticNote: { zh: "圆吻 200→510Hz 共振长嚎（常引发狗狗跟嚎）", en: "Rounded-muzzle 200→510 Hz resonant howl", ja: "丸口200→510Hz共鳴遠吠え" },
    pitchRef: 460,
    keys: [
      k(0.0, { gate: 0, pitch: 200, mouth: 0.24, tongue: 0.14, rough: 0.1, nasal: 0.16, pressure: 9.0 }),
      k(0.30, { gate: 0.92, pitch: 445, mouth: 0.44, tongue: 0.24, rough: 0.06, pressure: 16.5 }, "exp"),
      k(0.80, { gate: 1.0, pitch: 515, mouth: 0.54, tongue: 0.3, rough: 0.05, pressure: 18.5 }, "exp"),
      k(1.55, { gate: 0.9, pitch: 460, mouth: 0.42, rough: 0.08, pressure: 15.0 }, "exp"),
      k(2.15, { gate: 0.45, pitch: 265, mouth: 0.22, rough: 0.12, pressure: 8.0 }, "exp"),
      k(2.40, { gate: 0.0, pitch: 195, pressure: 4.0 }, "exp"),
    ],
  },

  // ────────────────────────────── SONGBIRD (6) ──────────────────────────────
  {
    id: "bird_antiphonal_duet",
    speciesId: "songbird",
    scene: "greeting",
    emoji: "🎶",
    safeForPlayback: true,
    name: { zh: "左右鸣管自问自答", en: "L/R Syrinx Self-Duet", ja: "左右鳴管セルフ二重唱" },
    acousticNote: { zh: "左管问 → 右管低五度答 → 双管锁定和声", en: "Left bronchus asks → right answers → dual lock", ja: "左管→右管応答→2声同時和音" },
    pitchRef: 4300,
    keys: buildBirdSelfDuetKeys(),
  },
  {
    id: "bird_contact_peep",
    speciesId: "songbird",
    scene: "greeting",
    emoji: "🐥",
    safeForPlayback: true,
    name: { zh: "伴侣呼唤短啾", en: "Contact Peep", ja: "仲間呼びピッピッ" },
    acousticNote: { zh: "清脆纯净双短哨音", en: "Crisp pure-tone contact whistle pair", ja: "澄んだ2連コンタクト鳴き" },
    pitchRef: 4400,
    keys: [
      k(0.0, { gate: 0, voices: 0.12, pitch: 3600, drive: 0.24, tension: 0.54, purity: 0.94, gape: 0.55, pressure: 0.95 }),
      k(0.03, { gate: 0.92, pitch: 4800, gape: 0.72, pressure: 1.15 }, "exp"),
      k(0.11, { gate: 0.0, pitch: 4200, pressure: 0.4 }, "exp"),
      k(0.24, { gate: 0.95, pitch: 5100, gape: 0.76, pressure: 1.2 }, "step"),
      k(0.34, { gate: 0.0, pitch: 4400, pressure: 0.4 }, "exp"),
    ],
  },
  {
    id: "bird_begging_peeps",
    speciesId: "songbird",
    scene: "affection",
    emoji: "🐣",
    safeForPlayback: true,
    name: { zh: "雏鸟讨食连啾", en: "Begging Peeps", ja: "ヒナの餌ねだり" },
    acousticNote: { zh: "急促高频上扬四连啾（极易吸引室内猫）", en: "Rapid high-F0 upward peep cascade", ja: "高音急ピッチ4連ピヨ" },
    pitchRef: 5400,
    keys: [
      k(0.0, { gate: 0, voices: 0.15, pitch: 4600, drive: 0.34, tension: 0.62, purity: 0.88, gape: 0.82, pressure: 1.1 }),
      k(0.03, { gate: 0.92, pitch: 5700, pressure: 1.3 }, "exp"),
      k(0.09, { gate: 0.0 }, "exp"),
      k(0.14, { gate: 0.95, pitch: 5900, pressure: 1.35 }, "step"),
      k(0.20, { gate: 0.0 }, "exp"),
      k(0.25, { gate: 0.98, pitch: 6150, pressure: 1.4 }, "step"),
      k(0.32, { gate: 0.0 }, "exp"),
      k(0.37, { gate: 0.94, pitch: 5850, pressure: 1.3 }, "step"),
      k(0.45, { gate: 0.0 }, "exp"),
    ],
  },
  {
    id: "bird_cardinal_drop",
    speciesId: "songbird",
    scene: "need",
    emoji: "💧",
    safeForPlayback: true,
    name: { zh: "水滴激光下扫", en: "Cardinal Laser Sweep", ja: "レーザー下降スイープ" },
    acousticNote: { zh: "6.5→1.9kHz 极速指数滑落三连", en: "Rapid 6.5→1.9 kHz exponential sweeps", ja: "6.5→1.9kHz高速スイープ" },
    pitchRef: 3800,
    keys: [
      k(0.0, { gate: 0, voices: 0.08, pitch: 6400, drive: 0.28, tension: 0.52, purity: 0.96, gape: 0.85, pressure: 1.15 }),
      k(0.02, { gate: 0.95, pitch: 6500 }, "step"),
      k(0.16, { gate: 0.78, pitch: 1950, gape: 0.3 }, "exp"),
      k(0.21, { gate: 0.0 }, "exp"),
      k(0.30, { gate: 0.96, pitch: 6300, gape: 0.85 }, "step"),
      k(0.44, { gate: 0.76, pitch: 1850, gape: 0.28 }, "exp"),
      k(0.49, { gate: 0.0 }, "exp"),
      k(0.58, { gate: 0.94, pitch: 6100, gape: 0.82 }, "step"),
      k(0.74, { gate: 0.72, pitch: 1800, gape: 0.25 }, "exp"),
      k(0.80, { gate: 0.0 }, "exp"),
    ],
  },
  {
    id: "bird_hawk_seet",
    speciesId: "songbird",
    scene: "alert",
    emoji: "🦅",
    safeForPlayback: true,
    name: { zh: "7.2kHz 天敌哨音警报", en: "7.2 kHz Hawk Seet Alarm", ja: "7.2kHz 猛禽警戒音" },
    acousticNote: { zh: "极高纯音窄带哨声（猛禽难以定位）", en: "Ultra-pure 7.2 kHz narrowband hawk warning", ja: "定位困難な超高純音警戒" },
    pitchRef: 7200,
    keys: [
      k(0.0, { gate: 0, voices: 0.05, pitch: 7100, drive: 0.16, tension: 0.72, purity: 0.98, gape: 0.35, pressure: 0.85 }),
      k(0.08, { gate: 0.88, pitch: 7250, pressure: 0.96 }, "exp"),
      k(0.48, { gate: 0.84, pitch: 7180, pressure: 0.92 }, "exp"),
      k(0.62, { gate: 0.0, pitch: 7050, pressure: 0.35 }, "exp"),
    ],
  },
  {
    id: "bird_mobbing_chak",
    speciesId: "songbird",
    scene: "alert",
    emoji: "⚔️",
    safeForPlayback: false,
    caution: true,
    name: { zh: "双声围攻驱赶 + 敲喙", en: "Biphonic Mobbing + Beak Snap", ja: "2声威嚇＋くちばし音" },
    acousticNote: { zh: "0.7st 双声拍频 + !snap 角质敲喙声", en: "Dissonant 0.7st beating + !snap beak click", ja: "不協和2声ビート＋!snap" },
    pitchRef: 1950,
    keys: buildBirdMobbingKeys(),
  },
];

export function ethogramForSpecies(speciesId: CloneSpeciesId): EthogramEntry[] {
  return ETHOGRAM_LIBRARY.filter((e) => e.speciesId === speciesId);
}

export function ethogramById(id: string | null | undefined): EthogramEntry | undefined {
  if (!id) return undefined;
  return ETHOGRAM_LIBRARY.find((e) => e.id === id);
}

/**
 * Parametrically modulate any Ethogram CallKey sequence with continuous Arousal (0..1),
 * Urgency (0..1), and optional cloned pet `pitchScale` (default 1.0), preserving `!events`.
 */
export function modulateEthogramKeys(
  keys: readonly CallKey[],
  speciesId: CloneSpeciesId,
  arousal: number,
  urgency: number,
  pitchScale = 1.0,
): { keys: CallKey[]; duration: number } {
  const a = Math.max(0, Math.min(1, Number.isFinite(arousal) ? arousal : 0.5));
  const u = Math.max(0, Math.min(1, Number.isFinite(urgency) ? urgency : 0.5));
  const pSc = Math.max(0.55, Math.min(1.78, Number.isFinite(pitchScale) && pitchScale > 0 ? pitchScale : 1.0));
  // Neutral at (0.5, 0.5, 1.0) -> scale = 1.0
  const pitchMul = Math.pow(2, ((a - 0.5) * 4.0 + (u - 0.5) * 1.5) / 12) * pSc;
  const presMul = 1.0 + (a - 0.5) * 0.34 + (u - 0.5) * 0.14;
  const timeScale = Math.max(0.68, Math.min(1.38, 1.0 - (u - 0.5) * 0.44 - (a - 0.5) * 0.14));
  const [fMin, fMax] = speciesId === "songbird" ? [450, 8800] : speciesId === "cat" ? [170, 1750] : [48, 1750];
  const pMax = speciesId === "songbird" ? 1.8 : speciesId === "cat" ? 21.5 : 27.0;

  const out: CallKey[] = keys.map((orig) => {
    const nextV: Record<string, number> = {};
    for (const [key, val] of Object.entries(orig.v)) {
      if (key === "!pant") {
        // Preserve the >=0.80 Exhale vs <0.80 Inhale boundary on !pant while scaling intensity
        const scaled = val >= 0.8 ? Math.max(0.82, Math.min(1.0, val * (0.9 + 0.14 * a))) : Math.max(0.45, Math.min(0.78, val * (0.88 + 0.16 * a)));
        nextV[key] = Math.round(scaled * 1000) / 1000;
      } else if (key.startsWith("!")) {
        nextV[key] = Math.max(0.25, Math.min(1.0, val * (0.82 + 0.30 * a)));
      } else if (key === "pitch") {
        nextV[key] = Math.round(Math.max(fMin, Math.min(fMax, val * pitchMul)) * 10) / 10;
      } else if (key === "pressure") {
        nextV[key] = Math.round(Math.max(1.0, Math.min(pMax, val * presMul)) * 100) / 100;
      } else if (key === "mouth" || key === "gape") {
        nextV[key] = Math.round(Math.max(0.02, Math.min(1.0, val * (0.88 + 0.24 * a))) * 1000) / 1000;
      } else if (key === "rough" && speciesId === "wolf" && val > 0.05) {
        nextV[key] = Math.round(Math.max(0.04, Math.min(0.82, val * (0.84 + 0.32 * a))) * 1000) / 1000;
      } else {
        nextV[key] = val;
      }
    }
    return {
      t: Math.round(orig.t * timeScale * 1000) / 1000,
      v: nextV,
      ...(orig.curve ? { curve: orig.curve } : {}),
    };
  });
  const duration = out.length > 0 ? Math.max(0.25, out[out.length - 1].t) : 0.6;
  return { keys: out, duration };
}

/** Chain 2–4 Ethogram entries into one continuous composable pet utterance with natural breath gaps. */
export function composeEthogramSequence(
  entries: readonly EthogramEntry[],
  arousal: number,
  urgency: number,
  pitchScale = 1.0,
): { keys: CallKey[]; duration: number; pitchRef: number } {
  if (entries.length === 0) return { keys: [], duration: 0.4, pitchRef: 600 };
  const gapSec = Math.max(0.09, 0.24 - urgency * 0.12);
  const pSc = Math.max(0.55, Math.min(1.78, Number.isFinite(pitchScale) && pitchScale > 0 ? pitchScale : 1.0));
  const combined: CallKey[] = [];
  let cursor = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const mod = modulateEthogramKeys(e.keys, e.speciesId, arousal, urgency, pSc);
    for (const pt of mod.keys) {
      combined.push({
        t: Math.round((cursor + pt.t) * 1000) / 1000,
        v: { ...pt.v },
        ...(pt.curve ? { curve: pt.curve } : {}),
      });
    }
    cursor += mod.duration + gapSec;
  }
  const duration = combined.length > 0 ? Math.max(0.3, combined[combined.length - 1].t) : 0.6;
  return { keys: combined, duration, pitchRef: Math.round(entries[0].pitchRef * pSc) };
}

// ────────────────────── Explainable Acoustic X-Ray Decoder ──────────────────────

export interface DecodedIntentMatch {
  ethogramId: string;
  confidence: number; // 0..1 calibrated, never 100%
  label: Record<UiLang, string>;
  playfulLine: Record<UiLang, string>;
}

export interface AcousticDecodeReport {
  speciesId: CloneSpeciesId;
  arousalLevel: "calm" | "moderate" | "high";
  defensiveCaution: boolean;
  acousticSummary: Record<UiLang, string>;
  disclaimer: Record<UiLang, string>;
  matches: DecodedIntentMatch[];
  safeReplies: string[]; // EthogramEntry ids guaranteed safeForPlayback === true
}

/**
 * Pure offline (<5 ms) explainable acoustic decoder built directly on `extractAnimalClone` diagnostics
 * & burst-segmented CallKey trajectories (separates measurable vocal physics from behavioral priors).
 */
export function decodeAnimalVocalization(res: ExtractedAnimalResult): AcousticDecodeReport {
  const { speciesId, diagnostics, call, body } = res;
  const f0 = Math.round(diagnostics.medianF0Hz);
  const dur = diagnostics.trimmedDurationSec;
  const regime = diagnostics.detectedRegime;

  // 1. Segment active vocal bursts from CallKey gate contour (bridging <55 ms micro-dips)
  interface Burst {
    startT: number;
    endT: number;
    dur: number;
    pts: CallKey[];
  }
  const rawBursts: Burst[] = [];
  let curPts: CallKey[] = [];
  for (const pt of call.keys) {
    if ((pt.v.gate ?? 0) > 0.22) {
      curPts.push(pt);
    } else if (curPts.length > 0) {
      rawBursts.push({
        startT: curPts[0].t,
        endT: curPts[curPts.length - 1].t,
        dur: Math.max(0.03, pt.t - curPts[0].t),
        pts: curPts,
      });
      curPts = [];
    }
  }
  if (curPts.length > 0) {
    const lastT = call.keys[call.keys.length - 1]?.t ?? curPts[curPts.length - 1].t;
    rawBursts.push({
      startT: curPts[0].t,
      endT: curPts[curPts.length - 1].t,
      dur: Math.max(0.03, lastT - curPts[0].t),
      pts: curPts,
    });
  }
  const bursts: Burst[] = [];
  for (const b of rawBursts) {
    const prev = bursts[bursts.length - 1];
    if (prev && b.startT - prev.endT < 0.055) {
      prev.endT = b.endT;
      prev.dur = Math.max(prev.dur, b.endT - prev.startT);
      prev.pts = [...prev.pts, ...b.pts];
    } else if (b.dur >= 0.035) {
      bursts.push(b);
    }
  }
  const burstCount = Math.max(1, bursts.length);
  const sortedDurs = bursts.map((b) => b.dur).sort((a, b) => a - b);
  const medBurstDur = sortedDurs.length > 0 ? sortedDurs[sortedDurs.length >> 1] : dur;
  const maxBurstDur = sortedDurs.length > 0 ? sortedDurs[sortedDurs.length - 1] : dur;

  // 2. Robust burst-core F0 slope (15th->85th frame inside the longest voiced burst, ignoring tail dips)
  const mainBurst = bursts.reduce<Burst | null>((best, b) => (!best || b.dur > best.dur ? b : best), null);
  const coreVoiced = (mainBurst?.pts ?? call.keys).filter(
    (pt) => (pt.v.gate ?? 0) > 0.35 && Number.isFinite(pt.v.pitch) && pt.v.pitch > 30,
  );
  const iLo = Math.floor(coreVoiced.length * 0.15);
  const iHi = Math.max(iLo, Math.min(coreVoiced.length - 1, Math.floor(coreVoiced.length * 0.85)));
  const f0Start = coreVoiced.length > 0 ? coreVoiced[iLo].v.pitch : f0;
  const f0End = coreVoiced.length > 1 ? coreVoiced[iHi].v.pitch : f0;
  const slopeSt = f0Start > 30 && f0End > 30 ? 12 * Math.log2(f0End / f0Start) : 0;
  const slopeDir = slopeSt >= 2.2 ? "rising" : slopeSt <= -2.2 ? "falling" : "steady";

  // 3. Keyframe-level acoustic roughness / purr / hiss means (always populated on cloned calls)
  const activePts = call.keys.filter((pt) => (pt.v.gate ?? 0) > 0.25);
  const meanParam = (key: string) =>
    activePts.length > 0
      ? activePts.reduce((acc, pt) => acc + (Number.isFinite(pt.v[key]) ? pt.v[key] : 0), 0) / activePts.length
      : 0;
  const meanRough = Math.max(body.roughnessBias ?? 0, meanParam("rough"));
  const meanPurr = meanParam("purr");
  const meanHiss = meanParam("hiss");

  let arousalLevel: "calm" | "moderate" | "high" = "moderate";
  let defensiveCaution = false;
  let matches: DecodedIntentMatch[] = [];
  let safeReplies: string[] = [];

  if (speciesId === "cat") {
    if (regime === "hiss" || meanHiss > 0.45) {
      arousalLevel = "high";
      defensiveCaution = true;
      matches = [
        {
          ethogramId: "cat_spit_hiss",
          confidence: 0.84,
          label: { zh: "防御警告 / 保持距离", en: "Defensive warning / keep space", ja: "防御警戒・距離を保つ" },
          playfulLine: { zh: "“别靠太近，我现在有点紧张！”", en: '"Back up a bit, I need space!"', ja: "「今は近づかないで！」" },
        },
        {
          ethogramId: "cat_yowl",
          confidence: 0.16,
          label: { zh: "高唤醒不适 / 领地紧张", en: "High-arousal tension", ja: "高覚醒の緊張状態" },
          playfulLine: { zh: "“我对这个状况非常不爽。”", en: '"Really not thrilled right now."', ja: "「ちょっと機嫌が悪いよ。」" },
        },
      ];
      safeReplies = ["cat_purr_meow", "cat_greeting_trill"];
    } else if (regime === "purr" || meanPurr > 0.55) {
      arousalLevel = "calm";
      matches = [
        {
          ethogramId: "cat_purr_meow",
          confidence: 0.78,
          label: { zh: "放松呼噜 / 亲近互动（或自我安抚）", en: "Relaxed purring / bonding (or self-soothing)", ja: "リラックス・親愛（または自己鎮静）" },
          playfulLine: { zh: "“舒服～再多摸两下吧。”", en: '"Cozy… keep those pets coming."', ja: "「気持ちいい…もっと撫でて。」" },
        },
        {
          ethogramId: "cat_greeting_trill",
          confidence: 0.22,
          label: { zh: "温和求关注 / 索求型呼噜", en: "Gentle attention / solicitation purr", ja: "穏やかな注目リクエスト" },
          playfulLine: { zh: "“顺便看看碗里还有没有加餐？”", en: '"Also, any snacks nearby?"', ja: "「おやつも少しほしいな？」" },
        },
      ];
      safeReplies = ["cat_purr_meow", "cat_greeting_trill", "cat_maternal_mrrp"];
    } else if (burstCount >= 3 && medBurstDur < 0.16) {
      arousalLevel = "high";
      matches = [
        {
          ethogramId: "cat_ekekek",
          confidence: 0.78,
          label: { zh: "狩猎兴奋咔咔叫（目击猎物/窗外飞鸟）", en: "Predatory chattering (prey / bird sighting)", ja: "狩猟クラッキング（獲物や鳥を発見）" },
          playfulLine: { zh: "“窗外有小鸟！快放我出去抓它！”", en: '"Bird at the window—let me at it!"', ja: "「窓の外に鳥がいる！捕まえたい！」" },
        },
        {
          ethogramId: "cat_feed_triple",
          confidence: 0.22,
          label: { zh: "急促连叫 / 高度期待互动", en: "Rapid excited solicitation", ja: "興奮した連続呼びかけ" },
          playfulLine: { zh: "“快点快点，我现在超级兴奋！”", en: '"Hurry up, I’m super excited!"', ja: "「早く早く、ワクワクしてるよ！」" },
        },
      ];
      safeReplies = ["cat_greeting_trill", "cat_maternal_mrrp", "cat_purr_meow"];
    } else if (burstCount >= 2) {
      arousalLevel = f0 > 680 ? "high" : "moderate";
      matches = [
        {
          ethogramId: "cat_feed_triple",
          confidence: 0.73,
          label: { zh: "连续催促叫声（讨食 / 催开门 / 求互动）", en: "Multi-meow solicitation (food / door / play)", ja: "連続おねだり鳴き（ごはん・構って）" },
          playfulLine: { zh: "“喂！快点给我开饭/陪我玩嘛！”", en: '"Hey! Snack time or play—chop chop!"', ja: "「ねえ、ごはんか遊びまだー？」" },
        },
        {
          ethogramId: "cat_maternal_mrrp",
          confidence: 0.27,
          label: { zh: "友好连续呼唤回应", en: "Friendly repeated greeting call", ja: "友好的な連続呼びかけ" },
          playfulLine: { zh: "“跟上我呀，这边这边！”", en: '"Follow me—over here!"', ja: "「こっちだよ、ついてきて！」" },
        },
      ];
      safeReplies = ["cat_greeting_trill", "cat_question_meow", "cat_purr_meow"];
    } else if (slopeDir === "rising" || meanPurr > 0.22) {
      arousalLevel = f0 > 720 ? "high" : "moderate";
      matches = [
        {
          ethogramId: "cat_greeting_trill",
          confidence: 0.74,
          label: { zh: "友好打招呼 / 主动引起注意", en: "Friendly greeting / attention solicitation", ja: "友好的な挨拶・注目呼びかけ" },
          playfulLine: { zh: "“嘿！你回来啦，快看我！”", en: '"Hey! Notice me—let’s hang out!"', ja: "「ねえ、こっち見て！」" },
        },
        {
          ethogramId: "cat_question_meow",
          confidence: 0.26,
          label: { zh: "好奇询问 / 期待喂食或玩耍", en: "Inquisitive cue / anticipating food or play", ja: "好奇心・ごはんや遊び待ち" },
          playfulLine: { zh: "“是要开罐头还是拿逗猫棒？”", en: '"Food time or feather toy?"', ja: "「ごはんなの？遊ぶの？」" },
        },
      ];
      safeReplies = ["cat_greeting_trill", "cat_maternal_mrrp", "cat_purr_meow"];
    } else if (maxBurstDur >= 0.92 || slopeDir === "falling") {
      arousalLevel = f0 > 680 ? "high" : "moderate";
      matches = [
        {
          ethogramId: "cat_long_plea",
          confidence: 0.68,
          label: { zh: "拖音撒娇 / 请求陪伴或开门", en: "Prolonged plea / companionship or door request", ja: "長めの甘え・ドア開けお願い" },
          playfulLine: { zh: "“别不管我嘛，快陪陪我～”", en: '"Don’t ignore me—come hang out~"', ja: "「かまってよー〜」" },
        },
        {
          ethogramId: "cat_closed_door",
          confidence: 0.32,
          label: { zh: "轻度委屈哀鸣 / 等待回应", en: "Plaintive mew / waiting for response", ja: "寂しい鳴き・お返事待ち" },
          playfulLine: { zh: "“我都叫这么久了，给点吃的呗。”", en: '"Been asking nicely… snack time?"', ja: "「そろそろおやつでしょ？」" },
        },
      ];
      safeReplies = ["cat_greeting_trill", "cat_purr_meow", "cat_question_meow"];
    } else {
      arousalLevel = f0 > 700 ? "high" : "moderate";
      matches = [
        {
          ethogramId: "cat_question_meow",
          confidence: 0.67,
          label: { zh: "单声明确呼唤 / 讨食或回应主人", en: "Direct single meow (solicitation or reply)", ja: "はっきりした単発ニャー（要求・返事）" },
          playfulLine: { zh: "“嗯？看我一眼，顺便加个餐？”", en: '"Mm? Notice me—and maybe a treat?"', ja: "「ん？こっち見て、おやつは？」" },
        },
        {
          ethogramId: "cat_greeting_trill",
          confidence: 0.33,
          label: { zh: "日常友好回应", en: "Conversational friendly reply", ja: "日常の友好的なお返事" },
          playfulLine: { zh: "“叫我干嘛呀？”", en: '"You called me?"', ja: "「呼んだ？」" },
        },
      ];
      safeReplies = ["cat_greeting_trill", "cat_question_meow", "cat_purr_meow"];
    }
  } else if (speciesId === "wolf") {
    const isBarkSeries = burstCount >= 2 && medBurstDur < 0.55;
    const isGrowl = f0 < 185 && meanRough > 0.44 && maxBurstDur >= 0.45 && burstCount <= 2;
    const isBark = isBarkSeries || (regime === "bark/growl" && !isGrowl);
    const isHowl = !isBark && !isGrowl && maxBurstDur >= 0.85 && f0 <= 860 && regime === "howl/whine";
    const isWhine = !isBark && !isGrowl && !isHowl && (f0 >= 520 || (regime === "howl/whine" && f0 >= 420 && maxBurstDur < 0.95));

    if (isGrowl) {
      arousalLevel = "high";
      defensiveCaution = true;
      matches = [
        {
          ethogramId: "dog_alert_boof",
          confidence: 0.74,
          label: { zh: "低频警惕低吼 / 边界提醒（或激动拉扯玩耍）", en: "Low-F0 boundary growl (or intense tug-play)", ja: "低音うなり警戒・境界サイン（または引っ張り遊び）" },
          playfulLine: { zh: "“我正盯着呢，先别乱动！”", en: '"Heads up—I’m watching closely!"', ja: "「ちょっと待って、警戒中だよ！」" },
        },
        {
          ethogramId: "dog_content_sigh",
          confidence: 0.26,
          label: { zh: "喉音咕哝 / 轻度抗议", en: "Throaty grumble / vocal protest", ja: "喉鳴らし・ちょっとした不満" },
          playfulLine: { zh: "“哼，这事我有点意见。”", en: '"Hmph, I have opinions about this."', ja: "「うーん、ちょっと不満かな。」" },
        },
      ];
      safeReplies = ["dog_play_sneeze", "dog_happy_pant", "dog_content_sigh"];
    } else if (isHowl) {
      arousalLevel = "moderate";
      matches = [
        {
          ethogramId: "dog_pack_howl",
          confidence: 0.79,
          label: { zh: "长音呼应 / 社交合唱 / 寻找同伴", en: "Long-range pack howl / social chorus", ja: "仲間呼び・遠吠え合唱" },
          playfulLine: { zh: "“喂——大伙都在哪呢，一起唱！”", en: '"Hey everyone—where you at?!"', ja: "「みんなー！一緒に歌おう！」" },
        },
        {
          ethogramId: "dog_husky_talk",
          confidence: 0.21,
          label: { zh: "高表现力长音抒发 / 话痨倾诉", en: "Expressive sustained vocal chatter", ja: "おしゃべり・感情表現" },
          playfulLine: { zh: "“我跟你说，今天必须加餐！”", en: '"Listen, I have a whole speech!"', ja: "「ちょっと聞いてよ！」" },
        },
      ];
      safeReplies = ["dog_husky_talk", "dog_play_sneeze", "dog_pack_howl"];
    } else if (isWhine) {
      arousalLevel = "moderate";
      matches = [
        {
          ethogramId: "dog_head_tilt_whine",
          confidence: 0.76,
          label: { zh: "高音鼻鸣求关注 / 期待出门或零食", en: "High nasal whine (attention / walk / treat)", ja: "高音鼻鳴き（構って・散歩・おやつ待ち）" },
          playfulLine: { zh: "“主人快看我，能出去玩了吗？”", en: '"Look at me—walk or treat time?"', ja: "「ねえ見て！お散歩まだ？」" },
        },
        {
          ethogramId: "dog_whimper_yawn",
          confidence: 0.24,
          label: { zh: "撒娇哼唧 / 轻度焦虑等待", en: "Affectionate whimper / impatient waiting", ja: "甘え鳴き・そわそわ待ち" },
          playfulLine: { zh: "“等不及啦，快点嘛～”", en: '"Can’t wait any longer~"', ja: "「もう待ちきれないよ〜」" },
        },
      ];
      safeReplies = ["dog_play_sneeze", "dog_play_yap", "dog_happy_pant"];
    } else if (f0 < 275 && meanRough > 0.42) {
      arousalLevel = "high";
      matches = [
        {
          ethogramId: "dog_alert_boof",
          confidence: 0.71,
          label: { zh: "低沉警戒吠叫 / 门外动静通报", en: "Deep alert bark / territorial notification", ja: "低めの警戒吠え・外の物音通知" },
          playfulLine: { zh: "“报告！门口好像有动静！”", en: '"Report! Something moved outside!"', ja: "「報告！外で何か音がしたよ！」" },
        },
        {
          ethogramId: "dog_play_yap",
          confidence: 0.29,
          label: { zh: "兴奋连吠 / 迎接或互动召唤", en: "Energetic greeting / play bark burst", ja: "元気な歓迎・遊び吠え" },
          playfulLine: { zh: "“快出来陪我玩一会儿！”", en: '"Come out and play with me!"', ja: "「一緒に遊ぼうよ！」" },
        },
      ];
      safeReplies = ["dog_play_sneeze", "dog_happy_pant", "dog_content_sigh"];
    } else {
      arousalLevel = "high";
      matches = [
        {
          ethogramId: "dog_play_yap",
          confidence: 0.72,
          label: { zh: "明快连吠 / 兴奋邀玩或迎接互动", en: "Energetic bark burst / play or greeting", ja: "元気な短吠え・遊びや歓迎" },
          playfulLine: { zh: "“快扔球！陪我玩一会儿！”", en: '"Throw the ball! Let’s play!"', ja: "「ボール投げて！遊ぼう！」" },
        },
        {
          ethogramId: "dog_alert_boof",
          confidence: 0.28,
          label: { zh: "警觉提醒 / 关注周围动静", en: "Alert notification (sound outside)", ja: "周囲の物音への警戒通知" },
          playfulLine: { zh: "“报告！那边好像有情况！”", en: '"Report! Something moved over there!"', ja: "「報告！あっちで何か動いたよ！」" },
        },
      ];
      safeReplies = ["dog_play_sneeze", "dog_play_yap", "dog_happy_pant"];
    }
  } else {
    if (regime === "buzz" || f0 < 2300) {
      arousalLevel = "high";
      defensiveCaution = true;
      matches = [
        {
          ethogramId: "bird_mobbing_chak",
          confidence: 0.76,
          label: { zh: "粗糙驱赶/围攻警报鸣叫", en: "Harsh mobbing / intruder alarm call", ja: "威嚇・モビング警戒鳴き" },
          playfulLine: { zh: "“有入侵者，大家一起赶走它！”", en: '"Intruder alert—chase it off!"', ja: "「侵入者だ！みんなで追い払え！」" },
        },
        {
          ethogramId: "bird_contact_peep",
          confidence: 0.24,
          label: { zh: "强烈领地宣告", en: "Assertive territorial call", ja: "強い縄張り宣言" },
          playfulLine: { zh: "“这根树枝是我的地盘！”", en: '"This branch is my turf!"', ja: "「この枝は僕の縄張りだよ！」" },
        },
      ];
      safeReplies = ["bird_contact_peep", "bird_antiphonal_duet"];
    } else if (f0 >= 6200 && Math.abs(slopeSt) < 2.5) {
      arousalLevel = "high";
      matches = [
        {
          ethogramId: "bird_hawk_seet",
          confidence: 0.78,
          label: { zh: "超高频窄带天敌哨音警报", en: "Ultra-high narrowband hawk seet alarm", ja: "超高音・猛禽警戒ホイッスル" },
          playfulLine: { zh: "“嘘——天上有影子，快躲进树丛！”", en: '"Shh—shadow overhead, take cover!"', ja: "「シーッ、上空に影！隠れて！」" },
        },
        {
          ethogramId: "bird_contact_peep",
          confidence: 0.22,
          label: { zh: "高频远距联络音", en: "High-pitched contact whistle", ja: "高音コンタクトコール" },
          playfulLine: { zh: "“大家保持隐蔽，听到回一声。”", en: '"Stay hidden—check in when safe."', ja: "「気をつけて、無事なら返事して。」" },
        },
      ];
      safeReplies = ["bird_contact_peep", "bird_antiphonal_duet"];
    } else if (slopeSt <= -4.5) {
      arousalLevel = "moderate";
      matches = [
        {
          ethogramId: "bird_cardinal_drop",
          confidence: 0.75,
          label: { zh: "下行滑音宣告 / 炫耀鸣唱", en: "Downward sweep display / song phrase", ja: "下降スイープ・ディスプレイ鳴唱" },
          playfulLine: { zh: "“听听我这记漂亮的下扫滑音！”", en: '"Check out this clean laser sweep!"', ja: "「きれいな下降スイープでしょ！」" },
        },
        {
          ethogramId: "bird_antiphonal_duet",
          confidence: 0.25,
          label: { zh: "社交对唱乐句", en: "Social antiphonal song phrase", ja: "ソーシャル掛け合いフレーズ" },
          playfulLine: { zh: "“该你接下一句啦！”", en: '"Your turn to answer!"', ja: "「次は君の番だよ！」" },
        },
      ];
      safeReplies = ["bird_cardinal_drop", "bird_antiphonal_duet", "bird_contact_peep"];
    } else {
      arousalLevel = f0 > 4800 || burstCount >= 3 ? "high" : "moderate";
      matches = [
        {
          ethogramId: burstCount >= 3 ? "bird_begging_peeps" : "bird_contact_peep",
          confidence: 0.73,
          label: {
            zh: burstCount >= 3 ? "急促连啾 / 兴奋呼唤或索食" : "伴侣联络 / 鸣唱宣告",
            en: burstCount >= 3 ? "Rapid peep cascade / excited contact" : "Contact call / song phrase",
            ja: burstCount >= 3 ? "連続ピヨ鳴き・興奮コンタクト" : "仲間連絡・さえずりフレーズ",
          },
          playfulLine: {
            zh: burstCount >= 3 ? "“快看我！这边这边啾啾啾！”" : "“我在这儿呢，听到请回一声！”",
            en: burstCount >= 3 ? '"Look over here—peep peep peep!"' : '"I’m right here—chirp back!"',
            ja: burstCount >= 3 ? "「こっち見てー！ピヨピヨ！」" : "「ここにいるよ、返事して！」",
          },
        },
        {
          ethogramId: "bird_antiphonal_duet",
          confidence: 0.27,
          label: { zh: "双鸣管社交对唱 / 展示活力", en: "Social syrinx song / vocal display", ja: "ソーシャル二重唱・アピール" },
          playfulLine: { zh: "“听听我这段双声部怎么样？”", en: '"Check out my two-voice solo!"', ja: "「僕の2声ソロ、どう？」" },
        },
      ];
      safeReplies = ["bird_contact_peep", "bird_antiphonal_duet", "bird_cardinal_drop"];
    }
  }

  const slopeText: Record<UiLang, string> = {
    zh: slopeDir === "rising" ? `上扬 +${Math.abs(slopeSt).toFixed(1)} 半音` : slopeDir === "falling" ? `下落 −${Math.abs(slopeSt).toFixed(1)} 半音` : "平稳音高",
    en: slopeDir === "rising" ? `rising +${Math.abs(slopeSt).toFixed(1)} st` : slopeDir === "falling" ? `falling −${Math.abs(slopeSt).toFixed(1)} st` : "steady F0",
    ja: slopeDir === "rising" ? `上昇 +${Math.abs(slopeSt).toFixed(1)} st` : slopeDir === "falling" ? `下降 −${Math.abs(slopeSt).toFixed(1)} st` : "安定した音高",
  };
  const burstText: Record<UiLang, string> = {
    zh: burstCount > 1 ? ` · ${burstCount} 段脉冲` : "",
    en: burstCount > 1 ? ` · ${burstCount} bursts` : "",
    ja: burstCount > 1 ? ` · ${burstCount}連発声` : "",
  };

  return {
    speciesId,
    arousalLevel,
    defensiveCaution,
    acousticSummary: {
      zh: `声学实测：基频 ${f0} Hz（${slopeText.zh}）· 时长 ${dur.toFixed(2)}s${burstText.zh} · 声道尺度 ${body.tractScale.toFixed(2)}×`,
      en: `Acoustic readout: F0 ${f0} Hz (${slopeText.en}) · ${dur.toFixed(2)}s${burstText.en} · tract ${body.tractScale.toFixed(2)}×`,
      ja: `音響計測：基本周波数 ${f0} Hz（${slopeText.ja}）· ${dur.toFixed(2)}秒${burstText.ja} · 声道比 ${body.tractScale.toFixed(2)}×`,
    },
    disclaimer: {
      zh: "基于声学特征与动物行为学图谱推断，需结合肢体姿态与现场情境理解（非逐字翻译）。",
      en: "Inferred from vocal acoustics & ethogram priors — interpret alongside body language & context.",
      ja: "音響特徴と動物行動学エソグラムに基づく推定です。姿勢や状況と併せてご覧ください。",
    },
    matches,
    safeReplies,
  };
}

/**
 * Regime-aware Multi-sample Pet Voice Profile Fusion (inspired by 2025 Scientific Reports finding
 * that feline purrs carry stronger individual acoustic identity than meows alone).
 *
 * When fusing a cross-regime secondary cue (e.g., adding a Purr or Hiss onto a Meow), preserves
 * the primary voice's pitch register and upper-band harmonics while fusing shared physical tract
 * geometry and low-band chest resonance (`tractScale`, `muzzleRatio`, `softness`, `refEmb[0..9]`).
 */
export function blendPetBodyProfiles(
  base: CreatureBodyProfile,
  added: CreatureBodyProfile,
  weightAdded = 0.42,
  opts?: { primaryRegime?: string; addedRegime?: string },
): CreatureBodyProfile {
  const w = Math.max(0.1, Math.min(0.7, weightAdded));
  const crossRegime =
    Boolean(opts?.addedRegime) &&
    (opts?.addedRegime === "purr" ||
      opts?.addedRegime === "hiss" ||
      (Boolean(opts?.primaryRegime) && opts!.primaryRegime !== opts!.addedRegime));
  const wPitch = crossRegime ? Math.min(0.08, w * 0.2) : w;
  const wHi = crossRegime ? Math.min(0.14, w * 0.35) : w;
  const mixW = (a: number, b: number, wt: number, d = 3) => {
    const p = Math.pow(10, d);
    return Math.round((a * (1 - wt) + b * wt) * p) / p;
  };
  const eqGainsDb = [0, 1, 2, 3, 4, 5].map((i) =>
    mixW(base.eqGainsDb[i] ?? 0, added.eqGainsDb[i] ?? 0, i <= 2 ? w : wHi, 2),
  ) as [number, number, number, number, number, number];
  let fineEqDb: number[] | undefined;
  if (base.fineEqDb?.length && added.fineEqDb?.length) {
    const n = Math.min(base.fineEqDb.length, added.fineEqDb.length);
    fineEqDb = Array.from({ length: n }, (_, i) => mixW(base.fineEqDb![i], added.fineEqDb![i], i < 4 ? w : wHi, 2));
  } else {
    fineEqDb = base.fineEqDb ?? added.fineEqDb;
  }
  let refEmb: number[] | undefined;
  if (base.refEmb?.length && added.refEmb?.length) {
    const n = Math.min(base.refEmb.length, added.refEmb.length);
    refEmb = Array.from({ length: n }, (_, i) =>
      i === n - 1 ? 1 : mixW(base.refEmb![i], added.refEmb![i], i < 10 ? w : wHi, 4),
    );
  } else {
    refEmb = base.refEmb ?? added.refEmb;
  }
  return {
    tractScale: mixW(base.tractScale, added.tractScale, crossRegime ? w * 0.65 : w),
    muzzleRatio: mixW(base.muzzleRatio ?? 1, added.muzzleRatio ?? 1, w),
    pitchScale: mixW(base.pitchScale, added.pitchScale, wPitch),
    brightnessDb: mixW(base.brightnessDb, added.brightnessDb, wHi, 2),
    roughnessBias: mixW(base.roughnessBias, added.roughnessBias, wHi, 3),
    nasalBias: mixW(base.nasalBias ?? 0, added.nasalBias ?? 0, w, 3),
    softness: mixW(base.softness ?? 0, added.softness ?? 0, w, 3),
    eqGainsDb,
    ...(fineEqDb ? { fineEqDb } : {}),
    ...(refEmb ? { refEmb } : {}),
  };
}
