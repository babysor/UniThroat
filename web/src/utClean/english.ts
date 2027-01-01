import { defaultPlan, type WordMeta } from "./plan.ts";
import { CDN_BASE, fetchWithCdnFallback } from "../cdn.ts";

// CMUdict uses ARPAbet with stress on the vowels. Keep word and stress markers for C1.
const ipa: Record<string, string> = {
  AA: "ɑ", AE: "æ", AH: "ʌ", AO: "ɔ", AW: "aʊ", AY: "aɪ", CH: "tʃ", DH: "ð",
  EH: "ɛ", ER: "ɝ", EY: "eɪ", HH: "h", IH: "ɪ", IY: "i", JH: "dʒ", NG: "ŋ",
  OW: "oʊ", OY: "ɔɪ", R: "ɹ", SH: "ʃ", TH: "θ", UH: "ʊ", UW: "u", Y: "j", ZH: "ʒ",
};
// Matches brain/universal_throat/text_frontend.py PUNCT (1-indexed: ,=1 ;=2 :=3 .=4 ?=5 !=6 —=7 …=8).
const PUNCT = ",;:.?!—…";
const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const NUM_WORDS = new Set([...ONES, ...TENS.slice(2), "hundred", "thousand", "million"]);
const DET_WORDS = new Set(["the", "a", "an", "this", "that", "these", "those", "every", "each", "some", "any"]);
const ADP_WORDS = new Set(["in", "on", "at", "to", "for", "of", "with", "over", "under", "from", "by", "about", "into", "through"]);
const PRON_WORDS = new Set(["i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them", "my", "your", "our", "their"]);
const CONJ_WORDS = new Set(["and", "or", "but", "nor", "so", "yet", "if", "while", "because", "although"]);

function under1000(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + under1000(n % 100) : "");
}

function intToWords(raw: string, allowYear = true): string {
  const clean = raw.replaceAll(",", "");
  if (clean.length > 1 && clean.startsWith("0")) {
    return [...clean].map(d => ONES[Number(d)]).join(" ");
  }
  const n = Number(clean);
  if (!Number.isSafeInteger(n) || n >= 1_000_000_000) {
    return [...clean].map(d => ONES[Number(d)]).join(" ");
  }
  if (allowYear && raw.length === 4 && !raw.includes(",") && n >= 1900 && n <= 2099) {
    if (n === 1900) return "nineteen hundred";
    if (n < 1910) return `nineteen oh ${ONES[n % 100]}`;
    if (n < 2000 || n >= 2010) return `${under1000(Math.floor(n / 100))} ${under1000(n % 100)}`;
  }
  if (n === 0) return "zero";
  const parts: string[] = [];
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rem = n % 1000;
  if (millions) parts.push(`${under1000(millions)} million`);
  if (thousands) parts.push(`${under1000(thousands)} thousand`);
  if (rem) parts.push(under1000(rem));
  return parts.join(" ");
}

function decimalToWords(whole: string, frac?: string, allowYear = false): string {
  const w = intToWords(whole, allowYear && !frac);
  if (!frac) return w;
  return `${w} point ${[...frac].map(d => ONES[Number(d)]).join(" ")}`;
}

function normalizeEnglish(text: string): string {
  return text
    .replaceAll("’", "'")
    .replace(/[“”]/g, "\"")
    .replace(/\.{3,}/g, "…")
    .replace(/(^|[\s([{"'])(-?)\$(\d[\d,]*)(?:\.(\d+))?/g, (_, pre: string, sign: string, whole: string, frac?: string) => {
      const prefix = sign ? "minus " : "";
      const dollars = Number(whole.replaceAll(",", ""));
      if (frac && frac.length <= 2) {
        const cents = Number(frac.padEnd(2, "0"));
        const dPart = dollars ? `${intToWords(whole, false)} ${dollars === 1 ? "dollar" : "dollars"}` : "";
        const cPart = cents ? `${intToWords(String(cents), false)} ${cents === 1 ? "cent" : "cents"}` : "";
        return `${pre}${prefix}${[dPart, cPart].filter(Boolean).join(" and ") || "zero dollars"}`;
      }
      return `${pre}${prefix}${decimalToWords(whole, frac)} ${!frac && dollars === 1 ? "dollar" : "dollars"}`;
    })
    .replace(/(^|[\s([{"'])(-?)(\d[\d,]*)(?:\.(\d+))?%/g, (_, pre: string, sign: string, whole: string, frac?: string) => `${pre}${sign ? "minus " : ""}${decimalToWords(whole, frac)} percent`)
    .replace(/(^|[\s([{"'])(-?)(\d[\d,]*)\.(\d+)/g, (_, pre: string, sign: string, whole: string, frac: string) => `${pre}${sign ? "minus " : ""}${decimalToWords(whole, frac)}`)
    .replace(/(^|[\s([{"'])-(\d[\d,]*)/g, (_, pre: string, digits: string) => `${pre}minus ${intToWords(digits, false)}`)
    .replace(/\d[\d,]*/g, digits => intToWords(digits, true))
    .replace(/&/g, " and ")
    .replace(/[-–/]+/g, " ");
}

function punctCode(raw: string): number {
  const clean = raw.replace(/["'”’)\]]+/g, "");
  if (!clean) return 0;
  if (clean.includes("?")) return PUNCT.indexOf("?") + 1;
  if (clean.includes("!")) return PUNCT.indexOf("!") + 1;
  for (const ch of clean) {
    const idx = PUNCT.indexOf(ch);
    if (idx >= 0) return idx + 1;
  }
  return 0;
}

function posId(word: string): number {
  if (NUM_WORDS.has(word)) return 14;
  if (DET_WORDS.has(word)) return 9;
  if (ADP_WORDS.has(word)) return 10;
  if (PRON_WORDS.has(word)) return 12;
  if (CONJ_WORDS.has(word)) return 13;
  return 1; // Pos::Noun + 1 (valid in-vocab content default)
}

function phone(token: string) {
  if (token === "AH0") return "ə";
  if (token === "ER0") return "ɚ";
  const base = token.replace(/\d$/, "");
  const stress = token.endsWith("1") ? "ˈ" : token.endsWith("2") ? "ˌ" : "";
  return stress + (ipa[base] ?? base.toLowerCase());
}

let dictionary: Promise<Map<string, string>> | undefined;
async function loadDictionary() {
  const localUrl = import.meta.env.BASE_URL + "data/cmudict.txt.gz";
  const envData = ((import.meta as { env?: { VITE_DATA_BASE?: string } }).env?.VITE_DATA_BASE ?? "").trim();
  const dataBase = envData
    ? envData.endsWith("/")
      ? envData
      : `${envData}/`
    : CDN_BASE
      ? `${CDN_BASE}data/`
      : "";
  const ver = typeof __UT_DATA_VERSIONS__ !== "undefined" ? __UT_DATA_VERSIONS__?.["cmudict.txt.gz"] : undefined;
  const cdnUrl = dataBase ? `${dataBase}cmudict.txt.gz${ver ? `?v=${ver}` : ""}` : null;
  const bytes = await fetchWithCdnFallback(cdnUrl, localUrl, {
    cacheName: "ut-data-v1",
    cacheStem: "cmudict.txt.gz",
  });
  const text = bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
    ? await new Response(new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
    : new TextDecoder().decode(bytes);
  const words = new Map<string, string>();
  for (const line of text.split("\n")) {
    const [word, phones] = line.split("\t");
    if (phones) words.set(word, phones);
  }
  return words;
}

export async function textPlan(text: string) {
  if (/^ipa:|[|ˈˌ]/i.test(text)) return defaultPlan(text.replace(/^ipa:/i, ""));
  const normalized = normalizeEnglish(text).toLowerCase();
  const matches = [...normalized.matchAll(/([\p{L}]+(?:'[\p{L}]+)*)([^\p{L}\s]*)/gu)];
  if (!matches.length) throw Error("Enter English text or space-separated IPA phones.");
  const lexicon = await (dictionary ??= loadDictionary().catch(err => {
    dictionary = undefined;
    throw err;
  }));

  const words = matches.map(m => ({ word: m[1], punct: punctCode(m[2]) }));
  const meta: WordMeta[] = words.map(w => ({ intonation: 1, punct: w.punct, pos: posId(w.word) }));
  let clauseStart = 0;
  for (let i = 0; i < words.length; i++) {
    const p = words[i].punct;
    if (p > 0 || i === words.length - 1) {
      // 1=statement (.), 2=rising/continuation (? , ; : — …), 3=exclamation (!)
      const tone = p === 6 ? 3 : (p === 5 || p === 1 || p === 2 || p === 3 || p === 7 || p === 8) ? 2 : 1;
      for (let j = clauseStart; j <= i; j++) meta[j].intonation = tone;
      clauseStart = i + 1;
    }
  }

  return defaultPlan(words.map(({ word }) => {
    const pronunciation = lexicon.get(word);
    if (!pronunciation) throw Error("No pronunciation for “" + word + "”. Try spelling it out or use IPA: h ə l ˈoʊ");
    return pronunciation.split(" ").map(phone).join(" ");
  }).join(" | "), meta);
}
