import { useRef, useState } from "react";
import { useUiLang, type UiLang } from "../ui/i18n.ts";
import schema from "./anatomy.json";

const ANATOMY_COPY: Record<UiLang, {
  title: string;
  coreCount: (n: number) => string;
  resetCard: string;
  resetAnalysis: string;
  coreBtn: string;
  expertBtn: string;
  groups: [string, string, string];
  notchOff: string;
}> = {
  en: {
    title: "Physical Anatomy Lab",
    coreCount: (n) => `${n} core`,
    resetCard: "↺ Reset to card",
    resetAnalysis: "↺ Reset to analysis",
    coreBtn: "Core controls (8)",
    expertBtn: "All 78 expert parameters ▾",
    groups: ["Vocal tract", "Glottis", "Propagation"],
    notchOff: "Notch off",
  },
  zh: {
    title: "78 维物理声道实验室",
    coreCount: (n) => `${n} 核心`,
    resetCard: "↺ 恢复音色卡",
    resetAnalysis: "↺ 恢复反演值",
    coreBtn: "核心参数 (8)",
    expertBtn: "全部 78 维专家参数 ▾",
    groups: ["声道腔体", "声门声带", "声学辐射"],
    notchOff: "已关闭",
  },
  ja: {
    title: "78次元 物理解剖ラボ",
    coreCount: (n) => `主要 ${n}`,
    resetCard: "↺ カードに戻す",
    resetAnalysis: "↺ 解析値に戻す",
    coreBtn: "主要パラメータ (8)",
    expertBtn: "全 78 専門パラメータ ▾",
    groups: ["声道", "声門", "放射・伝播"],
    notchOff: "オフ",
  },
};

const labels: Record<string, string> = {
  k: "Tract scale", phi: "Pharyngeal split", pharynx_R: "Pharynx resistance", oral_R: "Oral resistance",
  wall_mass_scale: "Wall mass", mucosa_R: "Mucosa resistance", mucosa_Q: "Mucosa Q", mucosa_hz: "Mucosa frequency",
  hp_hz: "High-pass frequency", chest_tilt: "Chest tilt", mid_db: "Mid gain", directivity_db: "Directivity",
  hf_air_hz: "Air frequency", tension: "Fold tension", openAspiration: "Breathiness",
  oqDyn: "Open quotient dynamics", oqDelta: "Open quotient offset", v6OqCap: "Open quotient limit",
};
const CORE_SPECS: Array<{ group: number; name: string; label: Record<UiLang, string>; unit?: string }> = [
  { group: 0, name: "k", label: { en: "Tract length scale", zh: "声道长度尺度", ja: "声道長スケール" }, unit: "×" },
  { group: 0, name: "phi", label: { en: "Pharynx / oral split", zh: "咽腔 / 口腔比例", ja: "咽頭・口腔比率" } },
  { group: 1, name: "tension", label: { en: "Vocal fold tension", zh: "声带张力", ja: "声帯張力" } },
  { group: 0, name: "openAspiration", label: { en: "Breathiness / aspiration", zh: "气声 / 送气度", ja: "息漏れ・気息性" } },
  { group: 0, name: "wall_mass_scale", label: { en: "Wall mass damping", zh: "声道壁阻尼", ja: "声道壁ダンピング" }, unit: "×" },
  { group: 2, name: "chest_tilt", label: { en: "Chest tilt", zh: "胸腔共鸣倾斜", ja: "チェストチルト" }, unit: "dB" },
  { group: 2, name: "directivity_db", label: { en: "Lip directivity", zh: "嘴唇辐射指向", ja: "唇の指向性" }, unit: "dB" },
  { group: 2, name: "hf_air_hz", label: { en: "Air brightness", zh: "高频空气明亮度", ja: "高域ブライトネス" }, unit: "Hz" },
];
const GROUP_OFFSET = [0, schema.names[0].length, schema.names[0].length + schema.names[1].length];

function fmtPhysical(index: number, u: number, unit?: string): string {
  const b = (schema as { bounds?: number[][] }).bounds?.[index];
  if (!b || b.length !== 2) return u.toFixed(3);
  const [lo, hi] = b;
  const val = lo > 0 && hi >= 2 * lo ? lo * Math.pow(hi / lo, u) : lo + u * (hi - lo);
  if (unit === "Hz") return `${Math.round(val)} Hz`;
  if (unit === "dB") return `${val >= 0 ? "+" : ""}${val.toFixed(1)} dB`;
  if (unit === "×") return `${val.toFixed(2)}×`;
  return val.toFixed(2);
}

export function Anatomy({
  profile, change, reset, masked, analyzer, disabled = false, onClose,
}: {
  profile: Float32Array;
  change: (p: Float32Array) => void;
  reset: () => void;
  masked: boolean;
  analyzer: boolean;
  disabled?: boolean;
  onClose?: () => void;
}) {
  const uiLang = useUiLang();
  const copy = ANATOMY_COPY[uiLang];
  const [group, setGroup] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraftState] = useState<Float32Array | null>(null);
  const draftRef = useRef<Float32Array | null>(null);
  const draggingRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const shown = draft ?? profile;

  function setDraft(next: Float32Array | null) {
    draftRef.current = next;
    setDraftState(next);
  }
  function endDrag() {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const committed = draftRef.current;
    setDraft(null);
    if (committed) change(committed);
  }
  function beginDrag() {
    draggingRef.current = true;
    const onUp = () => endDrag();
    window.addEventListener("pointerup", onUp, { once: true });
    window.addEventListener("pointercancel", onUp, { once: true });
    cleanupRef.current = () => {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }
  function updateParam(index: number, value: number) {
    const next = (draftRef.current ?? profile).slice();
    next[index] = value;
    if (draggingRef.current) setDraft(next);
    else change(next);
  }
  const first = schema.names.slice(0, group).flat().length;
  const coreItems = CORE_SPECS.map(spec => {
    const localIdx = schema.names[spec.group].indexOf(spec.name);
    if (localIdx < 0) return null;
    return { ...spec, index: GROUP_OFFSET[spec.group] + localIdx };
  }).filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <section className="st-lab-inner">
      <div className="st-lab-head">
        <div className="st-lab-title">
          <h2>{copy.title}</h2>
          <span className="st-pill-num">{expanded ? "78" : copy.coreCount(coreItems.length)}</span>
        </div>
        <div className="st-lab-actions">
          <button type="button" onClick={reset} className="st-chip" disabled={disabled}>
            {analyzer ? copy.resetAnalysis : copy.resetCard}
          </button>
          {onClose && (
            <button type="button" onClick={onClose} className="st-close-btn" aria-label="Close Lab">
              ×
            </button>
          )}
        </div>
      </div>

      <div className="st-lab-toolbar">
        <button
          type="button"
          className={`st-chip${expanded ? " on" : ""}`}
          aria-expanded={expanded}
          onClick={() => setExpanded(e => !e)}
        >
          {expanded ? copy.coreBtn : copy.expertBtn}
        </button>
        {expanded && (
          <div className="st-seg-tabs">
            {copy.groups.map((g, i) => (
              <button key={g} type="button" className={i === group ? "on" : ""} aria-pressed={i === group} onClick={() => setGroup(i)}>
                {g} <small>{schema.names[i].length}</small>
              </button>
            ))}
          </div>
        )}
      </div>

      <fieldset disabled={disabled} className="st-lab-body">
        {!expanded ? (
          <div className="st-params-grid core">
            {coreItems.map(item => {
              const value = shown[item.index];
              return (
                <label key={item.name} className="st-param" title={`profile_u[${item.index}] · ${item.name} = ${value.toFixed(3)}`}>
                  <span className="st-param-row">
                    <span>{item.label[uiLang]}</span>
                    <output>{fmtPhysical(item.index, value, item.unit)}</output>
                  </span>
                  <input
                    type="range"
                    className="st-slider"
                    min="0"
                    max="1"
                    step="0.001"
                    value={value}
                    style={{ "--pct": `${100 * value}%` } as React.CSSProperties}
                    onPointerDown={beginDrag}
                    onChange={e => updateParam(item.index, Number(e.target.value))}
                    onBlur={endDrag}
                  />
                </label>
              );
            })}
          </div>
        ) : (
          <div className="st-params-grid" key={group}>
            {schema.names[group].map((name, j) => {
              const index = first + j, value = shown[index];
              const locked = masked && (name === "buccal" || name === "mod0_b2_scale");
              const label = labels[name] || name.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
              return (
                <label key={name} className={`st-param${locked ? " locked" : ""}`} title={`profile_u[${index}] · ${name}`}>
                  <span className="st-param-row">
                    <span>{label}</span>
                    <output>{locked ? copy.notchOff : value.toFixed(3)}</output>
                  </span>
                  <input
                    type="range"
                    className="st-slider"
                    min="0"
                    max="1"
                    step="0.001"
                    disabled={locked}
                    value={locked ? 0 : value}
                    style={{ "--pct": `${100 * (locked ? 0 : value)}%` } as React.CSSProperties}
                    onPointerDown={beginDrag}
                    onChange={e => updateParam(index, Number(e.target.value))}
                    onBlur={endDrag}
                  />
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
    </section>
  );
}
