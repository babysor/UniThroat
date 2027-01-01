/** Live vocal-tract telemetry snapshot consumed by the 2D/3D anatomy renderers. */
import type { BodyMix, VoiceTelemetry } from "../wasm/types.ts";

export interface TelemetryMessage {
  type: "telemetry";
  t: VoiceTelemetry;
  /** fraction of the render-quantum budget used by the engine (smoothed) */
  load: number;
  body: BodyMix;
  nPh: number;
  nOr: number;
}
