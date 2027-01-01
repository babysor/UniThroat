import { useEffect, useRef, useState } from "react";
import "./studio.css";
import type { Stream } from "../wasm/utClean.ts";
import { Anatomy } from "./Anatomy.tsx";
import { Mimic, type StudySpeed } from "./Mimic.tsx";
import { PlanEditor } from "./PlanEditor.tsx";
import { Tract, staticFrame } from "./Tract.tsx";
import { makeStream, preview } from "./drive.ts";
import { textPlan } from "./english.ts";
import { DEFAULT_C1_SEED, models, type OrtPipeline } from "./ortPipeline.ts";
import { defaultPlan, sampleIPA, startFrame, type Plan } from "./plan.ts";
import { lengthSeconds, useTransport } from "./transport.ts";
import { loadVoiceCard, syntheticCard, voiceManifest, type VoiceAssetCard } from "./voiceCards.ts";

const modes = ["Text to Speech", "Voice X-Ray"];
const initialText = "I've been waiting for you.";
const neutral = syntheticCard();
const reference = makeStream(preview(defaultPlan("ə"), neutral, neutral.profile_u));

type Resources = { voices: VoiceAssetCard[]; pipeline: OrtPipeline | null };
type Speech = { card: VoiceAssetCard; plan: Plan; profile: Float32Array; text: string; planned: boolean };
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

function VoiceCard({ voice, selected, choose }: { voice: VoiceAssetCard; selected: boolean; choose: () => void }) {
  return (
    <button
      type="button"
      className={`st-voice-card${selected ? " active" : ""}${voice.cloned ? " cloned" : ""}`}
      aria-pressed={selected}
      onClick={choose}
      title={`${voice.label} · ${voice.is_female ? "Female" : "Male"} · ${Math.round(voice.f0_med_hz)} Hz${voice.cloned ? " · Cloned" : ""}`}
    >
      <div className="st-voice-top">
        <span className="st-voice-name">{voice.label}</span>
        <span className={`st-voice-dot${selected ? " on" : ""}`} aria-hidden="true" />
      </div>
      <div className="st-voice-meta">
        <span className="st-voice-tag">{voice.is_female ? "F" : "M"}</span>
        <span className="st-voice-hz">{Math.round(voice.f0_med_hz)} Hz</span>
        {voice.cloned && <span className="st-voice-badge">Clone</span>}
      </div>
    </button>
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
  lastCloned,
  onEnroll,
  onClose,
  report,
}: {
  busy: boolean;
  lastCloned: VoiceAssetCard | null;
  onEnroll: (audio: Blob, name: string) => Promise<void>;
  onClose: () => void;
  report: (error: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const active = useRef(true);
  const [label, setLabel] = useState("");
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

  function submitFile(file: File) {
    const customName = label.trim() || labelFromFile(file.name, 0);
    setLabel("");
    void onEnroll(file, customName);
  }

  async function toggleRecord() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    setAsking(true);
    let mic: MediaStream | undefined;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        mic.getTracks().forEach(t => t.stop());
        return;
      }
      const rec = recorder.current = new MediaRecorder(mic);
      const chunks: Blob[] = [];
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = () => {
        rec.stream.getTracks().forEach(t => t.stop());
        if (!active.current) return;
        setRecording(false);
        const customName = label.trim() || "Mic Voice";
        setLabel("");
        void onEnroll(new Blob(chunks, { type: rec.mimeType }), customName);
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
    <div className="st-clone-drawer" role="region" aria-label="Clone Voice">
      <div className="st-clone-head">
        <div className="st-clone-title">
          <span>Clone a voice</span>
          <span className="mono">3–10 s · On device</span>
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
          placeholder="Voice label (optional)"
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
          <span>{recording ? "Stop mic" : asking ? "Mic…" : "Record mic"}</span>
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
          if (f) submitFile(f);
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
          if (f && !disabled && !recording) submitFile(f);
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
        </svg>
        <span>Drop 3–10 s WAV / MP3 or click to browse</span>
      </button>

      {lastCloned && (
        <div className="st-clone-preview" role="status">
          <span className="st-live-dot" aria-hidden="true" />
          <span className="st-clone-prev-name">{lastCloned.label} is ready</span>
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
      {error || "Loading physical vocal tract…"}
    </div>;
}

function ModeTabs({
  mimic,
  busy,
  onSwitch,
}: {
  mimic: boolean;
  busy: boolean;
  onSwitch: (next: boolean) => void;
}) {
  return (
    <nav className="st-mode-tabs" role="tablist" aria-label="Studio mode">
      {modes.map((mode, i) => (
        <button
          role="tab"
          id={"mode-" + i}
          key={mode}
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
  const [speech, setSpeech] = useState<Speech>(() => sessionCache?.speech ?? {
    card: voices[0], profile: voices[0].profile_u, plan: defaultPlan(sampleIPA),
    text: initialText, planned: !tts,
  });
  const [clip, setClip] = useState<Recording | undefined>(() => sessionCache?.clip);
  const [selected, select] = useState<number>(() => sessionCache?.selected ?? 3);
  const [busy, setBusy] = useState<string>(() => (tts && !sessionCache?.speech.planned ? "Planning speech…" : ""));
  const [rendering, setRendering] = useState(false);
  const [renderStatus, setRenderStatus] = useState("");
  const [error, report] = useState("");
  const [rendered, setRendered] = useState<RenderedStream | undefined>(() => sessionCache?.rendered);
  const seedRef = useRef(sessionCache?.seed ?? DEFAULT_C1_SEED);
  const transport = useTransport(report);
  const autoplay = useRef(false);
  const queue = useRef(Promise.resolve());
  const source = mimic ? clip : speech;
  // Pair the audio stream with its exact source so Speak can never flash enabled
  // with a previous voice's or utterance's stale stream while C2 is rendering.
  const stream = rendered && rendered.source === source ? rendered.stream : undefined;
  const visualStream = stream ?? (mimic ? undefined : rendered?.stream) ?? reference;
  const dirty = text !== speech.text;
  const baseProfile = mimic ? (clip?.original.profile ?? neutral.profile_u) : speech.card.profile_u;
  const activeProfile = source?.profile ?? neutral.profile_u;
  const hasEdits = profileChanged(activeProfile, baseProfile);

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
    transport.stop();
    report("");
  }

  useEffect(() => () => {
    autoplay.current = false;
    transport.stop();
  }, []);

  async function planSpeech(card: VoiceAssetCard, play = false, seed = DEFAULT_C1_SEED) {
    stop();
    setBusy("Planning speech…");
    let active = true;
    try {
      const base = await textPlan(text);
      const plan = tts ? await tts.prosody(base, card, 4, cfg, msg => { if (active) setBusy(msg); }, seed) : base;
      autoplay.current = play;
      select(Math.max(0, plan.phones.findIndex(p => p.stress === 1)));
      setRendering(true);
      setRenderStatus(tts ? "Rendering vocal tract…" : "");
      setSpeech({
        card, plan, text, planned: true,
        profile: card === speech.card ? speech.profile : card.profile_u,
      });
    } catch (e) {
      report(String(e));
    } finally {
      active = false;
      setBusy("");
    }
  }

  async function enrollVoice(audio: Blob, name: string) {
    if (!tts?.supportsCloning) return;
    stop();
    setBusy("Enrolling voice…");
    let active = true;
    let enrolled: VoiceAssetCard;
    try {
      const cloneCount = voiceList.filter(v => v.cloned).length;
      const finalName = name.trim() || `Voice ${cloneCount + 1}`;
      enrolled = await tts.enroll(audio, finalName, msg => { if (active) setBusy(msg); });
      setVoiceList(prev => [...prev, enrolled]);
      setLastCloned(enrolled);
    } catch (e) {
      report(String(e));
      active = false;
      setBusy("");
      return;
    }
    active = false;
    await planSpeech(enrolled, false, DEFAULT_C1_SEED);
  }

  async function analyze(file: Blob, name: string, play = true) {
    if (!analyzer) return;
    stop();
    setBusy("Analyzing vocal-tract motion…");
    let active = true;
    try {
      const originalUrl = URL.createObjectURL(file);
      const input = await analyzer.decode(await file.arrayBuffer());
      const original = await analyzer.analyze(input, new Float32Array(78), msg => { if (active) setBusy(msg); });
      autoplay.current = play;
      setShowLabels(true);
      setClip(prev => {
        if (prev?.originalUrl) URL.revokeObjectURL(prev.originalUrl);
        return { name, originalUrl, input, original, profile: original.profile };
      });
    } catch (e) {
      report(String(e));
    } finally {
      active = false;
      setBusy("");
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
    setRenderStatus("input" in source ? "Analyzing vocal tract…" : (tts ? "Rendering vocal tract…" : ""));
    report("");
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
          const { plan, card, profile } = source;
          const planes = tts
            ? await tts.render(plan, card, profile, msg => { if (current) setRenderStatus(msg); })
            : preview(plan, card, profile);
          if (!current) return;
          next = makeStream(planes);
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
    return () => { current = false; };
  }, [source, analyzer, tts]);

  useEffect(() => {
    if (stream && (transport.playing || autoplay.current)) {
      autoplay.current = false;
      if (mimic && studySpeed < 1) {
        transport.stop();
        setSlowPlaying(true);
      } else {
        setSlowPlaying(false);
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
    let pos = transport.seconds >= total ? 0 : transport.seconds;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      pos += dt * studySpeed;
      if (pos >= total) {
        transport.seek(stream, 0);
        setSlowPlaying(false);
        return;
      }
      transport.seek(stream, pos);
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
      seedRef.current = DEFAULT_C1_SEED;
      void planSpeech(speech.card, true, seedRef.current);
    } else if (stream) {
      if (mimic && studySpeed < 1) setSlowPlaying(true);
      else transport.play(stream);
    }
  }

  function handleStudySpeed(next: StudySpeed) {
    setStudySpeed(next);
    if (!mimic || !stream) return;
    if (next < 1) {
      transport.stop();
      setSlowPlaying(true);
    } else {
      setSlowPlaying(false);
      transport.play(stream);
    }
  }

  function handleUpdate() {
    const nextSeed = dirty ? DEFAULT_C1_SEED : seedRef.current + 1;
    seedRef.current = nextSeed;
    void planSpeech(speech.card, false, nextSeed);
  }

  const { plan, card } = speech;
  const playing = transport.playing || slowPlaying;
  const { seconds } = transport;
  const safeSelected = Math.min(selected, Math.max(0, plan.phones.length - 1));
  const index = !mimic && !seconds ? startFrame(plan, safeSelected) + Math.floor(plan.phones[safeSelected].frames / 2)
    : Math.floor(seconds * 200);
  const time = stream ? lengthSeconds(stream) : 0;
  const frame = transport.frame ?? staticFrame(visualStream, index);
  const statusText = error || busy || renderStatus || (rendering ? "Rendering vocal tract…" : "");
  const cloneWide = voiceList.length % 4 === 0;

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
            <span className="st-brand-sub">Studio · EN v1</span>
          </div>

          <ModeTabs mimic={mimic} busy={!!busy} onSwitch={switchMode} />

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
              <span>Anatomy Lab</span>
              <span className="st-pill-num">78</span>
              {hasEdits && <span className="st-badge-dot" aria-hidden="true"/>}
            </button>
            <span className="st-local-pill" title="Your voice stays on this device">
              <i className="st-live-dot"/>On device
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
              <ModeTabs mimic={mimic} busy={!!busy} onSwitch={switchMode} />
              <span className="st-local-pill" title="Your voice stays on this device">
                <i className="st-live-dot"/>On device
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
                onSeek={sec => {
                  setSlowPlaying(false);
                  if (stream) transport.seek(stream, sec);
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
                      <h2><label htmlFor="speech">Script</label></h2>
                      <span className="st-sec-hint">{tts ? "English · IPA" : "English · Physical preview"}</span>
                    </div>
                    <div className="st-text-box">
                      <input
                        id="speech"
                        value={text}
                        spellCheck={false}
                        placeholder="Type English text or IPA to synthesize…"
                        onChange={e => { setText(e.target.value); if (error) report(""); }}
                      />
                      <button className={`st-chip${dirty ? " on" : ""}`} type="submit">
                        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>
                        </svg>
                        Update
                      </button>
                    </div>

                    <div className="st-sec-head">
                      <h2>Voices</h2>
                      <span className="st-sec-hint">{canClone ? "Clone from 3–10 s of audio" : "Choose a voice"}</span>
                    </div>
                    <div className="st-voice-grid">
                      {voiceList.map(v => (
                        <VoiceCard
                          key={v.card_id}
                          voice={v}
                          selected={card === v}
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
                          title="Clone a voice from a recording or your microphone"
                        >
                          <div className="st-clone-card-main">
                            <span className="st-clone-plus" aria-hidden="true">+</span>
                            <span className="st-voice-name">Clone Voice</span>
                          </div>
                          <span className="st-clone-sub">
                            {cloneWide ? "Drop 3–10 s WAV / MP3 or record mic" : "3–10 s audio"}
                          </span>
                        </button>
                      )}
                    </div>

                    {canClone && cloneOpen && (
                      <CloneDrawer
                        busy={!!busy}
                        lastCloned={lastCloned}
                        onEnroll={enrollVoice}
                        onClose={() => setCloneOpen(false)}
                        report={report}
                      />
                    )}
                  </fieldset>
                </form>

                <fieldset disabled={!!busy} className="st-plan-wrap">
                  <PlanEditor
                    plan={plan}
                    selected={safeSelected}
                    card={card}
                    seconds={seconds}
                    select={select}
                    change={next => setSpeech({ ...speech, plan: next })}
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
              disabled={!playing && (!stream || rendering || !!busy)}
            >
              <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true">
                <path fill="currentColor" stroke="none" d={playing ? "M4 4h12v12H4z" : "M5 3l12 7-12 7z"}/>
              </svg>
              <span>{playing ? "Stop" : mimic ? (studySpeed < 1 ? `Study ${studySpeed}×` : "Replay") : "Speak"}</span>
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
              onChange={e => stream && transport.seek(stream, Number(e.target.value))}
            />
            <span className="mono st-time">{time.toFixed(2)} s</span>
            <div className="st-engine mono" title="WASM AudioWorklet · FDTD tick rate · heap allocation during rendering">
              FDTD {(stream ?? reference).physics.tick_hz / 1000} kHz · 0 B
            </div>
          </div>

          {/* ---- Slide-Over 78-D Physical Anatomy Lab Drawer ---- */}
          {labOpen && (
            <aside className="st-lab-drawer" aria-label="Physical Anatomy Lab">
              <Anatomy
                profile={activeProfile}
                change={edit}
                analyzer={mimic}
                disabled={!source || !!busy}
                masked={(stream ?? reference).physics.zero_mid_notches}
                reset={() => edit(mimic ? clip!.original.profile : card.profile_u)}
                onClose={() => setLabOpen(false)}
              />
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
