import { useEffect, useRef, useState } from "react";
import type { Stream } from "../wasm/utClean.ts";
import { assetUrl } from "./voiceCards.ts";

function Trajectory({ stream, time }: { stream: Stream; time: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { ctrl } = stream.drive, frames = ctrl.length / 136;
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
  return (
    <div className="st-trajectory">
      <canvas ref={canvas} width={frames} height={36} aria-label="Tract cell areas over time"/>
      <div className="st-cursor" style={{ left: (time * 20000 / frames) + "%" }}/>
    </div>
  );
}

export function Mimic({ available, busy, name, stream, time, analyze, stop, report }: {
  available: boolean; busy: boolean; name?: string; stream?: Stream; time: number;
  analyze: (audio: Blob, name: string) => void; stop: () => void; report: (error: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const active = useRef(true);
  const [recording, setRecording] = useState(false);
  const [asking, setAsking] = useState(false);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      recorder.current?.stream.getTracks().forEach(t => t.stop());
    };
  }, []);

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
        analyze(new Blob(chunks, { type: rec.mimeType }), "Microphone");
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
      <div className="st-sec-head">
        <h2>Physical Voice Analyzer</h2>
        <span className="mono">6.52M · Local STFT</span>
      </div>
      <input
        ref={input}
        hidden
        type="file"
        accept=".wav,audio/wav,audio/x-wav"
        aria-label="Upload WAV"
        disabled={disabled || recording}
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) analyze(f, f.name);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className={`st-drop${dragging ? " over" : ""}`}
        disabled={disabled || recording}
        onClick={() => input.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files[0];
          if (f && !disabled && !recording) analyze(f, f.name);
        }}
      >
        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 16V3M6 9l6-6 6 6M4 15v4q0 2 2 2h12q2 0 2-2v-4"/>
        </svg>
        <b>{name || "Drop a WAV recording or click to browse"}</b>
        <span>{name ? "Choose another recording to re-analyze" : "Inverts speech into 200 Hz physical vocal-tract gestures on device"}</span>
      </button>

      <div className="st-demo-row" aria-label="Quick demo samples">
        <span className="st-demo-lbl">Quick samples</span>
        {[
          { label: "Female · calm", file: "demos/demo_f01.wav" },
          { label: "Male · warm", file: "demos/demo_m01.wav" },
          { label: "Female · bright", file: "demos/demo_f02.wav" },
        ].map(d => (
          <button
            key={d.file}
            type="button"
            className="st-chip"
            disabled={disabled || recording}
            onClick={async () => {
              try {
                const res = await fetch(assetUrl(d.file));
                if (!res.ok) throw Error(`Demo sample missing (${res.status}). Upload a local WAV.`);
                analyze(await res.blob(), d.label);
              } catch (e) { report(String(e)); }
            }}
          >
            {d.label}
          </button>
        ))}
      </div>

      <button type="button" className={`st-rec-full${recording ? " recording" : ""}`} disabled={disabled} aria-pressed={recording} onClick={record}>
        <i/>
        <span>{recording ? "Stop recording" : asking ? "Waiting for microphone…" : "Record live with microphone"}</span>
      </button>

      <div className="st-sec-head" style={{ marginTop: 6 }}>
        <h2>Tract Trajectory</h2>
        <span className="mono">36 cells · 200 Hz</span>
      </div>
      {stream && name ? (
        <Trajectory stream={stream} time={time}/>
      ) : (
        <p className="st-notice">
          {available
            ? "Record or upload any human voice to invert it into real physical vocal-tract motion, then sculpt its 78 anatomical parameters in the Lab."
            : "Analyzer weights not loaded yet. Place b2_stft_analyzer.onnx & models.json in ut-clean/ to activate live physical mimic."}
        </p>
      )}
    </section>
  );
}
