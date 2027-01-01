<div align="center">

**English** · [简体中文](docs/README_ZH.md) · [日本語](docs/README_JA.md)
&nbsp;&nbsp;|&nbsp;&nbsp;
[Live 3D Studio](https://babysor.github.io/UniversalThroat/) · [Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md) · [Architecture](#architecture) · [Quickstart](#quickstart)

<br />

# Universal Throat — EN v1

**Pure-Physical Route A Neural Vocal-Tract Speech Synthesis**

Zero neural vocoder · Zero post-phonation neural audio · **0 B** audio-thread heap allocation · **100% local &amp; MIT open source**

[![Try Live 3D Studio](https://img.shields.io/badge/Try_Live_3D_Studio-Zero_Install-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![Release Notes 1.0](https://img.shields.io/badge/Release_Notes-1.0-C4452D?style=for-the-badge)](docs/RELEASE_NOTES_v1.0.md)
&nbsp;
[![GitHub Stars](https://img.shields.io/github/stars/babysor/UniversalThroat?style=for-the-badge&color=D97706&label=%E2%98%85%20Star)](https://github.com/babysor/UniversalThroat/stargazers)
&nbsp;
[![CI](https://img.shields.io/github/actions/workflow/status/babysor/UniversalThroat/ci.yml?style=for-the-badge&label=Engine%20%26%20Web%20CI)](https://github.com/babysor/UniversalThroat/actions/workflows/ci.yml)

</div>

---

**Universal Throat EN v1** synthesizes human speech by driving a real-time, forward-only **36-cell finite-difference time-domain (FDTD) acoustic vocal tract** directly from compact neural motor controllers — with **zero neural vocoder** and **zero post-phonation neural audio synthesis**. Every sample of output audio is generated physically by air pressure, vocal-fold oscillation, vocal-tract acoustic wave propagation, aeroacoustic turbulence, and causal lip/nostril radiation.

### What You Can Do Right Now (100% On-Device)

- **Pure-Physical English &amp; IPA TTS:** Edit per-phoneme timing &amp; F0 contours directly in the Plan Editor and watch the 3D CT vocal tract (or X-Ray blueprint) articulate in sync with `64 kHz` FDTD synthesis.
- **3-Second Zero-Shot Physical Voice Cloning:** Drop or record 3–10 s of speech → `mel_enroll.onnx` (5.1 MB) distills the voice into a portable **`~18 KB` `VoiceAssetCard`** (`11,072 B` + `6,976 B`, zero raw audio stored) and speaks any new text through a physical throat.
- **Acoustic-to-Physical Mimic:** Upload or record any voice → `b2_stft_analyzer.onnx` (14 MB) inverts speech into **`36 cells × 200 Hz` vocal-tract trajectories** + 78-D speaker anatomy, then re-synthesizes purely from air and geometry.
- **Live 78-D Physical Anatomy Lab:** Sculpt vocal-tract length, pharyngeal/oral split (`phi`), vocal-fold properties, nasal coupling, and resonance cavities across all 78 physical parameters in real time.

---

<a id="architecture"></a>
## Architecture Overview (Pure-Physical Route A)

```text
                               ┌──────────────────────────────────────┐
                               │     3s Reference Audio (32 kHz)      │
                               │   Slaney 80-mel 50 Hz + F0/Habits    │
                               └──────────────────┬───────────────────┘
                                                  │
                                                  ▼
                                   ┌─────────────────────────────┐
                                   │      MelVoiceEnroller       │
                                   │  Perceiver Resampler (5 MB) │
                                   └──────────────┬──────────────┘
                                                  │ VoiceAssetCard
                                                  │ (78-D anatomy + 16 spk tokens)
                                                  ▼
┌────────────────────┐      ┌───────────────────────────┐      ┌───────────────────────────────┐
│   English Text /   │ ───► │     C1 Prosody Brain      │ ───► │       C2 Motor Renderer       │
│    IPA Frontend    │      │  RoPE DiT JiT-CFM + APG   │      │ 16-Token Cross-Attn DiT (28MB)│
└────────────────────┘      │  (4-step Euler, 12 MB)    │      └───────────────┬───────────────┘
                            └───────────────────────────┘                      │
                                                                               │ 200 Hz CTRL[136]
┌────────────────────┐      ┌───────────────────────────┐                      │ 400 Hz SPEC[22]
│   Input Speech     │ ───► │    B2 STFT Analyzer       │ ─────────────────────┤ 78-D Anatomy
│  (Mimic / Edit)    │      │ Lossless STFT Conformer   │                      │ (BODY/GLOT/PROP)
└────────────────────┘      │        (14 MB)            │                      ▼
                            └───────────────────────────┘      ┌───────────────────────────────┐
                                                               │   Rust FDTD Vocal Tract (WASM)│
                                                               │  18+18 Tract + Nasal + Trachea│
                                                               │  64 kHz Tick → 32 kHz PCM WAV │
                                                               └───────────────────────────────┘
```

### Repository Structure (Inference-Only Release)

| Directory | Role | Details |
| :--- | :--- | :--- |
| **[`engine/`](engine/README.md)** | Pure-physical Rust FDTD vocal-tract solver | Forward-only 18 pharyngeal + 18 oral cells, 22-cell nasal branch, 18-cell trachea, piriform fossae, side cavities, smooth glottal source, aeroacoustic jets, and causal radiation/limiter. Compiles to native CLI (`ut-clean`) and zero-allocation browser WASM (`159 KB`, `wasm32-unknown-unknown`). |
| **[`brain/`](brain/README.md)** | Inference-only Python neural brain &amp; CLI | Clean PyTorch forward reference (`ProsodyBrain`, `MotorRenderer`, `AcousticAnalyzer`, `MelVoiceEnroller`), 78-D `physics_contract`, `VoiceAssetCard` binary `.bin` I/O, NumPy/SciPy feature extraction, and ONNX Runtime CLI (`universal-throat`). |
| **[`weights/`](weights/models.json)** | FP16-stored ONNX checkpoints &amp; voice cards | `c1_prosody.onnx` (12 MB), `c2_renderer.onnx` (28 MB), `b2_stft_analyzer.onnx` (14 MB), `mel_enroll.onnx` (5.1 MB), `models.json`, and 8 preset English `VoiceAssetCard` pairs (`en_01`–`en_08`). |
| **`web/`** | Standalone interactive 3D Throat Studio | React + Three.js 3D CT/X-Ray vocal tract + AudioWorklet WASM + ONNX Runtime Web UI for Pure Physical TTS, 3s zero-shot cloning, live 78-D Anatomy Lab, and Physical Mimic. |
| **[`docs/`](docs/RELEASE_NOTES_v1.0.md)** | Multilingual READMEs &amp; Release Notes | [Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md) (incl. video production guide), [简体中文](docs/README_ZH.md), [日本語](docs/README_JA.md). |

---

<a id="quickstart"></a>
## Quickstart

> Tip: Use `--depth 1` to clone only the clean EN v1 inference release.

### 1. Build &amp; Test the Pure-Physical Rust Engine

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat/engine
cargo test --release -- --test-threads=1
cargo build --release --bin ut-clean
```

To rebuild the `159 KB` browser WebAssembly module:

```bash
RUSTFLAGS="-C target-feature=+simd128" \
  cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/rust_ut_clean.wasm ../web/public/ut_clean_wasm.wasm
```

### 2. Install the Python Brain &amp; Run CLI Inference

```bash
cd ../brain
pip install -e .
```

**Text-to-Speech (`--mode tts`) with preset voice cards (`en_01`..`en_08`) or explicit IPA:**

```bash
python -m universal_throat.infer \
  --mode tts \
  --text "Hello world, every sound here comes from simulated airflow in a physical vocal tract." \
  --voice en_01 \
  --out tts_en01.wav

python -m universal_throat.infer \
  --mode tts \
  --text "ipa: h ə l ˈoʊ | w ˈɝ l d" \
  --voice en_02 \
  --out hello_ipa.wav
```

**3-Second Zero-Shot Voice Cloning (`--mode clone`):**

```bash
python -m universal_throat.infer \
  --mode clone \
  --text "This voice was enrolled purely from mel acoustics and synthesized through a physical vocal tract." \
  --ref speaker_3s.wav \
  --save-card ./my_voice_card \
  --out cloned.wav
```

**Acoustic-to-Physical Mimicry (`--mode mimic`):**

```bash
python -m universal_throat.infer \
  --mode mimic \
  --in ../web/public/ut-clean/demos/demo_f01.wav \
  --out mimic.wav
```

### 3. Run the Browser 3D Throat Studio (`web/`)

`web/vite.studio.ts` automatically serves `../weights/*.onnx` and `models.json` at `/ut-clean/` during development and copies them into `dist/studio/ut-clean/` on build:

```bash
cd ../web
npm install
npm run dev     # interactive 3D Throat Studio locally
npm run build   # production bundle -> web/dist/studio/
npm run preview
```

---

## VoiceAssetCard Binary Specification

Each enrolled voice is stored as a compact, portable little-endian binary card pair (`VoiceAssetCard_v1_MP`, ~18 KB total, zero raw audio):

- **C2 Motor Card (`*.bin`, `11,072` bytes):**
  - `profile_u`: `float32[78]` @ offset `0` — 78 normalized anatomical &amp; acoustic parameters in `[0, 1]`
  - `speaker`: `float32[128]` @ offset `312` — C2 speaker conditioning embedding
  - `tokens`: `float16[16, 320]` @ offset `824` — 16 cross-attention speaker tokens for C2
  - `f0_stats`: `float32[2]` @ offset `11064` — `[mean(log F0), std(log F0)]`
- **C1 Prosody Card (`*_c1.bin`, `6,976` bytes):**
  - `profile_u`: `float32[78]` @ offset `0`
  - `speaker`: `float32[128]` @ offset `312` — C1 prosody speaker embedding
  - `tokens`: `float16[16, 192]` @ offset `824` — 16 cross-attention speaker tokens for C1
  - `f0_stats`: `float32[2]` @ offset `6968`

---

## Archives, License &amp; Attributions

- **Previous Releases:** The earlier multi-species / CJK Chimera codebase is archived under the `v2-legacy` tag; the 2021 PyTorch MockingBird release remains on the `v1-legacy` branch (`git clone --depth 1 -b v1-legacy https://github.com/babysor/UniversalThroat.git`).
- **Source Code, Weights &amp; Demo Audio:** Original code across `engine/`, `brain/`, and `web/src/`, pretrained ONNX checkpoints (`weights/*.onnx`, `weights/models.json`), preset `VoiceAssetCard` binaries, and bundled synthetic demo WAVs are released under the **[MIT License](LICENSE)**.
- **Third-Party Assets:**
  - **CMU Pronouncing Dictionary** (`cmudict.txt.gz`): BSD-style license ([CMUDICT-LICENSE.txt](web/public/data/CMUDICT-LICENSE.txt)).
  - **Archivo Font** (`archivo-latin.woff2`): SIL Open Font License 1.1 ([OFL.txt](web/public/fonts/OFL.txt)).
  - **3D Anatomical CT Model** (`tongue-bp3d.glb`): BodyParts3D / Anatomography 4.3 (© DBCLS), adapted by OrganUI, distributed under **[CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en)** ([ATTRIBUTION.md](web/public/models/ATTRIBUTION.md)).
