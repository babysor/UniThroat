"""Lightweight English text & IPA frontend for C1 prosody and C2 motor control.

Uses the bundled CMU Pronouncing Dictionary (`cmudict.txt.gz`) with English
number/currency normalization, punctuation-driven clause intonation, a clean
rule-based fallback for out-of-vocabulary words, and direct `ipa:` input.
"""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import gzip
from pathlib import Path
import re
from typing import Dict, List, Optional, Sequence
import unicodedata

import numpy as np

ARPABET_TO_IPA: Dict[str, str] = {
    "AA": "ɑ",
    "AE": "æ",
    "AH": "ʌ",
    "AO": "ɔ",
    "AW": "aʊ",
    "AY": "aɪ",
    "CH": "tʃ",
    "DH": "ð",
    "EH": "ɛ",
    "ER": "ɝ",
    "EY": "eɪ",
    "HH": "h",
    "IH": "ɪ",
    "IY": "i",
    "JH": "dʒ",
    "NG": "ŋ",
    "OW": "oʊ",
    "OY": "ɔɪ",
    "R": "ɹ",
    "SH": "ʃ",
    "TH": "θ",
    "UH": "ʊ",
    "UW": "u",
    "Y": "j",
    "ZH": "ʒ",
}

PUNCT = ",;:.?!—…"
BASES = (
    "<unk> i ɪ eɪ ɛ æ ɑ ɔ oʊ ʊ u ʌ ə ɚ ɝ aɪ aʊ ɔɪ ɐ "
    "p b t d k g ɡ tʃ dʒ f v θ ð s z ʃ ʒ h m n ŋ l ɫ ɹ w j ɾ ʔ _"
).split()
MANNERS = [
    "",
    " ".join(BASES[1:19]),
    "p b t d k g ɡ",
    "m n ŋ",
    "f v θ ð s z ʃ ʒ h",
    "tʃ dʒ",
    "ɹ w j",
    "l ɫ",
    "ɾ",
    "",
    "ʔ",
]
VOWEL_SET = set(MANNERS[1].split())
DIPHTHONGS = {"eɪ", "oʊ", "aɪ", "aʊ", "ɔɪ"}
DIACRITICS_RE = re.compile(r"[\u0318\u0319\u031d\u031e\u031f\u0320]")

_ONES = [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
    "seventeen", "eighteen", "nineteen",
]
_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
_NUM_WORDS = set(_ONES + _TENS[2:] + ["hundred", "thousand", "million"])
_DET_WORDS = {"the", "a", "an", "this", "that", "these", "those", "every", "each", "some", "any"}
_ADP_WORDS = {
    "in", "on", "at", "to", "for", "of", "with", "over", "under",
    "from", "by", "about", "into", "through",
}
_PRON_WORDS = {
    "i", "you", "he", "she", "it", "we", "they", "me", "him", "her",
    "us", "them", "my", "your", "our", "their",
}
_CONJ_WORDS = {"and", "or", "but", "nor", "so", "yet", "if", "while", "because", "although"}


@dataclass
class PhoneToken:
    """Single expanded IPA segment with lexical, stress, and clause metadata."""

    ipa: str
    base: str
    stress: int
    word: int
    word_end: bool
    intonation: int = 1
    punct: int = 0
    pos: int = 1


def _under_1000(n: int) -> str:
    if n < 20:
        return _ONES[n]
    if n < 100:
        return _TENS[n // 10] + (f" {_ONES[n % 10]}" if n % 10 else "")
    rem = f" {_under_1000(n % 100)}" if n % 100 else ""
    return f"{_ONES[n // 100]} hundred{rem}"


def _int_to_words(raw: str, allow_year: bool = True) -> str:
    clean = raw.replace(",", "")
    if len(clean) > 1 and clean.startswith("0"):
        return " ".join(_ONES[int(d)] for d in clean)
    n = int(clean)
    if n >= 1_000_000_000:
        return " ".join(_ONES[int(d)] for d in clean)
    if allow_year and len(raw) == 4 and "," not in raw and 1900 <= n <= 2099:
        if n == 1900:
            return "nineteen hundred"
        if n < 1910:
            return f"nineteen oh {_ONES[n % 100]}"
        if n < 2000 or n >= 2010:
            return f"{_under_1000(n // 100)} {_under_1000(n % 100)}"
    if n == 0:
        return "zero"
    parts: List[str] = []
    if n // 1_000_000:
        parts.append(f"{_under_1000(n // 1_000_000)} million")
    if (n % 1_000_000) // 1000:
        parts.append(f"{_under_1000((n % 1_000_000) // 1000)} thousand")
    if n % 1000:
        parts.append(_under_1000(n % 1000))
    return " ".join(parts)


def _decimal_to_words(whole: str, frac: Optional[str], allow_year: bool = False) -> str:
    w = _int_to_words(whole, allow_year=allow_year and not frac)
    if not frac:
        return w
    return f"{w} point {' '.join(_ONES[int(d)] for d in frac)}"


def normalize_english(text: str) -> str:
    """Expand digits, currency, percentages, and punctuation into speakable English."""
    s = text.replace("’", "'").replace("“", '"').replace("”", '"')
    s = re.sub(r"\.{3,}", "…", s)

    def _money(m: re.Match[str]) -> str:
        whole, frac = m.group(1), m.group(2)
        dollars = int(whole.replace(",", ""))
        if frac and len(frac) <= 2:
            cents = int(frac.ljust(2, "0"))
            d_part = f"{_int_to_words(whole, False)} {'dollar' if dollars == 1 else 'dollars'}" if dollars else ""
            c_part = f"{_int_to_words(str(cents), False)} {'cent' if cents == 1 else 'cents'}" if cents else ""
            return " and ".join(p for p in (d_part, c_part) if p) or "zero dollars"
        unit = "dollar" if (not frac and dollars == 1) else "dollars"
        return f"{_decimal_to_words(whole, frac)} {unit}"

    s = re.sub(r"\$(\d[\d,]*)(?:\.(\d+))?", _money, s)
    s = re.sub(
        r"(\d[\d,]*)(?:\.(\d+))?%",
        lambda m: f"{_decimal_to_words(m.group(1), m.group(2))} percent",
        s,
    )
    s = re.sub(
        r"(\d[\d,]*)\.(\d+)",
        lambda m: _decimal_to_words(m.group(1), m.group(2)),
        s,
    )
    s = re.sub(
        r"(^|[\s(\[{\"'])-(\d[\d,]*)",
        lambda m: f"{m.group(1)}minus {_int_to_words(m.group(2), False)}",
        s,
    )
    s = re.sub(r"\d[\d,]*", lambda m: _int_to_words(m.group(0), True), s)
    s = s.replace("&", " and ")
    s = re.sub(r"[-–/]+", " ", s)
    return s


def _punct_code(raw: str) -> int:
    clean = re.sub(r"[\"'”’)\]]+", "", raw)
    if not clean:
        return 0
    if "?" in clean:
        return PUNCT.index("?") + 1
    if "!" in clean:
        return PUNCT.index("!") + 1
    for ch in clean:
        idx = PUNCT.find(ch)
        if idx >= 0:
            return idx + 1
    return 0


def _pos_id(word: str) -> int:
    if word in _NUM_WORDS:
        return 14
    if word in _DET_WORDS:
        return 9
    if word in _ADP_WORDS:
        return 10
    if word in _PRON_WORDS:
        return 12
    if word in _CONJ_WORDS:
        return 13
    return 1


def _arpabet_to_ipa_token(token: str) -> str:
    if token == "AH0":
        return "ə"
    if token == "ER0":
        return "ɚ"
    stress = "ˈ" if token.endswith("1") else ("ˌ" if token.endswith("2") else "")
    base = re.sub(r"\d$", "", token)
    return stress + ARPABET_TO_IPA.get(base, base.lower())


@lru_cache(maxsize=1)
def load_cmudict() -> Dict[str, str]:
    """Load the bundled `cmudict.txt.gz` English pronunciation dictionary."""
    path = Path(__file__).parent / "data" / "cmudict.txt.gz"
    if not path.is_file():
        raise FileNotFoundError(f"Bundled CMUdict missing at {path}")
    lexicon: Dict[str, str] = {}
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            parts = line.rstrip("\n").split("\t")
            if len(parts) == 2 and parts[1]:
                lexicon[parts[0]] = parts[1]
    return lexicon


def _fallback_oov_ipa(word: str) -> List[str]:
    """Simple deterministic grapheme-to-IPA fallback for words absent from CMUdict."""
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return ["ə"]
    digraphs = {
        "ch": "tʃ", "sh": "ʃ", "th": "θ", "ng": "ŋ", "ph": "f", "qu": "k w",
        "ee": "i", "oo": "u", "ai": "eɪ", "ay": "eɪ", "ea": "i", "oa": "oʊ",
        "ou": "aʊ", "ow": "oʊ", "oy": "ɔɪ", "oi": "ɔɪ", "ar": "ɑ ɹ", "er": "ɝ",
        "ir": "ɝ", "ur": "ɝ", "or": "ɔ ɹ", "ck": "k",
    }
    singles = {
        "a": "æ", "b": "b", "c": "k", "d": "d", "e": "ɛ", "f": "f", "g": "g",
        "h": "h", "i": "ɪ", "j": "dʒ", "k": "k", "l": "l", "m": "m", "n": "n",
        "o": "ɑ", "p": "p", "q": "k", "r": "ɹ", "s": "s", "t": "t", "u": "ʌ",
        "v": "v", "w": "w", "x": "k s", "y": "j", "z": "z",
    }
    out: List[str] = []
    i = 0
    while i < len(w):
        if i + 2 <= len(w) and w[i : i + 2] in digraphs:
            out.extend(digraphs[w[i : i + 2]].split())
            i += 2
        else:
            out.extend(singles.get(w[i], "ə").split())
            i += 1
    # Mark first vowel with primary stress.
    for idx, ph in enumerate(out):
        if ph in VOWEL_SET:
            out[idx] = "ˈ" + ph
            break
    return out


def _expand_ipa_words(ipa_words: Sequence[str], word_meta: Optional[Sequence[dict]] = None) -> List[PhoneToken]:
    phones: List[PhoneToken] = []
    for word_idx, line in enumerate(ipa_words):
        symbols = [s for s in line.strip().split() if s]
        info = word_meta[word_idx] if word_meta and word_idx < len(word_meta) else {}
        for sym_idx, token in enumerate(symbols):
            stress = 1 if token.startswith("ˈ") else (2 if token.startswith("ˌ") else 0)
            base = token.lstrip("ˈˌ")
            parts = list(base) if base in DIPHTHONGS else [base]
            for part_idx, sym in enumerate(parts):
                phones.append(
                    PhoneToken(
                        ipa=sym,
                        base=base,
                        stress=stress,
                        word=word_idx,
                        word_end=(sym_idx == len(symbols) - 1 and part_idx == len(parts) - 1),
                        intonation=int(info.get("intonation", 1)),
                        punct=int(info.get("punct", 0)),
                        pos=int(info.get("pos", 1)),
                    )
                )
    if not phones:
        raise ValueError("Input text produced zero phonetic tokens")
    return phones


def text_to_phones(text: str) -> List[PhoneToken]:
    """Convert English text (or `ipa:`-prefixed IPA phones) into `PhoneToken` list."""
    stripped = text.strip()
    if not stripped:
        raise ValueError("Input text is empty")
    if re.match(r"^ipa:", stripped, re.I) or any(ch in stripped for ch in ("|", "ˈ", "ˌ")):
        body = re.sub(r"^ipa:", "", stripped, flags=re.I)
        return _expand_ipa_words(body.split("|"))

    normalized = normalize_english(stripped).lower()
    matches = list(re.finditer(r"([a-z]+(?:'[a-z]+)*)([^a-z\s]*)", normalized))
    if not matches:
        raise ValueError("Enter English text or space-separated IPA phones (prefix with 'ipa:')")

    lexicon = load_cmudict()
    words = [(m.group(1), _punct_code(m.group(2))) for m in matches]
    meta = [dict(intonation=1, punct=p, pos=_pos_id(w)) for w, p in words]

    clause_start = 0
    for i, (_, p) in enumerate(words):
        if p > 0 or i == len(words) - 1:
            tone = 3 if p == 6 else (2 if p in (1, 2, 3, 5, 7, 8) else 1)
            for j in range(clause_start, i + 1):
                meta[j]["intonation"] = tone
            clause_start = i + 1

    ipa_words: List[str] = []
    for word, _ in words:
        pron = lexicon.get(word)
        if pron is None and "'" in word:
            pron = lexicon.get(word.replace("'", ""))
        if pron is not None:
            ipa_words.append(" ".join(_arpabet_to_ipa_token(tok) for tok in pron.split()))
        else:
            ipa_words.append(" ".join(_fallback_oov_ipa(word)))
    return _expand_ipa_words(ipa_words, meta)


def _normalize_vocab(vocab: Dict[str, int]) -> Dict[str, int]:
    index: Dict[str, int] = {}
    for k, vid in vocab.items():
        norm = DIACRITICS_RE.sub("", unicodedata.normalize("NFD", k))
        norm = unicodedata.normalize("NFC", norm)
        index.setdefault(norm, vid)
    return index


def _vocab_id(vocab: Dict[str, int], norm_vocab: Dict[str, int], key: str, prefix: str = "") -> int:
    full = prefix + key
    if full in vocab:
        return int(vocab[full])
    clean = unicodedata.normalize("NFC", DIACRITICS_RE.sub("", unicodedata.normalize("NFD", key)))
    alt = "g" if clean == "ɡ" else ("ɝ" if clean == "ɚ" else clean)
    for cand in (prefix + clean, prefix + alt):
        if cand in norm_vocab:
            return int(norm_vocab[cand])
    return 2  # <unk>


def _categories(p: PhoneToken) -> List[int]:
    base_key = "g" if p.base == "ɡ" else p.base
    base_id = BASES.index(base_key) if base_key in BASES else 0
    manner = 0
    for idx, group in enumerate(MANNERS):
        if p.base in group.split():
            manner = idx
            break
    return [base_id, manner, p.intonation, p.stress, 0, p.pos]


def insert_boundary_pauses(phones: Sequence[PhoneToken]) -> List[PhoneToken]:
    """Insert `<sil>` pause slots before, between, and after words (matching C1)."""
    pause = PhoneToken(ipa="_", base="_", stress=0, word=0, word_end=False)
    out = [pause]
    for p in phones:
        out.append(p)
        if p.word_end:
            out.append(pause)
    return out


def encode_c1_tokens(
    phones_with_pauses: Sequence[PhoneToken],
    c1_vocab: Dict[str, int],
) -> np.ndarray:
    """Encode pause-interleaved phones into `int64[1, P, 14]` for `c1_prosody.onnx`."""
    norm_vocab = _normalize_vocab(c1_vocab)
    has_explicit_punct = any(p.punct != 0 for p in phones_with_pauses)
    rows = []
    n_tok = len(phones_with_pauses)
    for i, p in enumerate(phones_with_pauses):
        if p.ipa == "_":
            rows.append([1] + [0] * 13)
        else:
            punct = (p.punct if has_explicit_punct else (4 if i == n_tok - 2 else 0)) if p.word_end else 0
            rows.append(
                [
                    _vocab_id(c1_vocab, norm_vocab, p.ipa),
                    p.stress,
                    p.intonation,
                    punct,
                    int(p.word_end),
                    int(p.base in VOWEL_SET),
                    int(p.base in DIPHTHONGS),
                    *_categories(p),
                    p.word,
                ]
            )
    return np.asarray(rows, dtype=np.int64)[None, :, :]


def encode_c2_frames(
    phones_with_pauses: Sequence[PhoneToken],
    phone_durs: Sequence[int],
    c2_vocab: Dict[str, int],
) -> np.ndarray:
    """Expand phone tokens by C1 durations into `int64[1, T, 11]` for `c2_renderer.onnx`."""
    norm_vocab = _normalize_vocab(c2_vocab)
    rows = []
    for p, dur in zip(phones_with_pauses, phone_durs):
        d = int(dur)
        if d <= 0:
            continue
        if p.ipa == "_":
            row = [1] + [0] * 10
        else:
            cats = _categories(p)
            row = [
                _vocab_id(c2_vocab, norm_vocab, p.ipa, prefix="ipa="),
                int(c2_vocab.get(f"stress={p.stress}", 2)),
                int(c2_vocab.get(f"intonation={p.intonation}", c2_vocab.get("intonation=1", 2))),
                int(c2_vocab.get("punct=", 2)),
                int(c2_vocab.get(f"wordEnd={int(p.word_end)}", 2)),
                *[int(c2_vocab.get(f"cat.{k}={v}", 2)) for k, v in enumerate(cats)],
            ]
        rows.extend([row] * d)
    if not rows:
        raise ValueError("Total predicted duration is zero frames")
    return np.asarray(rows, dtype=np.int64)[None, :, :]
