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
  const keys: CallKey[] = [
    k(0.0, { gate: 0, pitch: 520, vowel: 0.16, mouth: 0.55, nasal: 0.15, purr: 0, hiss: 0, pressure: 11.0 }),
  ];
  let t = 0.03;
  const pitches = [620, 680, 640, 710, 660, 740, 690, 630];
  const steps = [0.095, 0.085, 0.082, 0.078, 0.084, 0.080, 0.092, 0.11];
  for (let i = 0; i < pitches.length; i++) {
    const p = pitches[i];
    const d = steps[i];
    keys.push(k(t, { gate: 0.92, pitch: p, vowel: 0.14, mouth: 0.72, pressure: 12.8, "!click": 0.85 }, "step"));
    keys.push(k(t + d * 0.45, { gate: 0.12, pitch: p * 0.92, mouth: 0.25, pressure: 6.0 }, "step"));
    t += d;
  }
  keys.push(k(t + 0.05, { gate: 0, pitch: 500, mouth: 0.15, pressure: 3.0 }, "exp"));
  return keys;
}

function buildDogHappyPantKeys(): CallKey[] {
  const keys: CallKey[] = [
    k(0.0, { gate: 0, pitch: 220, mouth: 0.82, tongue: 0.85, rough: 0.05, nasal: 0.2, pressure: 4.0 }),
  ];
  let t = 0.04;
  for (let i = 0; i < 6; i++) {
    keys.push(k(t, { gate: 0, mouth: 0.88, tongue: 0.88, "!pant": i % 2 === 0 ? 0.92 : 0.72 }, "step"));
    t += i % 2 === 0 ? 0.175 : 0.195;
  }
  keys.push(k(t + 0.08, { gate: 0, mouth: 0.5 }, "lin"));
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
    pitchRef: 780,
    keys: [
      k(0.0, { gate: 0, pitch: 380, purr: 0.58, purrRate: 29, mouth: 0.03, vowel: 0.12, nasal: 0.88, hiss: 0, pressure: 9.0 }),
      k(0.06, { gate: 0.88, pitch: 445, purr: 0.58, mouth: 0.05, nasal: 0.84, pressure: 11.2 }, "exp"),
      k(0.22, { gate: 0.96, pitch: 560, purr: 0.54, mouth: 0.14, vowel: 0.22, nasal: 0.65, pressure: 12.2 }, "exp"),
      k(0.37, { gate: 1.0, pitch: 865, purr: 0.1, mouth: 0.78, vowel: 0.42, nasal: 0.12, pressure: 12.8 }, "exp"),
      k(0.47, { gate: 0.8, pitch: 950, purr: 0, mouth: 0.82, vowel: 0.44, nasal: 0.1, pressure: 10.0 }, "exp"),
      k(0.58, { gate: 0, pitch: 830, mouth: 0.28, pressure: 3.8 }, "exp"),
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
    pitchRef: 740,
    keys: [
      k(0.0, { gate: 0, pitch: 430, vowel: 0.15, mouth: 0.04, nasal: 0.88, purr: 0.3, hiss: 0, pressure: 7.2 }),
      k(0.1, { gate: 0.84, pitch: 490, vowel: 0.35, mouth: 0.48, nasal: 0.32, purr: 0.1, pressure: 10.4 }, "exp"),
      k(0.28, { gate: 0.95, pitch: 560, vowel: 0.46, mouth: 0.78, nasal: 0.14, purr: 0, pressure: 11.8 }, "exp"),
      k(0.44, { gate: 0.98, pitch: 890, vowel: 0.12, mouth: 0.84, nasal: 0.12, pressure: 13.0 }, "exp"),
      k(0.54, { gate: 0.65, pitch: 960, vowel: 0.08, mouth: 0.65, pressure: 8.6 }, "exp"),
      k(0.64, { gate: 0, pitch: 880, mouth: 0.2, pressure: 3.2 }, "exp"),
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
    pitchRef: 760,
    keys: [
      k(0.0, { gate: 0, pitch: 520, vowel: 0.36, mouth: 0.2, nasal: 0.35, purr: 0, hiss: 0, pressure: 11.0 }),
      k(0.05, { gate: 0.96, pitch: 760, vowel: 0.44, mouth: 0.9, nasal: 0.1, pressure: 15.2 }, "exp"),
      k(0.21, { gate: 0.72, pitch: 610, vowel: 0.62, mouth: 0.55, pressure: 11.0 }, "exp"),
      k(0.28, { gate: 0.0, pitch: 520, pressure: 4.5 }, "exp"),
      k(0.37, { gate: 0.98, pitch: 810, vowel: 0.42, mouth: 0.94, pressure: 16.0 }, "exp"),
      k(0.53, { gate: 0.75, pitch: 650, vowel: 0.6, mouth: 0.56, pressure: 11.4 }, "exp"),
      k(0.60, { gate: 0.0, pitch: 540, pressure: 4.8 }, "exp"),
      k(0.68, { gate: 1.0, pitch: 865, vowel: 0.38, mouth: 0.96, pressure: 16.8 }, "exp"),
      k(0.88, { gate: 0.78, pitch: 690, vowel: 0.68, mouth: 0.52, pressure: 11.6 }, "exp"),
      k(0.98, { gate: 0.0, pitch: 520, mouth: 0.18, pressure: 3.5 }, "exp"),
    ],
  },
  {
    id: "cat_purr_meow",
    speciesId: "cat",
    scene: "affection",
    emoji: "💛",
    safeForPlayback: true,
    name: { zh: "边呼噜边撒娇", en: "Solicitation Purr-Meow", ja: "ゴロゴロ甘え声" },
    acousticNote: { zh: "purr=0.62 分岔点：25Hz 呼噜叠甜喵", en: "McComb cry-embedded-in-purr bifurcation", ja: "ゴロゴロ＋高音甘え合成" },
    pitchRef: 610,
    keys: [
      k(0.0, { gate: 0, pitch: 440, purr: 0.64, purrRate: 25.5, vowel: 0.25, mouth: 0.08, nasal: 0.78, hiss: 0, pressure: 9.5 }),
      k(0.16, { gate: 0.92, pitch: 510, purr: 0.64, mouth: 0.14, pressure: 11.2 }, "exp"),
      k(0.45, { gate: 0.96, pitch: 660, purr: 0.56, vowel: 0.42, mouth: 0.42, nasal: 0.48, pressure: 12.0 }, "exp"),
      k(0.74, { gate: 0.9, pitch: 580, purr: 0.64, vowel: 0.55, mouth: 0.22, nasal: 0.68, pressure: 10.8 }, "exp"),
      k(1.05, { gate: 0.82, pitch: 470, purr: 0.72, mouth: 0.08, nasal: 0.82, pressure: 9.6 }, "exp"),
      k(1.25, { gate: 0.0, pitch: 420, purr: 0.72, pressure: 4.0 }, "exp"),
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
    pitchRef: 480,
    keys: [
      k(0.0, { gate: 0, pitch: 280, vowel: 0.65, mouth: 0.4, nasal: 0.15, purr: 0, hiss: 0.16, pressure: 14.0 }),
      k(0.32, { gate: 0.94, pitch: 520, vowel: 0.52, mouth: 0.85, hiss: 0.2, pressure: 19.5 }, "exp"),
      k(0.82, { gate: 1.0, pitch: 670, vowel: 0.42, mouth: 0.92, hiss: 0.24, pressure: 20.5 }, "exp"),
      k(1.38, { gate: 0.92, pitch: 410, vowel: 0.78, mouth: 0.68, hiss: 0.18, pressure: 18.0 }, "exp"),
      k(1.85, { gate: 0.6, pitch: 295, vowel: 0.92, mouth: 0.35, hiss: 0.12, pressure: 11.0 }, "exp"),
      k(2.08, { gate: 0.0, pitch: 260, hiss: 0.0, pressure: 4.0 }, "exp"),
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
      k(0.0, { gate: 0, hiss: 1.0, purr: 0, mouth: 0.3, nasal: 0, pressure: 14.0 }),
      k(0.04, { gate: 1.0, hiss: 1.0, mouth: 0.98, pressure: 22.0, "!spit": 0.95 }, "step"),
      k(0.28, { gate: 0.92, hiss: 1.0, mouth: 0.92, pressure: 19.0 }, "exp"),
      k(0.62, { gate: 0.45, hiss: 1.0, mouth: 0.7, pressure: 10.5 }, "exp"),
      k(0.80, { gate: 0.0, hiss: 1.0, mouth: 0.45, pressure: 4.5 }, "exp"),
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
    acousticNote: { zh: "低粗糙度、清亮高音双短吠（友好零威胁）", en: "Bright low-roughness double play bark", ja: "明るい低粗さ2連ワン" },
    pitchRef: 460,
    keys: [
      k(0.0, { gate: 0, pitch: 440, mouth: 0.35, tongue: 0.72, rough: 0.18, nasal: 0.08, pressure: 16.0 }),
      k(0.025, { gate: 0.96, pitch: 540, mouth: 0.9, tongue: 0.78, rough: 0.2, pressure: 22.0 }, "exp"),
      k(0.11, { gate: 0.65, pitch: 410, mouth: 0.52, pressure: 14.0 }, "exp"),
      k(0.16, { gate: 0.0, mouth: 0.25, pressure: 6.0 }, "exp"),
      k(0.29, { gate: 0.98, pitch: 580, mouth: 0.94, tongue: 0.8, rough: 0.22, pressure: 23.0 }, "exp"),
      k(0.39, { gate: 0.6, pitch: 430, mouth: 0.48, pressure: 13.0 }, "exp"),
      k(0.46, { gate: 0.0, mouth: 0.2, pressure: 5.0 }, "exp"),
    ],
  },
  {
    id: "dog_play_sneeze",
    speciesId: "wolf",
    scene: "greeting",
    emoji: "🤧",
    safeForPlayback: true,
    name: { zh: "邀玩打喷嚏", en: "Canine Play-Sneeze", ja: "遊びくしゃみ" },
    acousticNote: { zh: "触发 !sneeze 鼻腔+口腔喷气（犬类“我在闹着玩”信号）", en: "!sneeze unvoiced air burst (canine play signal)", ja: "!sneeze鼻口噴気(遊びの合図)" },
    pitchRef: 340,
    keys: [
      k(0.0, { gate: 0, pitch: 300, mouth: 0.65, tongue: 0.6, rough: 0.05, nasal: 0.85, pressure: 6.0 }),
      k(0.05, { gate: 0, mouth: 0.82, nasal: 0.92, "!sneeze": 0.95 }, "step"),
      k(0.34, { gate: 0, mouth: 0.78, nasal: 0.9, "!sneeze": 0.82 }, "step"),
      k(0.62, { gate: 0, mouth: 0.4, nasal: 0.4 }, "lin"),
    ],
  },
  {
    id: "dog_happy_pant",
    speciesId: "wolf",
    scene: "greeting",
    emoji: "😛",
    safeForPlayback: true,
    name: { zh: "开心吐舌喘气", en: "Happy Panting", ja: "うれしいハァハァ" },
    acousticNote: { zh: "!pant 连续无声张口吐舌呼吸脉冲", en: "Rhythmic unvoiced !pant open-mouth breaths", ja: "!pant開口リラックス呼吸" },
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
    acousticNote: { zh: "不断气下连续切换 tongue (oo↔aa) + mouth 说话", en: "Continuous tongue oo↔aa & mouth vowel modulation", ja: "舌位oo↔aa連続変調トーク" },
    pitchRef: 420,
    keys: [
      k(0.0, { gate: 0, pitch: 290, mouth: 0.16, tongue: 0.08, rough: 0.14, nasal: 0.25, pressure: 11.0 }),
      k(0.14, { gate: 0.92, pitch: 440, mouth: 0.28, tongue: 0.1, pressure: 16.5 }, "exp"),
      k(0.38, { gate: 0.98, pitch: 520, mouth: 0.86, tongue: 0.88, rough: 0.22, pressure: 18.0 }, "exp"),
      k(0.64, { gate: 0.94, pitch: 380, mouth: 0.2, tongue: 0.12, rough: 0.14, pressure: 15.5 }, "exp"),
      k(0.92, { gate: 0.98, pitch: 560, mouth: 0.92, tongue: 0.92, rough: 0.26, pressure: 18.8 }, "exp"),
      k(1.24, { gate: 0.86, pitch: 330, mouth: 0.22, tongue: 0.14, rough: 0.12, pressure: 13.0 }, "exp"),
      k(1.50, { gate: 0.0, pitch: 240, mouth: 0.14, pressure: 4.5 }, "exp"),
    ],
  },
  {
    id: "dog_curious_sniff",
    speciesId: "wolf",
    scene: "affection",
    emoji: "👃",
    safeForPlayback: true,
    name: { zh: "凑近闻味吸鼻", en: "Curious Sniffing", ja: "クンクン匂い嗅ぎ" },
    acousticNote: { zh: "高频短促 !sniff 鼻腔气流探测", en: "Rapid nasal !sniff air bursts", ja: "!sniff鼻腔エアバースト" },
    pitchRef: 260,
    keys: [
      k(0.0, { gate: 0, mouth: 0.08, tongue: 0.3, nasal: 0.95, rough: 0, pressure: 4.0 }),
      k(0.04, { gate: 0, "!sniff": 0.82 }, "step"),
      k(0.18, { gate: 0, "!sniff": 0.95 }, "step"),
      k(0.31, { gate: 0, "!sniff": 0.78 }, "step"),
      k(0.46, { gate: 0, "!sniff": 0.88 }, "step"),
      k(0.64, { gate: 0 }, "lin"),
    ],
  },
  {
    id: "dog_whimper_yawn",
    speciesId: "wolf",
    scene: "affection",
    emoji: "🥱",
    safeForPlayback: true,
    name: { zh: "撒娇哼唧接打哈欠", en: "Whimper → Yawn Squeak", ja: "甘え鼻鳴き→あくび声" },
    acousticNote: { zh: "闭口鼻哼后大张嘴 960→220Hz 泄气滑落", en: "Nasal whimper into wide-mouth 960→220 Hz yawn", ja: "鼻鳴きから大口あくび下降" },
    pitchRef: 680,
    keys: [
      k(0.0, { gate: 0, pitch: 540, mouth: 0.05, tongue: 0.25, rough: 0.03, nasal: 0.92, pressure: 7.5 }),
      k(0.1, { gate: 0.86, pitch: 720, mouth: 0.08, pressure: 10.0 }, "exp"),
      k(0.28, { gate: 0.0, pitch: 520, pressure: 4.0 }, "exp"),
      k(0.42, { gate: 0.92, pitch: 440, mouth: 0.22, tongue: 0.45, nasal: 0.45, pressure: 12.0 }, "exp"),
      k(0.76, { gate: 0.98, pitch: 940, mouth: 0.96, tongue: 0.88, nasal: 0.14, pressure: 15.0 }, "exp"),
      k(1.22, { gate: 0.65, pitch: 230, mouth: 0.72, tongue: 0.5, pressure: 7.5 }, "exp"),
      k(1.42, { gate: 0.0, pitch: 190, mouth: 0.2, pressure: 3.5 }, "exp"),
    ],
  },
  {
    id: "dog_content_sigh",
    speciesId: "wolf",
    scene: "affection",
    emoji: "😌",
    safeForPlayback: true,
    name: { zh: "满足趴下长叹咕哝", en: "Contented Grumble-Sigh", ja: "満足のため息グルル" },
    acousticNote: { zh: "低压鼻音 150→88Hz 舒缓泄气声", en: "Low-pressure 150→88 Hz relaxed nasal sigh", ja: "低圧リラックス鼻音ため息" },
    pitchRef: 130,
    keys: [
      k(0.0, { gate: 0, pitch: 155, mouth: 0.14, tongue: 0.25, rough: 0.36, nasal: 0.78, pressure: 6.8 }),
      k(0.18, { gate: 0.85, pitch: 142, mouth: 0.18, pressure: 8.2 }, "exp"),
      k(0.68, { gate: 0.72, pitch: 108, rough: 0.42, pressure: 6.0 }, "exp"),
      k(1.12, { gate: 0.35, pitch: 88, rough: 0.28, pressure: 4.0 }, "exp"),
      k(1.30, { gate: 0.0, pitch: 82, pressure: 2.5 }, "exp"),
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
    acousticNote: { zh: "闭口低频闷噗停顿 0.3s 后炸开双吠", en: "Closed-mouth boof → explosive double warning bark", ja: "閉口ボフッから強警戒吠え" },
    pitchRef: 250,
    keys: [
      k(0.0, { gate: 0, pitch: 155, mouth: 0.12, tongue: 0.14, rough: 0.62, nasal: 0.45, pressure: 16.0 }),
      k(0.04, { gate: 0.86, pitch: 148, mouth: 0.16, pressure: 21.0 }, "exp"),
      k(0.15, { gate: 0.0, mouth: 0.12, pressure: 6.0 }, "exp"),
      k(0.45, { gate: 1.0, pitch: 290, mouth: 0.98, tongue: 0.84, rough: 0.68, nasal: 0.05, pressure: 28.0 }, "step"),
      k(0.58, { gate: 0.72, pitch: 150, mouth: 0.62, pressure: 18.0 }, "exp"),
      k(0.66, { gate: 0.0, mouth: 0.24, pressure: 6.0 }, "exp"),
      k(0.80, { gate: 1.0, pitch: 270, mouth: 0.98, rough: 0.7, pressure: 28.0 }, "step"),
      k(0.95, { gate: 0.68, pitch: 140, mouth: 0.58, pressure: 17.0 }, "exp"),
      k(1.06, { gate: 0.0, mouth: 0.2, pressure: 5.0 }, "exp"),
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
 * Parametrically modulate any Ethogram CallKey sequence with continuous Arousal (0..1)
 * and Urgency (0..1), preserving event triggers (`!click`, `!sneeze`, `!pant`, etc.).
 */
export function modulateEthogramKeys(
  keys: readonly CallKey[],
  speciesId: CloneSpeciesId,
  arousal: number,
  urgency: number,
): { keys: CallKey[]; duration: number } {
  const a = Math.max(0, Math.min(1, Number.isFinite(arousal) ? arousal : 0.5));
  const u = Math.max(0, Math.min(1, Number.isFinite(urgency) ? urgency : 0.5));
  // Neutral at (0.5, 0.5) -> scale = 1.0
  const pitchMul = Math.pow(2, ((a - 0.5) * 4.0 + (u - 0.5) * 1.5) / 12); // ±2.75 st
  const presMul = 1.0 + (a - 0.5) * 0.36 + (u - 0.5) * 0.16;
  const timeScale = Math.max(0.68, Math.min(1.38, 1.0 - (u - 0.5) * 0.44 - (a - 0.5) * 0.14));
  const [fMin, fMax] = speciesId === "songbird" ? [450, 8800] : speciesId === "cat" ? [190, 1550] : [70, 1180];
  const pMax = speciesId === "songbird" ? 1.8 : speciesId === "cat" ? 22.0 : 28.0;

  const out: CallKey[] = keys.map((orig) => {
    const nextV: Record<string, number> = {};
    for (const [key, val] of Object.entries(orig.v)) {
      if (key.startsWith("!")) {
        nextV[key] = Math.max(0.2, Math.min(1.0, val * (0.8 + 0.35 * a)));
      } else if (key === "pitch") {
        nextV[key] = Math.round(Math.max(fMin, Math.min(fMax, val * pitchMul)) * 10) / 10;
      } else if (key === "pressure") {
        nextV[key] = Math.round(Math.max(1.0, Math.min(pMax, val * presMul)) * 100) / 100;
      } else if (key === "mouth" || key === "gape") {
        nextV[key] = Math.round(Math.max(0.02, Math.min(1.0, val * (0.88 + 0.24 * a))) * 1000) / 1000;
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
): { keys: CallKey[]; duration: number; pitchRef: number } {
  if (entries.length === 0) return { keys: [], duration: 0.4, pitchRef: 600 };
  const gapSec = Math.max(0.09, 0.24 - urgency * 0.12);
  const combined: CallKey[] = [];
  let cursor = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const mod = modulateEthogramKeys(e.keys, e.speciesId, arousal, urgency);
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
  return { keys: combined, duration, pitchRef: entries[0].pitchRef };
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
 * Pure offline (<5 ms) explainable acoustic decoder built directly on `extractAnimalClone` diagnostics.
 * Separates measurable acoustic features from behavioral hypotheses (no black-box word-for-word claims).
 */
export function decodeAnimalVocalization(res: ExtractedAnimalResult): AcousticDecodeReport {
  const { speciesId, diagnostics, call, body } = res;
  const f0 = Math.round(diagnostics.medianF0Hz);
  const dur = diagnostics.trimmedDurationSec;
  const regime = diagnostics.detectedRegime;

  // Estimate F0 slope from voiced keyframes
  const voiced = call.keys.filter((pt) => (pt.v.gate ?? 0) > 0.35 && Number.isFinite(pt.v.pitch));
  const f0Start = voiced.length > 0 ? voiced[0].v.pitch : f0;
  const f0End = voiced.length > 1 ? voiced[voiced.length - 1].v.pitch : f0;
  const slopeSt = f0Start > 30 && f0End > 30 ? 12 * Math.log2(f0End / f0Start) : 0;
  const slopeDir = slopeSt >= 2.2 ? "rising" : slopeSt <= -2.2 ? "falling" : "steady";
  const rough = body.roughnessBias ?? 0;

  let arousalLevel: "calm" | "moderate" | "high" = "moderate";
  let defensiveCaution = false;
  let matches: DecodedIntentMatch[] = [];
  let safeReplies: string[] = [];

  if (speciesId === "cat") {
    if (regime === "hiss") {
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
    } else if (regime === "purr") {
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
    } else if (regime === "chirp" || slopeDir === "rising") {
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
    } else if (dur >= 1.05 || slopeDir === "falling") {
      arousalLevel = f0 > 680 ? "high" : "moderate";
      matches = [
        {
          ethogramId: "cat_closed_door",
          confidence: 0.68,
          label: { zh: "请求开门 / 撒娇拖音 / 独处诉求", en: "Door / companionship request (prolonged glide)", ja: "ドア開け・かまっての長い鳴き" },
          playfulLine: { zh: "“别关着我嘛，快陪陪我～”", en: '"Don’t leave me out—come hang out~"', ja: "「ひとりはいや、かまって〜」" },
        },
        {
          ethogramId: "cat_long_plea",
          confidence: 0.32,
          label: { zh: "软声催促 / 等待喂食", en: "Soft persistent plea / waiting for food", ja: "おねだり・ごはん待ち" },
          playfulLine: { zh: "“我都叫这么久了，给点吃的呗。”", en: '"Been asking nicely… snack time?"', ja: "「そろそろおやつでしょ？」" },
        },
      ];
      safeReplies = ["cat_greeting_trill", "cat_purr_meow", "cat_question_meow"];
    } else {
      arousalLevel = f0 > 700 ? "high" : "moderate";
      matches = [
        {
          ethogramId: "cat_feed_triple",
          confidence: 0.66,
          label: { zh: "明确请求关注 / 喂食或互动召唤", en: "Direct solicitation (food or interaction)", ja: "はっきりした要求（ごはん・構って）" },
          playfulLine: { zh: "“喂！该给我开饭/铲屎啦！”", en: '"Excuse me—service over here!"', ja: "「ちょっと、ごはんまだ？」" },
        },
        {
          ethogramId: "cat_greeting_trill",
          confidence: 0.34,
          label: { zh: "日常回应主人呼唤", en: "Conversational reply to owner", ja: "飼い主への日常のお返事" },
          playfulLine: { zh: "“嗯？叫我干嘛呀？”", en: '"Mm? You called me?"', ja: "「ん？呼んだ？」" },
        },
      ];
      safeReplies = ["cat_greeting_trill", "cat_question_meow", "cat_purr_meow"];
    }
  } else if (speciesId === "wolf") {
    if (regime === "growl" || (rough > 0.25 && f0 < 190)) {
      arousalLevel = "high";
      defensiveCaution = true;
      matches = [
        {
          ethogramId: "dog_alert_boof",
          confidence: 0.72,
          label: { zh: "低频警惕 / 边界提醒（或激动拉扯玩耍）", en: "Low-F0 boundary warning (or intense tug-play)", ja: "低音警戒・境界サイン（または激しい引っ張り遊び）" },
          playfulLine: { zh: "“我正盯着呢，先别乱动！”", en: '"Heads up—I’m watching closely!"', ja: "「ちょっと待って、警戒中だよ！」" },
        },
        {
          ethogramId: "dog_content_sigh",
          confidence: 0.28,
          label: { zh: "喉音咕哝 / 不满嘀咕", en: "Throaty grumble / vocal protest", ja: "喉鳴らし・ちょっとした不満" },
          playfulLine: { zh: "“哼，这事我有点意见。”", en: '"Hmph, I have opinions about this."', ja: "「うーん、ちょっと不満かな。」" },
        },
      ];
      safeReplies = ["dog_play_sneeze", "dog_happy_pant", "dog_content_sigh"];
    } else if (regime === "whine" || f0 >= 540) {
      arousalLevel = "moderate";
      matches = [
        {
          ethogramId: "dog_head_tilt_whine",
          confidence: 0.76,
          label: { zh: "高音鼻鸣求关注 / 期待出门或零食", en: "High nasal solicitation (attention / walk / treat)", ja: "高音鼻鳴き（構って・散歩・おやつ待ち）" },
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
    } else if (regime === "howl" || dur >= 1.2) {
      arousalLevel = "moderate";
      matches = [
        {
          ethogramId: "dog_pack_howl",
          confidence: 0.74,
          label: { zh: "长音呼应 / 社交合唱 / 寻找同伴", en: "Long-range social call / pack chorus", ja: "仲間呼び・遠吠え合唱" },
          playfulLine: { zh: "“喂——大伙都在哪呢，一起唱！”", en: '"Hey everyone—where you at?!"', ja: "「みんなー！一緒に歌おう！」" },
        },
        {
          ethogramId: "dog_husky_talk",
          confidence: 0.26,
          label: { zh: "高表现力顶嘴 / 情绪抒发", en: "Expressive vocal chatter / talking back", ja: "おしゃべり・感情表現" },
          playfulLine: { zh: "“我跟你说，今天必须加餐！”", en: '"Listen, I have a whole speech!"', ja: "「ちょっと聞いてよ！」" },
        },
      ];
      safeReplies = ["dog_husky_talk", "dog_play_sneeze", "dog_pack_howl"];
    } else {
      arousalLevel = "high";
      matches = [
        {
          ethogramId: "dog_play_yap",
          confidence: 0.67,
          label: { zh: "兴奋短吠 / 邀请玩耍或迎接", en: "Energetic bark / play or greeting burst", ja: "元気な短吠え・遊びや歓迎" },
          playfulLine: { zh: "“快扔球！陪我玩一会儿！”", en: '"Throw the ball! Let’s play!"', ja: "「ボール投げて！遊ぼう！」" },
        },
        {
          ethogramId: "dog_alert_boof",
          confidence: 0.33,
          label: { zh: "门外动静警觉通报", en: "Alert notification (sound outside)", ja: "外の物音への警戒通知" },
          playfulLine: { zh: "“报告！门口好像有动静！”", en: '"Report! Something moved outside!"', ja: "「報告！外で何か音がしたよ！」" },
        },
      ];
      safeReplies = ["dog_play_sneeze", "dog_play_yap", "dog_happy_pant"];
    }
  } else {
    arousalLevel = f0 > 4800 ? "high" : "moderate";
    matches = [
      {
        ethogramId: "bird_contact_peep",
        confidence: 0.72,
        label: { zh: "伴侣联络 / 鸣唱宣告", en: "Contact call / song phrase", ja: "仲間連絡・さえずりフレーズ" },
        playfulLine: { zh: "“我在这儿呢，听到请回一声！”", en: '"I’m right here—chirp back!"', ja: "「ここにいるよ、返事して！」" },
      },
      {
        ethogramId: "bird_antiphonal_duet",
        confidence: 0.28,
        label: { zh: "双鸣管社交对唱 / 展示活力", en: "Social syrinx song / vocal display", ja: "ソーシャル二重唱・アピール" },
        playfulLine: { zh: "“听听我这段双声部怎么样？”", en: '"Check out my two-voice solo!"', ja: "「僕の2声ソロ、どう？」" },
      },
    ];
    safeReplies = ["bird_contact_peep", "bird_antiphonal_duet", "bird_cardinal_drop"];
  }

  const slopeText: Record<UiLang, string> = {
    zh: slopeDir === "rising" ? `上扬 +${Math.abs(slopeSt).toFixed(1)} 半音` : slopeDir === "falling" ? `下落 −${Math.abs(slopeSt).toFixed(1)} 半音` : "平稳音高",
    en: slopeDir === "rising" ? `rising +${Math.abs(slopeSt).toFixed(1)} st` : slopeDir === "falling" ? `falling −${Math.abs(slopeSt).toFixed(1)} st` : "steady F0",
    ja: slopeDir === "rising" ? `上昇 +${Math.abs(slopeSt).toFixed(1)} st` : slopeDir === "falling" ? `下降 −${Math.abs(slopeSt).toFixed(1)} st` : "安定した音高",
  };

  return {
    speciesId,
    arousalLevel,
    defensiveCaution,
    acousticSummary: {
      zh: `声学实测：基频 ${f0} Hz（${slopeText.zh}）· 时长 ${dur.toFixed(2)}s · 声道尺度 ${body.tractScale.toFixed(2)}×`,
      en: `Acoustic readout: F0 ${f0} Hz (${slopeText.en}) · ${dur.toFixed(2)}s · tract ${body.tractScale.toFixed(2)}×`,
      ja: `音響計測：基本周波数 ${f0} Hz（${slopeText.ja}）· ${dur.toFixed(2)}秒 · 声道比 ${body.tractScale.toFixed(2)}×`,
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
 * Multi-sample Pet Voice Profile Fusion (inspired by 2025 Scientific Reports finding that
 * feline purrs carry stronger individual acoustic identity than meows alone).
 */
export function blendPetBodyProfiles(
  base: CreatureBodyProfile,
  added: CreatureBodyProfile,
  weightAdded = 0.42,
): CreatureBodyProfile {
  const w = Math.max(0.1, Math.min(0.7, weightAdded));
  const w0 = 1 - w;
  const mix = (a: number, b: number, d = 3) => {
    const p = Math.pow(10, d);
    return Math.round((a * w0 + b * w) * p) / p;
  };
  const eqGainsDb = [0, 1, 2, 3, 4, 5].map((i) => mix(base.eqGainsDb[i] ?? 0, added.eqGainsDb[i] ?? 0, 2)) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  let fineEqDb: number[] | undefined;
  if (base.fineEqDb?.length && added.fineEqDb?.length) {
    const n = Math.min(base.fineEqDb.length, added.fineEqDb.length);
    fineEqDb = Array.from({ length: n }, (_, i) => mix(base.fineEqDb![i], added.fineEqDb![i], 2));
  } else {
    fineEqDb = base.fineEqDb ?? added.fineEqDb;
  }
  let refEmb: number[] | undefined;
  if (base.refEmb?.length && added.refEmb?.length) {
    const n = Math.min(base.refEmb.length, added.refEmb.length);
    refEmb = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : mix(base.refEmb![i], added.refEmb![i], 4)));
  } else {
    refEmb = base.refEmb ?? added.refEmb;
  }
  return {
    tractScale: mix(base.tractScale, added.tractScale),
    muzzleRatio: mix(base.muzzleRatio ?? 1, added.muzzleRatio ?? 1),
    pitchScale: mix(base.pitchScale, added.pitchScale),
    brightnessDb: mix(base.brightnessDb, added.brightnessDb, 2),
    roughnessBias: mix(base.roughnessBias, added.roughnessBias, 3),
    nasalBias: mix(base.nasalBias ?? 0, added.nasalBias ?? 0, 3),
    softness: mix(base.softness ?? 0, added.softness ?? 0, 3),
    eqGainsDb,
    ...(fineEqDb ? { fineEqDb } : {}),
    ...(refEmb ? { refEmb } : {}),
  };
}
