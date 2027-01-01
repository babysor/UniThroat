import { useState } from "react";
import schema from "./anatomy.json";

const groups = ["Vocal tract", "Glottis", "Propagation"];
const labels: Record<string, string> = {
  k: "Tract scale", phi: "Pharyngeal split", pharynx_R: "Pharynx resistance", oral_R: "Oral resistance",
  wall_mass_scale: "Wall mass", mucosa_R: "Mucosa resistance", mucosa_Q: "Mucosa Q", mucosa_hz: "Mucosa frequency",
  hp_hz: "High-pass frequency", chest_tilt: "Chest tilt", mid_db: "Mid gain", directivity_db: "Directivity",
  hf_air_hz: "Air frequency", tension: "Fold tension", openAspiration: "Breathiness",
  oqDyn: "Open quotient dynamics", oqDelta: "Open quotient offset", v6OqCap: "Open quotient limit",
};
const CORE_SPECS: Array<{ group: number; name: string; label: string; unit?: string }> = [
  { group: 0, name: "k", label: "Tract length scale", unit: "×" },
  { group: 0, name: "phi", label: "Pharynx / oral split" },
  { group: 1, name: "tension", label: "Vocal fold tension" },
  { group: 0, name: "openAspiration", label: "Breathiness / aspiration" },
  { group: 0, name: "wall_mass_scale", label: "Wall mass damping", unit: "×" },
  { group: 2, name: "chest_tilt", label: "Chest tilt", unit: "dB" },
  { group: 2, name: "directivity_db", label: "Lip directivity", unit: "dB" },
  { group: 2, name: "hf_air_hz", label: "Air brightness", unit: "Hz" },
];
const GROUP_OFFSET = [0, schema.names[0].length, schema.names[0].length + schema.names[1].length];

function fmtPhysical(index: number, u: number, unit?: string): string {
  const b = (schema as { bounds?: number[][] }).bounds?.[index];
  if (!b || b.length !== 2) return u.toFixed(3);
  const [lo, hi] = b;
  // Match physics_contract.decode_profile / drive.ts: log-space for positive >=2x intervals.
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
  const [group, setGroup] = useState(0);
  const [expanded, setExpanded] = useState(false);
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
          <h2>Physical Anatomy Lab</h2>
          <span className="st-pill-num">{expanded ? "78" : `${coreItems.length} core`}</span>
        </div>
        <div className="st-lab-actions">
          <button type="button" onClick={reset} className="st-chip" disabled={disabled}>
            ↺ Reset to {analyzer ? "analysis" : "card"}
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
          {expanded ? "Core controls (8)" : "All 78 expert parameters ▾"}
        </button>
        {expanded && (
          <div className="st-seg-tabs">
            {groups.map((g, i) => (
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
              const value = profile[item.index];
              return (
                <label key={item.name} className="st-param" title={`profile_u[${item.index}] · ${item.name} = ${value.toFixed(3)}`}>
                  <span className="st-param-row">
                    <span>{item.label}</span>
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
                    onChange={e => { const next = profile.slice(); next[item.index] = Number(e.target.value); change(next); }}
                  />
                </label>
              );
            })}
          </div>
        ) : (
          <div className="st-params-grid" key={group}>
            {schema.names[group].map((name, j) => {
              const index = first + j, value = profile[index];
              const locked = masked && (name === "buccal" || name === "mod0_b2_scale");
              const label = labels[name] || name.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
              return (
                <label key={name} className={`st-param${locked ? " locked" : ""}`} title={`profile_u[${index}] · ${name}`}>
                  <span className="st-param-row">
                    <span>{label}</span>
                    <output>{locked ? "Notch off" : value.toFixed(3)}</output>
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
                    onChange={e => { const next = profile.slice(); next[index] = Number(e.target.value); change(next); }}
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
