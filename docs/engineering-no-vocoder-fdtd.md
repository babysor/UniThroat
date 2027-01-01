# How We Simulated a 3D Physical Vocal Tract in Rust Without a Neural Vocoder

> **TL;DR:** Instead of generating audio waveforms with a multi-gigabyte neural vocoder, [UniThroat](https://github.com/babysor/UniThroat) solves a zero-allocation **96–192 kHz branched staggered-grid CGS FDTD airway** in Rust + WASM SIMD128. The default offline English model is **11.81 MB** (`UTMOSv2 3.693`, `Seed-TTS-Eval EN 2.09% norm WER`), allocates **0 bytes on the audio thread**, runs on CPU/mobile browsers without WebGPU, and lets you physically pinch the lips or shut the nasal port mid-syllable (`≥ 40 dB` RMS drop, bit-identical prior PCM).

Every benchmark, test, and acoustic proof in this walkthrough is reproducible locally in under two minutes:

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
./tools/quickstart.sh
```

---

## 1. Why Simulate the Organ Instead of the Waveform?

Modern neural TTS (autoregressive audio codecs, diffusion, flow matching + HiFi-GAN/Vocos) excels at conversational phrasing on clean speech benchmarks — and hits three hard structural limits:

1. **Out-of-distribution collapse:** Arbitrary IPA, extreme pitch glides, beatbox plosives, mid-word lip closure, or non-human vocal tracts (birds, cats, elephants) fall outside the training distribution.
2. **VRAM & footprint tax:** Shipping gigabytes of weights and a GPU server just to speak locally or inside a browser is painful for edge apps, games, DAWs, and offline agents.
3. **No physical handles:** You cannot ask a waveform vocoder *"close the singer's lips at `t = 1.28 s` while keeping the velopharyngeal port open, then close the velum too and measure the exact acoustic drop."*

Physical modeling flips the stack: **sound emerges directly from CGS fluid mechanics** ($\rho = 1.14 \times 10^{-3}\,\text{g/cm}^3$, $c = 35\,000\,\text{cm/s}$, $\mu = 1.86 \times 10^{-4}\,\text{P}$) integrated through an explicit anatomical tract.

*(Credit: Our vocal-tract physics foundation builds on Jameson Hodge's open-source [CHIMERA](https://github.com/jamesondh/chimera-vocal-synth) synthesizer.)*

---

## 2. What Runs Inside the 128-Sample Audio Loop (0 Heap Allocations)

Every audio callback in `crates/chimera/` steps a deterministic branched staggered-grid FDTD solver with zero dynamic allocations (`malloc` / `Vec::push` on the audio thread fails CI):

```text
  Lungs (subglottal pressure)
     │
     ▼
  Dynamic Birkholz–Titze Zipper Glottis  ──►  Re² Pitch-Synchronous Jet Aspiration
     │                                        (or 2-Voice Avian Syrinx for songbirds)
     ▼
  Branched Staggered-Grid FDTD Airway (96–192 kHz, Borda–Carnot nonlinear loss)
     ├── Soft-tissue yielding walls (Ishizaka–Flanagan) + passive RC viscothermal loss (>2.8 kHz)
     ├── 650 Hz non-radiated pharyngeal mucosal resonator (eliminates synthetic cavity boom)
     ├── Bilateral piriform fossae + epiglottic vallecula (5.0–5.5 kHz antiresonance)
     └── Velopharyngeal port ──► Nasal tract + sphenoid sinus (~1.0 kHz) ──► Nostril radiation
     │
     ▼
  Incisor obstacle turbulence (/s, ʃ/) + 3D Finite-Head Baffle Lip Radiation
```

### Verify Zero Audio-Thread Allocations & Real-Time Load Yourself

```bash
# 1. Enforces 0 heap allocations on the audio thread
cargo test --release -p chimera-plugin --test core_alloc
cargo test --release -p chimera-wasm --test realtime

# 2. Verifies zero-NaN stability from 16 kHz (Bluetooth SCO) to 96 kHz
cargo test --release -p chimera --test engine the_voice_holds

# 3. Benchmarks 1-core real-time FDTD CPU budget (128-sample blocks)
cargo run --release -p chimera --example bench
```

Measured reference load on a single core (128-sample block):
- **~34–36%** CPU budget at `os=2` (**96 kHz FDTD**)
- **~16.8%** CPU budget at `os=1`

---

## 3. What Is Inside the 11.81 MB Pure-Physics English Bundle?

A common question from HN and Rust engineers: *"If there is no neural vocoder, what is the `11.81 MB` file (`web/public/data/prosody-en.chcf.gz`)?"*

- **Zero neural waveform generator** on the default English path (`RouteA_v12 + V7z_ZeroText`, `n_text=0`) — no HiFi-GAN, no Vocos, no diffusion, no audio tokens, and **no WebGPU required**.
- `prosody-en.chcf.gz` (**11.81 MB**) predicts continuous **articulatory & prosodic control trajectories** (F0 contour, phoneme durations, and vocal-tract targets) that drive the deterministic Rust FDTD solver directly. Every output sample is physically integrated pressure/velocity at the lips and nostrils.
- Alongside `sem-en.chsm.gz` (`8.14 MB`), `g2p-en.chgp.gz` (`1.03 MB`), and `cmudict.txt.gz` (`0.87 MB`), the entire offline English stack totals **~21.8 MB** and runs cleanly in a **WASM SIMD128** Web Worker (`RUSTFLAGS="-C target-feature=+simd128"`) feeding a 0-alloc `AudioWorklet`.

*(Transparency note: For Mandarin and Japanese spoken TTS, we optionally pass raw FDTD output through a compact 24 kHz acoustic cavity + `CHCL0003` CJK LoRA while preserving lossless 12–24 kHz FDTD air. Singing, beatbox, 8 living species, and default English stay 100% pure FDTD.)*

---

## 4. A 67-Byte Proof That It Is Real Physics, Not Audio Playback

In **[Play the Voice (`?mode=sing`)](https://babysor.github.io/UniThroat/?mode=sing)**, the engine loops `"You came back."` (120 BPM, 3.0 s = 1,125 ticks at 48 kHz / 128 samples). Look at `docs/examples/Atlas-Hum.json` — literally **67 bytes**:

```json
{"v":1,"score":"atlas-120-0","body":"M","events":[[480,1],[660,0]]}
```

- At tick `480` (`1.28 s`), action `1` (`M`) closes the lips (`lipAp = -0.26`) while keeping the velum open (`velum = 0.58`) → the sound radiates through the nose as a physical hum.
- Change **one single digit** — `[480, 1]` → `[480, 3]` (`X`) — and the velum shuts (`velum = -0.20`) at the exact same instant.
- **Bit-identical before `t = 1.28 s`** (sample `61,440` at 48 kHz): identical pitch, identical lung pressure, zero audio crossfading. Between `1.40–1.70 s`, shutting the nasal port drops RMS energy by **≥ 40 dB** purely from acoustic impedance!

Hear both live directly via URL hash (`#g=`):
- **`M` (lips shut, nose open):** [Replay 67 B Hum](https://babysor.github.io/UniThroat/?mode=sing#g=eyJ2IjoxLCJzY29yZSI6ImF0bGFzLTEyMC0wIiwiYm9keSI6Ik0iLCJldmVudHMiOltbNDgwLDFdLFs2NjAsMF1dfQ)
- **`X` (lips shut + nose shut):** [Replay 67 B Shut Airway](https://babysor.github.io/UniThroat/?mode=sing#g=eyJ2IjoxLCJzY29yZSI6ImF0bGFzLTEyMC0wIiwiYm9keSI6Ik0iLCJldmVudHMiOltbNDgwLDNdLFs2NjAsMF1dfQ)

Verify the physics test locally:
```bash
cargo test --locked -p chimera --test sung_release --test live_control
cd web && bun install --frozen-lockfile && bun run wasm && bun test tests/performance.test.ts
```

---

## 5. Voice Cloning in ~700 Bytes & Cross-Species Organs

Because identity lives in tract geometry rather than audio embeddings, cloning a human voice inverts 5 seconds of speech into an **87-parameter `.voice.json` (~700 B)** describing Schroeder–Fant Chebyshev area geometry, wall impedance, side cavities, and glottal parameters (**97.2% Top-1 Speaker ID** on 6 studio speakers, `WavLM-SV 0.8103`, 0 real human training audio in the synthetic encoder).

And swapping the organ geometry altogether gives **8 living species** (two-voice avian syrinx, cat, alligator, elephant proboscis, wolf, bullfrog vocal sac, elk, Weddell seal) + **15 dog & cat breeds** with an interactive 10-row piano-roll melody arranger:
- [Hear a physical cat tract sing Twinkle Twinkle (zero samples)](https://babysor.github.io/UniThroat/?mode=bestiary&species=cat&song=twinkle)

---

## 6. Where Pure Physics Still Loses (Honest Tradeoffs)

We are transparent about what physical modeling does *not* beat yet:
- **Conversational expressivity ceiling:** Large neural TTS / flow-matching systems still sound warmer and more varied on casual long-form dialogue.
- **Noisy/reverberant wild voice cloning:** Physical inversion degrades under heavy room reverb (`40.0%` Top-1 across 5 wild distorted conditions — tracked in [#1040](https://github.com/babysor/UniThroat/issues/1040)).
- **Mobile AudioWorklet latency variance:** Bluetooth SCO and iOS Safari audio scheduling still need broader cross-device telemetry (tracked in [#1043](https://github.com/babysor/UniThroat/issues/1043)).

---

## Try It Locally (CLI, DAW Plugin, or OpenAI TTS Server)

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat

# 1. Native Rust CLI (renders 48 kHz speech.wav in pure physics)
./tools/quickstart.sh

# 2. Drop-in OpenAI-compatible local TTS server (:8780, works with Open WebUI)
./tools/quickstart.sh --serve

# 3. Cross-platform DAW instrument plugin (CLAP / VST3 / AU)
cargo build --profile plugin -p chimera-plugin
```

- **Repository (MIT):** [github.com/babysor/UniThroat](https://github.com/babysor/UniThroat)
- **Open WebUI zero-GPU guide:** [docs/open-webui.md](open-webui.md)
- **Live 3D Studio:** [babysor.github.io/UniThroat](https://babysor.github.io/UniThroat/)
