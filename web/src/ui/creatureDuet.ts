/**
 * Cross-species live duet & pet-to-pet dialogue presets and URL deep-link helpers.
 * Pure TypeScript (zero DOM/WASM deps) for clean unit testing.
 */

import type { UiLang } from "./i18n.ts";

export type DuetModeId = "newyear" | "ode" | "chat" | "jingle";

export interface DuetVoiceNote {
  midi: number;
  beats: number;
}

export interface DialogueTurn {
  /** Which voice speaks: 0 = Voice A (lead), 1 = Voice B (partner). */
  who: 0 | 1;
  /** Offset from start in milliseconds. */
  atMs: number;
  /** Built-in call id to trigger on that species. */
  callId: string;
  /** Visual duration highlight in ms. */
  durMs: number;
  /** Optional playful speech-bubble subtitle (trilingual). */
  bubble: Record<UiLang, string>;
}

export interface DuetPreset {
  id: DuetModeId;
  emoji: string;
  kind: "song" | "dialogue";
  name: Record<UiLang, string>;
  subtitle: Record<UiLang, string>;
  bpm: number;
  /** Voice A melody `[midi, beats][]` (for kind === "song"). */
  leadNotes?: [number, number][];
  /** Voice B harmony / rhythmic accompaniment `[midi, beats][]` (for kind === "song"). */
  partnerNotes?: [number, number][];
  /** Timed call-and-response turns (for kind === "dialogue"). */
  turns?: DialogueTurn[];
}

export interface DuetPartnerOption {
  id: string;
  speciesId: "cat" | "wolf" | "songbird" | "frog" | "seal";
  breedId?: string;
  dogStyle?: 0 | 1;
  emoji: string;
  name: Record<UiLang, string>;
}

export const DUET_PARTNERS: readonly DuetPartnerOption[] = [
  { id: "cat_tabby", speciesId: "cat", breedId: "cat_tabby", emoji: "🐱", name: { zh: "橘猫 / 狸花", en: "Tabby Cat", ja: "茶トラ猫" } },
  { id: "cat_ragdoll", speciesId: "cat", breedId: "cat_ragdoll", emoji: "🎀", name: { zh: "布偶猫", en: "Ragdoll", ja: "ラグドール" } },
  { id: "cat_british", speciesId: "cat", breedId: "cat_british", emoji: "🧸", name: { zh: "英短", en: "British Shorthair", ja: "ブリティッシュ" } },
  { id: "cat_kitten", speciesId: "cat", breedId: "cat_kitten", emoji: "🍼", name: { zh: "小奶猫", en: "Kitten", ja: "子猫" } },
  { id: "dog_corgi", speciesId: "wolf", breedId: "dog_corgi", dogStyle: 1, emoji: "🦊", name: { zh: "柯基 (汪汪)", en: "Corgi (Bark)", ja: "コーギー" } },
  { id: "dog_golden", speciesId: "wolf", breedId: "dog_golden", dogStyle: 1, emoji: "🦮", name: { zh: "金毛 (汪汪)", en: "Golden (Bark)", ja: "ゴールデン" } },
  { id: "dog_husky", speciesId: "wolf", breedId: "dog_husky", dogStyle: 0, emoji: "🐺", name: { zh: "二哈 (狼嚎)", en: "Husky (Howl)", ja: "ハスキー" } },
  { id: "dog_chihuahua", speciesId: "wolf", breedId: "dog_chihuahua", dogStyle: 1, emoji: "🐕", name: { zh: "吉娃娃", en: "Chihuahua", ja: "チワワ" } },
  { id: "songbird", speciesId: "songbird", emoji: "🐦", name: { zh: "鸣禽", en: "Songbird", ja: "鳴禽" } },
  { id: "frog", speciesId: "frog", emoji: "🐸", name: { zh: "牛蛙", en: "Bullfrog", ja: "ウシガエル" } },
  { id: "seal", speciesId: "seal", emoji: "🦭", name: { zh: "海豹", en: "Seal", ja: "アザラシ" } },
];

export function duetPartnerById(id: string | null | undefined): DuetPartnerOption | undefined {
  if (!id) return undefined;
  return DUET_PARTNERS.find((p) => p.id === id);
}

/** Pick the safest friendly call id if a non-cat/dog species joins dialogue mode. */
export function resolveDialogueCallId(speciesId: DuetPartnerOption["speciesId"], preferred: string): string {
  if (speciesId === "cat") {
    if (preferred === "chirp" || preferred === "meow" || preferred === "purr") return preferred;
    return "meow";
  }
  if (speciesId === "wolf") {
    if (preferred === "bark" || preferred === "howl" || preferred === "whine") return preferred;
    return "bark";
  }
  if (speciesId === "songbird") return preferred === "chirp" ? "trill" : "chirps";
  if (speciesId === "frog") return "croak";
  return "zap";
}

export const DUET_PRESETS: readonly DuetPreset[] = [
  {
    id: "newyear",
    emoji: "🎊",
    kind: "song",
    name: { zh: "新年好 · 拜年合唱", en: "Happy New Year Duet", ja: "新年おめでとう二重唱" },
    subtitle: {
      zh: "2027 元旦特别版 · 猫主唱 + 狗三拍子汪汪伴奏",
      en: "2027 New Year special · Cat lead + 3/4 waltz dog bark harmony",
      ja: "2027 新年特別版 · 猫メロディ＋犬ワルツ伴奏",
    },
    bpm: 144,
    // 24 beats (3/4 waltz, ~10 s): "新年好呀，新年好呀，祝贺大家新年好..."
    leadNotes: [
      [65, 0.5], [65, 0.5], [65, 1], [60, 1],
      [69, 0.5], [69, 0.5], [69, 1], [65, 1],
      [65, 0.5], [69, 0.5], [72, 1], [72, 1],
      [70, 0.5], [69, 0.5], [67, 2],
      [67, 0.5], [69, 0.5], [70, 1], [70, 1],
      [69, 0.5], [67, 0.5], [69, 1], [65, 1],
      [65, 0.5], [69, 0.5], [67, 1], [60, 1],
      [64, 0.5], [67, 0.5], [65, 2],
    ],
    partnerNotes: [
      [60, 1], [65, 1], [60, 1],
      [65, 1], [60, 1], [65, 1],
      [65, 1], [69, 1], [65, 1],
      [67, 1], [60, 1], [67, 1],
      [67, 1], [62, 1], [67, 1],
      [65, 1], [60, 1], [65, 1],
      [65, 1], [60, 1], [67, 1],
      [60, 1], [65, 2],
    ],
  },
  {
    id: "ode",
    emoji: "🎉",
    kind: "song",
    name: { zh: "新年欢乐颂 · 合唱", en: "Ode to Joy Duet", ja: "歓喜の歌 デュエット" },
    subtitle: {
      zh: "两副独立物理喉咙实时和声合唱",
      en: "Two independent FDTD vocal tracts in live harmony",
      ja: "2つの独立した物理声道によるリアルタイム合唱",
    },
    bpm: 126,
    leadNotes: [
      [64, 1], [64, 1], [65, 1], [67, 1],
      [67, 1], [65, 1], [64, 1], [62, 1],
      [60, 1], [60, 1], [62, 1], [64, 1],
      [64, 1.5], [62, 0.5], [62, 2],
    ],
    partnerNotes: [
      [60, 2], [62, 2],
      [64, 2], [60, 1], [59, 1],
      [55, 2], [59, 1], [60, 1],
      [60, 1.5], [59, 0.5], [59, 2],
    ],
  },
  {
    id: "chat",
    emoji: "💬",
    kind: "dialogue",
    name: { zh: "猫狗拜年对话", en: "Pet New Year Chat", ja: "ペット新年トーク" },
    subtitle: {
      zh: "打招呼 → 歪头回应 → 撒娇 → 跟着嗷呜拜年",
      en: "Greeting trill → curious whine → meow → playful New Year howl",
      ja: "挨拶トリル → 首かしげ返事 → 甘え鳴き → 新年遠吠え",
    },
    bpm: 120,
    turns: [
      {
        who: 0,
        atMs: 0,
        callId: "chirp",
        durMs: 700,
        bubble: { zh: "“新年有档期吗？”", en: '"Free for New Year’s?"', ja: "「新年あいてる？」" },
      },
      {
        who: 1,
        atMs: 900,
        callId: "whine",
        durMs: 800,
        bubble: { zh: "“嗯？啥演出？”", en: '"Wait—what gig?"', ja: "「えっ、何のライブ？」" },
      },
      {
        who: 0,
        atMs: 1950,
        callId: "meow",
        durMs: 950,
        bubble: { zh: "“咱俩组个新年合唱团！”", en: '"Let’s form a New Year duet!"', ja: "「新年デュエット組もうよ！」" },
      },
      {
        who: 1,
        atMs: 3150,
        callId: "bark",
        durMs: 750,
        bubble: { zh: "“汪！算我一个！”", en: '"Woof! Count me in!"', ja: "「ワン！乗った！」" },
      },
      {
        who: 0,
        atMs: 4150,
        callId: "chirp",
        durMs: 700,
        bubble: { zh: "“来！起调！”", en: '"Hit the note!"', ja: "「いくよ！」" },
      },
      {
        who: 1,
        atMs: 5050,
        callId: "howl",
        durMs: 2100,
        bubble: { zh: "“嗷呜～～2027 新年快乐！”", en: '"Awooo~ Happy 2027!"', ja: "「アオーン！2027 あけおめ！」" },
      },
    ],
  },
  {
    id: "jingle",
    emoji: "🔔",
    kind: "song",
    name: { zh: "铃儿响叮当 · 双声部", en: "Jingle Bells Duet", ja: "ジングルベル二重唱" },
    subtitle: {
      zh: "主唱走旋律 · 搭档双声部伴唱和声",
      en: "Lead melody + harmonic bark/voice accompaniment",
      ja: "主旋律＋ハモリ伴奏のリアルタイム二重唱",
    },
    bpm: 138,
    leadNotes: [
      [64, 1], [64, 1], [64, 2],
      [64, 1], [64, 1], [64, 2],
      [64, 1], [67, 1], [60, 1], [62, 1],
      [64, 3], [0, 1],
    ],
    partnerNotes: [
      [60, 1], [0, 1], [60, 1], [67, 1],
      [60, 1], [0, 1], [60, 1], [67, 1],
      [60, 1], [64, 1], [55, 1], [59, 1],
      [60, 1], [64, 1], [67, 1.5], [0, 0.5],
    ],
  },
];

export function duetPresetById(id: string | null | undefined): DuetPreset | undefined {
  if (!id) return undefined;
  return DUET_PRESETS.find((p) => p.id === id);
}

export function totalBeatsDurationMs(notes: readonly [number, number][], bpm: number): number {
  const beats = notes.reduce((sum, [, b]) => sum + Math.max(0, b), 0);
  return Math.round((beats * 60000) / Math.max(40, bpm)) + 450;
}

export function parseDuetDeepLink(search: string): {
  presetId: DuetModeId;
  p1: string;
  p2: string;
} | null {
  const sp = new URLSearchParams(search);
  const raw = sp.get("duet")?.toLowerCase() ?? null;
  if (!raw) return null;
  const matched = duetPresetById(raw);
  const presetId: DuetModeId = matched ? matched.id : "newyear";
  const p1 = duetPartnerById(sp.get("p1"))?.id ?? "cat_tabby";
  const p2 = duetPartnerById(sp.get("p2"))?.id ?? "dog_corgi";
  return { presetId, p1, p2 };
}

export function buildDuetShareUrl(baseHref: string, presetId: DuetModeId, p1: string, p2: string, lang: UiLang): string {
  const url = new URL(baseHref);
  url.search = "";
  url.searchParams.set("mode", "bestiary");
  url.searchParams.set("duet", presetId);
  url.searchParams.set("p1", p1);
  url.searchParams.set("p2", p2);
  url.searchParams.set("lang", lang);
  return url.toString();
}
