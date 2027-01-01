import { useEffect, useRef, useState } from "react";
import "./studio.css";
import type { Stream } from "../wasm/utClean.ts";
import { useUiLang, type UiLang } from "../ui/i18n.ts";
import { stopRouteAAudio } from "./audioControl.ts";
import { Anatomy } from "./Anatomy.tsx";
import { Mimic, type StudySpeed } from "./Mimic.tsx";
import { PlanEditor } from "./PlanEditor.tsx";
import { Tract, staticFrame } from "./Tract.tsx";
import { applyPhysicalWhisper, makeStream, preview } from "./drive.ts";
import { textPlan } from "./english.ts";
import { openMicStream } from "./mic.ts";
import { DEFAULT_C1_SEED, models, type OrtPipeline } from "./ortPipeline.ts";
import { DEFAULT_TRANSFORM, applyPlanTransform, defaultPlan, isDefaultTransform, sampleIPA, startFrame, type Plan, type PlanTransform } from "./plan.ts";
import { lengthSeconds, useTransport } from "./transport.ts";
import { loadVoiceCard, syntheticCard, voiceManifest, type VoiceAssetCard } from "./voiceCards.ts";
import { downloadBlob, renderStreamWav } from "./wav.ts";

const STUDIO_COPY: Record<UiLang, {
  modes: [string, string];
  loading: string;
  onDevice: string;
  onDeviceTitle: string;
  script: string;
  scriptHint: string;
  scriptPreviewHint: string;
  scriptPlaceholder: string;
  update: string;
  voices: string;
  voicesCloneHint: string;
  voicesChooseHint: string;
  cloneVoice: string;
  cloneSubWide: string;
  cloneSubShort: string;
  cloneTitle: string;
  cloneMeta: string;
  cloneNamePlaceholder: string;
  recordMic: string;
  stopMic: string;
  micWaiting: string;
  cloneDrop: string;
  cloneReady: (name: string) => string;
  cloneBadge: string;
  deleteClone: string;
  speak: string;
  replay: string;
  study: (spd: number) => string;
  stop: string;
  anatomyLab: string;
  planning: string;
  rendering: string;
  enrolling: string;
  analyzing: string;
  micEmpty: string;
}> = {
  en: {
    modes: ["Text to Speech", "Voice X-Ray"],
    loading: "Loading physical vocal tract…",
    onDevice: "On device",
    onDeviceTitle: "Your voice stays on this device",
    script: "Script",
    scriptHint: "English · IPA",
    scriptPreviewHint: "English · Physical preview",
    scriptPlaceholder: "Type English text or IPA to synthesize…",
    update: "Update",
    voices: "Voices",
    voicesCloneHint: "Clone from 3–10 s of audio",
    voicesChooseHint: "Choose a voice",
    cloneVoice: "Clone Voice",
    cloneSubWide: "Drop 3–10 s WAV / MP3 or record mic",
    cloneSubShort: "3–10 s audio",
    cloneTitle: "Clone a voice",
    cloneMeta: "3–10 s · On device",
    cloneNamePlaceholder: "Voice label (optional)",
    recordMic: "Record mic",
    stopMic: "Stop mic",
    micWaiting: "Mic…",
    cloneDrop: "Drop 3–10 s WAV / MP3 or click to browse",
    cloneReady: (name) => `${name} is ready`,
    cloneBadge: "Clone",
    deleteClone: "Remove cloned voice",
    speak: "Speak",
    replay: "Replay",
    study: (spd) => `Study ${spd}×`,
    stop: "Stop",
    anatomyLab: "Anatomy Lab",
    planning: "Planning speech…",
    rendering: "Rendering vocal tract…",
    enrolling: "Enrolling voice…",
    analyzing: "Analyzing vocal-tract motion…",
    micEmpty: "Recording was empty. Please speak for 3–10 seconds.",
  },
  zh: {
    modes: ["文本朗读", "声道透视"],
    loading: "正在加载 3D 物理声道…",
    onDevice: "纯本地运行",
    onDeviceTitle: "所有声音仅在本地设备处理，不上传云端",
    script: "朗读文本",
    scriptHint: "英文 · IPA 音标",
    scriptPreviewHint: "英文 · 物理预览",
    scriptPlaceholder: "输入英文句子或 IPA 音标…",
    update: "更新",
    voices: "音色库",
    voicesCloneHint: "支持 3–10 秒音频本地克隆",
    voicesChooseHint: "选择音色",
    cloneVoice: "克隆音色",
    cloneSubWide: "拖入 3–10 秒 WAV / MP3 或麦克风录音",
    cloneSubShort: "3–10 秒录音",
    cloneTitle: "克隆人声",
    cloneMeta: "3–10 秒 · 纯本地",
    cloneNamePlaceholder: "音色名称（可选）",
    recordMic: "麦克风录音",
    stopMic: "停止录音",
    micWaiting: "连接麦克风…",
    cloneDrop: "拖入 3–10 秒 WAV / MP3 或点击选择文件",
    cloneReady: (name) => `${name} 已就绪`,
    cloneBadge: "克隆",
    deleteClone: "删除克隆音色",
    speak: "朗读",
    replay: "重播",
    study: (spd) => `慢放 ${spd}×`,
    stop: "停止",
    anatomyLab: "解剖实验室",
    planning: "正在规划韵律…",
    rendering: "正在渲染物理声道…",
    enrolling: "正在提取音色卡…",
    analyzing: "正在反演声道运动…",
    micEmpty: "未录到有效声音，请录制 3–10 秒清晰人声。",
  },
  ja: {
    modes: ["テキスト読み上げ", "声道 X-Ray"],
    loading: "3D 物理声道を読み込み中…",
    onDevice: "オンデバイス",
    onDeviceTitle: "音声は端末内のみで処理されます",
    script: "テキスト",
    scriptHint: "英語 · IPA",
    scriptPreviewHint: "英語 · 物理プレビュー",
    scriptPlaceholder: "英語テキストまたは IPA を入力…",
    update: "更新",
    voices: "ボイス",
    voicesCloneHint: "3〜10 秒の音声でローカル複製",
    voicesChooseHint: "ボイスを選択",
    cloneVoice: "音声クローン",
    cloneSubWide: "3〜10 秒の WAV / MP3 をドロップまたは録音",
    cloneSubShort: "3〜10 秒の音声",
    cloneTitle: "ボイスを複製",
    cloneMeta: "3〜10 秒 · ローカル",
    cloneNamePlaceholder: "ボイス名（任意）",
    recordMic: "マイク録音",
    stopMic: "録音停止",
    micWaiting: "マイク…",
    cloneDrop: "3〜10 秒の WAV / MP3 をドロップまたは選択",
    cloneReady: (name) => `${name} の準備ができました`,
    cloneBadge: "複製",
    deleteClone: "複製ボイスを削除",
    speak: "話す",
    replay: "再生",
    study: (spd) => `スロー ${spd}×`,
    stop: "停止",
    anatomyLab: "解剖ラボ",
    planning: "韻律を計算中…",
    rendering: "声道をレンダリング中…",
    enrolling: "声質を抽出中…",
    analyzing: "声道の動きを解析中…",
    micEmpty: "録音データが空です。3〜10 秒話してください。",
  },
};

const initialText = "I've been waiting for you.";
const neutral = syntheticCard();
const reference = makeStream(preview(defaultPlan("ə"), neutral, neutral.profile_u));

type Resources = { voices: VoiceAssetCard[]; pipeline: OrtPipeline | null };
type Speech = { card: VoiceAssetCard; plan: Plan; initialPlan: Plan; transform: PlanTransform; profile: Float32Array; text: string; planned: boolean };
type Recording = {
  name: string;
  originalUrl: string;
  input: Awaited<ReturnType<OrtPipeline["decode"]>>;
  original: Awaited<ReturnType<OrtPipeline["analyze"]>>;
  profile: Float32Array;
};
type RenderedStream = { source: Speech | Recording; stream: Stream };

interface SavedSession {
  voiceList: VoiceAssetCard[];
  lastCloned: VoiceAssetCard | null;
  mimic: boolean;
  showLabels: boolean;
  studySpeed: StudySpeed;
  text: string;
  speech: Speech;
  clip?: Recording;
  selected: number;
  rendered?: RenderedStream;
  seed: number;
}

// Persist loaded ONNX pipeline, voice asset cards, and active studio session across top-level tab switches
let resourcesCache: Resources | null = null;
let resourcesPromise: Promise<Resources> | null = null;
let sessionCache: SavedSession | null = null;
const sharedStreamCache = new WeakMap<Speech | Recording, Stream>();

function loadResources(): Promise<Resources> {
  if (resourcesCache) return Promise.resolve(resourcesCache);
  if (!resourcesPromise) {
    const cards = voiceManifest().then(entries => Promise.all(entries.map(loadVoiceCard)));
    resourcesPromise = Promise.all([cards, models()])
      .then(([voices, pipeline]) => {
        const res = { voices, pipeline };
        resourcesCache = res;
        return res;
      })
      .catch(err => {
        resourcesPromise = null;
        throw err;
      });
  }
  return resourcesPromise;
}

function VoiceCard({
  voice,
  selected,
  choose,
  onDelete,
  cloneBadge,
  deleteTitle,
}: {
  voice: VoiceAssetCard;
  selected: boolean;
  choose: () => void;
  onDelete?: () => void;
  cloneBadge: string;
  deleteTitle: string;
}) {
  return (
    <div className={`st-voice-card-wrap${voice.cloned ? " cloned" : ""}`}>
      <button
        type="button"
        className={`st-voice-card${selected ? " active" : ""}${voice.cloned ? " cloned" : ""}`}
        aria-pressed={selected}
        onClick={choose}
        title={`${voice.label} · ${voice.is_female ? "Female" : "Male"} · ${Math.round(voice.f0_med_hz)} Hz${voice.cloned ? ` · ${cloneBadge}` : ""}`}
      >
        <div className="st-voice-top">
          <span className="st-voice-name">{voice.label}</span>
          <span className={`st-voice-dot${selected ? " on" : ""}`} aria-hidden="true" />
        </div>
        <div className="st-voice-meta">
          <span className="st-voice-tag">{voice.is_female ? "F" : "M"}</span>
          <span className="st-voice-hz">{Math.round(voice.f0_med_hz)} Hz</span>
          {voice.cloned && <span className="st-voice-badge">{cloneBadge}</span>}
        </div>
      </button>
      {voice.cloned && onDelete && (
        <button
          type="button"
          className="st-voice-del-btn"
          aria-label={deleteTitle}
          title={deleteTitle}
          onClick={e => {
            e.stopPropagation();
            onDelete();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}

function labelFromFile(filename: string, cloneCount: number): string {
  const stem = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!stem) return `Voice ${cloneCount + 1}`;
  const clean = stem.length > 16 ? stem.slice(0, 16).trim() : stem;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function CloneDrawer({
  busy,
  cloneCount,
  lastCloned,
  onEnroll,
  onClose,
  stop,
  report,
  copy,
}: {
  busy: boolean;
  cloneCount: number;
  lastCloned: VoiceAssetCard | null;
  onEnroll: (audio: Blob, name: string, fromMic?: boolean) => Promise<boolean>;
  onClose: () => void;
  stop: () => void;
  report: (error: string) => void;
  copy: (typeof STUDIO_COPY)[UiLang];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const active = useRef(true);
  const [label, setLabel] = useState("");
  const labelRef = useRef(label);
  labelRef.current = label;
  const [dragging, setDragging] = useState(false);
  const [recording, setRecording] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      recorder.current?.stream.getTracks().forEach(t => t.stop());
    };
  }, []);

  async function submitFile(file: File) {
    const customName = labelRef.current.trim() || labelFromFile(file.name, cloneCount);
    const ok = await onEnroll(file, customName);
    if (ok && active.current) setLabel("");
  }

  async function toggleRecord() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    stop();
    setAsking(true);
    let mic: MediaStream | undefined;
    try {
      mic = await openMicStream();
      if (!active.current) {
        mic.getTracks().forEach(t => t.stop());
        return;
      }
      const rec = recorder.current = new MediaRecorder(mic);
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
      rec.onerror = () => {
        rec.stream.getTracks().forEach(t => t.stop());
        if (active.current) {
          setRecording(false);
          report("Microphone recording failed.");
        }
      };
      rec.onstop = () => {
        rec.stream.getTracks().forEach(t => t.stop());
        if (!active.current) return;
        setRecording(false);
        const blob = new Blob(chunks, { type: rec.mimeType });
        if (blob.size === 0) {
          report(copy.micEmpty);
          return;
        }
        const customName = labelRef.current.trim() || `Mic Voice ${cloneCount + 1}`;
        void onEnroll(blob, customName, true).then(ok => {
          if (ok && active.current) setLabel("");
        });
      };
      rec.start();
      setRecording(true);
    } catch (e) {
      mic?.getTracks().forEach(t => t.stop());
      if (active.current) report("Microphone unavailable. " + e);
    } finally {
      setAsking(false);
    }
  }

  const disabled = busy || asking;
  return (
    <div className="st-clone-drawer" role="region" aria-label={copy.cloneVoice}>
      <div className="st-clone-head">
        <div className="st-clone-title">
          <span>{copy.cloneTitle}</span>
          <span className="mono">{copy.cloneMeta}</span>
        </div>
        <button type="button" className="st-clone-close" aria-label="Close voice cloning" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="st-clone-controls">
        <input
          type="text"
          className="st-clone-name"
          aria-label="Cloned voice name"
          placeholder={copy.cloneNamePlaceholder}
          maxLength={24}
          value={label}
          disabled={disabled}
          onChange={e => setLabel(e.target.value)}
        />
        <button
          type="button"
          className={`st-chip st-clone-mic${recording ? " on recording" : ""}`}
          disabled={disabled}
          aria-pressed={recording}
          onClick={toggleRecord}
        >
          <i className="st-rec-dot" aria-hidden="true" />
          <span>{recording ? copy.stopMic : asking ? copy.micWaiting : copy.recordMic}</span>
        </button>
      </div>

      <input
        ref={fileRef}
        hidden
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm"
        aria-label="Upload voice sample"
        disabled={disabled || recording}
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) void submitFile(f);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className={`st-clone-drop${dragging ? " over" : ""}`}
        disabled={disabled || recording}
        onClick={() => fileRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files[0];
          if (f && !disabled && !recording) void submitFile(f);
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
        </svg>
        <span>{copy.cloneDrop}</span>
      </button>

      {lastCloned && (
        <div className="st-clone-preview" role="status">
          <span className="st-live-dot" aria-hidden="true" />
          <span className="st-clone-prev-name">{copy.cloneReady(lastCloned.label)}</span>
          <span className="st-voice-tag">{lastCloned.is_female ? "F" : "M"}</span>
          <span className="mono">{Math.round(lastCloned.f0_med_hz)} Hz</span>
        </div>
      )}
    </div>
  );
}

function profileChanged(a: Float32Array, b: Float32Array) {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-4) return true;
  return false;
}

export interface EmbeddedStudioProps {
  labOpen: boolean;
  onLabOpenChange: (open: boolean) => void;
  onHasEditsChange?: (hasEdits: boolean) => void;
  initialMimic?: boolean;
}

export function StudioApp({ embedded }: { embedded?: EmbeddedStudioProps } = {}) {
  const uiLang = useUiLang();
  const [resources, setResources] = useState<Resources | null>(() => resourcesCache);
  const [error, report] = useState("");
  useEffect(() => {
    if (resources) return;
    let active = true;
    loadResources()
      .then(res => { if (active) setResources(res); })
      .catch(e => { if (active) report(String(e)); });
    return () => { active = false; };
  }, [resources]);
  return resources ? <Studio {...resources} embedded={embedded}/> :
    <div className={`ut-clean-root studio${embedded ? " studio-embed" : ""} studio-loading`} role="status">
      {error || STUDIO_COPY[uiLang].loading}
    </div>;
}

function ModeTabs({
  mimic,
  busy,
  labels,
  onSwitch,
}: {
  mimic: boolean;
  busy: boolean;
  labels: [string, string];
  onSwitch: (next: boolean) => void;
}) {
  return (
    <nav className="st-mode-tabs" role="tablist" aria-label="Studio mode">
      {labels.map((mode, i) => (
        <button
          role="tab"
          id={"mode-" + i}
          key={i}
          type="button"
          className={`st-mode-tab${mimic === !!i ? " on" : ""}`}
          aria-selected={mimic === !!i}
          aria-controls="workspace"
          disabled={busy}
          onClick={() => onSwitch(!!i)}
          onKeyDown={e => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              onSwitch(!mimic);
              document.getElementById("mode-" + (1 - i))?.focus();
            }
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
            <path d={i
              ? "M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6"
              : "M2 10v4M6 6v12M10 3v18M14 7v10M18 5v14M22 10v4"}/>
          </svg>
          <span>{mode}</span>
        </button>
      ))}
    </nav>
  );
}

function Studio({ voices, pipeline, embedded }: Resources & { embedded?: EmbeddedStudioProps }) {
  const uiLang = useUiLang();
  const copy = STUDIO_COPY[uiLang];
  const tts = pipeline?.files.c1 && pipeline.files.c2 ? pipeline : null;
  const analyzer = pipeline?.files.b2 ? pipeline : null;
  const cfg = tts?.files.c1.default_cfg_scale ?? 2.0;
  const canClone = Boolean(tts?.supportsCloning);

  const [voiceList, setVoiceList] = useState<VoiceAssetCard[]>(() => sessionCache?.voiceList ?? voices);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [lastCloned, setLastCloned] = useState<VoiceAssetCard | null>(() => sessionCache?.lastCloned ?? null);
  const [mimic, setMimic] = useState<boolean>(() => sessionCache?.mimic ?? (embedded?.initialMimic ?? new URLSearchParams(location.search).get("sub") === "mimic"));
  const [localLabOpen, setLocalLabOpen] = useState(false);
  const labOpen = embedded ? embedded.labOpen : localLabOpen;
  const setLabOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(labOpen) : next;
    if (embedded) embedded.onLabOpenChange(resolved);
    else setLocalLabOpen(resolved);
  };
  const [showLabels, setShowLabels] = useState<boolean>(() => sessionCache?.showLabels ?? false);
  const [studySpeed, setStudySpeed] = useState<StudySpeed>(() => sessionCache?.studySpeed ?? 1);
  const [slowPlaying, setSlowPlaying] = useState(false);
  const [text, setText] = useState<string>(() => sessionCache?.text ?? initialText);
  const [speech, setSpeech] = useState<Speech>(() => {
    if (sessionCache?.speech) return sessionCache.speech;
    const base = defaultPlan(sampleIPA);
    return {
      card: voices[0], profile: voices[0].profile_u, plan: base, initialPlan: base,
      transform: DEFAULT_TRANSFORM, text: initialText, planned: !tts,
    };
  });
  const [exporting, setExporting] = useState(false);
  const [clip, setClip] = useState<Recording | undefined>(() => sessionCache?.clip);
  const [selected, select] = useState<number>(() => sessionCache?.selected ?? 3);
  const [busy, setBusy] = useState<string>(() => (tts && !sessionCache?.speech.planned ? copy.planning : ""));
  const [rendering, setRendering] = useState(false);
  const [renderStatus, setRenderStatus] = useState("");
  const [error, report] = useState("");
  const [rendered, setRendered] = useState<RenderedStream | undefined>(() => sessionCache?.rendered);
  const seedRef = useRef(sessionCache?.seed ?? DEFAULT_C1_SEED);
  const transport = useTransport(report);
  const autoplay = useRef(false);
  const queue = useRef(Promise.resolve());
  const opSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const slowPosRef = useRef(0);
  const source = mimic ? clip : speech;
  const stream = rendered && rendered.source === source ? rendered.stream : undefined;
  const visualStream = stream ?? (mimic ? undefined : rendered?.stream) ?? reference;
  const dirty = text !== speech.text;
  const baseProfile = mimic ? (clip?.original.profile ?? neutral.profile_u) : speech.card.profile_u;
  const activeProfile = source?.profile ?? neutral.profile_u;
  const hasEdits = profileChanged(activeProfile, baseProfile);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    embedded?.onHasEditsChange?.(hasEdits);
  }, [embedded, hasEdits]);

  useEffect(() => {
    sessionCache = {
      voiceList,
      lastCloned,
      mimic,
      showLabels,
      studySpeed,
      text,
      speech,
      clip,
      selected,
      rendered,
      seed: seedRef.current,
    };
  }, [voiceList, lastCloned, mimic, showLabels, studySpeed, text, speech, clip, selected, rendered]);

  function stop() {
    autoplay.current = false;
    setSlowPlaying(false);
    stopRouteAAudio();
    transport.stop();
    report("");
  }

  useEffect(() => () => {
    autoplay.current = false;
    stopRouteAAudio();
    transport.stop();
  }, []);

  async function planSpeech(card: VoiceAssetCard, play = false, seed = DEFAULT_C1_SEED) {
    stop();
    const seq = ++opSeqRef.current;
    setBusy(copy.planning);
    try {
      const base = await textPlan(text);
      if (!mountedRef.current || seq !== opSeqRef.current) return;
      const plan = tts
        ? await tts.prosody(
            base,
            card,
            await tts.recommendedNfe(),
            cfg,
            msg => { if (mountedRef.current && seq === opSeqRef.current) setBusy(msg); },
            seed,
          )
        : base;
      if (!mountedRef.current || seq !== opSeqRef.current) return;
      autoplay.current = play;
      select(Math.max(0, plan.phones.findIndex(p => p.stress === 1)));
      setRendering(true);
      setRenderStatus(tts ? copy.rendering : "");
      setSpeech(prev => ({
        card, plan, initialPlan: plan, transform: DEFAULT_TRANSFORM, text, planned: true,
        profile: card === prev.card ? prev.profile : card.profile_u,
      }));
    } catch (e) {
      if (mountedRef.current && seq === opSeqRef.current) report(String(e));
    } finally {
      if (mountedRef.current && seq === opSeqRef.current) setBusy("");
    }
  }

  async function enrollVoice(audio: Blob, name: string, fromMic = false): Promise<boolean> {
    if (!tts?.supportsCloning) return false;
    stop();
    const seq = ++opSeqRef.current;
    setBusy(copy.enrolling);
    let enrolled: VoiceAssetCard;
    try {
      const cloneCount = voiceList.filter(v => v.cloned).length;
      const finalName = name.trim() || `Voice ${cloneCount + 1}`;
      enrolled = await tts.enroll(audio, finalName, msg => { if (mountedRef.current && seq === opSeqRef.current) setBusy(msg); }, fromMic);
      if (!mountedRef.current || seq !== opSeqRef.current) return false;
      setVoiceList(prev => [...prev, enrolled]);
      setLastCloned(enrolled);
      // Select enrolled voice immediately even if subsequent text planning fails
      setSpeech(prev => ({ ...prev, card: enrolled, profile: enrolled.profile_u, planned: false }));
    } catch (e) {
      if (mountedRef.current && seq === opSeqRef.current) {
        report(String(e));
        setBusy("");
      }
      return false;
    }
    await planSpeech(enrolled, false, DEFAULT_C1_SEED);
    return true;
  }

  function deleteClonedVoice(target: VoiceAssetCard) {
    if (!target.cloned) return;
    stop();
    setVoiceList(prev => prev.filter(v => v.card_id !== target.card_id));
    if (lastCloned?.card_id === target.card_id) setLastCloned(null);
    if (speech.card.card_id === target.card_id) {
      const fallback = voiceList.find(v => v.card_id !== target.card_id) ?? voices[0];
      if (fallback) {
        seedRef.current = DEFAULT_C1_SEED;
        void planSpeech(fallback, false, DEFAULT_C1_SEED);
      }
    }
  }

  async function analyze(file: Blob, name: string, play = true, fromMic = false) {
    if (!analyzer) return;
    stop();
    const seq = ++opSeqRef.current;
    setBusy(copy.analyzing);
    let originalUrl: string | null = null;
    try {
      const input = await analyzer.decode(await file.arrayBuffer(), fromMic);
      if (!mountedRef.current || seq !== opSeqRef.current) return;
      const original = await analyzer.analyze(input, new Float32Array(78), msg => {
        if (mountedRef.current && seq === opSeqRef.current) setBusy(msg);
      });
      if (!mountedRef.current || seq !== opSeqRef.current) return;
      originalUrl = URL.createObjectURL(file);
      const urlToKeep = originalUrl;
      autoplay.current = play;
      setShowLabels(true);
      setClip(prev => {
        if (prev?.originalUrl) URL.revokeObjectURL(prev.originalUrl);
        return { name, originalUrl: urlToKeep, input, original, profile: original.profile };
      });
    } catch (e) {
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      if (mountedRef.current && seq === opSeqRef.current) report(String(e));
    } finally {
      if (mountedRef.current && seq === opSeqRef.current) setBusy("");
    }
  }

  useEffect(() => {
    if (tts && !speech.planned) void planSpeech(speech.card, false, DEFAULT_C1_SEED);
  }, [tts]);

  useEffect(() => {
    if (!source) return;
    if (!("input" in source) && !source.planned) return;
    const cached = sharedStreamCache.get(source);
    if (cached) {
      setRendered({ source, stream: cached });
      setRendering(false);
      setRenderStatus("");
      return;
    }
    let current = true;
    setRendering(true);
    setRenderStatus("input" in source ? copy.analyzing : (tts ? copy.rendering : ""));
    report("");
    // Debounce rapid continuous edits (e.g. dragging Anatomy sliders or PlanEditor knots)
    const timer = window.setTimeout(() => {
      if (!current) return;
      queue.current = queue.current.then(async () => {
        if (!current) return;
        try {
          let next: Stream;
          if ("input" in source) {
            const { original, input, profile } = source;
            const planes = profile === original.profile ? original :
              await analyzer!.analyze(
                input,
                profile.map((x, i) => x - original.profile[i]),
                msg => { if (current) setRenderStatus(msg); },
              );
            if (!current) return;
            next = makeStream(planes, input.samples);
          } else {
            const { plan, transform, card, profile } = source;
            const effective = applyPlanTransform(plan, card, transform);
            const planes = tts
              ? await tts.render(effective, card, profile, msg => { if (current) setRenderStatus(msg); })
              : preview(effective, card, profile);
            if (!current) return;
            next = makeStream(applyPhysicalWhisper(planes, effective, transform.whisper));
          }
          sharedStreamCache.set(source, next);
          report("");
          setRendered({ source, stream: next });
        } catch (e) {
          if (current) { stop(); setRendered(undefined); report(String(e)); }
        } finally {
          if (current) { setRendering(false); setRenderStatus(""); }
        }
      });
    }, autoplay.current ? 0 : 120);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [source, analyzer, tts]);

  useEffect(() => {
    if (stream && (transport.playing || autoplay.current)) {
      autoplay.current = false;
      if (mimic && studySpeed < 1) {
        stopRouteAAudio();
        transport.stop();
        slowPosRef.current = 0;
        setSlowPlaying(true);
      } else {
        setSlowPlaying(false);
        stopRouteAAudio();
        transport.play(stream);
      }
    }
  }, [stream]);

  // Smooth slow-motion visual organ study loop (0.5x / 0.25x) in Voice X-Ray
  useEffect(() => {
    if (!slowPlaying || !mimic || !stream || studySpeed >= 1) return;
    const total = lengthSeconds(stream);
    if (total <= 0) { setSlowPlaying(false); return; }
    let raf = 0;
    let last = performance.now();
    slowPosRef.current = transport.seconds >= total ? 0 : transport.seconds;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      slowPosRef.current += dt * studySpeed;
      if (slowPosRef.current >= total) {
        slowPosRef.current = 0;
        transport.seek(stream, 0, false);
        setSlowPlaying(false);
        return;
      }
      transport.seek(stream, slowPosRef.current, false);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [slowPlaying, mimic, stream, studySpeed]);

  useEffect(() => {
    if (!labOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLabOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [labOpen]);

  function commitPlanEdit(next: Plan, nextTransform = speech.transform) {
    select(i => Math.max(0, Math.min(next.phones.length - 1, i)));
    setSpeech({ ...speech, plan: next, transform: nextTransform });
  }

  function resetAll() {
    select(i => Math.max(0, Math.min(speech.initialPlan.phones.length - 1, i)));
    setSpeech({ ...speech, plan: speech.initialPlan, transform: DEFAULT_TRANSFORM });
  }

  async function handleExportWav() {
    if (!stream || exporting) return;
    setExporting(true);
    report("");
    try {
      const blob = await renderStreamWav(stream);
      const rawName = mimic && clip ? `${clip.name}-mimic` : `unithroat-${speech.card.label}`;
      const safe = rawName.toLowerCase().replace(/[^a-z0-9-_]+/g, "-").replace(/^-+|-+$/g, "") || "unithroat";
      downloadBlob(blob, `${safe}.wav`);
    } catch (e) {
      report(String(e));
    } finally {
      setExporting(false);
    }
  }

  function switchMode(next: boolean) {
    if (next === mimic) return;
    stop();
    setLabOpen(false);
    setCloneOpen(false);
    setRendering(false);
    setRenderStatus("");
    setMimic(next);
  }

  function edit(profile: Float32Array) {
    if (mimic && clip) setClip({ ...clip, profile });
    else setSpeech({ ...speech, profile });
  }

  function togglePlayback() {
    if (transport.playing || slowPlaying) stop();
    else if (!mimic && dirty) {
      stopRouteAAudio();
      seedRef.current = DEFAULT_C1_SEED;
      void planSpeech(speech.card, true, seedRef.current);
    } else if (stream) {
      stopRouteAAudio();
      if (mimic && studySpeed < 1) {
        slowPosRef.current = transport.seconds;
        setSlowPlaying(true);
      } else {
        transport.play(stream);
      }
    }
  }

  function handleStudySpeed(next: StudySpeed) {
    setStudySpeed(next);
    if (!mimic || !stream) return;
    stopRouteAAudio();
    if (next < 1) {
      transport.pause();
      slowPosRef.current = transport.seconds;
      setSlowPlaying(true);
    } else {
      setSlowPlaying(false);
      transport.play(stream, transport.seconds);
    }
  }

  function handleUpdate() {
    const nextSeed = dirty ? DEFAULT_C1_SEED : seedRef.current + 1;
    seedRef.current = nextSeed;
    void planSpeech(speech.card, false, nextSeed);
  }

  const { plan, initialPlan, transform, card } = speech;
  const canReset = plan !== initialPlan || !isDefaultTransform(transform);
  const effectivePlan = applyPlanTransform(plan, card, transform);
  const playing = transport.playing || slowPlaying;
  const { seconds } = transport;
  const safeSelected = Math.max(0, Math.min(plan.phones.length - 1, selected));
  const index = !mimic && !seconds
    ? startFrame(effectivePlan, safeSelected) + Math.floor(effectivePlan.phones[safeSelected].frames / 2)
    : seconds * 200;
  const time = stream ? lengthSeconds(stream) : 0;
  const frame = transport.frame ?? staticFrame(visualStream, index);
  const statusText = error || busy || renderStatus || (rendering ? copy.rendering : "");
  const cloneWide = voiceList.length % 4 === 0;
  const cloneCount = voiceList.filter(v => v.cloned).length;

  return (
    <div className={`ut-clean-root studio${embedded ? " studio-embed" : ""} style-realistic`}>
      {/* ---- Standalone Top Bar (omitted when embedded inside Unified UniThroat Studio) ---- */}
      {!embedded && (
        <header className="st-bar">
          <div className="st-brand">
            <span className="st-title">
              <span>Uni</span>
              <span className="st-title-accent">Throat</span>
            </span>
            <span className="st-brand-sub">Studio</span>
          </div>

          <ModeTabs mimic={mimic} busy={!!busy} labels={copy.modes} onSwitch={switchMode} />

          <div className="st-right-bar">
            <button
              type="button"
              className={`st-ghost-btn${labOpen ? " on" : ""}`}
              aria-expanded={labOpen}
              onClick={() => setLabOpen(o => !o)}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                <path fill="currentColor" stroke="none" d="M2 4h6.2a2 2 0 013.6 0H14v1.4h-2.2a2 2 0 01-3.6 0H2V4zm0 6.6h2.2a2 2 0 013.6 0H14V12H7.8a2 2 0 01-3.6 0H2v-1.4z"/>
              </svg>
              <span>{copy.anatomyLab}</span>
              <span className="st-pill-num">78</span>
              {hasEdits && <span className="st-badge-dot" aria-hidden="true"/>}
            </button>
            <span className="st-local-pill" title={copy.onDeviceTitle}>
              <i className="st-live-dot"/>{copy.onDevice}
            </span>
          </div>
        </header>
      )}

      {/* ---- Main 2-Column Studio: Left Full-Bleed 3D CT Organ Hero + Right Obsidian Studio ---- */}
      <main id="workspace" className="st-main" role="tabpanel" aria-labelledby={"mode-" + Number(mimic)}>
        <Tract
          frame={frame}
          live={playing}
          labels={showLabels}
          onToggleLabels={() => setShowLabels(v => !v)}
        />

        <div className="st-studio-col">
          {/* ---- Unified Embedded Sub-Mode Header (Text to Speech | Voice X-Ray) ---- */}
          {embedded && (
            <div className="st-speak-subbar">
              <ModeTabs mimic={mimic} busy={!!busy} labels={copy.modes} onSwitch={switchMode} />
              <span className="st-local-pill" title={copy.onDeviceTitle}>
                <i className="st-live-dot"/>{copy.onDevice}
              </span>
            </div>
          )}

          <div className="st-studio-scroll">
            {mimic ? (
              <Mimic
                available={!!analyzer}
                busy={!!busy}
                name={clip?.name}
                stream={stream}
                frame={frame}
                time={seconds}
                playing={playing}
                studySpeed={studySpeed}
                labels={showLabels}
                originalUrl={clip?.originalUrl}
                onSetSpeed={handleStudySpeed}
                onToggleLabels={() => setShowLabels(v => !v)}
                onSeek={(sec, commit) => {
                  stopRouteAAudio();
                  setSlowPlaying(false);
                  slowPosRef.current = sec;
                  if (stream) transport.seek(stream, sec, Boolean(commit));
                }}
                onOpenLab={() => setLabOpen(true)}
                analyze={analyze}
                stop={stop}
                report={report}
              />
            ) : (
              <section className="st-composer">
                <form onSubmit={e => { e.preventDefault(); handleUpdate(); }}>
                  <fieldset disabled={!!busy}>
                    <div className="st-sec-head">
                      <h2><label htmlFor="speech">{copy.script}</label></h2>
                      <span className="st-sec-hint">{tts ? copy.scriptHint : copy.scriptPreviewHint}</span>
                    </div>
                    <div className="st-text-box">
                      <input
                        id="speech"
                        value={text}
                        spellCheck={false}
                        placeholder={copy.scriptPlaceholder}
                        onChange={e => { setText(e.target.value); if (error) report(""); }}
                      />
                      <button className={`st-chip${dirty ? " on" : ""}`} type="submit">
                        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>
                        </svg>
                        {copy.update}
                      </button>
                    </div>

                    <div className="st-sec-head">
                      <h2>{copy.voices}</h2>
                      <span className="st-sec-hint">{canClone ? copy.voicesCloneHint : copy.voicesChooseHint}</span>
                    </div>
                    <div className="st-voice-grid">
                      {voiceList.map(v => (
                        <VoiceCard
                          key={v.card_id}
                          voice={v}
                          selected={card === v}
                          cloneBadge={copy.cloneBadge}
                          deleteTitle={copy.deleteClone}
                          onDelete={v.cloned ? () => deleteClonedVoice(v) : undefined}
                          choose={() => {
                            if (v !== card) {
                              seedRef.current = DEFAULT_C1_SEED;
                              void planSpeech(v, false, DEFAULT_C1_SEED);
                            }
                          }}
                        />
                      ))}
                      {canClone && (
                        <button
                          type="button"
                          className={`st-voice-card st-clone-card${cloneWide ? " wide" : ""}${cloneOpen ? " open" : ""}`}
                          aria-expanded={cloneOpen}
                          onClick={() => setCloneOpen(o => !o)}
                          title={copy.cloneSubWide}
                        >
                          <div className="st-clone-card-main">
                            <span className="st-clone-plus" aria-hidden="true">+</span>
                            <span className="st-voice-name">{copy.cloneVoice}</span>
                          </div>
                          <span className="st-clone-sub">
                            {cloneWide ? copy.cloneSubWide : copy.cloneSubShort}
                          </span>
                        </button>
                      )}
                    </div>

                    {canClone && cloneOpen && (
                      <CloneDrawer
                        busy={!!busy}
                        cloneCount={cloneCount}
                        lastCloned={lastCloned}
                        onEnroll={enrollVoice}
                        onClose={() => setCloneOpen(false)}
                        stop={stop}
                        report={report}
                        copy={copy}
                      />
                    )}
                  </fieldset>
                </form>

                <fieldset disabled={!!busy} className="st-plan-wrap">
                  <PlanEditor
                    plan={plan}
                    transform={transform}
                    selected={safeSelected}
                    card={card}
                    seconds={seconds}
                    select={select}
                    canReset={canReset}
                    onReset={resetAll}
                    change={next => commitPlanEdit(next, transform)}
                    changeTransform={next => commitPlanEdit(plan, next)}
                  />
                </fieldset>
              </section>
            )}
          </div>

          {/* ---- Pinned Status / Error Strip (always visible above transport) ---- */}
          {statusText && (
            <p className="st-status" role={error ? "alert" : "status"}>{statusText}</p>
          )}

          {/* ---- Docked Bottom Transport ---- */}
          <div className="st-transport">
            <button
              type="button"
              className={`st-play-btn${playing ? " playing" : ""}`}
              onClick={togglePlayback}
              disabled={!playing && (rendering || !!busy || (!stream && !(!mimic && dirty)))}
            >
              <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true">
                <path fill="currentColor" stroke="none" d={playing ? "M4 4h12v12H4z" : "M5 3l12 7-12 7z"}/>
              </svg>
              <span>{playing ? copy.stop : mimic ? (studySpeed < 1 ? copy.study(studySpeed) : copy.replay) : copy.speak}</span>
            </button>
            <span className="mono st-time">{seconds.toFixed(2)} s</span>
            <input
              type="range"
              className="st-slider st-scrub"
              aria-label="Playback position"
              min={0}
              max={time}
              value={seconds}
              step={0.005}
              style={{ "--pct": `${time ? 100 * seconds / time : 0}%` } as React.CSSProperties}
              disabled={!stream}
              onChange={e => {
                if (!stream) return;
                const val = Number(e.target.value);
                stopRouteAAudio();
                slowPosRef.current = val;
                if (slowPlaying) setSlowPlaying(false);
                transport.seek(stream, val, false);
              }}
              onPointerUp={() => {
                if (stream && transport.playing) transport.play(stream);
              }}
            />
            <span className="mono st-time">{time.toFixed(2)} s</span>
            <button
              type="button"
              className="st-chip st-wav-btn"
              disabled={!stream || exporting || rendering}
              title={uiLang === "zh" ? "下载 32 kHz PCM-16 WAV 音频" : uiLang === "ja" ? "WAV 音声をダウンロード" : "Download rendered mono PCM-16 WAV"}
              onClick={() => void handleExportWav()}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>
              </svg>
              <span>{exporting ? (uiLang === "zh" ? "导出中…" : "Saving…") : "WAV"}</span>
            </button>
            <div className="st-engine mono" title="WASM AudioWorklet · FDTD tick rate · heap allocation during rendering">
              FDTD {(stream ?? reference).physics.tick_hz / 1000} kHz · 0 B
            </div>
          </div>

          {/* ---- Slide-Over 78-D Physical Anatomy Lab Drawer ---- */}
          {labOpen && (
            <aside className="st-lab-drawer" aria-label={copy.anatomyLab}>
              <Anatomy
                profile={activeProfile}
                change={edit}
                analyzer={mimic}
                disabled={!source || !!busy}
                masked={(stream ?? reference).physics.zero_mid_notches}
                reset={() => {
                  if (mimic && !clip) return;
                  edit(mimic ? clip!.original.profile : card.profile_u);
                }}
                onClose={() => setLabOpen(false)}
              />
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
