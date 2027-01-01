# Contributing to UniThroat v2

Welcome! UniThroat is a first-principles physical vocal tract synthesizer written in **Rust, WASM SIMD128, and WebGPU** — running 100% offline with zero recorded samples.

> **Looking for 2021 MockingBird v1 (PyTorch / SV2TTS)?**
> v1 is archived read-only on the [`v1-legacy`](https://github.com/babysor/UniThroat/tree/v1-legacy) branch. All active development happens on **v2 (`main`)**.

## Fastest Ways to Contribute (No Rust/DSP Experience Needed)

1. **Test on Your Phone or Headphones (`#1037`):** Open [babysor.github.io/UniThroat](https://babysor.github.io/UniThroat/) and report iOS Safari / Android / Bluetooth audio stability.
2. **Share a 67-Byte Gesture or `~700 B` `.voice.json` (`#1044`):** Play `?mode=sing` or clone a voice in 5 seconds and drop the JSON in our Showcase.
3. **Vote or Propose Bioacoustic Species (`#1039`):** Help shape the next pure-FDTD vocal tract model.
4. **Add Examples, Integrations, or Language Rules (`#1038`, `#1041`):** See [`crates/chimera/src/phonetics/turkish.rs`](../crates/chimera/src/phonetics/turkish.rs) for a compact single-file G2P example, or [`examples/character_voices/`](../examples/character_voices/) for multi-character voice packs.

Browse all beginner-friendly issues here: **[`good first issue`](https://github.com/babysor/UniThroat/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)**

## Quick Local Dev Setup

### Web Studio (TypeScript / React / Three.js)
```bash
cd web
bun install
bun run dev        # builds WASM SIMD128 + starts Vite dev server
```

### Rust Engine & CLI
```bash
cargo test --workspace
cargo run --release -p chimera-cli -- speak "Hello from a physical throat." -o out.wav
```

Or try the zero-Rust prebuilt CLI from **[Releases (`v2.0.1`)](https://github.com/babysor/UniThroat/releases/latest)**:
```bash
bash tools/quickstart.sh
```

## Before Opening a Pull Request

- Keep changes focused and run the relevant checks:
  - Rust changes: `cargo test --workspace`
  - Web changes: `cd web && bun run typecheck && bun run build`
- Do not commit large binary weights or temporary audio files unless explicitly requested.
- English, 中文, and 日本語 discussions are all welcome!
