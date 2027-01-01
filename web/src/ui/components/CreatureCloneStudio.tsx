/**
 * Animal Voice & Call Clone Studio (Dog/`wolf`, Cat/`cat`, Songbird/`songbird`) with an
 * interactive SVG visual timeline curve editor (Pitch / Gate / Articulation) and live physical
 * body/timbre sculpting.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { engine } from "../../audio/AudioEngine.ts";
import { creatureById } from "../../wasm/engine.ts";
import type { CallKey, CreatureBodyProfile } from "../../wasm/types.ts";
import { useLiveCreature } from "../creatureLive.ts";
import { useUiLang, type UiLang } from "../i18n.ts";
import { useStore } from "../store.ts";
import { trackEvent } from "../analytics.ts";
import {
  CLONE_SPECIES_IDS,
  CREATURE_EQ_BANDS_HZ,
  defaultCreatureBody,
  extractAnimalClone,
  isCloneSpecies,
  refineBodyFineEq,
  speciesTimelineMeta,
  type CloneSpeciesId,
} from "../creatureCloneDsp.ts";
import { breedById, type BreedPreset } from "../creatureBreeds.ts";
import {
  deleteCreatureClone,
  listCreatureClones,
  saveCreatureClone,
  type CreatureClonePack,
} from "../creatureCloneStore.ts";
import {
  blendPetBodyProfiles,
  decodeAnimalVocalization,
  ethogramById,
  modulateEthogramKeys,
  type AcousticDecodeReport,
} from "../creatureEthogram.ts";
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_VIDEO_SEC,
  clampTrimBounds,
  computeWaveformPeaks,
  isVideoFile,
  slicePcmRange,
  suggestTrimWindow,
} from "../mediaClipTrim.ts";

type TrackKey = "pitch" | "gate" | "primary" | "secondary";

interface CloneUiCopy {
  title: string;
  subtitle: string;
  species: Record<CloneSpeciesId, { label: string; emoji: string }>;
  uploadBtn: string;
  recordBtn: string;
  stopRecBtn: string;
  templateBtn: string;
  namePlaceholder: string;
  analyzing: string;
  defaultBody: string;
  activeBodyBadge: string;
  playClone: string;
  stop: string;
  transposeLabel: string;
  timelineTitle: string;
  timelineHint: string;
  addHint: string;
  deletePoint: string;
  curveLabel: string;
  tracks: { pitch: string; gate: string; mouth: string; gape: string; rough: string; vowel: string; drive: string };
  bodyTitle: string;
  breedsTitle: string;
  matchedBreedPrefix: string;
  tractScale: string;
  muzzleRatio: string;
  pitchScale: string;
  brightness: string;
  roughness: string;
  nasalBias: string;
  softness: string;
  eqLabel: string;
  resetBody: string;
  deleteClone: string;
  exportJson: string;
  starBtn: string;
  showcaseBtn: string;
  emptyHint: string;
  errDecode: string;
  errVideoTooLong: string;
  errFileTooLarge: string;
  errMic: string;
  trimTitle: string;
  trimVideoTag: string;
  trimAudioTag: string;
  trimHint: string;
  trimPlay: string;
  trimStop: string;
  trimClone: string;
  trimAuto: string;
  trimReopen: string;
  trimClose: string;
  trimSelectedFmt: (s: number, e: number, dur: number) => string;
  decodeTitle: string;
  decodeScienceMode: string;
  decodeFunMode: string;
  decodeWelfareAlert: string;
  decodeReplyTitle: string;
  fuseSampleBtn: string;
  fuseSuccess: (count: number) => string;
}

const COPY: Record<UiLang, CloneUiCopy> = {
  zh: {
    title: "动物声音克隆（狗 · 猫 · 鸟）",
    subtitle: "上传 15 秒内视频或音频并裁剪出清晰叫声，提取个体声道（可弹键盘/唱歌）与可编辑叫声曲线",
    species: {
      wolf: { label: "狗 / 犬科", emoji: "🐶" },
      cat: { label: "猫", emoji: "🐱" },
      songbird: { label: "鸣禽 / 鸟", emoji: "🐦" },
    },
    uploadBtn: "上传音频 / 视频 (≤15s)",
    recordBtn: "麦克风录制",
    stopRecBtn: "停止录制",
    templateBtn: "从内置叫声新建",
    namePlaceholder: "克隆名称（可选）",
    analyzing: "正在分析音色与曲线…",
    defaultBody: "默认声道",
    activeBodyBadge: "个体音色已生效（键盘/内置叫声同步）",
    playClone: "播放克隆叫声",
    stop: "停止",
    transposeLabel: "移调试听",
    timelineTitle: "可视化叫声曲线编辑器",
    timelineHint: "拖动控制点改时间与数值 · 双击空白处加点 · 选中点可切换曲线或删除",
    addHint: "双击空白加点",
    deletePoint: "删点",
    curveLabel: "曲线",
    tracks: {
      pitch: "音高 Pitch",
      gate: "气息 Gate",
      mouth: "张嘴 Mouth",
      gape: "喙开度 Gape",
      rough: "粗糙 Rough",
      vowel: "元音 Vowel",
      drive: "张力 Drive",
    },
    bodyTitle: "个体物理声道微调（实时生效）",
    breedsTitle: "主流品种预设（点击即试听 · 键盘同步）",
    matchedBreedPrefix: "最接近品种",
    tractScale: "体型 / 声道长度",
    muzzleRatio: "吻部比例（扁脸↔长吻）",
    pitchScale: "音域中心",
    brightness: "明亮度",
    roughness: "沙哑 / 粗糙度",
    nasalBias: "鼻音共鸣",
    softness: "声带柔度（锐利↔软糯）",
    eqLabel: "6 段个体共鸣残差 (±5 dB)",
    resetBody: "重置音色",
    deleteClone: "删除克隆",
    exportJson: "导出 JSON",
    starBtn: "★ 点 Star",
    showcaseBtn: "晒主子 ↗",
    emptyHint: "支持 15 秒内 MP4 / MOV / WebM 视频或 WAV / MP3 / M4A 音频（上传后可自由裁剪掉人声与杂音），也可直接录音。",
    errDecode: "音视频解码失败，请换一个 15 秒内常见 MP4 / MOV / WAV / MP3 文件重试。",
    errVideoTooLong: "视频超过 15 秒，请先截短至 15 秒以内再上传。",
    errFileTooLarge: "文件过大（上限 64 MB），请先压缩或截短至 15 秒以内。",
    errMic: "无法访问麦克风，请检查浏览器权限。",
    trimTitle: "裁剪清晰叫声片段",
    trimVideoTag: "视频音轨",
    trimAudioTag: "音频",
    trimHint: "拖动左右滑柄（或拖中间选区）框出纯宠物叫声，避开人声与空白，试听确认后开始克隆",
    trimPlay: "试听选区",
    trimStop: "停止试听",
    trimClone: "用选区克隆喉咙",
    trimAuto: "自动定位",
    trimReopen: "重新裁剪原片",
    trimClose: "收起",
    trimSelectedFmt: (s, e, dur) => `选区 ${s.toFixed(2)}s – ${e.toFixed(2)}s（共 ${dur.toFixed(2)}s）`,
    decodeTitle: "🔬 声道 X 光解码 & 同嗓安全回话",
    decodeScienceMode: "科学声学",
    decodeFunMode: "趣味口语",
    decodeWelfareAlert: "检测到高防御/警惕声学信号，建议保持安静距离，以下仅保留舒缓互动音。",
    decodeReplyTitle: "用它自己的嗓子安全回一句：",
    fuseSampleBtn: "+ 融合第2段录音 (如呼噜声)",
    fuseSuccess: (n) => `已融合 ${n} 段样本，个体声道特征已增强！`,
  },
  en: {
    title: "Animal Voice Clone (Dog · Cat · Bird)",
    subtitle: "Upload a ≤15 s video or audio clip, trim to the clean call, and extract playable body timbre + editable call curve",
    species: {
      wolf: { label: "Dog / Canine", emoji: "🐶" },
      cat: { label: "Cat", emoji: "🐱" },
      songbird: { label: "Songbird", emoji: "🐦" },
    },
    uploadBtn: "Upload Audio / Video (≤15s)",
    recordBtn: "Record Mic",
    stopRecBtn: "Stop Rec",
    templateBtn: "New from Built-in",
    namePlaceholder: "Clone name (optional)",
    analyzing: "Analyzing timbre & contour…",
    defaultBody: "Default Body",
    activeBodyBadge: "Cloned body active on keys & built-in calls",
    playClone: "Play Cloned Call",
    stop: "Stop",
    transposeLabel: "Transpose",
    timelineTitle: "Visual Call Curve Editor",
    timelineHint: "Drag dots to edit time & value · Double-click to add point · Select point to change curve or delete",
    addHint: "Double-click to add",
    deletePoint: "Delete pt",
    curveLabel: "Curve",
    tracks: {
      pitch: "Pitch",
      gate: "Gate",
      mouth: "Mouth",
      gape: "Gape",
      rough: "Rough",
      vowel: "Vowel",
      drive: "Drive",
    },
    bodyTitle: "Individual Body Sculpting (Live)",
    breedsTitle: "Mainstream Breeds (Click to Audition)",
    matchedBreedPrefix: "Closest breed",
    tractScale: "Body / Tract Size",
    muzzleRatio: "Muzzle (Flat ↔ Long)",
    pitchScale: "Pitch Register",
    brightness: "Brightness",
    roughness: "Roughness",
    nasalBias: "Nasal Resonance",
    softness: "Fold Softness",
    eqLabel: "6-Band Timbre Residual (±5 dB)",
    resetBody: "Reset Body",
    deleteClone: "Delete Clone",
    exportJson: "Export JSON",
    starBtn: "★ Star",
    showcaseBtn: "Showcase ↗",
    emptyHint: "Upload a ≤15 s MP4/MOV/WebM video or WAV/MP3/M4A audio (with built-in trim editor to cut out speech/noise), or record via mic.",
    errDecode: "Could not decode this file. Try a ≤15 s MP4/MOV/WebM video or WAV/MP3/M4A audio.",
    errVideoTooLong: "Video exceeds the 15 s limit. Please trim it to 15 s or shorter first.",
    errFileTooLarge: "File is too large (max 64 MB). Please trim or compress to ≤15 s.",
    errMic: "Microphone unavailable. Check browser permissions.",
    trimTitle: "Trim Clean Pet Call",
    trimVideoTag: "Video Audio",
    trimAudioTag: "Audio",
    trimHint: "Drag left/right handles (or slide the window) around the pure pet vocalization, audition, then clone",
    trimPlay: "Audition Slice",
    trimStop: "Stop",
    trimClone: "Clone Selected Slice",
    trimAuto: "Auto-Locate",
    trimReopen: "Re-trim Clip",
    trimClose: "Hide",
    trimSelectedFmt: (s, e, dur) => `Selected ${s.toFixed(2)}s – ${e.toFixed(2)}s (${dur.toFixed(2)}s)`,
    decodeTitle: "🔬 Acoustic X-Ray Decode & Same-Throat Reply",
    decodeScienceMode: "Scientific",
    decodeFunMode: "Fun Paraphrase",
    decodeWelfareAlert: "High-arousal defensive signal detected — keep calm distance; stressful playback is disabled.",
    decodeReplyTitle: "Reply safely through its own cloned throat:",
    fuseSampleBtn: "+ Fuse 2nd Clip (e.g. Purr)",
    fuseSuccess: (n) => `Fused ${n} vocal samples into this pet’s physical profile!`,
  },
  ja: {
    title: "動物ボイスクローン（犬・猫・鳥）",
    subtitle: "15秒以内の動画・音声をアップロードして鳴き声だけをトリミング、個体声道と編集可能なカーブを抽出",
    species: {
      wolf: { label: "犬 / イヌ科", emoji: "🐶" },
      cat: { label: "猫", emoji: "🐱" },
      songbird: { label: "鳴禽 / 鳥", emoji: "🐦" },
    },
    uploadBtn: "音声・動画 (15秒以内)",
    recordBtn: "マイク録音",
    stopRecBtn: "録音停止",
    templateBtn: "内蔵コールから作成",
    namePlaceholder: "クローン名（任意）",
    analyzing: "声道とカーブを解析中…",
    defaultBody: "標準声道",
    activeBodyBadge: "個体声道が有効（鍵盤・内蔵コールに反映）",
    playClone: "クローン鳴き声を再生",
    stop: "停止",
    transposeLabel: "移調試聴",
    timelineTitle: "鳴き声カーブエディタ",
    timelineHint: "点をドラッグで編集・空白ダブルクリックで追加・選択点のカーブ切替/削除",
    addHint: "ダブルクリックで追加",
    deletePoint: "点削除",
    curveLabel: "補間",
    tracks: {
      pitch: "音高 Pitch",
      gate: "息 Gate",
      mouth: "口開き Mouth",
      gape: "くちばし Gape",
      rough: "粗さ Rough",
      vowel: "母音 Vowel",
      drive: "ドライブ Drive",
    },
    bodyTitle: "個体声道の微調整（リアルタイム）",
    breedsTitle: "主要品種プリセット（クリックで試聴）",
    matchedBreedPrefix: "近い品種",
    tractScale: "体格 / 声道長",
    muzzleRatio: "マズル比（短頭↔長頭）",
    pitchScale: "音域中心",
    brightness: "明るさ",
    roughness: "かすれ / 粗さ",
    nasalBias: "鼻音共鳴",
    softness: "声帯の柔らかさ",
    eqLabel: "6バンド個体共鳴補正 (±5 dB)",
    resetBody: "初期化",
    deleteClone: "削除",
    exportJson: "JSON 出力",
    starBtn: "★ Star",
    showcaseBtn: "共有 ↗",
    emptyHint: "15秒以内の MP4/MOV/WebM 動画や WAV/MP3/M4A 音声を読み込み、鳴き声だけを切り出してクローンできます。",
    errDecode: "ファイルをデコードできませんでした。15秒以内の MP4/MOV/WAV/MP3 をお試しください。",
    errVideoTooLong: "動画は 15 秒以内にしてからアップロードしてください。",
    errFileTooLarge: "ファイルサイズが大きすぎます（上限 64 MB）。15 秒以内にしてください。",
    errMic: "マイクにアクセスできませんでした。",
    trimTitle: "鳴き声区間をトリミング",
    trimVideoTag: "動画音声",
    trimAudioTag: "音声",
    trimHint: "左右のハンドルをドラッグして人の声や無音を除き、試聴してからクローンを実行してください",
    trimPlay: "選択区間を試聴",
    trimStop: "停止",
    trimClone: "この区間でクローン",
    trimAuto: "自動検出",
    trimReopen: "元クリップを再トリミング",
    trimClose: "閉じる",
    trimSelectedFmt: (s, e, dur) => `選択 ${s.toFixed(2)}s – ${e.toFixed(2)}s（${dur.toFixed(2)}s）`,
    decodeTitle: "🔬 声道X線デコード＆同じ声道で返事",
    decodeScienceMode: "科学モード",
    decodeFunMode: "エンタメ訳",
    decodeWelfareAlert: "強い警戒・防御シグナルを検出。距離を保ち刺激の少ない応答のみ表示しています。",
    decodeReplyTitle: "クローンした同じ声道で安全に返事：",
    fuseSampleBtn: "+ 2本目を追加融合 (ゴロゴロ等)",
    fuseSuccess: (n) => `${n}サンプルを統合し個体声道プロファイルを強化しました！`,
  },
};

const TRACK_COLORS: Record<TrackKey, string> = {
  pitch: "#ff6b81",
  gate: "#34d399",
  primary: "#60a5fa",
  secondary: "#fbbf24",
};

const SVG_W = 460;
const SVG_H = 186;
const PAD_L = 44;
const PAD_R = 14;
const PAD_T = 14;
const PAD_B = 26;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundN(v: number, digits = 3): number {
  const p = Math.pow(10, digits);
  return Math.round(v * p) / p;
}

const REGIME_LABELS: Record<UiLang, Record<string, string>> = {
  zh: {
    meow: "猫叫",
    purr: "呼噜",
    hiss: "哈气",
    "bark/growl": "吠叫 / 低吼",
    "howl/whine": "嚎叫 / 呜咽",
    buzz: "振鸣",
    "chirp/flute": "鸣叫",
  },
  en: {
    meow: "Meow",
    purr: "Purr",
    hiss: "Hiss",
    "bark/growl": "Bark / Growl",
    "howl/whine": "Howl / Whine",
    buzz: "Buzz",
    "chirp/flute": "Chirp / Flute",
  },
  ja: {
    meow: "鳴き声",
    purr: "ゴロゴロ",
    hiss: "威嚇",
    "bark/growl": "吠え / うなり",
    "howl/whine": "遠吠え / クーン",
    buzz: "バズ鳴き",
    "chirp/flute": "さえずり",
  },
};

/** Mix an AudioBuffer to mono Float32Array. */
function audioBufferToMono(buf: AudioBuffer): Float32Array {
  const ch = buf.numberOfChannels;
  const len = buf.length;
  if (ch === 1) return buf.getChannelData(0).slice();
  const out = new Float32Array(len);
  const inv = 1 / ch;
  for (let c = 0; c < ch; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < len; i++) out[i] += data[i] * inv;
  }
  return out;
}

async function decodeBlobToPcm(blob: Blob): Promise<{ samples: Float32Array; sampleRate: number }> {
  const arr = await blob.arrayBuffer();
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    return { samples: audioBufferToMono(decoded), sampleRate: decoded.sampleRate };
  } finally {
    await ctx.close();
  }
}

/** Read a video file's metadata duration quickly before decoding PCM (returns null on failure). */
function probeVideoDurationSec(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.playsInline = true;
    let settled = false;
    const done = (dur: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    const timer = window.setTimeout(() => done(null), 4000);
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

interface SourceMediaClip {
  samples: Float32Array;
  sampleRate: number;
  durationSec: number;
  peaks: number[];
  label: string;
  isVideo: boolean;
  videoUrl: string | null;
  startSec: number;
  endSec: number;
}

const TRIM_W = 460;
const TRIM_H = 84;
const TRIM_PAD_X = 12;
const TRIM_PLOT_W = TRIM_W - TRIM_PAD_X * 2;

/** Interactive waveform & optional synced video trimmer for uploaded audio/video clips. */
function MediaTrimEditor({
  clip,
  species,
  copy,
  busy,
  onChangeRange,
  onCloneSlice,
  onClose,
}: {
  clip: SourceMediaClip;
  species: CloneSpeciesId;
  copy: CloneUiCopy;
  busy: boolean;
  onChangeRange: (startSec: number, endSec: number) => void;
  onCloneSlice: () => void;
  onClose: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragRef = useRef<{
    mode: "start" | "end" | "move";
    pointerId: number;
    originSec: number;
    initStart: number;
    initEnd: number;
  } | null>(null);
  const audioPlayRef = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode; raf: number } | null>(null);

  const stopAudition = () => {
    const a = audioPlayRef.current;
    if (a) {
      window.cancelAnimationFrame(a.raf);
      try {
        a.src.stop();
      } catch {
        // ignore
      }
      void a.ctx.close();
      audioPlayRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // ignore
      }
    }
    setPlaying(false);
    setPlayheadSec(null);
  };

  useEffect(() => {
    return () => stopAudition();
  }, [clip.videoUrl, clip.samples]);

  const seekVideoTo = (sec: number) => {
    const v = videoRef.current;
    if (!v || !clip.videoUrl) return;
    try {
      if (v.readyState >= 1) {
        v.currentTime = clamp(sec, 0, Math.max(0, clip.durationSec - 0.02));
      }
    } catch {
      // ignore
    }
  };

  const toggleAudition = () => {
    if (playing) {
      stopAudition();
      return;
    }
    const sliced = slicePcmRange(clip.samples, clip.sampleRate, clip.startSec, clip.endSec);
    if (sliced.length === 0) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const buf = ctx.createBuffer(1, sliced.length, clip.sampleRate);
    buf.getChannelData(0).set(sliced);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const dur = sliced.length / clip.sampleRate;
    const startSec = clip.startSec;
    const t0 = performance.now();

    if (videoRef.current && clip.videoUrl) {
      try {
        videoRef.current.currentTime = startSec;
        void videoRef.current.play().catch(() => {});
      } catch {
        // ignore
      }
    }

    const tick = () => {
      const elapsed = (performance.now() - t0) / 1000;
      if (elapsed >= dur) {
        stopAudition();
        return;
      }
      setPlayheadSec(startSec + elapsed);
      if (audioPlayRef.current) {
        audioPlayRef.current.raf = window.requestAnimationFrame(tick);
      }
    };

    src.onended = () => stopAudition();
    const raf = window.requestAnimationFrame(tick);
    audioPlayRef.current = { ctx, src, raf };
    setPlaying(true);
    setPlayheadSec(startSec);
    src.start();
  };

  const secToX = (sec: number) => TRIM_PAD_X + (clamp(sec, 0, clip.durationSec) / Math.max(0.05, clip.durationSec)) * TRIM_PLOT_W;
  const clientToSec = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const sx = ((clientX - rect.left) / rect.width) * TRIM_W;
    return clamp((sx - TRIM_PAD_X) / TRIM_PLOT_W, 0, 1) * clip.durationSec;
  };

  const beginDrag = (mode: "start" | "end" | "move", e: React.PointerEvent) => {
    e.stopPropagation();
    stopAudition();
    dragRef.current = {
      mode,
      pointerId: e.pointerId,
      originSec: clientToSec(e.clientX),
      initStart: clip.startSec,
      initEnd: clip.endSec,
    };
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const xStart = secToX(clip.startSec);
  const xEnd = secToX(clip.endSec);
  const selDur = Math.max(0, clip.endSec - clip.startSec);

  return (
    <div className="st-cc-trim-box">
      <div className="st-cc-trim-head">
        <div className="st-cc-trim-title-row">
          <span className="st-cc-trim-tag">{clip.isVideo ? copy.trimVideoTag : copy.trimAudioTag}</span>
          <span className="st-cc-trim-name">{clip.label}</span>
          <span className="st-cc-trim-total">({clip.durationSec.toFixed(1)}s)</span>
        </div>
        <button type="button" className="st-cc-mini-btn" onClick={() => { stopAudition(); onClose(); }}>
          {copy.trimClose}
        </button>
      </div>

      {clip.videoUrl && (
        <div className="st-cc-trim-video-wrap">
          <video
            ref={videoRef}
            src={clip.videoUrl}
            className="st-cc-trim-video"
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={() => seekVideoTo(clip.startSec)}
            onLoadedData={() => seekVideoTo(clip.startSec)}
          />
        </div>
      )}

      <svg
        ref={svgRef}
        className="st-cc-trim-svg"
        viewBox={`0 0 ${TRIM_W} ${TRIM_H}`}
        role="img"
        aria-label={copy.trimTitle}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          const curSec = clientToSec(e.clientX);
          if (d.mode === "start") {
            const next = clampTrimBounds(curSec, d.initEnd, clip.durationSec, "start");
            onChangeRange(next.startSec, next.endSec);
            seekVideoTo(next.startSec);
          } else if (d.mode === "end") {
            const next = clampTrimBounds(d.initStart, curSec, clip.durationSec, "end");
            onChangeRange(next.startSec, next.endSec);
            seekVideoTo(next.endSec);
          } else {
            const delta = curSec - d.originSec;
            const next = clampTrimBounds(d.initStart + delta, d.initEnd + delta, clip.durationSec, "move");
            onChangeRange(next.startSec, next.endSec);
            seekVideoTo(next.startSec);
          }
        }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          dragRef.current = null;
          try {
            (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerCancel={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          dragRef.current = null;
          try {
            (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
      >
        <rect x={TRIM_PAD_X} y={8} width={TRIM_PLOT_W} height={TRIM_H - 16} rx={6} className="st-cc-plot-bg" />

        {/* Full clip waveform bars */}
        {clip.peaks.map((amp, i) => {
          const barW = TRIM_PLOT_W / clip.peaks.length;
          const x = TRIM_PAD_X + i * barW;
          const h = Math.max(2, amp * (TRIM_H - 24));
          const inSel = x + barW * 0.5 >= xStart && x + barW * 0.5 <= xEnd;
          return (
            <rect
              key={i}
              x={x}
              y={(TRIM_H - h) * 0.5}
              width={Math.max(1.2, barW - 1)}
              height={h}
              rx={1}
              fill={inSel ? "#34d399" : "rgba(148, 163, 184, 0.35)"}
            />
          );
        })}

        {/* Dimmed outside regions */}
        <rect x={TRIM_PAD_X} y={8} width={Math.max(0, xStart - TRIM_PAD_X)} height={TRIM_H - 16} fill="rgba(8, 12, 16, 0.56)" />
        <rect x={xEnd} y={8} width={Math.max(0, TRIM_PAD_X + TRIM_PLOT_W - xEnd)} height={TRIM_H - 16} fill="rgba(8, 12, 16, 0.56)" />

        {/* Draggable active selection window */}
        <rect
          x={xStart}
          y={8}
          width={Math.max(4, xEnd - xStart)}
          height={TRIM_H - 16}
          fill="rgba(52, 211, 153, 0.14)"
          stroke="rgba(52, 211, 153, 0.75)"
          strokeWidth={1.5}
          style={{ cursor: "grab" }}
          onPointerDown={(e) => beginDrag("move", e)}
        />

        {/* Live audition playhead */}
        {playheadSec !== null && (
          <line
            x1={secToX(playheadSec)}
            y1={6}
            x2={secToX(playheadSec)}
            y2={TRIM_H - 6}
            stroke="#ffffff"
            strokeWidth={2}
          />
        )}

        {/* Left trim handle (fat 24px touch target) */}
        <g style={{ cursor: "ew-resize" }} onPointerDown={(e) => beginDrag("start", e)}>
          <rect x={xStart - 12} y={0} width={24} height={TRIM_H} fill="transparent" />
          <line x1={xStart} y1={6} x2={xStart} y2={TRIM_H - 6} stroke="#ff6b81" strokeWidth={3} />
          <rect x={xStart - 5} y={TRIM_H / 2 - 12} width={10} height={24} rx={3} fill="#ff6b81" />
        </g>

        {/* Right trim handle (fat 24px touch target) */}
        <g style={{ cursor: "ew-resize" }} onPointerDown={(e) => beginDrag("end", e)}>
          <rect x={xEnd - 12} y={0} width={24} height={TRIM_H} fill="transparent" />
          <line x1={xEnd} y1={6} x2={xEnd} y2={TRIM_H - 6} stroke="#34d399" strokeWidth={3} />
          <rect x={xEnd - 5} y={TRIM_H / 2 - 12} width={10} height={24} rx={3} fill="#34d399" />
        </g>
      </svg>

      <div className="st-cc-trim-meta">
        <span className="st-cc-trim-range">{copy.trimSelectedFmt(clip.startSec, clip.endSec, selDur)}</span>
        <button
          type="button"
          className="st-cc-mini-btn"
          onClick={() => {
            stopAudition();
            const suggested = suggestTrimWindow(clip.samples, clip.sampleRate, species);
            onChangeRange(suggested.startSec, suggested.endSec);
            seekVideoTo(suggested.startSec);
          }}
        >
          {copy.trimAuto}
        </button>
      </div>

      <div className="st-cc-trim-actions">
        <button type="button" className="st-cc-act-btn" disabled={busy} onClick={toggleAudition}>
          {playing ? `■ ${copy.trimStop}` : `▶ ${copy.trimPlay}`}
        </button>
        <button
          type="button"
          className="st-cc-act-btn primary"
          disabled={busy}
          onClick={() => {
            stopAudition();
            onCloneSlice();
          }}
        >
          {busy ? copy.analyzing : copy.trimClone}
        </button>
      </div>
      <p className="st-cc-hint">{copy.trimHint}</p>
    </div>
  );
}

/** Build a ready-to-edit clone pack from a species' built-in call or selected breed preset. */
function createTemplatePack(speciesId: CloneSpeciesId, name: string, breed?: BreedPreset): CreatureClonePack {
  const def = creatureById(speciesId);
  const preferredCall = breed?.showcaseCall ?? (speciesId === "wolf" ? "bark" : speciesId === "cat" ? "meow" : "chirps");
  const builtIn = def?.calls.find((c) => c.id === preferredCall) ?? def?.calls[0];
  const useShowcase = Boolean(breed?.showcaseKeys?.length);
  const rawKeys = useShowcase ? breed!.showcaseKeys! : (builtIn?.keys ?? []);
  const meta = speciesTimelineMeta(speciesId);
  const pMul = useShowcase ? 1.0 : breed ? breed.body.pitchScale : speciesId === "wolf" ? 1.22 : 1.0;
  // Ensure every key carries gate, pitch, primary & secondary so all visual tracks are draggable
  let curGate = 0;
  let curPitch = (useShowcase ? (breed!.showcasePitchRef ?? 460) : (builtIn?.pitchRef ?? (speciesId === "wolf" ? 280 : speciesId === "cat" ? 640 : 2800))) * pMul;
  let curPrim = 0.5;
  let curSec = 0.35;
  const keys: CallKey[] = rawKeys.slice(0, 24).map((k, idx) => {
    if (k.v.gate !== undefined) curGate = k.v.gate;
    if (k.v.pitch !== undefined) curPitch = clamp(k.v.pitch * pMul, meta.f0Min, meta.f0Max);
    if (k.v[meta.primaryParam] !== undefined) curPrim = k.v[meta.primaryParam];
    if (k.v[meta.secondaryParam] !== undefined) curSec = k.v[meta.secondaryParam];
    return {
      t: roundN(k.t, 3),
      v: {
        ...k.v,
        gate: roundN(curGate, 3),
        pitch: roundN(curPitch, 1),
        [meta.primaryParam]: roundN(curPrim, 3),
        [meta.secondaryParam]: roundN(curSec, 3),
      },
      ...(k.curve ? { curve: k.curve } : idx > 0 ? { curve: "exp" as const } : {}),
    };
  });
  const dur = keys.length > 0 ? Math.max(0.2, keys[keys.length - 1].t) : 0.8;
  const id = `cc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const body: CreatureBodyProfile = breed
    ? {
        ...breed.body,
        eqGainsDb: [...breed.body.eqGainsDb] as [number, number, number, number, number, number],
      }
    : (() => {
        const b = defaultCreatureBody();
        if (speciesId === "wolf") {
          b.tractScale = 0.72;
          b.pitchScale = 1.22;
          b.brightnessDb = 1.2;
        }
        return b;
      })();
  return {
    id,
    name,
    speciesId,
    createdAt: Date.now(),
    body,
    call: {
      id: `clone:${id}`,
      name,
      pitchRef: roundN((builtIn?.pitchRef ?? curPitch) * pMul, 1),
      duration: dur,
      keys,
    },
  };
}

/** Interactive SVG curve editor for a cloned animal's CallKey timeline. */
function CallTimelineEditor({
  pack,
  copy,
  onChange,
  onCommit,
}: {
  pack: CreatureClonePack;
  copy: CloneUiCopy;
  onChange: (nextKeys: CallKey[], nextDuration: number) => void;
  onCommit: (nextKeys: CallKey[], nextDuration: number) => void;
}) {
  const [activeTrack, setActiveTrack] = useState<TrackKey>("pitch");
  const [selectedIdx, setSelectedIdx] = useState<number>(1);
  const dragRef = useRef<{ idx: number; pointerId: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const meta = speciesTimelineMeta(pack.speciesId);
  const keys = pack.call.keys;
  const duration = Math.max(0.25, pack.call.duration, keys.length > 0 ? keys[keys.length - 1].t : 0.25);

  const safeIdx = clamp(selectedIdx, 0, Math.max(0, keys.length - 1));
  const selectedKey = keys[safeIdx];

  const paramForTrack = (track: TrackKey): string =>
    track === "pitch"
      ? "pitch"
      : track === "gate"
        ? "gate"
        : track === "primary"
          ? meta.primaryParam
          : meta.secondaryParam;

  const trackLabel = (track: TrackKey): string => {
    const key = paramForTrack(track) as keyof CloneUiCopy["tracks"];
    return copy.tracks[key] ?? key;
  };

  const getTrackVal = (k: CallKey, track: TrackKey): number => {
    const p = paramForTrack(track);
    const v = k.v[p];
    if (v !== undefined && Number.isFinite(v)) return v;
    if (track === "pitch") return pack.call.pitchRef;
    return 0;
  };

  const valToNorm = (val: number, track: TrackKey): number => {
    if (track === "pitch") {
      const lo = Math.log(meta.f0Min);
      const hi = Math.log(meta.f0Max);
      return clamp((Math.log(clamp(val, meta.f0Min, meta.f0Max)) - lo) / Math.max(1e-6, hi - lo), 0, 1);
    }
    return clamp(val, 0, 1);
  };

  const normToVal = (norm: number, track: TrackKey): number => {
    const n = clamp(norm, 0, 1);
    if (track === "pitch") {
      return roundN(meta.f0Min * Math.pow(meta.f0Max / meta.f0Min, n), 1);
    }
    return roundN(n, 3);
  };

  const tToX = (t: number) => PAD_L + (clamp(t, 0, duration) / duration) * PLOT_W;
  const yOfNorm = (norm: number) => PAD_T + (1 - clamp(norm, 0, 1)) * PLOT_H;

  const clientToPlot = (clientX: number, clientY: number): { t: number; norm: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * SVG_W;
    const sy = ((clientY - rect.top) / rect.height) * SVG_H;
    const t = clamp((sx - PAD_L) / PLOT_W, 0, 1) * duration;
    const norm = clamp(1 - (sy - PAD_T) / PLOT_H, 0, 1);
    return { t, norm };
  };

  const buildPath = (track: TrackKey): string => {
    if (keys.length === 0) return "";
    let d = "";
    for (let i = 0; i < keys.length; i++) {
      const x = tToX(keys[i].t);
      const y = yOfNorm(valToNorm(getTrackVal(keys[i], track), track));
      if (i === 0) {
        d += `M ${x.toFixed(1)} ${y.toFixed(1)}`;
      } else if (keys[i].curve === "step") {
        const prevY = yOfNorm(valToNorm(getTrackVal(keys[i - 1], track), track));
        d += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
      } else {
        d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
    }
    return d;
  };

  const updateKeyAt = (idx: number, tNew: number, normNew: number, commit: boolean) => {
    if (idx < 0 || idx >= keys.length) return;
    const next = keys.map((k) => ({ ...k, v: { ...k.v } }));
    const minT = idx === 0 ? 0 : next[idx - 1].t + 0.015;
    const maxT = idx === keys.length - 1 ? Math.max(duration, minT + 0.05) : next[idx + 1].t - 0.015;
    const clampedT = idx === 0 ? 0 : roundN(clamp(tNew, minT, Math.max(minT, maxT)), 3);
    const param = paramForTrack(activeTrack);
    next[idx].t = clampedT;
    next[idx].v[param] = normToVal(normNew, activeTrack);
    const nextDur = Math.max(0.25, next[next.length - 1].t);
    if (commit) onCommit(next, nextDur);
    else onChange(next, nextDur);
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = clientToPlot(e.clientX, e.clientY);
    if (!pt || keys.length >= 28) return;
    // Find insertion index
    let insertIdx = keys.findIndex((k) => k.t > pt.t);
    if (insertIdx <= 0) insertIdx = Math.max(1, keys.length - 1);
    const prev = keys[insertIdx - 1];
    const nextK = keys[insertIdx] ?? prev;
    const u = nextK.t > prev.t ? clamp((pt.t - prev.t) / (nextK.t - prev.t), 0, 1) : 0;
    const merged: Record<string, number> = {};
    const allKeys = new Set([...Object.keys(prev.v), ...Object.keys(nextK.v)]);
    for (const key of allKeys) {
      const a = prev.v[key] ?? nextK.v[key] ?? 0;
      const b = nextK.v[key] ?? a;
      merged[key] = roundN(a + (b - a) * u, key === "pitch" ? 1 : 3);
    }
    merged[paramForTrack(activeTrack)] = normToVal(pt.norm, activeTrack);
    const newKey: CallKey = { t: roundN(pt.t, 3), v: merged, curve: "exp" };
    const updated = [...keys.slice(0, insertIdx), newKey, ...keys.slice(insertIdx)];
    const nextDur = Math.max(0.25, updated[updated.length - 1].t);
    setSelectedIdx(insertIdx);
    onCommit(updated, nextDur);
  };

  const handleDeleteSelected = () => {
    if (keys.length <= 3 || safeIdx <= 0 || safeIdx >= keys.length - 1) return;
    const updated = keys.filter((_, i) => i !== safeIdx);
    const nextDur = Math.max(0.25, updated[updated.length - 1].t);
    setSelectedIdx(Math.max(0, safeIdx - 1));
    onCommit(updated, nextDur);
  };

  const handleCurveChange = (curve: "exp" | "lin" | "step") => {
    if (!selectedKey || safeIdx === 0) return;
    const updated = keys.map((k, i) => (i === safeIdx ? { ...k, curve } : k));
    onCommit(updated, duration);
  };

  // Y-axis ticks for the currently active track
  const yTicks = useMemo(() => {
    if (activeTrack === "pitch") {
      return [0, 0.5, 1].map((n) => ({
        y: yOfNorm(n),
        label: `${Math.round(meta.f0Min * Math.pow(meta.f0Max / meta.f0Min, n))}`,
      }));
    }
    return [0, 0.5, 1].map((n) => ({ y: yOfNorm(n), label: n.toFixed(1) }));
  }, [activeTrack, meta.f0Min, meta.f0Max]);

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((u) => ({
    x: PAD_L + u * PLOT_W,
    label: `${(u * duration).toFixed(2)}s`,
  }));

  const tracks: TrackKey[] = ["pitch", "gate", "primary", "secondary"];
  const inactiveTracks = tracks.filter((tr) => tr !== activeTrack);

  return (
    <div className="st-cc-editor">
      <div className="st-cc-editor-head">
        <span className="st-cc-editor-title">{copy.timelineTitle}</span>
        <div className="st-cc-track-tabs" role="tablist" aria-label={copy.timelineTitle}>
          {tracks.map((tr) => (
            <button
              key={tr}
              type="button"
              role="tab"
              aria-selected={activeTrack === tr}
              className={`st-cc-track-tab${activeTrack === tr ? " active" : ""}`}
              style={{ "--track-c": TRACK_COLORS[tr] } as React.CSSProperties}
              onClick={() => setActiveTrack(tr)}
            >
              <span className="st-cc-track-dot" aria-hidden="true" />
              <span>{trackLabel(tr)}</span>
            </button>
          ))}
        </div>
      </div>

      <svg
        ref={svgRef}
        className="st-cc-svg"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="img"
        aria-label={copy.timelineTitle}
        onDoubleClick={handleDoubleClick}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          const pt = clientToPlot(e.clientX, e.clientY);
          if (pt) updateKeyAt(d.idx, pt.t, pt.norm, false);
        }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          const pt = clientToPlot(e.clientX, e.clientY);
          dragRef.current = null;
          try {
            (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          if (pt) updateKeyAt(d.idx, pt.t, pt.norm, true);
        }}
        onPointerCancel={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          dragRef.current = null;
          try {
            (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
      >
        {/* Plot backdrop */}
        <rect x={PAD_L} y={PAD_T} width={PLOT_W} height={PLOT_H} rx={6} className="st-cc-plot-bg" />

        {/* Horizontal grid + Y labels */}
        {yTicks.map((tk, i) => (
          <g key={i}>
            <line x1={PAD_L} y1={tk.y} x2={PAD_L + PLOT_W} y2={tk.y} className="st-cc-grid" />
            <text x={PAD_L - 6} y={tk.y + 4} textAnchor="end" className="st-cc-axis-txt">
              {tk.label}
            </text>
          </g>
        ))}

        {/* Vertical grid + X labels */}
        {xTicks.map((tk, i) => (
          <g key={i}>
            <line x1={tk.x} y1={PAD_T} x2={tk.x} y2={PAD_T + PLOT_H} className="st-cc-grid" />
            <text x={tk.x} y={SVG_H - 7} textAnchor="middle" className="st-cc-axis-txt">
              {tk.label}
            </text>
          </g>
        ))}

        {/* Reference waveform silhouette backdrop (when extracted from audio) */}
        {pack.call.wavePeaks && pack.call.wavePeaks.length > 0 && (
          <g className="st-cc-wave" aria-hidden="true">
            {pack.call.wavePeaks.map((amp, i) => {
              const barW = PLOT_W / pack.call.wavePeaks!.length;
              const x = PAD_L + i * barW;
              const h = Math.max(1, amp * PLOT_H * 0.84);
              return (
                <rect
                  key={i}
                  x={x}
                  y={PAD_T + (PLOT_H - h) * 0.5}
                  width={Math.max(1, barW - 0.8)}
                  height={h}
                  rx={1}
                />
              );
            })}
          </g>
        )}

        {/* Background (inactive) curves */}
        {inactiveTracks.map((tr) => (
          <path
            key={tr}
            d={buildPath(tr)}
            fill="none"
            stroke={TRACK_COLORS[tr]}
            strokeWidth={1.35}
            strokeOpacity={0.34}
            strokeLinejoin="round"
          />
        ))}

        {/* Active curve */}
        <path
          d={buildPath(activeTrack)}
          fill="none"
          stroke={TRACK_COLORS[activeTrack]}
          strokeWidth={2.4}
          strokeLinejoin="round"
        />

        {/* Draggable keyframe handles on active track */}
        {keys.map((k, i) => {
          const x = tToX(k.t);
          const y = yOfNorm(valToNorm(getTrackVal(k, activeTrack), activeTrack));
          const isSel = i === safeIdx;
          return (
            <g
              key={i}
              className="st-cc-handle"
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedIdx(i);
                dragRef.current = { idx: i, pointerId: e.pointerId };
                try {
                  svgRef.current?.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }}
            >
              <circle cx={x} cy={y} r={11} fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r={isSel ? 5.6 : 4.2}
                fill={isSel ? "#ffffff" : TRACK_COLORS[activeTrack]}
                stroke={TRACK_COLORS[activeTrack]}
                strokeWidth={isSel ? 2.4 : 1.5}
              />
            </g>
          );
        })}
      </svg>

      {/* Selected point readout + curve type + delete */}
      {selectedKey && (
        <div className="st-cc-pt-bar">
          <span className="st-cc-pt-info">
            #{safeIdx + 1} · {selectedKey.t.toFixed(2)}s · {Math.round(getTrackVal(selectedKey, "pitch"))} Hz ·{" "}
            {copy.tracks.gate.split(" ")[0]} {getTrackVal(selectedKey, "gate").toFixed(2)}
          </span>
          <div className="st-cc-pt-actions">
            {safeIdx > 0 && (
              <select
                className="st-cc-curve-sel"
                aria-label={copy.curveLabel}
                value={selectedKey.curve ?? "exp"}
                onChange={(e) => handleCurveChange(e.target.value as "exp" | "lin" | "step")}
              >
                <option value="exp">Exp</option>
                <option value="lin">Lin</option>
                <option value="step">Step</option>
              </select>
            )}
            <button
              type="button"
              className="st-cc-mini-btn"
              disabled={keys.length <= 3 || safeIdx <= 0 || safeIdx >= keys.length - 1}
              onClick={handleDeleteSelected}
            >
              {copy.deletePoint}
            </button>
          </div>
        </div>
      )}
      <p className="st-cc-hint">{copy.timelineHint}</p>
    </div>
  );
}

export function CreatureCloneStudio() {
  const uiLang = useUiLang();
  const copy = COPY[uiLang];

  const creature = useStore((s) => s.creature);
  const setCreature = useStore((s) => s.setCreature);
  const setCreatureBody = useStore((s) => s.setCreatureBody);
  const playCall = useStore((s) => s.playCall);
  const playCustomCall = useStore((s) => s.playCustomCall);
  const live = useLiveCreature(creature);

  const [species, setSpecies] = useState<CloneSpeciesId>(() => (isCloneSpecies(creature) ? creature : "cat"));
  const [selectedBreedId, setSelectedBreedId] = useState<string | null>(null);
  const [packs, setPacks] = useState<CreatureClonePack[]>([]);
  const [activePackId, setActivePackId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [diagText, setDiagText] = useState<string | null>(null);
  const [decodeReport, setDecodeReport] = useState<AcousticDecodeReport | null>(null);
  const [decodeFunMode, setDecodeFunMode] = useState(false);
  const [fusedCount, setFusedCount] = useState(1);
  const [sourceClip, setSourceClip] = useState<SourceMediaClip | null>(null);
  const [trimOpen, setTrimOpen] = useState(false);
  const [showFineTune, setShowFineTune] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fuseInputRef = useRef<HTMLInputElement | null>(null);
  const sourceVideoUrlRef = useRef<string | null>(null);
  const recorderRef = useRef<{ mr: MediaRecorder; chunks: Blob[]; stream: MediaStream; timer: number } | null>(null);

  const replaceSourceClip = (next: SourceMediaClip | null, openTrimmer: boolean) => {
    if (sourceVideoUrlRef.current && sourceVideoUrlRef.current !== next?.videoUrl) {
      URL.revokeObjectURL(sourceVideoUrlRef.current);
    }
    sourceVideoUrlRef.current = next?.videoUrl ?? null;
    setSourceClip(next);
    setTrimOpen(Boolean(next && openTrimmer));
  };

  useEffect(() => {
    return () => {
      if (sourceVideoUrlRef.current) {
        URL.revokeObjectURL(sourceVideoUrlRef.current);
        sourceVideoUrlRef.current = null;
      }
    };
  }, []);

  // Sync species tab when user clicks wolf / cat / songbird in the main species gallery
  useEffect(() => {
    if (isCloneSpecies(creature)) {
      setSpecies(creature);
    }
  }, [creature]);

  // Load saved clone packs from IndexedDB on mount
  useEffect(() => {
    let alive = true;
    void listCreatureClones().then((list) => {
      if (alive) setPacks(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Cleanup active recorder on unmount
  useEffect(() => {
    return () => {
      const r = recorderRef.current;
      if (r) {
        window.clearInterval(r.timer);
        try {
          r.mr.stop();
        } catch {
          // ignore
        }
        for (const tr of r.stream.getTracks()) tr.stop();
      }
    };
  }, []);

  const activePack = useMemo(
    () => packs.find((p) => p.id === activePackId) ?? null,
    [packs, activePackId],
  );

  const selectSpecies = (sp: CloneSpeciesId) => {
    setSpecies(sp);
    if (creature !== sp) setCreature(sp);
  };

  const activatePack = (pack: CreatureClonePack | null) => {
    setActivePackId(pack ? pack.id : null);
    if (!pack) {
      setCreatureBody(null, species);
      return;
    }
    setSpecies(pack.speciesId);
    if (creature !== pack.speciesId) setCreature(pack.speciesId);
    setCreatureBody(pack.body, pack.speciesId);
  };

  const enrollFromPcm = async (samples: Float32Array, sampleRate: number, fallbackLabel: string) => {
    setBusy(true);
    setError(null);
    try {
      const sp = species;
      const res = extractAnimalClone(samples, sampleRate, sp);
      let refinedBody = res.body;
      // Fast closed-loop analysis-by-synthesis timbre calibration (~35 ms in WASM with CHBC0004):
      // matches the actual synthesized 12-band spectrum to the uploaded animal while keeping full editability!
      const synthLtas12 = await engine.previewCreatureLtas12(sp, res.body, res.call);
      if (synthLtas12 && synthLtas12.some((v) => Math.abs(v) > 1e-3)) {
        refinedBody = refineBodyFineEq(
          res.body,
          res.diagnostics.refLtas12,
          synthLtas12,
          sp,
          res.diagnostics.medianF0Hz,
        );
      }
      const id = `cc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const cleanName = nameInput.trim() || fallbackLabel;
      const pack: CreatureClonePack = {
        id,
        name: cleanName,
        speciesId: sp,
        createdAt: Date.now(),
        body: refinedBody,
        call: {
          id: `clone:${id}`,
          name: cleanName,
          pitchRef: res.call.pitchRef,
          duration: res.call.duration,
          keys: res.call.keys,
          wavePeaks: res.call.wavePeaks,
        },
      };
      await saveCreatureClone(pack);
      setPacks((prev) => [pack, ...prev.filter((p) => p.id !== pack.id)]);
      setNameInput("");
      const mb = breedById(res.diagnostics.matchedBreedId);
      const mbStr = mb
        ? ` · ${copy.matchedBreedPrefix}: ${mb.name[uiLang]} (${Math.round(res.diagnostics.matchedBreedConfidence * 100)}%)`
        : "";
      const regimeLabel = REGIME_LABELS[uiLang][res.diagnostics.detectedRegime] ?? res.diagnostics.detectedRegime;
      setDiagText(
        `${regimeLabel} · F0 ${Math.round(res.diagnostics.medianF0Hz)} Hz · ${res.diagnostics.trimmedDurationSec}s${mbStr}`,
      );
      setDecodeReport(decodeAnimalVocalization(res));
      setFusedCount(1);
      setSelectedBreedId(res.diagnostics.matchedBreedId);
      activatePack(pack);
      trackEvent("pet_clone_enroll", {
        species_id: sp,
        regime: res.diagnostics.detectedRegime,
        is_video: Boolean(sourceClip?.isVideo),
      });
      // Audition immediately
      playCustomCall(pack.call);
    } catch {
      setError(copy.errDecode);
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(copy.errFileTooLarge);
      return;
    }
    const videoFlag = isVideoFile(file);
    setBusy(true);
    try {
      if (videoFlag) {
        const probedDur = await probeVideoDurationSec(file);
        if (probedDur !== null && probedDur > MAX_UPLOAD_VIDEO_SEC) {
          setError(copy.errVideoTooLong);
          return;
        }
      }
      const { samples, sampleRate } = await decodeBlobToPcm(file);
      const durationSec = samples.length / sampleRate;
      if (videoFlag && durationSec > MAX_UPLOAD_VIDEO_SEC) {
        setError(copy.errVideoTooLong);
        return;
      }
      const base = file.name.replace(/\.[^.]+$/, "").slice(0, 22) || copy.species[species].label;
      const win = suggestTrimWindow(samples, sampleRate, species);
      const peaks = computeWaveformPeaks(samples, 120);
      const videoUrl = videoFlag ? URL.createObjectURL(file) : null;
      replaceSourceClip(
        {
          samples,
          sampleRate,
          durationSec,
          peaks,
          label: base,
          isVideo: videoFlag,
          videoUrl,
          startSec: win.startSec,
          endSec: win.endSec,
        },
        true,
      );
    } catch {
      setError(copy.errDecode);
    } finally {
      setBusy(false);
    }
  };

  const handleCloneTrimmedClip = async () => {
    if (!sourceClip) return;
    const sliced = slicePcmRange(sourceClip.samples, sourceClip.sampleRate, sourceClip.startSec, sourceClip.endSec);
    await enrollFromPcm(sliced, sourceClip.sampleRate, sourceClip.label);
    setTrimOpen(false);
  };

  /** Fuse a 2nd vocal sample (e.g. a feline purr or second meow) into the active pet's body profile. */
  const handleFuseSecondSample = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activePack) return;
    setError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(copy.errFileTooLarge);
      return;
    }
    setBusy(true);
    try {
      const videoFlag = isVideoFile(file);
      if (videoFlag) {
        const probed = await probeVideoDurationSec(file);
        if (probed !== null && probed > MAX_UPLOAD_VIDEO_SEC) {
          setError(copy.errVideoTooLong);
          return;
        }
      }
      const { samples, sampleRate } = await decodeBlobToPcm(file);
      if (isVideoFile(file) && samples.length / sampleRate > MAX_UPLOAD_VIDEO_SEC + 0.5) {
        setError(copy.errVideoTooLong);
        return;
      }
      const win = suggestTrimWindow(samples, sampleRate, activePack.speciesId);
      const sliced = slicePcmRange(samples, sampleRate, win.startSec, win.endSec);
      const res = extractAnimalClone(sliced, sampleRate, activePack.speciesId);
      const nextCount = fusedCount + 1;
      const runWeight = Math.max(0.22, Math.min(0.48, 1 / nextCount));
      const primaryRegime =
        activePack.speciesId === "cat" && (activePack.call.keys.some((pt) => (pt.v.purr ?? 0) > 0.6))
          ? "purr"
          : activePack.speciesId === "cat" && activePack.call.keys.some((pt) => (pt.v.hiss ?? 0) > 0.6)
            ? "hiss"
            : activePack.speciesId === "cat"
              ? "meow"
              : undefined;
      let fusedBody = blendPetBodyProfiles(activePack.body, res.body, runWeight, {
        primaryRegime,
        addedRegime: res.diagnostics.detectedRegime,
      });
      // Re-calibrate residual fine EQ closed-loop on same-regime fusion so timbre stays locked
      if (!primaryRegime || primaryRegime === res.diagnostics.detectedRegime) {
        const synthLtas12 = await engine.previewCreatureLtas12(activePack.speciesId, fusedBody, res.call);
        if (synthLtas12 && synthLtas12.some((v) => Math.abs(v) > 1e-3)) {
          fusedBody = refineBodyFineEq(
            fusedBody,
            res.diagnostics.refLtas12,
            synthLtas12,
            activePack.speciesId,
            res.diagnostics.medianF0Hz,
          );
        }
      }
      updateActivePack((p) => ({ ...p, body: fusedBody }), true);
      setFusedCount(nextCount);
      setDiagText(copy.fuseSuccess(nextCount));
      setDecodeReport(decodeAnimalVocalization(res));
      trackEvent("pet_clone_fuse", {
        species_id: activePack.speciesId,
        sample_count: nextCount,
        added_regime: res.diagnostics.detectedRegime,
      });
      playCustomCall(activePack.call);
    } catch {
      setError(copy.errDecode);
    } finally {
      setBusy(false);
    }
  };

  const toggleRecording = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.mr.stop();
      return;
    }
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(copy.errMic);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      const timer = window.setInterval(() => {
        const s = (Date.now() - startedAt) / 1000;
        setRecSec(s);
        if (s >= 15.0 && mr.state === "recording") mr.stop();
      }, 100);
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const recSpecies = species;
      const recLabel = `${copy.species[recSpecies].label} #${packs.length + 1}`;
      mr.onerror = () => {
        window.clearInterval(timer);
        for (const tr of stream.getTracks()) tr.stop();
        recorderRef.current = null;
        setRecording(false);
        setRecSec(0);
        setError(copy.errMic);
      };
      mr.onstop = () => {
        window.clearInterval(timer);
        for (const tr of stream.getTracks()) tr.stop();
        recorderRef.current = null;
        setRecording(false);
        setRecSec(0);
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        if (blob.size > 0) {
          void decodeBlobToPcm(blob)
            .then(({ samples, sampleRate }) => {
              const durationSec = samples.length / sampleRate;
              const win = suggestTrimWindow(samples, sampleRate, recSpecies);
              const peaks = computeWaveformPeaks(samples, 120);
              const needsTrim = durationSec > 2.6;
              replaceSourceClip(
                {
                  samples,
                  sampleRate,
                  durationSec,
                  peaks,
                  label: recLabel,
                  isVideo: false,
                  videoUrl: null,
                  startSec: win.startSec,
                  endSec: win.endSec,
                },
                needsTrim,
              );
              if (!needsTrim) {
                const sliced = slicePcmRange(samples, sampleRate, win.startSec, win.endSec);
                return enrollFromPcm(sliced, sampleRate, recLabel);
              }
            })
            .catch(() => setError(copy.errDecode));
        }
      };
      recorderRef.current = { mr, chunks, stream, timer };
      setRecording(true);
      setRecSec(0);
      mr.start();
    } catch {
      setError(copy.errMic);
    }
  };

  const handleNewTemplate = async () => {
    const breed = selectedBreedId ? breedById(selectedBreedId) : undefined;
    const validBreed = breed && breed.speciesId === species ? breed : undefined;
    const label = nameInput.trim() || (validBreed ? validBreed.name[uiLang] : `${copy.species[species].label} #${packs.length + 1}`);
    const pack = createTemplatePack(species, label, validBreed);
    await saveCreatureClone(pack);
    setPacks((prev) => [pack, ...prev]);
    setNameInput("");
    setDiagText(null);
    activatePack(pack);
    setShowFineTune(true);
    playCustomCall(pack.call);
  };

  const updateActivePack = (updater: (p: CreatureClonePack) => CreatureClonePack, persist: boolean) => {
    if (!activePack) return;
    const next = updater(activePack);
    setPacks((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    if (next.body !== activePack.body) {
      setCreatureBody(next.body, next.speciesId);
    }
    if (persist) void saveCreatureClone(next);
  };

  const updateBodyField = (patch: Partial<CreatureBodyProfile>) => {
    updateActivePack((p) => ({ ...p, body: { ...p.body, ...patch } }), true);
  };

  const handleDeletePack = async (id: string) => {
    await deleteCreatureClone(id);
    setPacks((prev) => prev.filter((p) => p.id !== id));
    if (activePackId === id) {
      activatePack(null);
    }
  };

  const handleExportJson = (pack: CreatureClonePack) => {
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pack.name.replace(/[^\w\u4e00-\u9fa5-]+/g, "_")}.animal-clone.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isPlayingClone = Boolean(activePack && live?.call === activePack.call.id);
  const transposeSteps = [-7, -3, 0, 4, 7, 12];

  return (
    <section className="st-card st-cc-card" aria-label={copy.title}>
      <div className="st-section-head">
        <div className="st-section-title-group">
          <h2 className="st-section-title">{copy.title}</h2>
        </div>
        <span className="st-cc-target-pill">
          {copy.species[species].emoji} {copy.species[species].label}
        </span>
      </div>

      {/* Show quick target toggle ONLY if top Hero is currently on a non-pet species (e.g. Frog/Seal) */}
      {!isCloneSpecies(creature) && (
        <div className="st-cc-species-row" role="group" aria-label={copy.title}>
          {CLONE_SPECIES_IDS.map((sp) => (
            <button
              key={sp}
              type="button"
              className={`st-cc-species-btn${species === sp ? " active" : ""}`}
              aria-pressed={species === sp}
              onClick={() => selectSpecies(sp)}
            >
              <span aria-hidden="true">{copy.species[sp].emoji}</span>
              <span>{copy.species[sp].label}</span>
            </button>
          ))}
        </div>
      )}

      {/* 1. Capture / Upload Controls (front & center — no duplicate species/breed grids!) */}
      <div className="st-cc-capture">
        <input
          className="st-cc-name-input"
          type="text"
          value={nameInput}
          placeholder={copy.namePlaceholder}
          onChange={(e) => setNameInput(e.target.value)}
        />
        <div className="st-cc-capture-btns">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*,.mp4,.mov,.webm,.m4v,.m4a,.wav,.mp3,.ogg"
            className="st-cc-file-hidden"
            onChange={(e) => void handleFileChange(e)}
          />
          <button
            type="button"
            className="st-cc-act-btn primary"
            disabled={busy || recording}
            onClick={() => fileInputRef.current?.click()}
          >
            {busy ? copy.analyzing : copy.uploadBtn}
          </button>
          <button
            type="button"
            className={`st-cc-act-btn${recording ? " recording" : ""}`}
            disabled={busy}
            onClick={() => void toggleRecording()}
          >
            {recording ? `${copy.stopRecBtn} (${recSec.toFixed(1)}s)` : copy.recordBtn}
          </button>
          <button
            type="button"
            className="st-cc-act-btn"
            disabled={busy || recording}
            onClick={() => void handleNewTemplate()}
          >
            {copy.templateBtn}
          </button>
        </div>
      </div>

      {sourceClip && trimOpen && (
        <MediaTrimEditor
          clip={sourceClip}
          species={species}
          copy={copy}
          busy={busy}
          onChangeRange={(startSec, endSec) =>
            setSourceClip((prev) => (prev ? { ...prev, startSec, endSec } : null))
          }
          onCloneSlice={() => void handleCloneTrimmedClip()}
          onClose={() => setTrimOpen(false)}
        />
      )}

      {sourceClip && !trimOpen && (
        <div className="st-cc-retrim-row">
          <button type="button" className="st-cc-mini-btn" onClick={() => setTrimOpen(true)}>
            ✂ {copy.trimReopen} ({sourceClip.startSec.toFixed(1)}–{sourceClip.endSec.toFixed(1)}s)
          </button>
        </div>
      )}

      {error && <p className="st-cc-error">{error}</p>}
      {diagText && <p className="st-cc-diag">{diagText}</p>}

      {decodeReport && (
        <div className="st-decode-box">
          <div className="st-decode-head">
            <span className="st-decode-title">{copy.decodeTitle}</span>
            <div className="st-decode-mode-tabs">
              <button
                type="button"
                className={`st-cc-mini-btn${!decodeFunMode ? " active-tab" : ""}`}
                onClick={() => setDecodeFunMode(false)}
              >
                {copy.decodeScienceMode}
              </button>
              <button
                type="button"
                className={`st-cc-mini-btn${decodeFunMode ? " active-tab" : ""}`}
                onClick={() => setDecodeFunMode(true)}
              >
                {copy.decodeFunMode}
              </button>
            </div>
          </div>
          <p className="st-decode-acoustic">{decodeReport.acousticSummary[uiLang]}</p>
          {decodeReport.defensiveCaution && <p className="st-cc-error">{copy.decodeWelfareAlert}</p>}
          <div className="st-decode-matches">
            {decodeReport.matches.map((m, idx) => (
              <div key={idx} className="st-decode-row">
                <div className="st-decode-row-top">
                  <span className="st-decode-lbl">
                    {decodeFunMode ? m.playfulLine[uiLang] : m.label[uiLang]}
                  </span>
                  <span className="st-decode-pct">{Math.round(m.confidence * 100)}%</span>
                </div>
                <div className="st-decode-bar-bg">
                  <div className="st-decode-bar-fill" style={{ width: `${Math.round(m.confidence * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="st-decode-replies">
            <span className="st-decode-reply-lbl">{copy.decodeReplyTitle}</span>
            <div className="st-pet-react-pills">
              {decodeReport.safeReplies.map((id) => {
                const entry = ethogramById(id);
                if (!entry) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className="st-pet-react-btn"
                    onClick={() => {
                      const pitchScale = activePack?.body.pitchScale ?? 1.0;
                      const mod = modulateEthogramKeys(entry.keys, entry.speciesId, 0.5, 0.5, pitchScale);
                      trackEvent("pet_xray_reply_play", { ethogram_id: id, species_id: entry.speciesId });
                      playCustomCall({
                        id: `reply:${id}`,
                        keys: mod.keys,
                        pitchRef: Math.round(entry.pitchRef * Math.max(0.55, Math.min(1.78, pitchScale))),
                      });
                    }}
                  >
                    {entry.emoji} {entry.name[uiLang]}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="st-cc-hint">{decodeReport.disclaimer[uiLang]}</p>
        </div>
      )}

      {/* 3. Saved Clone Packs Strip */}
      <div className="st-cc-pack-strip">
        <button
          type="button"
          className={`st-cc-pack-chip${activePack === null ? " active" : ""}`}
          onClick={() => activatePack(null)}
        >
          {copy.defaultBody}
        </button>
        {packs.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`st-cc-pack-chip${activePack?.id === p.id ? " active" : ""}`}
            onClick={() => activatePack(p)}
          >
            <span aria-hidden="true">{copy.species[p.speciesId].emoji}</span>
            <span>{p.name}</span>
          </button>
        ))}
      </div>

      {!activePack ? null : (
        <div className="st-cc-active">
          <div className="st-cc-active-bar">
            <span className="st-cc-badge">{copy.activeBodyBadge}</span>
            <div className="st-cc-active-utils">
              <input
                ref={fuseInputRef}
                type="file"
                accept="audio/*,video/*,.mp4,.mov,.webm,.m4v,.m4a,.wav,.mp3,.ogg"
                className="st-cc-file-hidden"
                onChange={(e) => void handleFuseSecondSample(e)}
              />
              <button
                type="button"
                className="st-cc-mini-btn"
                disabled={busy}
                onClick={() => fuseInputRef.current?.click()}
              >
                {copy.fuseSampleBtn}
              </button>
              <a
                className="st-cc-mini-btn st-star-pill"
                href="https://github.com/babysor/UniThroat"
                target="_blank"
                rel="noreferrer"
                onClick={() => trackEvent("outbound_github_click", { target: "star" })}
              >
                {copy.starBtn}
              </a>
              <a
                className="st-cc-mini-btn"
                href="https://github.com/babysor/UniThroat/issues/1044"
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: "none" }}
                onClick={() => trackEvent("outbound_github_click", { target: "showcase" })}
              >
                {copy.showcaseBtn}
              </a>
              <button type="button" className="st-cc-mini-btn" onClick={() => handleExportJson(activePack)}>
                {copy.exportJson}
              </button>
              <button type="button" className="st-cc-mini-btn danger" onClick={() => void handleDeletePack(activePack.id)}>
                {copy.deleteClone}
              </button>
            </div>
          </div>

          {/* 4. Play Cloned Call + Musical Transpose Audition */}
          <div className="st-cc-play-row">
            <button
              type="button"
              className={`st-call-btn${isPlayingClone ? " playing" : ""}`}
              onClick={() => {
                if (isPlayingClone) engine.stopCall();
                else {
                  if (creature !== activePack.speciesId) setCreature(activePack.speciesId);
                  setCreatureBody(activePack.body, activePack.speciesId);
                  playCustomCall(activePack.call);
                }
              }}
            >
              {isPlayingClone ? copy.stop : copy.playClone}
            </button>
            <div className="st-cc-transpose" role="group" aria-label={copy.transposeLabel}>
              {transposeSteps.map((st) => (
                <button
                  key={st}
                  type="button"
                  className="st-cc-st-btn"
                  onClick={() => {
                    if (creature !== activePack.speciesId) setCreature(activePack.speciesId);
                    setCreatureBody(activePack.body, activePack.speciesId);
                    const targetHz = activePack.call.pitchRef * Math.pow(2, st / 12);
                    playCustomCall(activePack.call, targetHz);
                  }}
                >
                  {st === 0 ? "0" : st > 0 ? `+${st}` : st}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Collapsible Curve Editor + Body / EQ Sculpting (clean by default!) */}
          <button
            type="button"
            className="st-cc-finetune-toggle"
            aria-expanded={showFineTune}
            onClick={() => setShowFineTune((v) => !v)}
          >
            <span>
              {uiLang === "zh"
                ? showFineTune
                  ? "收起曲线与声道微调"
                  : "🎛 展开曲线编辑与声道微调"
                : uiLang === "ja"
                  ? showFineTune
                    ? "カーブ・声道調整を閉じる"
                    : "🎛 カーブ編集・声道微調整を開く"
                  : showFineTune
                    ? "Hide Curve & Body Fine-Tune"
                    : "🎛 Curve Editor & Body Fine-Tune"}
            </span>
            <span>{showFineTune ? "▴" : "▾"}</span>
          </button>

          {showFineTune && (
            <>
              <CallTimelineEditor
                pack={activePack}
                copy={copy}
                onChange={(keys, dur) =>
                  updateActivePack((p) => ({ ...p, call: { ...p.call, keys, duration: dur } }), false)
                }
                onCommit={(keys, dur) =>
                  updateActivePack((p) => ({ ...p, call: { ...p.call, keys, duration: dur } }), true)
                }
              />

              {/* 6. Live Individual Body / Timbre Sliders */}
              <div className="st-cc-body-box">
            <div className="st-cc-body-head">
              <span className="st-cc-editor-title">{copy.bodyTitle}</span>
              <button
                type="button"
                className="st-cc-mini-btn"
                onClick={() => updateBodyField(defaultCreatureBody())}
              >
                {copy.resetBody}
              </button>
            </div>
            <div className="st-cc-body-grid">
              <label className="st-creature-param-row">
                <div className="st-creature-param-head">
                  <span>{copy.tractScale}</span>
                  <span className="st-rate-val">{activePack.body.tractScale.toFixed(2)}×</span>
                </div>
                <input
                  className="st-slider"
                  type="range"
                  min={0.38}
                  max={1.55}
                  step={0.01}
                  value={activePack.body.tractScale}
                  style={{ "--pct": `${((activePack.body.tractScale - 0.38) / 1.17) * 100}%` } as React.CSSProperties}
                  onChange={(e) => updateBodyField({ tractScale: Number(e.target.value) })}
                />
              </label>

              {activePack.speciesId !== "songbird" && (
                <label className="st-creature-param-row">
                  <div className="st-creature-param-head">
                    <span>{copy.muzzleRatio}</span>
                    <span className="st-rate-val">{(activePack.body.muzzleRatio ?? 1.0).toFixed(2)}×</span>
                  </div>
                  <input
                    className="st-slider"
                    type="range"
                    min={0.62}
                    max={1.25}
                    step={0.01}
                    value={activePack.body.muzzleRatio ?? 1.0}
                    style={{ "--pct": `${(((activePack.body.muzzleRatio ?? 1.0) - 0.62) / 0.63) * 100}%` } as React.CSSProperties}
                    onChange={(e) => updateBodyField({ muzzleRatio: Number(e.target.value) })}
                  />
                </label>
              )}

              <label className="st-creature-param-row">
                <div className="st-creature-param-head">
                  <span>{copy.pitchScale}</span>
                  <span className="st-rate-val">{activePack.body.pitchScale.toFixed(2)}×</span>
                </div>
                <input
                  className="st-slider"
                  type="range"
                  min={0.45}
                  max={2.1}
                  step={0.01}
                  value={activePack.body.pitchScale}
                  style={{ "--pct": `${((activePack.body.pitchScale - 0.45) / 1.65) * 100}%` } as React.CSSProperties}
                  onChange={(e) => updateBodyField({ pitchScale: Number(e.target.value) })}
                />
              </label>

              <label className="st-creature-param-row">
                <div className="st-creature-param-head">
                  <span>{copy.brightness}</span>
                  <span className="st-rate-val">
                    {activePack.body.brightnessDb >= 0 ? "+" : ""}
                    {activePack.body.brightnessDb.toFixed(1)} dB
                  </span>
                </div>
                <input
                  className="st-slider"
                  type="range"
                  min={-6}
                  max={6}
                  step={0.2}
                  value={activePack.body.brightnessDb}
                  style={{ "--pct": `${((activePack.body.brightnessDb + 6) / 12) * 100}%` } as React.CSSProperties}
                  onChange={(e) => updateBodyField({ brightnessDb: Number(e.target.value) })}
                />
              </label>

              {activePack.speciesId !== "songbird" && (
                <>
                  <label className="st-creature-param-row">
                    <div className="st-creature-param-head">
                      <span>{copy.nasalBias}</span>
                      <span className="st-rate-val">
                        {(activePack.body.nasalBias ?? 0) >= 0 ? "+" : ""}
                        {(activePack.body.nasalBias ?? 0).toFixed(2)}
                      </span>
                    </div>
                    <input
                      className="st-slider"
                      type="range"
                      min={-0.3}
                      max={0.55}
                      step={0.01}
                      value={activePack.body.nasalBias ?? 0}
                      style={{ "--pct": `${(((activePack.body.nasalBias ?? 0) + 0.3) / 0.85) * 100}%` } as React.CSSProperties}
                      onChange={(e) => updateBodyField({ nasalBias: Number(e.target.value) })}
                    />
                  </label>

                  <label className="st-creature-param-row">
                    <div className="st-creature-param-head">
                      <span>{copy.softness}</span>
                      <span className="st-rate-val">
                        {(activePack.body.softness ?? 0) >= 0 ? "+" : ""}
                        {(activePack.body.softness ?? 0).toFixed(2)}
                      </span>
                    </div>
                    <input
                      className="st-slider"
                      type="range"
                      min={-0.35}
                      max={0.4}
                      step={0.01}
                      value={activePack.body.softness ?? 0}
                      style={{ "--pct": `${(((activePack.body.softness ?? 0) + 0.35) / 0.75) * 100}%` } as React.CSSProperties}
                      onChange={(e) => updateBodyField({ softness: Number(e.target.value) })}
                    />
                  </label>
                </>
              )}

              <label className="st-creature-param-row">
                <div className="st-creature-param-head">
                  <span>{copy.roughness}</span>
                  <span className="st-rate-val">
                    {activePack.body.roughnessBias >= 0 ? "+" : ""}
                    {activePack.body.roughnessBias.toFixed(2)}
                  </span>
                </div>
                <input
                  className="st-slider"
                  type="range"
                  min={-0.35}
                  max={0.4}
                  step={0.01}
                  value={activePack.body.roughnessBias}
                  style={{ "--pct": `${((activePack.body.roughnessBias + 0.35) / 0.75) * 100}%` } as React.CSSProperties}
                  onChange={(e) => updateBodyField({ roughnessBias: Number(e.target.value) })}
                />
              </label>
            </div>

            {/* 6-Band Bounded Timbre EQ */}
            <div className="st-cc-eq-block">
              <span className="st-cc-eq-label">{copy.eqLabel}</span>
              <div className="st-cc-eq-grid">
                {CREATURE_EQ_BANDS_HZ.map((hz, bi) => {
                  const g = activePack.body.eqGainsDb[bi] ?? 0;
                  return (
                    <label key={hz} className="st-cc-eq-col">
                      <span className="st-cc-eq-val">{g >= 0 ? `+${g.toFixed(1)}` : g.toFixed(1)}</span>
                      <input
                        className="st-slider st-cc-eq-slider"
                        type="range"
                        min={-5}
                        max={5}
                        step={0.2}
                        value={g}
                        style={{ "--pct": `${((g + 5) / 10) * 100}%` } as React.CSSProperties}
                        onChange={(e) => {
                          const nextEq = [...activePack.body.eqGainsDb] as [number, number, number, number, number, number];
                          nextEq[bi] = Number(e.target.value);
                          updateBodyField({ eqGainsDb: nextEq });
                        }}
                      />
                      <span className="st-cc-eq-hz">{hz >= 1000 ? `${(hz / 1000).toFixed(1)}k` : hz}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
          </>
          )}
        </div>
      )}
    </section>
  );
}
