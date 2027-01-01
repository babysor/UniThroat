# Universal Throat Engine (`rust_ut_clean` / `ut-clean`)

Pure-physical, forward-only 36-cell (18 pharyngeal + 18 oral) acoustic waveguide vocal-tract FDTD synthesizer in Rust, compiling to both native binaries and WebAssembly (`wasm32-unknown-unknown`).

## Features

- **Pure-Physical Route A Acoustic Waveguide**: 18+18 vocal tract + 22-cell nasal branch + 18-cell tracheal subglottal branch + piriform fossae + side resonators (vallecula, ventricle, sublingual, maxillary, sphenoid), running at 64 kHz (32 kHz PCM output) or 96 kHz (48 kHz PCM output).
- **Smooth Vocal-Fold & Aeroacoustic Source**: Glottal flow model with dynamic abduction, aspiration, constriction turbulence, alveolar/teeth jet noise, and causal lip/nostril radiation + room propagation + peak-hold limiter.
- **Zero-Allocation Streaming ABI**: Caller-owned `Engine` memory layout (`ut_clean_engine_size`, `ut_clean_init_with_motion_pole`, `ut_clean_render_block`, `ut_clean_reset`) for browser AudioWorklet WASM and native embedding.
- **Single Dependency**: Only `serde_json` for manifest parsing; zero neural dependencies in the solver.

## Build & Test

```sh
# Run all contract, parity, streaming ABI, and CLI tests
cargo test --release

# Build native CLI binaries (target/release/ut-clean and target/release/rust_ut_clean)
cargo build --release

# Build WebAssembly library module for browser AudioWorklet
RUSTFLAGS="-C target-feature=+simd128" \
  cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/rust_ut_clean.wasm ../web/public/ut_clean_wasm.wasm
```

## CLI Usage

### Render Neural Brain Stream Output (`--stream`)

Used by the Python `universal_throat` CLI (`brain/universal_throat/infer.py`) to synthesize speech directly from `(body, glot, prop, ctrl, spec)` tensors produced by the ONNX neural brain:

```sh
./target/release/ut-clean \
  --stream stream.json \
  --data stream.bin \
  --out-wav out.wav \
  --seed 8421
```

### Replay Full 6-Plane ABI Fixture (`--manifest`)

```sh
./target/release/ut-clean \
  --manifest tests/fixtures/abi.json \
  --planes tests/fixtures/planes.bin \
  --out-wav replay.wav
```

Add `--precision f64` for FP64 waveguide replay (propagation always runs in FP64).

## Rust Library Usage

```rust
use rust_ut_clean::{Manifest, Precision};

fn replay(json: &str, bytes: &[u8]) -> Result<Vec<f64>, String> {
    let abi = Manifest::parse(json)?;
    let planes = abi.bind(bytes)?;
    let mut pcm = vec![0.; abi.samples()];
    planes.render(0, Precision::F64, &mut pcm)?;
    Ok(pcm)
}
```
