import { UtCleanEngine, type NodeOptions } from "../wasm/utClean.ts";

declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

class RouteA extends AudioWorkletProcessor {
  private engine?: UtCleanEngine;
  private stopped = false;

  constructor({ processorOptions }: { processorOptions: NodeOptions }) {
    super();
    try {
      const engine = this.engine = new UtCleanEngine(processorOptions, sampleRate);
      this.port.onmessage = ({ data }) => {
        if (data === "stop") this.stopped = true;
        if (data === "reset") engine.reset();
        if (data === "telemetry") {
          if (engine.error) this.port.postMessage({ error: `Render failed (${engine.error})` });
          else this.port.postMessage({ frame: engine.telemetry, position: engine.position,
                                       ended: engine.position === engine.length });
        }
      };
    } catch (err) {
      this.port.postMessage({ error: String(err) });
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    if (!this.engine || this.stopped) return false;
    this.engine.render(outputs[0][0]);
    return true;
  }
}
registerProcessor("ut-clean", RouteA);
