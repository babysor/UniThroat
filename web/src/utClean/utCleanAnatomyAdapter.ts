import { UtCleanTelemetry, type Stream } from "../wasm/utClean.ts";
import type { GridSample, HumanArtic, HumanFrame } from "../wasm/types.ts";
import type { TelemetryMessage } from "../worklet/protocol.ts";
import { add, bezier3, catmullRom, lerpV, polar, v, type Vec } from "../ui/render/geom.ts";
import { jawFn, NEUTRAL, wallX, type AnatomyModel } from "../ui/render/profile.ts";

const LENGTH = 17.012, SPLIT = 8.712 / LENGTH;
const CELLS = 18, STRIDE = 136;

/** The worklet reports A, Ag, Psub, k and phi. Read Av and the moving lengths
 * from the same take's 200 Hz CTRL plane, including after a seek. Extra fields
 * belong only to the UI copy. The 48-word WASM telemetry ABI stays intact. */
export function anatomyFrame(stream: Stream | null, index: number, live?: UtCleanTelemetry) {
  const t = live ?? new UtCleanTelemetry();
  const ctrl = stream?.drive.ctrl;
  const maxFrame = ctrl ? Math.max(0, Math.floor(ctrl.length / STRIDE) - 1) : 0;
  const pos = ctrl ? Math.max(0, Math.min(index, maxFrame)) : 0;
  const baseIdx = Math.floor(pos);
  const off = baseIdx * STRIDE;
  const frac = baseIdx < maxFrame ? pos - baseIdx : 0;
  const read = (i: number) => {
    if (!ctrl || off + i >= ctrl.length) return 0;
    const x = ctrl[off + i];
    return frac ? x + frac * (ctrl[off + STRIDE + i] - x) : x;
  };
  if (!live && stream) {
    for (let i = 0; i < 36; i++) t.words[i] = Math.max(0, read(i));
    t.words[36] = Math.max(0, read(119));
    t.words[37] = read(112);
    t.words[38] = stream.speaker.body[2];
    t.words[39] = stream.speaker.body[1];
  }
  const minAreas = new Float32Array(36);
  if (ctrl) {
    for (let i = 0; i < 36; i++) {
      const a = live ? Math.max(0, t.words[i] || 0) : Math.max(0, read(i));
      minAreas[i] = Math.max(0, Math.min(a, read(72 + i)));
    }
  } else {
    for (let i = 0; i < 36; i++) minAreas[i] = Math.max(0, t.words[i] || 0);
  }
  return Object.assign(t, {
    phLen: read(108), orLen: read(109), Av: Math.max(0, read(110)), f0: read(113), voicing: read(118), minAreas,
  });
}

export type TractFrame = ReturnType<typeof anatomyFrame>;

const areaAt = (t: TractFrame, i: number) => Math.max(0, (t.minAreas ? t.minAreas[i] : t.words[i]) || 0);

// Invert the human tract's regional area law A/k² = alpha * gap^1.4.
// The acoustic grid retains all 36 measured areas, including closures.
function gap(t: TractFrame, i: number) {
  const k = t.k > 0 ? t.k : 1;
  const alpha = i < CELLS ? 2 : i < 30 ? 2.6 : i < 33 ? 2 : 1.6;
  return (areaAt(t, i) / (k * k * alpha)) ** (1 / 1.4);
}

function articulation(t: TractFrame): HumanArtic {
  // A section area does not uniquely determine a pose. Average neighbouring
  // gaps for the mobile tissue, in template cm, independently of speaker size.
  const k = t.k > 0 ? t.k : 1;
  const k2 = k * k;
  const at = (i: number) => (gap(t, i - 1) + 2 * gap(t, i) + gap(t, i + 1)) / 4;
  const root = at(9), back = at(14), dorsum = at(23), blade = at(28), tip = at(31);
  const jaw = (dorsum + blade + tip) / 3;
  // Use the solver's true front constriction M (min of cells 34 and 35).
  const exit = Math.min(areaAt(t, 34), areaAt(t, 35)) / k2;
  const preExit = areaAt(t, 32) / k2;
  const denom = exit + preExit;
  const spread = denom > 0 ? Math.sqrt(Math.max(0, exit / denom)) : 0;
  const width = 1.1 + (4.6 - 1.1) * spread;
  return {
    ...NEUTRAL, jaw,
    root: root - 1,
    tbX: NEUTRAL.tbX + (back - blade) / 2,
    tbY: 10.3 - 2.25 - dorsum,
    ttX: NEUTRAL.ttX + (blade - tip) / 2,
    ttY: 9.05 - tip - jaw / 2,
    lipAp: 4 * exit / (Math.PI * width),
    lipWidth: spread, lipProt: 1 - spread,
    velum: Math.max(0, t.Av || 0) / k2,
    larynx: LENGTH * t.phi - t.phLen / k,
  };
}

export interface OrganSnapshot {
  /** Fundamental frequency in Hz (0 when silent/unvoiced) */
  f0Hz: number;
  /** Voicing probability / glottal vibration strength [0, 1] */
  voicing: number;
  /** Subglottal lung driving pressure in cmH2O */
  lungCmH2O: number;
  /** Estimated jaw opening in cm */
  jawCm: number;
  /** Normalized jaw opening [0, 1] for meter display */
  jawPct: number;
  /** Tongue place label based on front-back constriction */
  tongueZone: "Front" | "Mid" | "Back";
  /** Narrowest oral/tongue constriction area in cm² */
  tongueMinCm2: number;
  /** Normalized tongue constriction tightness [0, 1] (1 = tight closure) */
  tongueTightPct: number;
  /** Lip posture description */
  lipState: "Sealed" | "Rounded" | "Open";
  /** Normalized lip aperture [0, 1] */
  lipOpenPct: number;
  /** Velopharyngeal (soft palate) port area in cm² */
  velumCm2: number;
  /** True when the soft palate drops open for nasal sounds (m/n/ŋ) */
  nasalOpen: boolean;
  /** Normalized velum opening [0, 1] */
  velumPct: number;
}

/** Human-readable live organ & muscle telemetry derived from the exact same 200 Hz frame that drives the 3D CT tract. */
export function organSnapshot(t: TractFrame): OrganSnapshot {
  const k = t.k > 0 ? t.k : 1;
  const a = articulation(t);
  const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
  // Find narrowest constriction across pharyngeal + oral tongue cells (8..32), including complete stops (area === 0)
  let minArea = Number.POSITIVE_INFINITY;
  let minCell = 23;
  for (let i = 8; i <= 32; i++) {
    const area = Math.max(0, t.words[i] || 0);
    if (area < minArea) {
      minArea = area;
      minCell = i;
    }
  }
  if (!Number.isFinite(minArea)) minArea = 0;
  const tongueZone: OrganSnapshot["tongueZone"] = minCell >= 26 ? "Front" : minCell <= 17 ? "Back" : "Mid";
  const normMin = minArea / (k * k);
  const tongueTightPct = clamp01(1 - normMin / 2.4);

  const lipAreaNorm = t.orAreas[17] / (k * k);
  const lipState: OrganSnapshot["lipState"] =
    a.lipAp < 0.14 || lipAreaNorm < 0.18 ? "Sealed" : a.lipWidth < 0.56 ? "Rounded" : "Open";
  const lipOpenPct = clamp01(a.lipAp / 1.4);

  const velumCm2 = Math.max(0, t.Av);
  const nasalOpen = velumCm2 / (k * k) > 0.12;
  const velumPct = clamp01((velumCm2 / (k * k)) / 1.1);

  const lungCmH2O = Math.max(0, t.pSub) / 980.665;
  const voicing = clamp01(t.voicing);
  const f0Hz = voicing > 0.25 && t.f0 > 40 ? t.f0 : 0;

  return {
    f0Hz,
    voicing,
    lungCmH2O,
    jawCm: Math.max(0, a.jaw),
    jawPct: clamp01(a.jaw / 2.0),
    tongueZone,
    tongueMinCm2: minArea,
    tongueTightPct,
    lipState,
    lipOpenPct,
    velumCm2,
    nasalOpen,
    velumPct,
  };
}

/** Quasi-steady visualization only. Treat the glottis and narrowest pharynx
 * as orifices in series with parallel oral and nasal exits. In cgs, Psub
 * (dyn/cm²) and air density (g/cm³) give speed in cm/s and flow in cm³/s. */
function airflow(t: TractFrame, a: HumanArtic): TelemetryMessage {
  const rho = 0.0012, p = Math.max(0, t.pSub);
  const oral = Math.max(0, Math.min(...t.orAreas));
  const phMin = Math.max(0, Math.min(...t.phAreas));
  const outlets = oral + Math.max(0, t.Av);
  const ag = Math.max(0, t.aperture);
  const effective = ag > 1e-5 && phMin > 1e-5 && outlets > 1e-5
    ? 1 / Math.hypot(1 / ag, 1 / phMin, 1 / outlets)
    : 0;
  const glottal = effective * Math.sqrt(2 * p / rho);
  const flow = new Float32Array(36).fill(glottal, 0, CELLS);
  flow.fill(outlets > 1e-5 ? glottal * oral / outlets : 0, CELLS);
  const pressureRms = flow.map((u, i) => (t.words[i] > 1e-4 ? rho * (u / t.words[i]) ** 2 / 2 : 0));
  return {
    type: "telemetry", nPh: CELLS, nOr: CELLS, body: { female: 0, child: 0 }, load: 0, beatStep: -1,
    t: {
      artic: Float32Array.from(Object.values(a)), phAreas: t.phAreas, orAreas: t.orAreas,
      phLen: t.phLen, orLen: t.orLen, velumPort: t.Av, pressureRms, flow,
      glottalArea: Float32Array.of(t.aperture), glottalFlow: Float32Array.of(glottal),
      gate: Number(glottal > 0), pLung: p / 980.665, f0: t.f0, voicing: t.voicing,
      noiseLevel: 0, noiseNode: -1, outRms: 0, clock: 0, active: [],
    },
  };
}

/** One stable geometry model per body, so Anatomy3D can retain its skull,
 * teeth and skin between updates. Landmarks follow the midsagittal vocal-tract template in cm. */
export class UtCleanAnatomyAdapter implements AnatomyModel {
  readonly tract;
  readonly bodyParams;

  constructor(readonly k: number, readonly phi: number) {
    const pharynx = phi / SPLIT;
    this.bodyParams = { pharynx, lipWidth: 4.6, openPhase: 0 };
    this.tract = {
      scale: k,
      P: (x: number, y: number) => v(
        (x > 0.5 ? 0.5 + (x - 0.5) * 0.86 : x) * k,
        (y < 7 ? 7 - (7 - y) * pharynx : y) * k,
      ),
    };
  }

  update(t: TractFrame, live: boolean) {
    const a = articulation(t);
    return { a, f: this.frame(a, t), tele: live ? airflow(t, a) : null };
  }

  nodeS(ph: number, or: number) {
    return Float64Array.from({ length: 36 }, (_, i) =>
      i < CELLS ? (i + .5) / CELLS * ph : ph + (i - CELLS + .5) / CELLS * or);
  }

  // Route A has no branch-indexed noise telemetry.
  branchS() { return -1; }

  frame(a: HumanArtic, t?: TractFrame): HumanFrame {
    const { k, phi } = this, { P } = this.tract, J = jawFn(this, a);
    const offset = (p: Vec, x: number, y: number) => add(p, v(x * k, y * k));
    const ph = t?.phLen ?? LENGTH * phi * k, or = t?.orLen ?? LENGTH * (1 - phi) * k;
    const glottis = offset(P(0, 0), 0, a.larynx);
    const jawBone = [J(7.25, 6.75), J(7.4, 5.4), J(6.4, 4.6), J(3.5, 4.4), J(1.2, 5.2), J(-.6, 7.4), J(-1.9, 9.6)];
    const upperTeeth = [P(6.15, 9.36), P(6.78, 8.7), P(7.12, 7.95), P(7.38, 8.7), P(7.4, 9.3)];
    const lowerTeeth = [J(6.45, 6.55), J(6.72, 7.15), J(6.95, 7.75), J(7.12, 7.45)];

    // The lip patches and label anchors share edge index 6.
    const mouth = offset(P(8.15 + .12 * (1 - a.lipWidth), 7.85), .95 * a.lipProt, -.3 * a.jaw);
    const up = offset(mouth, -.15, .35 * a.lipAp), lo = offset(mouth, -.25, -.65 * a.lipAp);
    const ub = P(7.32, 8.35), lb = J(7.32, 7.1);
    const upperLip = bezier3(ub, offset(ub, .3, .05), offset(up, -.35, .12), up, 7)
      .concat(bezier3(up, offset(up, .25, .35), P(8.3, 9.6), P(7.9, 10.4), 6).slice(1));
    const lowerLip = bezier3(lb, offset(lb, .25, -.05), offset(lo, -.3, -.12), lo, 7)
      .concat(bezier3(lo, offset(lo, .3, -.4), J(8.1, 6.3), J(7.6, 5.6), 6).slice(1));

    const pns = P(1, 9.75), opening = Math.max(0, a.velum) / 1.2;
    const angle = (194 + 46 * opening) * Math.PI / 180;
    const flap = (side: number) => Array.from({ length: 11 }, (_, i) => {
      const u = i / 10, sag = Math.sin(Math.PI * u) * (.3 * opening - .12);
      const center = offset(polar(pns, 2.8 * k * u, angle), 0, -sag);
      return polar(center, side * (.48 - .2 * u) * k, angle + Math.PI / 2);
    });
    const velum = [...flap(-1), ...flap(1).reverse()];
    const nasalCavity = catmullRom([pns, P(2.5, 10.8), P(5, 11.2), P(7.3, 10.6), P(8, 10.1)], 4);

    // Attach each cross-section to the posterior wall, then the soft and
    // hard palate. Turn its normal through the bend behind the tongue.
    const wall = (y: number) => P(wallX(y), y);
    const outer = [
      ...catmullRom([offset(glottis, -.75, .2), wall(2), wall(4), wall(6), wall(7.5)], 4),
      velum[13], velum[15], velum[17], velum[19],
      ...catmullRom([P(1, 9.6), P(2.7, 10.18), P(4.4, 10.25), P(5.7, 9.72), P(6.5, 9.05), upperTeeth[2]], 2),
      upperLip[1], upperLip[3], upperLip[5], up,
    ];
    const nodeS = this.nodeS(ph, or);
    const grid: GridSample[] = outer.map((p, i) => {
      const area = t ? areaAt(t, i) : 1.5 * k * k;
      const turn = Math.min(1, Math.max(0, (i - 14) / 6));
      const ray = Math.PI * (1 - .5 * turn);
      const d = k * (i === 35 ? a.lipAp : t ? gap(t, i) : 1);
      const inner = polar(p, -d, ray);
      return { outer: p, inner, mid: lerpV(p, inner, .5), d, area, s: nodeS[i],
        region: i < 5 ? 0 : i < CELLS ? 1 : i < 31 ? 2 : 3, ray };
    });
    const inner = grid.map(g => g.inner);
    const tongueCenter = P(a.tbX, a.tbY), tip = P(a.ttX, a.ttY);
    const tongue = catmullRom([...inner.slice(7, 30), tip, J(6, 6.6), J(4, 5.7), J(2, 5.8)], 2);
    const epiglottis = [offset(P(.3, 2.4), 0, a.larynx), inner[9], inner[7]];
    return {
      outer, inner, grid, glottis, jawBone, upperLip, lowerLip, upperTeeth, lowerTeeth,
      tongue, tip, tongueCenter, tongueRadius: 2.25 * k, velum, nasalCavity, epiglottis,
      length: ph + or, pharynxLength: ph, splitIndex: CELLS, teethS: nodeS[30], lipS: ph + or,
      velumPort: Math.max(0, a.velum) * k * k, lipArea: grid[35].area,
    };
  }
}
