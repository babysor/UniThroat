import { useEffect, useRef, useState } from "react";
import type { Stream } from "../wasm/utClean.ts";
import { getRouteAVolume, onRouteAVolume, registerRouteAStopper } from "./audioControl.ts";
import { organSnapshot, type TractFrame } from "./utCleanAnatomyAdapter.ts";
import { assetUrl } from "./voiceCards.ts";

export type StudySpeed = 1 | 0.5 | 0.25;

const QUICK_SAMPLES = [
  { label: "我一直在等你", hint: "I’ve been waiting for you", file: "demos/unithroat-zh.wav" },
  { label: "Female · calm", hint: "Clear vowels & tongue arch", file: "demos/demo_f01.wav" },
  { label: "Male · warm", hint: "Deep larynx & jaw sweep", file: "demos/demo_m01.wav" },
  { label: "Female · bright", hint: "Fast lips, teeth & sibilants", file: "demos/demo_f02.wav" },
] as const;

function Trajectory({
  stream,
  time,
  onSeek,
}: {
  stream: Stream;
  time: number;
  onSeek: (seconds: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const { ctrl } = stream.drive, frames = ctrl.length / 136;
  const totalSec = frames / 200;

  useEffect(() => {
    const c = canvas.current!, ctx = c.getContext("2d")!;
    const image = ctx.createImageData(frames, 36);
    for (let t = 0; t < frames; t++) {
      for (let cell = 0; cell < 36; cell++) {
        const area = ctrl[t * 136 + cell], v = area / (1 + area);
        // Warm obsidian -> violet -> coral-rose -> luminous amber colormap
        const r = Math.min(255, Math.round(14 + 241 * Math.pow(v, 0.78)));
        const g = Math.min(255, Math.round(11 + 178 * Math.pow(v, 1.45)));
        const b = Math.min(255, Math.round(22 + 165 * Math.sin(v * Math.PI * 0.85)));
        image.data.set([r, g, b, 255], 4 * ((35 - cell) * frames + t));
      }
    }
    ctx.putImageData(image, 0, 0);
  }, [ctrl, frames]);

  function seekFromEvent(e: React.PointerEvent<HTMLDivElement>) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || totalSec <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * totalSec);
  }

  return (
    <div className="st-traj-wrap">
      <div className="st-traj-axis" aria-hidden="true">
        <span>Lips</span>
        <span>Tongue</span>
        <span>Pharynx</span>
        <span>Glottis</span>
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
          seekFromEvent(e);
        }}
        onPointerMove={e => {
          if (scrubbing.current) seekFromEvent(e);
        }}
        onPointerUp={e => {
          scrubbing.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onKeyDown={e => {
          const step = e.shiftKey ? 0.05 : 0.01;
          if (e.key === "ArrowLeft") onSeek(Math.max(0, time - step));
          if (e.key === "ArrowRight") onSeek(Math.min(totalSec, time + step));
        }}
      >
        <canvas ref={canvas} width={frames} height={36} aria-hidden="true"/>
        <div className="st-cursor" style={{ left: `${Math.min(100, Math.max(0, time * 20000 / frames))}%` }}/>
      </div>
    </div>
  );
}

function OrganMotionGrid({ frame, live }: { frame: TractFrame; live: boolean }) {
  const o = organSnapshot(frame);
  const breathPct = Math.min(100, Math.round((o.lungCmH2O / 12) * 100));
  return (
    <div className="st-organ-grid" aria-label="Live vocal organs and muscles">
      <div className={`st-organ-card${o.voicing > 0.35 ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">Vocal Folds</span>
          <span className={`st-organ-pill${o.voicing > 0.35 ? " voiced" : ""}`}>
            {o.f0Hz > 0 ? `${Math.round(o.f0Hz)} Hz` : live ? "Breath" : "Rest"}
          </span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.voicing * 100)}%` }}/></div>
        <span className="st-organ-sub">{o.voicing > 0.35 ? "Vibrating · voiced tone" : "Open · unvoiced / pause"}</span>
      </div>

      <div className={`st-organ-card${o.tongueTightPct > 0.55 ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">Tongue</span>
          <span className="st-organ-pill">{o.tongueZone}</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.tongueTightPct * 100)}%` }}/></div>
        <span className="st-organ-sub">Narrowest gap {o.tongueMinCm2.toFixed(2)} cm²</span>
      </div>

      <div className="st-organ-card">
        <div className="st-organ-top">
          <span className="st-organ-name">Jaw</span>
          <span className="st-organ-pill mono">{o.jawCm.toFixed(1)} cm</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.jawPct * 100)}%` }}/></div>
        <span className="st-organ-sub">{o.jawPct > 0.55 ? "Wide open (vowels)" : "Compact opening"}</span>
      </div>

      <div className={`st-organ-card${o.lipState === "Sealed" ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">Lips</span>
          <span className="st-organ-pill">{o.lipState}</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.lipOpenPct * 100)}%` }}/></div>
        <span className="st-organ-sub">
          {o.lipState === "Sealed" ? "Closed (/p, b, m/)" : o.lipState === "Rounded" ? "Protruded (/o, u, w/)" : "Open radiation"}
        </span>
      </div>

      <div className={`st-organ-card${o.nasalOpen ? " hot" : ""}`}>
        <div className="st-organ-top">
          <span className="st-organ-name">Soft Palate</span>
          <span className={`st-organ-pill${o.nasalOpen ? " nasal" : ""}`}>
            {o.nasalOpen ? "Nasal" : "Oral"}
          </span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${Math.round(o.velumPct * 100)}%` }}/></div>
        <span className="st-organ-sub">{o.nasalOpen ? "Velum lowered (/m, n, ŋ/)" : "Nasal port sealed"}</span>
      </div>

      <div className="st-organ-card">
        <div className="st-organ-top">
          <span className="st-organ-name">Lung Airflow</span>
          <span className="st-organ-pill mono">{o.lungCmH2O.toFixed(1)} cmH₂O</span>
        </div>
        <div className="st-organ-bar"><i style={{ width: `${breathPct}%` }}/></div>
        <span className="st-organ-sub">{o.lungCmH2O > 2.5 ? "Active subglottal drive" : "Low / resting airflow"}</span>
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
  onSeek: (seconds: number) => void;
  onOpenLab: () => void;
  analyze: (audio: Blob, name: string, autoplay?: boolean) => void;
  stop: () => void;
  report: (error: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const origAudio = useRef<HTMLAudioElement | null>(null);
  const active = useRef(true);
  const [recording, setRecording] = useState(false);
  const [asking, setAsking] = useState(false);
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
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        mic.getTracks().forEach(t => t.stop());
        return;
      }
      const rec = recorder.current = new MediaRecorder(mic);
      const chunks: Blob[] = [];
      rec.ondataavailable = event => chunks.push(event.data);
      rec.onstop = () => {
        rec.stream.getTracks().forEach(t => t.stop());
        if (!active.current) return;
        setRecording(false);
        analyze(new Blob(chunks, { type: rec.mimeType }), "Your Voice", true);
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

  const disabled = !available || busy || asking;
  return (
    <section className="st-mimic">
      {/* ---- Plain-English Onboarding Banner ---- */}
      <div className="st-mimic-hero">
        <div className="st-sec-head" style={{ marginBottom: 4 }}>
          <h2>See how you speak</h2>
          <span className="mono">3D simulation</span>
        </div>
        <p className="st-mimic-lead">
          Record a sentence or pick a sample. Watch a 3D model of your tongue, jaw, lips and vocal folds move in slow motion. The movements are estimated from the sound.
        </p>
      </div>

      {/* ---- Primary 1-Click Action Row: Instant Samples + Live Mic ---- */}
      <div className="st-demo-grid" aria-label="One-click voice samples">
        {QUICK_SAMPLES.map(d => (
          <button
            key={d.file}
            type="button"
            className={`st-demo-card${name === d.label ? " active" : ""}`}
            disabled={disabled || recording}
            onClick={async () => {
              try {
                const res = await fetch(assetUrl(d.file));
                if (!res.ok) throw Error(`Demo sample missing (${res.status}). Upload a local audio file.`);
                analyze(await res.blob(), d.label, true);
              } catch (e) { report(String(e)); }
            }}
          >
            <div className="st-demo-card-top">
              <span className="st-demo-play" aria-hidden="true">▶</span>
              <b>{d.label}</b>
            </div>
            <span>{d.hint}</span>
          </button>
        ))}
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
          <span>{recording ? "Stop & animate my throat" : asking ? "Waiting for microphone…" : "Speak with microphone"}</span>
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
          <span>{name ? `Loaded: ${name} · Drop another audio` : "Or drop WAV / MP3 / M4A"}</span>
        </button>
      </div>

      {/* ---- Live Organ & Muscle Motion Inspector ---- */}
      <div className="st-sec-head" style={{ marginTop: 4 }}>
        <h2>Inside your voice</h2>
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
                {spd === 1 ? "1× Audio" : `${spd}× Slow`}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`st-chip${labels ? " on" : ""}`}
            onClick={onToggleLabels}
            title="Show/hide 13 3D anatomical part callouts on the throat"
          >
            13 Organs
          </button>
        </div>
      </div>

      <OrganMotionGrid frame={frame} live={playing}/>

      {/* ---- Interactive Scrubbable Airway Heatmap + A/B Compare ---- */}
      <div className="st-sec-head" style={{ marginTop: 4 }}>
        <h2>Sound by sound</h2>
        <div className="st-mimic-tools">
          {originalUrl && (
            <button
              type="button"
              className={`st-chip${playingOrig ? " on" : ""}`}
              onClick={toggleOriginal}
              title="Listen to the original recording for A/B comparison"
            >
              {playingOrig ? "■ Original" : "▶ Original"}
            </button>
          )}
          {stream && (
            <button
              type="button"
              className="st-chip"
              onClick={onOpenLab}
              title="Reshape this speaker's 78 physical anatomy parameters"
            >
              Edit anatomy
            </button>
          )}
        </div>
      </div>

      {stream && name ? (
        <>
          <Trajectory stream={stream} time={time} onSeek={onSeek}/>
          <p className="st-traj-hint">
            Drag to pause on a sound. Brighter areas show where the airway opens wider.
          </p>
        </>
      ) : (
        <p className="st-notice">
          {available
            ? "Choose a recording to explore it here."
            : "Analyzer weights not loaded yet. Place b2_stft_analyzer.onnx & models.json in ut-clean/ to enable Voice X-Ray."}
        </p>
      )}
    </section>
  );
}
