import processor from "../worklet/utClean.ts?worker&url";
import { createUtCleanNode, loadUtClean, UtCleanTelemetry, type Stream } from "../wasm/utClean.ts";

export class Player {
  private ctx?: AudioContext;
  private ready?: Promise<void>;
  private node?: AudioWorkletNode;
  private animation = 0;
  private revision = 0;
  private module = loadUtClean();

  stop() {
    this.revision++;
    cancelAnimationFrame(this.animation);
    this.node?.port.postMessage("stop");
    this.node?.disconnect();
    this.node?.port.close();
    this.node = undefined;
  }

  async play(stream: Stream, update: (frame: UtCleanTelemetry, seconds: number) => void,
             end: (error?: string) => void) {
    this.stop();
    const version = this.revision;
    const sampleRate = stream.physics.tick_hz / 2;
    if (this.ctx?.sampleRate !== sampleRate) {
      void this.ctx?.close();
      this.ctx = new AudioContext({ sampleRate });
      this.ready = this.ctx.audioWorklet.addModule(processor);
    }
    const ctx = this.ctx;
    const [module] = await Promise.all([this.module, ctx.resume(), this.ready]);
    if (version !== this.revision) return;
    const node = this.node = createUtCleanNode(ctx, { ...stream, module });
    const finish = (error?: string) => {
      if (version === this.revision) { this.stop(); end(error); }
    };
    node.onprocessorerror = () => finish("AudioWorklet failed");
    const poll = () => node.port.postMessage("telemetry");
    node.port.onmessage = ({ data }) => {
      if (version !== this.revision) return;
      if (data.error) return finish(data.error);
      const frame = new UtCleanTelemetry();
      frame.words.set(data.frame);
      update(frame, data.position / ctx.sampleRate);
      if (data.ended) finish();
      else this.animation = requestAnimationFrame(poll);
    };
    node.connect(ctx.destination);
    this.animation = requestAnimationFrame(poll);
  }

  close() {
    this.stop();
    void this.ctx?.close();
  }
}
