import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RealisticAnatomy3D } from "../ui/render/realistic3d.ts";
import { drawPartsOverlay, hitTestPartsOverlay, type ProjectedPartHit } from "../ui/render/partsOverlay3d.ts";
import { UtCleanAnatomyAdapter, type TractFrame } from "./utCleanAnatomyAdapter.ts";

export { anatomyFrame as staticFrame } from "./utCleanAnatomyAdapter.ts";

function mountStage(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const gl = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const ctx = overlay.getContext("2d")!;
  const ct = new RealisticAnatomy3D(null);
  ct.centred = true;
  ct.initEnv(gl);
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.22;

  const controls = new OrbitControls(ct.camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.8;

  let model: UtCleanAnatomyAdapter | undefined;
  let source: TractFrame, live = false, labels = false;
  let refit = true, disposed = false, request = 0, previous = 0;
  let hits: ProjectedPartHit[] = [];
  let hover: string | null = null, pinned: string | null = null;

  function invalidate() {
    if (!disposed && !request) request = requestAnimationFrame(draw);
  }

  function draw(now: number) {
    request = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!source?.k || !w || !h) return;
    if (model?.k !== source.k || model.phi !== source.phi) {
      model = new UtCleanAnatomyAdapter(source.k, source.phi);
      ct.resetMotion();
      refit = true;
    }
    const camera = ct.camera;
    if (refit) {
      refit = false;
      ct.resize(w, h);
      const { target, home } = ct.poses(model);
      const offset = home.sub(target);
      // Dramatic slightly angled 3/4 side-cutaway framing showing full face shell, tongue, larynx & trachea.
      target.y = 5.0 * model.k;
      offset.setLength(Math.max(36, 26.5 * h / w) * model.k);
      controls.object = camera;
      controls.target.copy(target);
      camera.position.copy(target).add(offset);
      controls.minDistance = offset.length() / 3;
      controls.maxDistance = offset.length() * 2.8;
      controls.update();
    }

    const dt = live && previous ? (now - previous) / 1000 : 0;
    previous = live ? now : 0;
    const { a, f, tele } = model.update(source, live);
    ct.update(model, f, a, tele, {
      pressure: live, particles: live, grid: true, calipers: false,
      partsMap: labels, hoveredPartId: hover ?? pinned,
    }, dt);
    gl.render(ct.scene, camera);
    ctx.clearRect(0, 0, w, h);
    hits = labels ? drawPartsOverlay(ctx, w, h, ct.partsAnchors(), (x, y, z) => ct.project(x, y, z), {
      visible: true, hudVisible: false, isFemaleOrChild: false, hoveredId: hover, pinnedId: pinned,
      titlePos: { x: 20, y: 54 }, topSafe: 86,
    }) : [];
  }

  const observer = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio;
    gl.setPixelRatio(dpr);
    gl.setSize(w, h, false);
    overlay.width = canvas.width;
    overlay.height = canvas.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    refit = true;
    invalidate();
  });
  observer.observe(canvas);
  controls.addEventListener("change", invalidate);
  canvas.ondblclick = () => { refit = true; invalidate(); };
  const hit = (e: MouseEvent) => hitTestPartsOverlay(hits, e.offsetX, e.offsetY);
  canvas.onpointermove = e => {
    const next = labels && !e.buttons ? hit(e) : null;
    if (hover === next) return;
    hover = next;
    canvas.style.cursor = hover ? "pointer" : "";
    invalidate();
  };
  canvas.onpointerleave = () => {
    if (hover) { hover = null; canvas.style.cursor = ""; invalidate(); }
  };
  canvas.onclick = e => {
    if (!labels) return;
    const next = hit(e);
    pinned = next === pinned ? null : next;
    invalidate();
  };
  void ct.loadGlbUrl(import.meta.env.BASE_URL + "models/tongue-bp3d.glb").then(invalidate);

  return {
    update(frame: TractFrame, playing: boolean, showLabels: boolean) {
      if (live !== playing) {
        ct.resetMotion();
        previous = 0;
      }
      if (labels !== showLabels) {
        hover = pinned = null;
        canvas.style.cursor = "";
      }
      source = frame;
      live = playing;
      labels = showLabels;
      invalidate();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(request);
      observer.disconnect();
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      canvas.ondblclick = canvas.onclick = canvas.onpointerleave = canvas.onpointermove = null;
      ct.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}

export function Tract({
  frame,
  live,
  labels: controlledLabels,
  onToggleLabels,
}: {
  frame: TractFrame;
  live: boolean;
  labels?: boolean;
  onToggleLabels?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof mountStage>>(undefined);
  const [localLabels, setLocalLabels] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const labels = controlledLabels ?? localLabels;
  const toggleLabels = onToggleLabels ?? (() => setLocalLabels(v => !v));

  useEffect(() => {
    stage.current = mountStage(canvas.current!, overlay.current!);
    if (!stage.current) setUnavailable(true);
    return () => stage.current?.dispose();
  }, []);
  useEffect(() => stage.current?.update(frame, live, labels), [frame, live, labels]);

  const areas = [...frame.phAreas, ...frame.orAreas];
  const minArea = areas.reduce((m, a) => (a > 0 && a < m ? a : m), Number.POSITIVE_INFINITY);
  const shownAperture = live ? frame.aperture : (Number.isFinite(minArea) ? minArea : 0);

  return (
    <section className="st-stage" aria-label="Live 3D physical vocal anatomy">
      <div className="st-stage-viewport">
        <canvas ref={canvas} className="st-stage-gl" aria-label="3D vocal tract, drag to rotate, scroll to zoom, double-click to reset"/>
        <canvas ref={overlay} className="st-stage-overlay" aria-hidden="true"/>
        {unavailable && <span className="st-stage-fallback">3D anatomy requires WebGL 2</span>}

        {/* Top-left minimal live indicator */}
        <div className={`st-stage-live${live ? " speaking" : ""}`}>
          <span className="st-live-dot"/>
          <span>{live ? "LIVE FDTD" : "36-CELL TRACT"}</span>
        </div>

        {/* Top-right floating glass view controls */}
        <div className="st-stage-tools" role="group" aria-label="Anatomy view controls">
          <button type="button" className={`st-chip${labels ? " on" : ""}`} aria-pressed={labels} onClick={toggleLabels}>
            Labels
          </button>
        </div>

        {!unavailable && <div className="st-stage-hint">↻ Drag to orbit · Double-click to reset</div>}
      </div>

      {/* Bottom sleek telemetry strip */}
      <div className="st-stage-dock">
        <div className="st-areas" aria-label="36-cell vocal tract area function in cm²">
          {areas.map((area, i) => (
            <div
              key={i}
              title={`Cell ${i + 1} · ${area.toFixed(3)} cm²`}
              style={{ height: Math.min(100, 5 + area * 17) + "%" }}
            />
          ))}
        </div>
        <div className="st-meter">
          <div><span>{live ? "Aperture" : "Min area"}</span><b>{shownAperture > 0 ? shownAperture.toFixed(3) : "—"} <small>cm²</small></b></div>
          <div><span>Subglottal</span><b>{(frame.pSub / 10).toFixed(0)} <small>Pa</small></b></div>
          <div><span>Scale k</span><b>{frame.k.toFixed(3)}</b></div>
          <div><span>Split φ</span><b>{frame.phi.toFixed(3)}</b></div>
        </div>
      </div>
    </section>
  );
}
