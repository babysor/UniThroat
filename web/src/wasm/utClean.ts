// Route A mono ABI. One instance per stream, with caller-owned memory above
// the module's initial pages. No views or subarrays are created while rendering.
export const TICK_64K = 1 << 10;
export const CONSISTENT_AREA_KINETIC_LOSS = 1 << 11;
export type Rate = 32000 | 48000;
export interface Physics {
  tick_hz: 64000 | 96000;
  motion_pole_hz: number;
  zero_mid_notches: boolean;
  consistent_area_kinetic_loss: boolean;
  aero_fix?: boolean;
  fold_fix?: boolean;
  oral_jet_fix?: boolean;
  open_asp_low_order4?: boolean;
}
export const enV1: Physics = {
  tick_hz: 64000, motion_pole_hz: 0, zero_mid_notches: true, consistent_area_kinetic_loss: true,
};
export interface Stream {
  speaker: { body: Float32Array; glot: Float32Array; prop: Float64Array };
  drive: { ctrl: Float32Array; spec: Float32Array; white: Float32Array };
  physics: Physics;
  samples?: number;
}
export interface NodeOptions extends Stream { module: WebAssembly.Module }

interface Abi extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  ut_clean_engine_size(): number;
  ut_clean_init_with_motion_pole(engine: number, body: number, glot: number, prop: number,
    version: number, hysteresis: number, zeroNotches: number, motion: number): number;
  ut_clean_render_block(engine: number, packet: number, pcm: number, n: number, telemetry: number): number;
  ut_clean_reset(engine: number): void;
}

export class UtCleanTelemetry {
  readonly words = new Float32Array(48);
  readonly phAreas = this.words.subarray(0, 18);
  readonly orAreas = this.words.subarray(18, 36);
  get aperture() { return this.words[36]; }
  get pSub() { return this.words[37]; }
  get k() { return this.words[38]; }
  get phi() { return this.words[39]; }
  get tracheaAreaScale() { return this.words[40]; }
}

const BLOCK = 128;
export class UtCleanEngine {
  readonly abi: Abi;
  readonly engine: number;
  readonly packet: Float32Array;
  readonly pcm: Float32Array;
  readonly telemetry: Float32Array;
  readonly drive: Stream["drive"];
  readonly length: number;
  readonly hop: number;
  readonly specHop: number;
  position = 0;
  error = 0;

  constructor({ module, speaker, drive, physics: f, samples }: NodeOptions, sampleRate: number) {
    if ((sampleRate !== 32000 && sampleRate !== 48000) || 2 * sampleRate !== f.tick_hz)
      throw Error(`AudioContext ${sampleRate} Hz does not match ${f.tick_hz / 2} Hz Route A`);
    this.length = samples ?? drive.white.length / 10;
    this.hop = f.tick_hz / 200;
    this.specHop = sampleRate === 32000 ? 160 : 128;
    if (!Number.isInteger(this.length) || this.length <= 0 || drive.white.length < 10 * this.length ||
        drive.ctrl.length % 136 || drive.ctrl.length < Math.ceil(this.length * 2 / this.hop) * 136 ||
        drive.spec.length < Math.ceil(this.length * 2 / this.specHop) * 22 ||
        speaker.body.length !== 49 || speaker.glot.length !== 25 || speaker.prop.length !== 9)
      throw Error("Incomplete Route A planes");
    this.drive = drive;
    const abi = this.abi = new WebAssembly.Instance(module).exports as Abi;
    const start = this.engine = abi.memory.buffer.byteLength;
    const body = start + Math.ceil(abi.ut_clean_engine_size() / 8) * 8;
    const glot = body + 49 * 4, prop = glot + 25 * 4;
    const packet = prop + 9 * 8, pcm = packet + 1754 * 4, tel = pcm + BLOCK * 4;
    abi.memory.grow(Math.ceil((tel + 48 * 4 - start) / 65536));
    const mem = abi.memory.buffer;
    new Float32Array(mem, body, 49).set(speaker.body);
    new Float32Array(mem, glot, 25).set(speaker.glot);
    new Float64Array(mem, prop, 9).set(speaker.prop);
    this.packet = new Float32Array(mem, packet, 1754);
    this.pcm = new Float32Array(mem, pcm, BLOCK);
    this.telemetry = new Float32Array(mem, tel, 48);
    const version = 1 | (sampleRate === 32000 ? TICK_64K : 0)
      | (f.consistent_area_kinetic_loss ? CONSISTENT_AREA_KINETIC_LOSS : 0)
      | (f.fold_fix ? 1 << 8 : 0) | (f.aero_fix ? 1 << 9 : 0) | (f.oral_jet_fix ? 1 << 12 : 0);
    const status = abi.ut_clean_init_with_motion_pole(start, body, glot, prop, version, 0,
      Number(f.zero_mid_notches), f.motion_pole_hz);
    if (status) throw Error(`Route A speaker initialization failed (${status})`);
  }

  reset() {
    this.abi.ut_clean_reset(this.engine);
    this.position = this.error = 0;
    this.telemetry.fill(0);
  }

  render(out: Float32Array) {
    let offset = 0;
    while (!this.error && offset < out.length && this.position < this.length) {
      const n = Math.min(BLOCK, out.length - offset, this.length - this.position);
      const start = this.position * 2, end = start + 2 * n;
      const packet = this.packet, drive = this.drive;
      let p = 0;
      for (let row = Math.floor(start / this.hop); row <= Math.ceil(end / this.hop); row++) {
        const base = Math.min(row * 136, drive.ctrl.length - 136);
        for (let j = 0; j < 136; j++) packet[p++] = drive.ctrl[base + j];
      }
      const last = Math.ceil(end / this.specHop) * 22;
      for (let j = Math.floor(start / this.specHop) * 22; j < last; j++) packet[p++] = drive.spec[j];
      for (let j = start * 5; j < end * 5; j++) packet[p++] = drive.white[j];
      this.error = this.abi.ut_clean_render_block(this.engine, packet.byteOffset, this.pcm.byteOffset,
        n, this.telemetry.byteOffset);
      if (this.error) break;
      for (let j = 0; j < n; j++) out[offset++] = this.pcm[j];
      this.position += n;
    }
    out.fill(0, offset);
  }
}

export async function loadUtClean() {
  const response = await fetch(import.meta.env.BASE_URL + "ut_clean_wasm.wasm");
  if (!response.ok) throw Error("Missing ut_clean_wasm.wasm");
  return WebAssembly.compile(await response.arrayBuffer());
}

export function createUtCleanNode(ctx: AudioContext, options: NodeOptions) {
  if (ctx.sampleRate !== options.physics.tick_hz / 2) throw Error("AudioContext rate mismatch");
  return new AudioWorkletNode(ctx, "ut-clean", {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: options,
  });
}
