import anatomy from "./anatomy.json";

export const CARD_BYTES = 11072;
export const C1_CARD_BYTES = 6976;
export const cardShape = { profile_u: [78], speaker: [128], tokens: [16, 320], f0_stats: [2] };

const PRESET_LABELS: Record<string, string> = {
  en_01: "Maya",
  en_02: "Arthur",
  en_03: "Clara",
  en_04: "Owen",
  en_05: "Iris",
  en_06: "Leo",
  en_07: "Elena",
  en_08: "Reid",
};

export type CardEntry = {
  card_id: string;
  label: string;
  is_female: boolean;
  f0_med_hz: number;
  bin_url: string;
  shape: typeof cardShape;
  synthetic?: boolean;
  cloned?: boolean;
  // Optional conditioning for models trained with a distinct C1 mel pool or reference habits.
  c1_bin_url?: string;
  c1_tokens_url?: string;
  habits?: number[];
};
export interface VoiceAssetCard extends CardEntry {
  profile_u: Float32Array;
  speaker: Float32Array;
  tokens: Float32Array;
  f0_stats: Float32Array;
  c1_speaker?: Float32Array;
  c1_tokens?: Float32Array;
}

function half(bits: number) {
  const sign = bits & 0x8000 ? -1 : 1;
  const e = (bits >> 10) & 31, f = bits & 1023;
  if (e === 31) throw Error("Non-finite voice token");
  return sign * (e ? (1024 + f) * 2 ** (e - 25) : f * 2 ** -24);
}

export function decodeTokens(bytes: ArrayBuffer, offset = 0, count = 16 * 320) {
  const view = new DataView(bytes, offset, count * 2);
  return Float32Array.from({ length: count }, (_, i) => half(view.getUint16(i * 2, true)));
}

export function decodeC1Card(bytes: ArrayBuffer, tokenCount = 16 * 192): {
  c1_speaker?: Float32Array;
  c1_tokens: Float32Array;
} {
  const packedBytes = 312 + 512 + tokenCount * 2 + 8;
  if (bytes.byteLength === packedBytes) {
    const view = new DataView(bytes);
    const c1_speaker = Float32Array.from({ length: 128 }, (_, i) => view.getFloat32(312 + i * 4, true));
    const c1_tokens = decodeTokens(bytes, 824, tokenCount);
    if (!c1_speaker.every(Number.isFinite)) throw Error("Non-finite C1 speaker vector");
    return { c1_speaker, c1_tokens };
  }
  if (bytes.byteLength === tokenCount * 2) {
    return { c1_tokens: decodeTokens(bytes, 0, tokenCount) };
  }
  throw Error(`C1 voice card byte size mismatch (${bytes.byteLength} B)`);
}

export function decodeVoiceCard(entry: CardEntry, bytes: ArrayBuffer): VoiceAssetCard {
  if (bytes.byteLength !== CARD_BYTES) throw Error(`Expected ${CARD_BYTES} bytes for ${entry.card_id}`);
  for (const key of Object.keys(cardShape) as (keyof typeof cardShape)[]) {
    if (entry.shape?.[key]?.join() !== cardShape[key].join()) throw Error(`Invalid ${key} shape`);
  }
  const view = new DataView(bytes);
  const f32 = (offset: number, length: number) =>
    Float32Array.from({ length }, (_, i) => view.getFloat32(offset + i * 4, true));
  const profile_u = f32(0, 78), speaker = f32(312, 128);
  const tokens = decodeTokens(bytes, 824), f0_stats = f32(11064, 2);
  if (!profile_u.every(x => x >= 0 && x <= 1) || !speaker.every(Number.isFinite)
      || !f0_stats.every(Number.isFinite) || f0_stats[1] < 0)
    throw Error(`Invalid conditioning in ${entry.card_id}`);
  return { ...entry, profile_u, speaker, tokens, f0_stats };
}

export function syntheticCard(): VoiceAssetCard {
  return {
    card_id: "neutral", label: "Neutral", synthetic: true, bin_url: "", shape: cardShape,
    is_female: false, f0_med_hz: 150, profile_u: new Float32Array(anatomy.neutral),
    speaker: new Float32Array(128), tokens: new Float32Array(16 * 320),
    f0_stats: new Float32Array([Math.log(150), 0.23]),
  };
}

export function assetUrl(path: string) {
  return new URL(path, new URL(import.meta.env.BASE_URL + "ut-clean/", document.baseURI)).href;
}

type RawCard = Partial<CardEntry> & {
  card_id: string;
  file?: string;
  c1_file?: string;
  ref_habits?: number[];
  shapes?: typeof cardShape;
};

function normalizeEntry(raw: RawCard): CardEntry {
  const binUrl = raw.bin_url ?? raw.file ?? "";
  const c1BinUrl = raw.c1_bin_url ?? raw.c1_file;
  const habits = raw.habits ?? raw.ref_habits;
  const shape = raw.shape ?? raw.shapes ?? cardShape;
  return {
    card_id: raw.card_id,
    label: raw.label ?? PRESET_LABELS[raw.card_id] ?? raw.card_id,
    is_female: Boolean(raw.is_female),
    f0_med_hz: Number(raw.f0_med_hz) || 150,
    bin_url: binUrl,
    shape,
    ...(raw.synthetic !== undefined ? { synthetic: raw.synthetic } : {}),
    ...(c1BinUrl ? { c1_bin_url: c1BinUrl } : {}),
    ...(raw.c1_tokens_url ? { c1_tokens_url: raw.c1_tokens_url } : {}),
    ...(habits ? { habits } : {}),
  };
}

export async function voiceManifest(): Promise<CardEntry[]> {
  const res = await fetch(assetUrl("manifest.json"), { cache: "no-cache" });
  if (!res.ok) throw Error("Voice manifest unavailable");
  const data = await res.json();
  const rawList: RawCard[] = Array.isArray(data) ? data : (Array.isArray(data?.cards) ? data.cards : []);
  if (!rawList.length) throw Error("Empty voice manifest");
  return rawList.map(normalizeEntry);
}

export async function loadVoiceCard(entry: CardEntry): Promise<VoiceAssetCard> {
  const mainReq = fetch(assetUrl(entry.bin_url));
  const c1Req = entry.c1_bin_url ? fetch(assetUrl(entry.c1_bin_url)).catch(() => null) : Promise.resolve(null);
  const [res, c1Res] = await Promise.all([mainReq, c1Req]);
  if (!res.ok) throw Error(`Cannot load ${entry.label}`);
  const card = decodeVoiceCard(entry, await res.arrayBuffer());
  if (c1Res && c1Res.ok) {
    const { c1_speaker, c1_tokens } = decodeC1Card(await c1Res.arrayBuffer());
    if (c1_speaker) card.c1_speaker = c1_speaker;
    card.c1_tokens = c1_tokens;
  }
  return card;
}
