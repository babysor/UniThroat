import processor from "../worklet/utClean.ts?worker&url";
import { createUtCleanNode, loadUtClean, UtCleanTelemetry, type Stream } from "../wasm/utClean.ts";
import { getRouteAVolume, onRouteAVolume, registerRouteAStopper } from "./audioControl.ts";

export class Player {
  private ctx?: AudioContext;
  private ctxTargetRate = 0;
  private gain?: GainNode;
  private ready?: Promise<void>;
  private node?: AudioWorkletNode;
  private unsubVolume?: () => void;
  private unsubStop?: () => void;
  private animation = 0;
  private revision = 0;
  private module?: Promise<WebAssembly.Module>;

  constructor() {
    this.unsubVolume = onRouteAVolume((v) => {
      if (this.gain) this.gain.gain.value = v;
    });
    this.unsubStop = registerRouteAStopper(() => this.stop());
  }

  private ensureModule(): Promise<WebAssembly.Module> {
    if (!this.module) {
      this.module = loadUtClean().catch((err) => {
        this.module = undefined;
        throw err;
      });
    }
    return this.module;
  }

  stop() {
    this.revision++;
    cancelAnimationFrame(this.animation);
    this.node?.port.postMessage("stop");
    this.node?.disconnect();
    this.node?.port.close();
    this.node = undefined;
  }

  async play(
    stream: Stream,
    update: (frame: UtCleanTelemetry, seconds: number) => void,
    end: (error?: string) => void,
  ) {
    this.stop();
    const version = this.revision;
    const sampleRate = stream.physics.tick_hz / 2;
    if (!this.ctx || this.ctx.state === "closed" || this.ctxTargetRate !== sampleRate) {
      void this.ctx?.close();
      this.ctx = new AudioContext({ sampleRate });
      this.ctxTargetRate = sampleRate;
      this.gain = this.ctx.createGain();
      this.gain.gain.value = getRouteAVolume();
      this.gain.connect(this.ctx.destination);
      this.ready = this.ctx.audioWorklet.addModule(processor).catch((err) => {
        this.ready = undefined;
        this.ctxTargetRate = 0;
        throw err;
      });
    }
    const ctx = this.ctx!;
    const out = this.gain ?? ctx.destination;
    if (this.gain) this.gain.gain.value = getRouteAVolume();
    const [module] = await Promise.all([this.ensureModule(), ctx.resume(), this.ready]);
    if (version !== this.revision) return;
    const node = (this.node = createUtCleanNode(ctx, { ...stream, module }));
    const finish = (error?: string) => {
      if (version === this.revision) {
        this.stop();
        end(error);
      }
    };
    node.onprocessorerror = () => finish("AudioWorklet failed");
    const poll = () => node.port.postMessage("telemetry");
    node.port.onmessage = ({ data }) => {
      if (version !== this.revision) return;
      if (data.error) return finish(data.error);
      if (data.position > 0 && data.frame[38] > 0) {
        const frame = new UtCleanTelemetry();
        frame.words.set(data.frame);
        update(frame, data.position / ctx.sampleRate);
      }
      if (data.ended) finish();
      else this.animation = requestAnimationFrame(poll);
    };
    node.connect(out);
    this.animation = requestAnimationFrame(poll);
  }

  close() {
    this.stop();
    this.unsubVolume?.();
    this.unsubStop?.();
    void this.ctx?.close();
    this.ctx = undefined;
    this.ctxTargetRate = 0;
    this.ready = undefined;
  }
}
