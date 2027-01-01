import { useState, type PointerEvent } from "react";
import { duration, hz, resizePhone, startFrame, zPitch, type Plan } from "./plan.ts";
import type { VoiceAssetCard } from "./voiceCards.ts";

interface Props {
  plan: Plan;
  change: (next: Plan) => void;
  selected: number;
  select: (i: number) => void;
  card: VoiceAssetCard;
  seconds: number;
}

function drag(e: PointerEvent, onMove: (event: globalThis.PointerEvent) => void) {
  e.preventDefault();
  const target = e.currentTarget;
  target.setPointerCapture(e.pointerId);
  const move = (event: Event) => onMove(event as globalThis.PointerEvent);
  target.addEventListener("pointermove", move);
  target.addEventListener("lostpointercapture", () => target.removeEventListener("pointermove", move), { once: true });
}

function Numeric({ value, min, max, step, unit, name, set }: {
  value: number; min: number; max: number; step: number; unit: string; name: string; set: (v: number) => void;
}) {
  const [editing, edit] = useState<string | null>(null);
  function commit() {
    const v = Number(editing);
    if (editing && Number.isFinite(v)) set(Math.max(min, Math.min(max, Math.round(v / step) * step)));
    edit(null);
  }
  return (
    <label className="st-num">
      {name}
      <span>
        <input
          aria-label={name}
          type="number"
          min={min}
          max={max}
          step={step}
          value={editing ?? value}
          onChange={e => edit(e.target.value)}
          onBlur={commit}
          onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
        />
        {unit}
      </span>
    </label>
  );
}

export function PlanEditor({ plan, change, selected, select, card, seconds }: Props) {
  const phone = plan.phones[selected], start = startFrame(plan, selected);
  const n = duration(plan), center = start + Math.floor(phone.frames / 2);
  const voiced = plan.track[3 * center + 1] >= 0.5;
  const pitch = (t: number) => hz(card, plan.track[3 * t]);
  const rise = Math.max(50, Math.round(card.f0_med_hz / 3 / 10) * 10);
  const mid = Math.round(card.f0_med_hz / 10) * 10;
  const high = Math.max(mid + rise * 1.4, ...plan.phones.map((p, i) => pitch(startFrame(plan, i) + Math.floor(p.frames / 2)) + 10));
  const low = Math.max(35, mid - rise * 1.4);
  const py = (v: number) => 100 * (high - v) / (high - low);
  const line = Array.from({ length: n }, (_, t) => `${100 * (t + 0.5) / n},${py(pitch(t))}`).join(" ");

  function changePitch(index: number, target: number) {
    const track = plan.track.slice(), p = plan.phones[index];
    const x = startFrame(plan, index) + Math.floor(p.frames / 2);
    const delta = zPitch(card, Math.min(550, Math.max(45, target))) - track[x * 3];
    for (let t = 0; t < n; t++) {
      const width = t < x ? p.frames / 2 + (plan.phones[index - 1]?.frames ?? p.frames) / 2
        : p.frames / 2 + (plan.phones[index + 1]?.frames ?? p.frames) / 2;
      if (Math.abs(t - x) < width) track[3 * t] += delta * (0.5 + 0.5 * Math.cos((t - x) * Math.PI / width));
    }
    change({ ...plan, track });
  }

  function toggle() {
    const track = plan.track.slice();
    for (let t = start; t < start + phone.frames; t++) track[t * 3 + 1] = +!voiced;
    change({ ...plan, track });
  }

  return (
    <>
      <div className="st-sec-head">
        <h2>Pitch &amp; Phoneme Plan <small>F0 · Hz</small></h2>
        <span className="st-sec-hint">Drag knots or boundaries</span>
      </div>
      <div className="st-timeline">
        <div className="st-axis-gutter" aria-hidden="true">
          {[mid + rise, mid, mid - rise].map(v => (
            <span key={v} style={{ top: py(v) + "%" }}>{v}</span>
          ))}
        </div>
        <div className="st-timeline-scroll">
          <div className="st-scroll-inner" style={{ minWidth: plan.phones.length * 42 }}>
            <div className="st-curve">
              {[mid + rise, mid, mid - rise].map(v => (
                <div className="st-gridline" key={v} style={{ top: py(v) + "%" }}/>
              ))}
              <div className="st-selected" style={{ left: 100 * start / n + "%", width: 100 * phone.frames / n + "%" }}/>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="stPitchFade" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="var(--coral)" stopOpacity="0.28"/>
                    <stop offset="100%" stopColor="var(--coral)" stopOpacity="0"/>
                  </linearGradient>
                </defs>
                <polygon points={`0,100 ${line} 100,100`} fill="url(#stPitchFade)"/>
                <polyline points={line} fill="none" stroke="var(--coral-hot)" strokeWidth="2.1" vectorEffect="non-scaling-stroke"/>
              </svg>
              {plan.phones.map((p, i) => {
                const x = startFrame(plan, i) + Math.floor(p.frames / 2), f = pitch(x);
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Pitch ${p.ipa} ${Math.round(f)} Hz`}
                    title={Math.round(f) + " Hz"}
                    className={`st-knot${i === selected ? " on" : ""}`}
                    style={{ left: 100 * (x + 0.5) / n + "%", top: py(f) + "%" }}
                    onClick={() => select(i)}
                    onKeyDown={e => {
                      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                        e.preventDefault(); changePitch(i, f + (e.key === "ArrowUp" ? 1 : -1));
                      }
                    }}
                    onPointerDown={e => {
                      select(i);
                      const box = e.currentTarget.parentElement!.getBoundingClientRect();
                      drag(e, event => changePitch(i, high - (high - low) * (event.clientY - box.top) / box.height));
                    }}
                  />
                );
              })}
            </div>
            <div className="st-phones">
              {plan.phones.map((p, i) => (
                <div className={`st-phone${i === selected ? " on" : ""}`} key={i} style={{ width: 100 * p.frames / n + "%" }}>
                  <button type="button" onClick={() => select(i)} aria-pressed={i === selected} title={`${p.ipa} · ${p.frames * 5} ms`}>
                    {p.ipa === "_" ? "–" : p.ipa}<small>{p.frames * 5}</small>
                  </button>
                  <span
                    role="separator"
                    aria-label={`Duration ${p.ipa}`}
                    aria-orientation="vertical"
                    onPointerDown={e => {
                      select(i);
                      const width = e.currentTarget.parentElement!.parentElement!.clientWidth;
                      const left = e.clientX;
                      drag(e, event => change(resizePhone(plan, i, Math.max(1, p.frames + Math.round(n * (event.clientX - left) / width)))));
                    }}
                  />
                </div>
              ))}
            </div>
            {seconds > 0 && <div className="st-cursor" style={{ left: 100 * seconds * 200 / n + "%" }}/>}
          </div>
        </div>
      </div>

      <div className="st-edit-row">
        <span className="st-current-phone">/{phone.ipa}/</span>
        <Numeric name="Duration" value={phone.frames * 5} min={5} max={2000} step={5} unit="ms"
          set={ms => change(resizePhone(plan, selected, Math.min(400, Math.max(1, Math.round(ms / 5)))))}/>
        <Numeric name="Pitch" value={Math.round(pitch(center))} min={45} max={550} step={1} unit="Hz"
          set={v => changePitch(selected, v)}/>
        <button type="button" className="st-voicing" role="switch" aria-checked={voiced} onClick={toggle}>
          <span>Voiced</span><i/>
        </button>
      </div>
    </>
  );
}
