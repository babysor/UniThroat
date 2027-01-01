import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useUiLang, type UiLang } from "../ui/i18n.ts";
import {
  IPA_GROUPS,
  applyPlanTransform,
  deletePhoneAt,
  duration,
  hz,
  insertPhoneAfter,
  phoneRateFactor,
  replacePhoneIpa,
  resizePhone,
  shiftPhoneEnergy,
  startFrame,
  zPitch,
  type Plan,
  type PlanTransform,
} from "./plan.ts";
import type { VoiceAssetCard } from "./voiceCards.ts";

const PLAN_COPY: Record<UiLang, {
  title: string;
  dragHint: string;
  global: string;
  whisper: string;
  reset: string;
  speed: string;
  pitch: string;
  range: string;
  selectedPhoneme: string;
  addPause: string;
  addIpa: string;
  del: string;
  duration: string;
  energy: string;
  voiced: string;
}> = {
  en: {
    title: "Pitch & Phoneme Plan",
    dragHint: "Drag knots or borders",
    global: "GLOBAL",
    whisper: "Whisper",
    reset: "Reset",
    speed: "Speed",
    pitch: "Pitch",
    range: "Range",
    selectedPhoneme: "SELECTED PHONEME",
    addPause: "+ Pause",
    addIpa: "+ IPA",
    del: "Delete",
    duration: "Duration",
    energy: "Energy",
    voiced: "Voiced",
  },
  zh: {
    title: "音高与音素编排",
    dragHint: "拖动音高节点或音素边界",
    global: "全局控制",
    whisper: "耳语",
    reset: "重置",
    speed: "语速",
    pitch: "音高",
    range: "起伏",
    selectedPhoneme: "当前选中音素",
    addPause: "+ 停顿",
    addIpa: "+ 音素",
    del: "删除",
    duration: "时长",
    energy: "响度",
    voiced: "浊音",
  },
  ja: {
    title: "ピッチ・音素プラン",
    dragHint: "ノードや境界をドラッグ",
    global: "全体設定",
    whisper: "ささやき",
    reset: "リセット",
    speed: "速度",
    pitch: "ピッチ",
    range: "抑揚",
    selectedPhoneme: "選択中の音素",
    addPause: "+ 休止",
    addIpa: "+ 音素",
    del: "削除",
    duration: "長さ",
    energy: "強さ",
    voiced: "有声",
  },
};

interface Props {
  plan: Plan;
  transform: PlanTransform;
  change: (next: Plan) => void;
  changeTransform: (next: PlanTransform) => void;
  canReset: boolean;
  onReset: () => void;
  selected: number;
  select: (i: number) => void;
  card: VoiceAssetCard;
  seconds: number;
}

function drag(
  e: PointerEvent,
  onMove: (event: globalThis.PointerEvent) => void,
  onEnd: () => void,
) {
  e.preventDefault();
  e.stopPropagation();
  const target = e.currentTarget;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    target.removeEventListener("pointermove", move);
    target.removeEventListener("lostpointercapture", finish);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
    onEnd();
  };
  const move = (event: Event) => onMove(event as globalThis.PointerEvent);
  try {
    target.setPointerCapture(e.pointerId);
    target.addEventListener("lostpointercapture", finish, { once: true });
  } catch {
    // Fallback for synthetic events without active pointer id.
  }
  target.addEventListener("pointermove", move);
  window.addEventListener("pointerup", finish, { once: true });
  window.addEventListener("pointercancel", finish, { once: true });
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

function CommitSlider({
  ariaLabel,
  value,
  min,
  max,
  step,
  onDraft,
  onCommit,
}: {
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onDraft: (v: number) => void;
  onCommit: (v: number) => void;
}) {
  const dragging = useRef(false);
  const latest = useRef(value);
  const cleanupRef = useRef<(() => void) | null>(null);

  function endDrag() {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!dragging.current) return;
    dragging.current = false;
    onCommit(latest.current);
  }

  const pct = max > min ? (100 * (value - min)) / (max - min) : 0;
  return (
    <input
      type="range"
      className="st-slider"
      aria-label={ariaLabel}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ "--pct": `${Math.max(0, Math.min(100, pct))}%` } as CSSProperties}
      onPointerDown={() => {
        dragging.current = true;
        latest.current = value;
        const onUp = () => endDrag();
        window.addEventListener("pointerup", onUp, { once: true });
        window.addEventListener("pointercancel", onUp, { once: true });
        cleanupRef.current = () => {
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
        };
      }}
      onChange={e => {
        const next = Number(e.target.value);
        latest.current = next;
        if (dragging.current) onDraft(next);
        else onCommit(next);
      }}
      onBlur={endDrag}
    />
  );
}

export function PlanEditor({
  plan,
  transform,
  change,
  changeTransform,
  canReset,
  onReset,
  selected,
  select,
  card,
  seconds,
}: Props) {
  const uiLang = useUiLang();
  const copy = PLAN_COPY[uiLang];
  const [draft, setDraftState] = useState<{ plan: Plan; transform: PlanTransform } | null>(null);
  const [dragBadge, setDragBadge] = useState<string | null>(null);
  const draftRef = useRef<{ plan: Plan; transform: PlanTransform } | null>(null);

  function setDraft(next: { plan: Plan; transform: PlanTransform } | null) {
    draftRef.current = next;
    setDraftState(next);
  }

  const activePlan = draft?.plan ?? plan;
  const activeTransform = draft?.transform ?? transform;
  const safeSelected = Math.max(0, Math.min(activePlan.phones.length - 1, selected));
  const view = applyPlanTransform(activePlan, card, activeTransform);
  const basePhone = activePlan.phones[safeSelected];
  const phone = view.phones[safeSelected];
  const start = startFrame(view, safeSelected);
  const n = duration(view);
  const center = start + Math.floor(phone.frames / 2);
  const voiced = view.track[3 * center + 1] >= 0.5;
  const energy = view.track[3 * center + 2];
  const pitch = (t: number) => hz(card, view.track[3 * t]);
  const rise = Math.max(50, Math.round(card.f0_med_hz / 3 / 10) * 10);
  const mid = Math.round(card.f0_med_hz / 10) * 10;
  const high = Math.max(
    mid + rise * 1.4,
    ...view.phones.map((p, i) => pitch(startFrame(view, i) + Math.floor(p.frames / 2)) + 10),
  );
  const low = Math.max(
    35,
    Math.min(
      mid - rise * 1.4,
      ...view.phones.map((p, i) => pitch(startFrame(view, i) + Math.floor(p.frames / 2)) - 10),
    ),
  );
  const py = (v: number) => (100 * (high - v)) / (high - low);
  const ey = (z: number) => 92 - 80 * Math.max(0, Math.min(1, (z + 2.5) / 5));
  const line = Array.from({ length: n }, (_, t) => `${(100 * (t + 0.5)) / n},${py(pitch(t))}`).join(" ");
  const energyLine = Array.from({ length: n }, (_, t) => `${(100 * (t + 0.5)) / n},${ey(view.track[3 * t + 2])}`).join(" ");
  const timelineMinWidth = Math.max(activePlan.phones.length * 48, 360);

  function withPitchChange(
    base: Plan,
    xform: PlanTransform,
    baseView: Plan,
    index: number,
    targetHz: number,
  ): Plan {
    const bp = base.phones[index];
    if (!bp) return base;
    const baseViewStart = startFrame(baseView, index);
    const baseViewCenter = baseViewStart + Math.floor(baseView.phones[index].frames / 2);
    const baseViewZ = baseView.track[3 * baseViewCenter];
    const clampedHz = Math.min(550, Math.max(45, targetHz));
    const deltaZ = (zPitch(card, clampedHz) - baseViewZ) / Math.max(0.15, xform.pitchRange);

    const track = base.track.slice();
    const total = duration(base);
    const x = startFrame(base, index) + Math.floor(bp.frames / 2);
    for (let t = 0; t < total; t++) {
      const width = t < x
        ? bp.frames / 2 + (base.phones[index - 1]?.frames ?? bp.frames) / 2
        : bp.frames / 2 + (base.phones[index + 1]?.frames ?? bp.frames) / 2;
      if (Math.abs(t - x) < width) {
        track[3 * t] += deltaZ * (0.5 + 0.5 * Math.cos((t - x) * Math.PI / width));
      }
    }
    return { ...base, track };
  }

  function commitPitch(index: number, targetHz: number) {
    const next = withPitchChange(activePlan, activeTransform, view, index, targetHz);
    if (next !== activePlan) change(next);
  }

  function toggleVoicing() {
    const baseStart = startFrame(activePlan, safeSelected);
    const track = activePlan.track.slice();
    for (let t = baseStart; t < baseStart + basePhone.frames; t++) track[t * 3 + 1] = +!voiced;
    change({ ...activePlan, track });
  }

  const rateFactor = phoneRateFactor(basePhone, activeTransform.rate, activeTransform.smartRate);
  const canDelete = activePlan.phones.length > 1;
  const totalSec = (n * 5) / 1000;

  return (
    <>
      <div className="st-sec-head">
        <h2>{copy.title} <small>{totalSec.toFixed(2)} s</small></h2>
        <span className="st-sec-hint">
          {dragBadge ? <b className="st-drag-badge">{dragBadge}</b> : copy.dragHint}
        </span>
      </div>

      <div className="st-prosody-card" role="group" aria-label="Global prosody controls">
        <div className="st-card-head">
          <span className="st-scope-tag">{copy.global}</span>
          <div className="st-prosody-toggles">
            <button
              type="button"
              className={`st-chip st-mini-chip${activeTransform.whisper ? " on" : ""}`}
              aria-pressed={activeTransform.whisper}
              onClick={() => changeTransform({ ...activeTransform, whisper: !activeTransform.whisper })}
            >
              {copy.whisper}
            </button>
            <button
              type="button"
              className="st-chip st-mini-chip"
              disabled={!canReset}
              onClick={onReset}
            >
              {copy.reset}
            </button>
          </div>
        </div>
        <div className="st-prosody-grid">
          <div className="st-pctrl">
            <span className="st-pctrl-lbl" onDoubleClick={() => changeTransform({ ...activeTransform, rate: 1 })}>{copy.speed}</span>
            <CommitSlider
              ariaLabel="Global speech speed"
              min={0.5}
              max={2.0}
              step={0.05}
              value={activeTransform.rate}
              onDraft={rate => {
                setDraft({ plan: activePlan, transform: { ...activeTransform, rate } });
                setDragBadge(`${rate.toFixed(2)}×`);
              }}
              onCommit={rate => {
                setDraft(null);
                setDragBadge(null);
                changeTransform({ ...activeTransform, rate });
              }}
            />
            <output className="mono">{activeTransform.rate.toFixed(2)}×</output>
          </div>

          <div className="st-pctrl">
            <span className="st-pctrl-lbl" onDoubleClick={() => changeTransform({ ...activeTransform, pitchSemi: 0 })}>{copy.pitch}</span>
            <CommitSlider
              ariaLabel="Global pitch shift in semitones"
              min={-12}
              max={12}
              step={0.5}
              value={activeTransform.pitchSemi}
              onDraft={pitchSemi => {
                setDraft({ plan: activePlan, transform: { ...activeTransform, pitchSemi } });
                setDragBadge(`${pitchSemi > 0 ? "+" : ""}${pitchSemi.toFixed(1)} st`);
              }}
              onCommit={pitchSemi => {
                setDraft(null);
                setDragBadge(null);
                changeTransform({ ...activeTransform, pitchSemi });
              }}
            />
            <output className="mono">{activeTransform.pitchSemi > 0 ? "+" : ""}{activeTransform.pitchSemi.toFixed(1)} st</output>
          </div>

          <div className="st-pctrl">
            <span className="st-pctrl-lbl" onDoubleClick={() => changeTransform({ ...activeTransform, pitchRange: 1 })}>{copy.range}</span>
            <CommitSlider
              ariaLabel="Global pitch range"
              min={0.2}
              max={2.0}
              step={0.05}
              value={activeTransform.pitchRange}
              onDraft={pitchRange => {
                setDraft({ plan: activePlan, transform: { ...activeTransform, pitchRange } });
                setDragBadge(`${pitchRange.toFixed(2)}×`);
              }}
              onCommit={pitchRange => {
                setDraft(null);
                setDragBadge(null);
                changeTransform({ ...activeTransform, pitchRange });
              }}
            />
            <output className="mono">{activeTransform.pitchRange.toFixed(2)}×</output>
          </div>
        </div>
      </div>

      <div className="st-timeline">
        <div className="st-axis-gutter" aria-hidden="true">
          {[mid + rise, mid, mid - rise].map(v => (
            <span key={v} style={{ top: py(v) + "%" }}>{v}</span>
          ))}
        </div>
        <div className="st-timeline-scroll">
          <div className="st-scroll-inner" style={{ minWidth: timelineMinWidth }}>
            <div className="st-curve">
              {[mid + rise, mid, mid - rise].map(v => (
                <div className="st-gridline" key={v} style={{ top: py(v) + "%" }}/>
              ))}
              <div className="st-selected" style={{ left: (100 * start) / n + "%", width: (100 * phone.frames) / n + "%" }}/>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="stPitchFade" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="var(--coral)" stopOpacity="0.28"/>
                    <stop offset="100%" stopColor="var(--coral)" stopOpacity="0"/>
                  </linearGradient>
                </defs>
                <polyline
                  points={energyLine}
                  fill="none"
                  stroke="var(--violet)"
                  strokeOpacity="0.55"
                  strokeWidth="1.3"
                  strokeDasharray="3 2"
                  vectorEffect="non-scaling-stroke"
                />
                <polygon points={`0,100 ${line} 100,100`} fill="url(#stPitchFade)"/>
                <polyline points={line} fill="none" stroke="var(--coral-hot)" strokeWidth="2.1" vectorEffect="non-scaling-stroke"/>
              </svg>
              {view.phones.map((p, i) => {
                const x = startFrame(view, i) + Math.floor(p.frames / 2), f = pitch(x);
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Pitch ${p.ipa} ${Math.round(f)} Hz`}
                    className={`st-knot${i === safeSelected ? " on" : ""}`}
                    style={{ left: (100 * (x + 0.5)) / n + "%", top: py(f) + "%" }}
                    onClick={() => select(i)}
                    onKeyDown={e => {
                      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                        e.preventDefault();
                        const stepDir = e.key === "ArrowUp" ? 1 : -1;
                        commitPitch(i, f + stepDir);
                      }
                    }}
                    onPointerDown={e => {
                      select(i);
                      const basePlan = activePlan;
                      const baseTransform = activeTransform;
                      const baseView = view;
                      const box = e.currentTarget.parentElement!.getBoundingClientRect();
                      const localHigh = high;
                      const localLow = low;
                      drag(
                        e,
                        event => {
                          const targetHz = localHigh - ((localHigh - localLow) * (event.clientY - box.top)) / box.height;
                          const clamped = Math.min(550, Math.max(45, targetHz));
                          const nextPlan = withPitchChange(basePlan, baseTransform, baseView, i, clamped);
                          setDraft({ plan: nextPlan, transform: baseTransform });
                          setDragBadge(`/${p.ipa}/ ${Math.round(clamped)} Hz`);
                        },
                        () => {
                          const committed = draftRef.current;
                          setDraft(null);
                          setDragBadge(null);
                          if (committed && committed.plan !== basePlan) change(committed.plan);
                        },
                      );
                    }}
                  />
                );
              })}
            </div>
            <div className="st-phones">
              {view.phones.map((p, i) => {
                const estWidthPx = (timelineMinWidth * p.frames) / n;
                const disableHandle = estWidthPx < 13;
                return (
                  <div className={`st-phone${i === safeSelected ? " on" : ""}`} key={i} style={{ width: (100 * p.frames) / n + "%" }}>
                    <button
                      type="button"
                      onClick={() => select(i)}
                      aria-pressed={i === safeSelected}
                    >
                      {p.ipa === "_" ? "–" : p.ipa}<small>{p.frames * 5}</small>
                    </button>
                    <span
                      role="separator"
                      aria-label={`Duration ${p.ipa}`}
                      aria-orientation="vertical"
                      style={disableHandle ? { pointerEvents: "none" } : undefined}
                      onPointerDown={e => {
                        select(i);
                        const basePlan = activePlan;
                        const baseTransform = activeTransform;
                        const viewFrames = p.frames;
                        const viewTotal = n;
                        const factor = phoneRateFactor(basePlan.phones[i], baseTransform.rate, baseTransform.smartRate);
                        const trackWidth = e.currentTarget.parentElement!.parentElement!.clientWidth || timelineMinWidth;
                        const startX = e.clientX;
                        drag(
                          e,
                          event => {
                            const deltaFrames = Math.round((viewTotal * (event.clientX - startX)) / trackWidth);
                            const nextViewFrames = Math.max(1, viewFrames + deltaFrames);
                            const nextBaseFrames = Math.max(1, Math.round(nextViewFrames / factor));
                            const nextPlan = resizePhone(basePlan, i, nextBaseFrames);
                            setDraft({ plan: nextPlan, transform: baseTransform });
                            setDragBadge(`/${p.ipa}/ ${nextViewFrames * 5} ms`);
                          },
                          () => {
                            const committed = draftRef.current;
                            setDraft(null);
                            setDragBadge(null);
                            if (committed && committed.plan !== basePlan) change(committed.plan);
                          },
                        );
                      }}
                    />
                  </div>
                );
              })}
            </div>
            {seconds > 0 && <div className="st-cursor" style={{ left: (100 * seconds * 200) / n + "%" }}/>}
          </div>
        </div>
      </div>

      <div className="st-phone-card" role="group" aria-label="Selected phoneme controls">
        <div className="st-card-head">
          <span className="st-scope-tag is-phone">
            <i className="st-scope-dot" aria-hidden="true"/>
            {copy.selectedPhoneme}
          </span>
          <div className="st-inline-actions">
            <button
              type="button"
              className="st-chip st-mini-chip"
              aria-label="Insert pause"
              onClick={() => {
                const next = insertPhoneAfter(activePlan, safeSelected, "_", 30);
                select(safeSelected + 1);
                change(next);
              }}
            >
              {copy.addPause}
            </button>
            <button
              type="button"
              className="st-chip st-mini-chip"
              aria-label="Insert IPA"
              onClick={() => {
                const next = insertPhoneAfter(activePlan, safeSelected, "ə", 16);
                select(safeSelected + 1);
                change(next);
              }}
            >
              {copy.addIpa}
            </button>
            <button
              type="button"
              className="st-chip st-mini-chip st-danger-chip"
              aria-label="Delete phone"
              disabled={!canDelete}
              onClick={() => {
                const next = deletePhoneAt(activePlan, safeSelected);
                select(Math.min(safeSelected, next.phones.length - 1));
                change(next);
              }}
            >
              {copy.del}
            </button>
          </div>
        </div>
        <div className="st-edit-row">
          <select
            className="st-ipa-select"
            aria-label="IPA phoneme"
            value={basePhone.ipa === "ɡ" ? "g" : basePhone.ipa}
            onChange={e => change(replacePhoneIpa(activePlan, safeSelected, e.target.value))}
          >
            {IPA_GROUPS.map(group => (
              <optgroup key={group.label} label={group.label}>
                {group.items.map(sym => (
                  <option key={sym} value={sym}>{sym === "_" ? "–" : `/${sym}/`}</option>
                ))}
              </optgroup>
            ))}
          </select>

          <Numeric
            name={copy.duration}
            value={phone.frames * 5}
            min={5}
            max={2000}
            step={5}
            unit="ms"
            set={ms => {
              const nextBaseFrames = Math.max(1, Math.round(ms / 5 / rateFactor));
              change(resizePhone(activePlan, safeSelected, nextBaseFrames));
            }}
          />
          <Numeric
            name={copy.pitch}
            value={Math.round(pitch(center))}
            min={45}
            max={550}
            step={1}
            unit="Hz"
            set={v => commitPitch(safeSelected, v)}
          />

          <label className="st-energy-ctrl">
            <span>{copy.energy}</span>
            <CommitSlider
              ariaLabel="Selected phoneme energy"
              min={-2.5}
              max={2.5}
              step={0.1}
              value={Math.max(-2.5, Math.min(2.5, energy))}
              onDraft={val => {
                setDraft({ plan: shiftPhoneEnergy(activePlan, safeSelected, val), transform: activeTransform });
                setDragBadge(`${copy.energy} ${val > 0 ? "+" : ""}${val.toFixed(1)}`);
              }}
              onCommit={val => {
                setDraft(null);
                setDragBadge(null);
                const nextPlan = shiftPhoneEnergy(activePlan, safeSelected, val);
                if (nextPlan !== activePlan) change(nextPlan);
              }}
            />
            <output className="mono">{energy > 0 ? "+" : ""}{energy.toFixed(1)}</output>
          </label>

          <button type="button" className="st-voicing" role="switch" aria-checked={voiced} onClick={toggleVoicing}>
            <span>{copy.voiced}</span><i/>
          </button>
        </div>
      </div>
    </>
  );
}
