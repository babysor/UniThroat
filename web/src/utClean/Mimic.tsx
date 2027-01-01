import { useEffect, useRef, useState } from "react";
import type { Stream } from "../wasm/utClean.ts";
import { useUiLang, type UiLang } from "../ui/i18n.ts";
import { getRouteAVolume, onRouteAVolume, registerRouteAStopper } from "./audioControl.ts";
import { openMicStream } from "./mic.ts";
import { lengthSeconds } from "./transport.ts";
import { organSnapshot, type TractFrame } from "./utCleanAnatomyAdapter.ts";
import { assetUrl } from "./voiceCards.ts";

export type StudySpeed = 1 | 0.5 | 0.25;

const QUICK_SAMPLES = [
  { label: { en: "我一直在等你", zh: "我一直在等你", ja: "我一直在等你" }, hint: { en: "I’ve been waiting for you", zh: "中文自然人声 · 舌位与声带", ja: "中国語サンプル · 舌と声帯" }, file: "demos/unithroat-zh.wav" },
  { label: { en: "Female · calm", zh: "女声 · 沉稳", ja: "女性 · 落ち着き" }, hint: { en: "Clear vowels & tongue arch", zh: "清晰元音与舌背拱起", ja: "明瞭な母音と舌のアーチ" }, file: "demos/demo_f01.wav" },
  { label: { en: "Male · warm", zh: "男声 · 浑厚", ja: "男性 · 温かみ" }, hint: { en: "Deep larynx & jaw sweep", zh: "低喉位与下颌开合", ja: "深い喉頭と顎の動き" }, file: "demos/demo_m01.wav" },
  { label: { en: "Female · bright", zh: "女声 · 明亮", ja: "女性 · 明るい" }, hint: { en: "Fast lips, teeth & sibilants", zh: "唇齿快速咬合与嘶音", ja: "唇・歯・歯擦音の速い動き" }, file: "demos/demo_f02.wav" },
] as const;

const MIMIC_COPY: Record<UiLang, {
  title: string;
  badge: string;
  lead: string;
  speakMic: string;
  stopMic: string;
  waitMic: string;
  dropEmpty: string;
  dropLoaded: (name: string) => string;
  insideTitle: string;
  audio1x: string;
  slow: (spd: number) => string;
  organs13: string;
  soundTitle: string;
  playOrig: string;
  stopOrig: string;
  editAnatomy: string;
  trajHint: string;
  noticeReady: string;
  noticeMissing: string;
  axis: [string, string, string, string];
  organs: {
    folds: string; breath: string; rest: string; voicedSub: string; unvoicedSub: string;
    tongue: string; zones: Record<"Front" | "Mid" | "Back", string>; narrowest: (cm2: string) => string;
    jaw: string; jawWide: string; jawCompact: string;
    lips: string; lipStates: Record<"Sealed" | "Rounded" | "Open", string>; lipSubs: Record<"Sealed" | "Rounded" | "Open", string>;
    palate: string; nasal: string; oral: string; nasalSub: string; oralSub: string;
    lung: string; lungActive: string; lungRest: string;
  };
  micEmpty: string;
}> = {
  en: {
    title: "See how you speak",
    badge: "3D simulation",
    lead: "Record a sentence or pick a sample. Watch a 3D model of your tongue, jaw, lips and vocal folds move in slow motion. The movements are estimated from the sound.",
    speakMic: "Speak with microphone",
    stopMic: "Stop & animate my throat",
    waitMic: "Waiting for microphone…",
    dropEmpty: "Or drop WAV / MP3 / M4A",
    dropLoaded: (n) => `Loaded: ${n} · Drop another audio`,
    insideTitle: "Inside your voice",
    audio1x: "1× Audio",
    slow: (s) => `${s}× Slow`,
    organs13: "13 Organs",
    soundTitle: "Sound by sound",
    playOrig: "▶ Original",
    stopOrig: "■ Original",
    editAnatomy: "Edit anatomy",
    trajHint: "Drag to pause on a sound. Brighter areas show where the airway opens wider.",
    noticeReady: "Choose a recording to explore it here.",
    noticeMissing: "Analyzer weights not loaded yet. Place b2_stft_analyzer.onnx & models.json in ut-clean/ to enable Voice X-Ray.",
    axis: ["Lips", "Tongue", "Pharynx", "Glottis"],
    organs: {
      folds: "Vocal Folds", breath: "Breath", rest: "Rest", voicedSub: "Vibrating · voiced tone", unvoicedSub: "Open · unvoiced / pause",
      tongue: "Tongue", zones: { Front: "Front", Mid: "Mid", Back: "Back" }, narrowest: (v) => `Narrowest gap ${v} cm²`,
      jaw: "Jaw", jawWide: "Wide open (vowels)", jawCompact: "Compact opening",
      lips: "Lips", lipStates: { Sealed: "Sealed", Rounded: "Rounded", Open: "Open" },
      lipSubs: { Sealed: "Closed (/p, b, m/)", Rounded: "Protruded (/o, u, w/)", Open: "Open radiation" },
      palate: "Soft Palate", nasal: "Nasal", oral: "Oral", nasalSub: "Velum lowered (/m, n, ŋ/)", oralSub: "Nasal port sealed",
      lung: "Lung Airflow", lungActive: "Active subglottal drive", lungRest: "Low / resting airflow",
    },
    micEmpty: "Recording was empty. Please speak a sentence.",
  },
  zh: {
    title: "看见你说话时的声道",
    badge: "3D 物理反演",
    lead: "录一句话或点下面任意示例，实时看舌头、下颌、嘴唇和声带如何协同发声，支持 0.5× / 0.25× 慢动作逐帧研究。",
    speakMic: "麦克风说一句话",
    stopMic: "停止并透视我的声道",
    waitMic: "正在等待麦克风…",
    dropEmpty: "或拖入 WAV / MP3 / M4A 音频",
    dropLoaded: (n) => `已加载：${n} · 可拖入新音频`,
    insideTitle: "6 组发音器官实时状态",
    audio1x: "1× 原速",
    slow: (s) => `${s}× 慢放`,
    organs13: "13 器官标注",
    soundTitle: "逐音素声道热力图",
    playOrig: "▶ 听原声",
    stopOrig: "■ 停原声",
    editAnatomy: "调 78 维解剖",
    trajHint: "拖动热力图可在任意音素定格，越亮表示该处气道张开越大。",
    noticeReady: "点上方示例或录一句话，即可在这里逐帧透视声道运动。",
    noticeMissing: "尚未加载反演模型权重（b2_stft_analyzer.onnx）。",
    axis: ["嘴唇", "舌体", "咽腔", "声门"],
    organs: {
      folds: "声带", breath: "气流", rest: "静息", voicedSub: "高频振动 · 浊音发声", unvoicedSub: "张开 · 清音 / 停顿",
      tongue: "舌头", zones: { Front: "前舌", Mid: "中舌", Back: "后舌" }, narrowest: (v) => `最窄缩窄 ${v} cm²`,
      jaw: "下颌", jawWide: "大张口（元音）", jawCompact: "小幅开合",
      lips: "嘴唇", lipStates: { Sealed: "闭合", Rounded: "圆唇", Open: "张开" },
      lipSubs: { Sealed: "双唇闭合 (/p, b, m/)", Rounded: "圆唇前突 (/o, u, w/)", Open: "口唇辐射张开" },
      palate: "软腭", nasal: "鼻音", oral: "口音", nasalSub: "软腭下垂通鼻腔 (/m, n, ŋ/)", oralSub: "鼻腔通道闭合",
      lung: "肺部气流", lungActive: "声门下气压驱动中", lungRest: "低气压 / 静息",
    },
    micEmpty: "未录到有效声音，请说一句话。",
  },
  ja: {
    title: "話し方を 3D 声道で見る",
    badge: "3D シミュレーション",
    lead: "ひと言録音するかサンプルを選択すると、舌・顎・唇・声帯の動きをスローモーションで観察できます。",
    speakMic: "マイクで話す",
    stopMic: "停止して声道を解析",
    waitMic: "マイク待機中…",
    dropEmpty: "または WAV / MP3 / M4A をドロップ",
    dropLoaded: (n) => `読込済: ${n} · 別音声をドロップ`,
    insideTitle: "6 器官リアルタイム動き",
    audio1x: "1× 音声",
    slow: (s) => `${s}× スロー`,
    organs13: "13 器官",
    soundTitle: "音素ごとの声道ヒートマップ",
    playOrig: "▶ 原音",
    stopOrig: "■ 原音",
    editAnatomy: "解剖を編集",
    trajHint: "ドラッグして任意の音で一時停止。明るいほど気道が広く開いています。",
    noticeReady: "上のサンプルを選ぶか録音するとここに表示されます。",
    noticeMissing: "解析モデルの重み (b2_stft_analyzer.onnx) が未読み込みです。",
    axis: ["唇", "舌", "咽頭", "声門"],
    organs: {
      folds: "声帯", breath: "呼気", rest: "静止", voicedSub: "振動中 · 有声音", unvoicedSub: "開放 · 無声 / 休止",
      tongue: "舌", zones: { Front: "前舌", Mid: "中舌", Back: "後舌" }, narrowest: (v) => `最狭部 ${v} cm²`,
      jaw: "顎", jawWide: "大きく開く（母音）", jawCompact: "小さい開き",
      lips: "唇", lipStates: { Sealed: "閉鎖", Rounded: "円唇", Open: "開放" },
      lipSubs: { Sealed: "両唇閉鎖 (/p, b, m/)", Rounded: "突出 (/o, u, w/)", Open: "開放放射" },
      palate: "軟口蓋", nasal: "鼻音", oral: "口音", nasalSub: "鼻咽腔開放 (/m, n, ŋ/)", oralSub: "鼻咽腔閉鎖",
      lung: "肺気流", lungActive: "声門下圧で駆動中", lungRest: "低圧 / 静止",
    },
    micEmpty: "録音が空でした。ひと言話してください。",
  },
};

function Trajectory({
  stream,
  time,
  axis,
  onSeek,
}: {
  stream: Stream;
  time: number;
  axis: [string, string, string, string];
  onSeek: (seconds: number, commit?: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const { ctrl } = stream.drive, frames = Math.max(1, Math.floor(ctrl.length / 136));
  const totalSec = Math.min(frames / 200, lengthSeconds(stream));

  useEffect(() => {
    const c = canvas.current!, ctx = c.getContext("2d")!;
    const image = ctx.createImageData(frames, 36);
    for (let t = 0; t < frames; t++) {
      for (let cell = 0; cell < 36; cell++) {
        const area = Math.max(0, ctrl[t * 136 + cell]), v = area / (1 + area);
        const r = Math.min(255, Math.round(14 + 241 * Math.pow(v, 0.78)));
        const g = Math.min(255, Math.round(11 + 178 * Math.pow(v, 1.45)));
        const b = Math.min(255, Math.round(22 + 165 * Math.sin(v * Math.PI * 0.85)));
        image.data.set([r, g, b, 255], 4 * ((35 - cell) * frames + t));
      }
    }
    ctx.putImageData(image, 0, 0);
  }, [ctrl, frames]);

  function seekFromEvent(e: React.PointerEvent<HTMLDivElement>, commit: boolean) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || totalSec <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * totalSec, commit);
  }

  return (
    <div className="st-traj-wrap">
      <div className="st-traj-axis" aria-hidden="true">
        <span>{axis[0]}</span>
        <span>{axis[1]}</span>
        <span>{axis[2]}</span>
        <span>{axis[3]}</span>
      </div>
      <div
        ref={trackRef}
        className="st-trajectory interactive"
        role="slider"
        tabIndex={0}
        aria-label="Scrub vocal-tract trajectory over time"
        aria-valuemin={0}
        aria-valuemax={Number(totalSec.toFixed(2))}
        aria-valuenow={Number(time.toFixed(2))}
        onPointerDown={e => {
          scrubbing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromEvent(e, false);
        }}
        onPointerMove={e => {
          if (scrubbing.current) seekFromEvent(e, false);
        }}
        onPointerUp={e => {
          scrubbing.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          seekFromEvent(e, false);
        }}
        onPointerCancel={e => {
          scrubbing.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onKeyDown={e => {
          const step = e.shiftKey ? 0.05 : 0.01;
          if (e.key === "ArrowLeft") onSeek(Math.max(0, time - step), false);
          if (e.key === "ArrowRight") onSeek(Math.min(totalSec, time + step), false);
        }}
      >
        <canvas ref={canvas} width={frames} height={36} aria-hidden="true"/>
        <div className="st-cursor" style={{ left: `${totalSec > 0 ? Math.min(100, Math.max(0, (time / totalSec) * 100)) : 0}%` }}/>
      </div>
    </div>
  );
}

function OrganMotionGrid({ frame, live, org }: { frame: TractFrame; live: boolean; org: (typeof MIMIC_COPY)[UiLang]["organs"] }) {
  const o = organSnapshot(frame);
  const breathPct = Math.min(100, Math.round((o.lungCmH2O / 12) * 100));
  return (
    <div className="st-organ-grid" aria-label="Live vocal organs and muscles">
      <div className={`st-organ-card${o.voicing > 0.35 ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">{org.folds}</span>
          <span className={`st-organ-pill${o.voicing > 0.35 ? " voiced" : ""}`}>
            {o.f0Hz > 0 ? `${Math.round(o.f0Hz)} Hz` : live ? org.breath : org.rest}
          </span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.voicing * 100)}%` }}/></div>
        <span className="st-organ-sub">{o.voicing > 0.35 ? org.voicedSub : org.unvoicedSub}</span>
      </div>

      <div className={`st-organ-card${o.tongueTightPct > 0.55 ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">{org.tongue}</span>
          <span className="st-organ-pill">{org.zones[o.tongueZone]}</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.tongueTightPct * 100)}%` }}/></div>
        <span className="st-organ-sub">{org.narrowest(o.tongueMinCm2.toFixed(2))}</span>
      </div>

      <div className="st-organ-card">
        <div className="st-organ-top">
          <span className="st-organ-name">{org.jaw}</span>
          <span className="st-organ-pill mono">{o.jawCm.toFixed(1)} cm</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.jawPct * 100)}%` }}/></div>
        <span className="st-organ-sub">{o.jawPct > 0.55 ? org.jawWide : org.jawCompact}</span>
      </div>

      <div className={`st-organ-card${o.lipState === "Sealed" ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">{org.lips}</span>
          <span className="st-organ-pill">{org.lipStates[o.lipState]}</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.lipOpenPct * 100)}%` }}/></div>
        <span className="st-organ-sub">{org.lipSubs[o.lipState]}</span>
      </div>

      <div className={`st-organ-card${o.nasalOpen ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">{org.palate}</span>
          <span className={`st-organ-pill${o.nasalOpen ? " nasal" : ""}`}>
            {o.nasalOpen ? org.nasal : org.oral}
          </span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.velumPct * 100)}%` }}/></div>
        <span className="st-organ-sub">{o.nasalOpen ? org.nasalSub : org.oralSub}</span>
      </div>

      <div className="st-organ-card">
        <div className="st-organ-top">
          <span className="st-organ-name">{org.lung}</span>
          <span className="st-organ-pill mono">{o.lungCmH2O.toFixed(1)} cmH₂O</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${breathPct}%` }}/></div>
        <span className="st-organ-sub">{o.lungCmH2O > 2.5 ? org.lungActive : org.lungRest}</span>
      </div>
    </div>
  );
}

export function Mimic({
  available,
  busy,
  name,
  stream,
  frame,
  time,
  playing,
  studySpeed,
  labels,
  originalUrl,
  onSetSpeed,
  onToggleLabels,
  onSeek,
  onOpenLab,
  analyze,
  stop,
  report,
}: {
  available: boolean;
  busy: boolean;
  name?: string;
  stream?: Stream;
  frame: TractFrame;
  time: number;
  playing: boolean;
  studySpeed: StudySpeed;
  labels: boolean;
  originalUrl?: string;
  onSetSpeed: (speed: StudySpeed) => void;
  onToggleLabels: () => void;
  onSeek: (seconds: number, commit?: boolean) => void;
  onOpenLab: () => void;
  analyze: (audio: Blob, name: string, autoplay?: boolean, fromMic?: boolean) => void;
  stop: () => void;
  report: (error: string) => void;
}) {
  const uiLang = useUiLang();
  const copy = MIMIC_COPY[uiLang];
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const origAudio = useRef<HTMLAudioElement | null>(null);
  const active = useRef(true);
  const sampleSeqRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const [asking, setAsking] = useState(false);
  const [fetchingSample, setFetchingSample] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [playingOrig, setPlayingOrig] = useState(false);

  useEffect(() => {
    active.current = true;
    const unsubVol = onRouteAVolume(v => {
      if (origAudio.current) origAudio.current.volume = v;
    });
    const unsubStop = registerRouteAStopper(() => {
      if (origAudio.current) {
        origAudio.current.pause();
        setPlayingOrig(false);
      }
    });
    return () => {
      active.current = false;
      unsubVol();
      unsubStop();
      recorder.current?.stream.getTracks().forEach(t => t.stop());
      origAudio.current?.pause();
    };
  }, []);

  useEffect(() => {
    origAudio.current?.pause();
    origAudio.current = null;
    setPlayingOrig(false);
  }, [originalUrl]);

  function toggleOriginal() {
    if (!originalUrl) return;
    if (playingOrig) {
      origAudio.current?.pause();
      setPlayingOrig(false);
      return;
    }
    stop();
    const audio = new Audio(originalUrl);
    audio.volume = getRouteAVolume();
    origAudio.current = audio;
    audio.onended = () => setPlayingOrig(false);
    audio.onerror = () => {
      setPlayingOrig(false);
      report("Could not play original audio.");
    };
    setPlayingOrig(true);
    void audio.play().catch(e => {
      setPlayingOrig(false);
      report(String(e));
    });
  }

  async function record() {
    if (recording) {
      recorder.current!.stop();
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
      rec.ondataavailable = event => { if (event.data.size > 0) chunks.push(event.data); };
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
        analyze(blob, uiLang === "zh" ? "我的录音" : uiLang === "ja" ? "自分の声" : "Your Voice", true, true);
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

  const disabled = !available || busy || asking || fetchingSample;
  return (
    <section className="st-mimic">
      {/* ---- Onboarding Banner ---- */}
      <div className="st-mimic-hero">
        <div className="st-sec-head" style={{ marginBottom: 4 }}>
          <h2>{copy.title}</h2>
          <span className="mono">{copy.badge}</span>
        </div>
        <p className="st-mimic-lead">{copy.lead}</p>
      </div>

      {/* ---- Primary 1-Click Action Row: Instant Samples + Live Mic ---- */}
      <div className="st-demo-grid" aria-label="One-click voice samples">
        {QUICK_SAMPLES.map(d => {
          const sampleLabel = d.label[uiLang];
          const isActive = name === sampleLabel || name === d.label.en;
          return (
            <button
              key={d.file}
              type="button"
              className={`st-demo-card${isActive ? " active" : ""}`}
              disabled={disabled || recording}
              onClick={async () => {
                stop();
                const seq = ++sampleSeqRef.current;
                setFetchingSample(true);
                try {
                  const res = await fetch(assetUrl(d.file));
                  if (!res.ok) throw Error(`Demo sample missing (${res.status}). Upload a local audio file.`);
                  const blob = await res.blob();
                  if (!active.current || seq !== sampleSeqRef.current) return;
                  analyze(blob, sampleLabel, true);
                } catch (e) {
                  if (active.current && seq === sampleSeqRef.current) report(String(e));
                } finally {
                  if (active.current && seq === sampleSeqRef.current) setFetchingSample(false);
                }
              }}
            >
              <div className="st-demo-card-top">
                <span className="st-demo-play" aria-hidden="true">▶</span>
                <b>{sampleLabel}</b>
              </div>
              <span>{d.hint[uiLang]}</span>
            </button>
          );
        })}
      </div>

      <div className="st-mimic-actions">
        <button
          type="button"
          className={`st-rec-full${recording ? " recording" : ""}`}
          disabled={disabled}
          aria-pressed={recording}
          onClick={record}
        >
          <i/>
          <span>{recording ? copy.stopMic : asking ? copy.waitMic : copy.speakMic}</span>
        </button>

        <input
          ref={input}
          hidden
          type="file"
          accept="audio/*,.wav,.mp3,.m4a,.ogg"
          aria-label="Upload audio recording"
          disabled={disabled || recording}
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) analyze(f, f.name, true);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className={`st-drop compact${dragging ? " over" : ""}`}
          disabled={disabled || recording}
          onClick={() => input.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files[0];
            if (f && !disabled && !recording) analyze(f, f.name, true);
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 16V3M6 9l6-6 6 6M4 15v4q0 2 2 2h12q2 0 2-2v-4"/>
          </svg>
          <span>{name ? copy.dropLoaded(name) : copy.dropEmpty}</span>
        </button>
      </div>

      {/* ---- Live Organ & Muscle Motion Inspector ---- */}
      <div className="st-sec-head" style={{ marginTop: 4 }}>
        <h2>{copy.insideTitle}</h2>
        <div className="st-mimic-tools">
          <div className="st-speed-pills" role="group" aria-label="Inspection speed">
            {([1, 0.5, 0.25] as const).map(spd => (
              <button
                key={spd}
                type="button"
                className={`st-chip${studySpeed === spd ? " on" : ""}`}
                disabled={!stream}
                title={spd === 1 ? "Real-time physical audio + 3D motion" : `${spd}× slow-motion 3D visual organ study`}
                onClick={() => onSetSpeed(spd)}
              >
                {spd === 1 ? copy.audio1x : copy.slow(spd)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`st-chip${labels ? " on" : ""}`}
            onClick={onToggleLabels}
            title="Show/hide 13 3D anatomical part callouts on the throat"
          >
            {copy.organs13}
          </button>
        </div>
      </div>

      <OrganMotionGrid frame={frame} live={playing} org={copy.organs}/>

      {/* ---- Interactive Scrubbable Airway Heatmap + A/B Compare ---- */}
      <div className="st-sec-head" style={{ marginTop: 4 }}>
        <h2>{copy.soundTitle}</h2>
        <div className="st-mimic-tools">
          {originalUrl && (
            <button
              type="button"
              className={`st-chip${playingOrig ? " on" : ""}`}
              onClick={toggleOriginal}
              title="Listen to the original recording for A/B comparison"
            >
              {playingOrig ? copy.stopOrig : copy.playOrig}
            </button>
          )}
          {stream && (
            <button
              type="button"
              className="st-chip"
              onClick={onOpenLab}
              title="Reshape this speaker's 78 physical anatomy parameters"
            >
              {copy.editAnatomy}
            </button>
          )}
        </div>
      </div>

      {stream && name ? (
        <>
          <Trajectory stream={stream} time={time} axis={copy.axis} onSeek={onSeek}/>
          <p className="st-traj-hint">{copy.trajHint}</p>
        </>
      ) : (
        <p className="st-notice">{available ? copy.noticeReady : copy.noticeMissing}</p>
      )}
    </section>
  );
}
