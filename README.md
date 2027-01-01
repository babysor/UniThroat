<div align="center">

**English** · [简体中文](docs/README_ZH.md) · [日本語](docs/README_JA.md)
&nbsp;&nbsp;|&nbsp;&nbsp;
[Live Studio](https://babysor.github.io/UniversalThroat/) · [Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md) · [Quick Start](#quick-start) · [Integrations](#integrations) · [Architecture](#architecture)

<br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4">
  <img src="docs/banner.jpg" alt="Universal Throat — A Voice You Can Play (Click to Watch Film, Sound On)" width="100%" />
</a>

<h3>Universal Throat — A voice you can play.</h3>

Real-time 3D physical vocal tract in **Rust, WASM SIMD128 &amp; WebGPU** — **100% offline**, **0 B audio-thread allocations**, zero recorded samples.

[![Try Live 3D Studio](https://img.shields.io/badge/Try_Live_3D_Studio-Zero_Install-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniversalThroat/)
&nbsp;
[![Watch Film](https://img.shields.io/badge/Watch_Film-Sound_On-C4452D?style=for-the-badge&logo=youtube&logoColor=white)](https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4)
&nbsp;
[![Prebuilt CLI v2.0.2](https://img.shields.io/badge/Download_CLI-v2.0.2-181715?style=for-the-badge&logo=rust&logoColor=white)](https://github.com/babysor/UniversalThroat/releases/latest)

<sub>
Jump straight into the browser studio:
<a href="https://babysor.github.io/UniversalThroat/?mode=en-v1"><strong>EN v1 Pure-Physical (NEW)</strong></a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=speak">Speak &amp; 5s Clone</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=sing">Play the Voice (67 B)</a> ·
<a href="https://babysor.github.io/UniversalThroat/?duet=newyear&amp;lang=en">2027 Cat × Dog Duet</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=bestiary">8 Species &amp; Pet Breeds</a> ·
<a href="https://babysor.github.io/UniversalThroat/?mode=beatbox">FDTD Beatbox</a>
&nbsp;·&nbsp;
<a href="https://github.com/babysor/UniversalThroat/stargazers"><img src="https://img.shields.io/github/stars/babysor/UniversalThroat?style=flat&amp;color=D97706&amp;label=%E2%98%85%20Star" alt="GitHub Stars" align="absmiddle" /></a>
<a href="https://github.com/babysor/UniversalThroat/actions/workflows/ci.yml"><img src="https://github.com/babysor/UniversalThroat/actions/workflows/ci.yml/badge.svg" alt="Rust Engine CI" align="absmiddle" /></a>
</sub>

</div>

---

## Why Simulate the Organ?

Instead of predicting waveforms through gigabytes of neural weights, **Universal Throat** solves a deterministic **96–192 kHz branched staggered-grid FDTD airway** (lungs, dynamic zipper glottis or dual-voice avian syrinx, soft-tissue walls, side cavities, tongue, jaw, and lips):

- **NEW — EN v1 Pure-Physical Route A (`?mode=en-v1` · [Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md)):** End-to-end zero-vocoder English TTS (`c1_prosody.onnx` 12 MB + `c2_renderer.onnx` 28 MB), **3-second zero-shot voice cloning** (`mel_enroll.onnx` 5.1 MB → portable `18 KB` `VoiceAssetCard`), **acoustic-to-physical mimic** (`b2_stft_analyzer.onnx` 14 MB), and a live **78-D Physical Anatomy Lab** driving a `159 KB` zero-alloc Rust/WASM 64 kHz FDTD vocal tract — MIT open weights included in [`weights/`](weights/), [`engine/`](engine/), and [`brain/`](brain/).
- **Multi-Language Offline Studio:** Default pure-physics V7 English (~12 MB on-demand, `0.42%` held16 WER), plus offline **Mandarin**, **Japanese**, arbitrary **IPA**, and 5-second WebGPU physical voice cloning (`~700 B .voice.json`, `97.2%` studio Top-1 ID).
- **Playable Live Instrument (`67 B` gesture files):** Pinch lips (`M`), round (`O`), or seal the nasal port (`X`) mid-syllable with deterministic audio-thread replay ([`Atlas-Hum.json`](docs/examples/Atlas-Hum.json)).
- **Beyond Human & Agent-Ready:** Pure-FDTD beatbox, **8 living species / 15 cat & dog breeds**, **≤15s pet video upload & auto-trim cloning** (with multi-sample fusion + offline Acoustic X-Ray Decoder), **26-expression composable [Open Pet Ethogram](docs/pet-ethogram.md)** (`ekekek`, `purr-meow`, Husky `woo-wah-roo`, play-sneeze, panting, L/R syrinx duet), **live dual-worklet Cat × Dog duet & dialogue** ([`?duet=jingle`](https://babysor.github.io/UniversalThroat/?duet=jingle&lang=en)), and **[Agent Cross-Species Throat RFC (#1049)](https://github.com/babysor/UniversalThroat/issues/1049)**.

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniversalThroat/">
        <img src="docs/assets/demo-ct-airway.gif" alt="Real-time 3D CT vocal tract and FDTD airflow simulation" width="100%" />
      </a>
      <sub><strong>Real-Time 3D CT Airway &amp; Airflow</strong> — live tongue kinematics &amp; particles</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniversalThroat/">
        <img src="docs/assets/demo-13-parts.gif" alt="13 coupled anatomical structures with live EMG and acoustic telemetry" width="100%" />
      </a>
      <sub><strong>13 Coupled Structures &amp; Telemetry</strong> — piriform fossae, vallecula, live F0 / F1 / F2</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-en.mp4">
        <img src="docs/assets/demo-cat-clone-en.jpg" alt="My real cat 0.7s meow cloned into a 3D physical vocal tract — A/B similarity, expressions, and singing Ode to Joy (Click to watch 8s demo, Sound On)" width="100%" />
      </a>
      <sub><strong>My Real Cat · 0.7s Physical Throat Clone (Click to Play 8s Demo, Sound On)</strong> — real meow → rapid A/B clone similarity → greeting trill &amp; sweet meow → singing <em>Ode to Joy</em>, 100% in-browser WASM · <a href="https://babysor.github.io/UniversalThroat/?mode=bestiary&amp;lang=en">Upload a ≤15s video of your pet ↗</a></sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/cat-dog-duet-en.mp4">
        <img src="docs/assets/demo-cat-dog-duet-en.jpg" alt="Cross-species Cat & Dog Physical Throat Duet — clone cat throat + clone dog throat → 2-part Jingle Bells duet with pure-FDTD beatbox (Click to watch 12s demo, Sound On)" width="100%" />
      </a>
      <sub><strong>Cat &amp; Dog Physical Throat Duet (Click to Play 12s Demo, Sound On)</strong> — clone a cat + clone a dog → 2-part <em>Jingle Bells</em> duet over pure-FDTD physical beatbox, 100% zero-sample synthesis · <a href="https://babysor.github.io/UniversalThroat/?duet=jingle&amp;lang=en">Play live Cat × Dog duet ↗</a></sub>
    </td>
  </tr>
</table>

---

<a id="quick-start"></a>
## Quick Start

> Use `--depth 1` to skip legacy history and save ~420 MB.

### 1. EN v1 Pure-Physical Route A (TTS · 3s Voice Clone · Physical Mimic)
Build the standalone zero-allocation Rust FDTD engine (`engine/`) and run inference with the bundled MIT ONNX weights (`weights/`):

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat
(cd engine && cargo test --release && cargo build --release --bin ut-clean)
pip install -e brain

# Preset TTS (en_01..en_08), 3-second zero-shot cloning, or acoustic-to-physical mimic:
python -m universal_throat.infer --mode tts --text "Every sound comes from air and geometry." --voice en_01 --out tts.wav
python -m universal_throat.infer --mode clone --text "Cloned into a physical throat." --ref speaker_3s.wav --out cloned.wav
python -m universal_throat.infer --mode mimic --in web/public/ut-clean/demos/demo_f01.wav --out mimic.wav
```

### 2. Multi-Language Native CLI (30 Seconds, No Rust Required)
Prebuilt binaries for Linux (`x86_64`), macOS (`arm64` / `x86_64`), and Windows (`x86_64`) are verified by SHA-256 automatically:

```bash
./tools/quickstart.sh          # macOS / Linux / Git Bash -> quickstart.wav
# Windows PowerShell: .\tools\quickstart.ps1
```

Or run `chimera-cli` / character packs directly:
```bash
cargo run --release -p chimera-cli -- render text speech "Every sound comes from air and geometry." female --conformer
cargo run --release -p chimera-cli -- render creature-call wolf howl wolf_howl --bio-cavity
python3 examples/character_voices/render_scene.py   # 6 distinct ~400 B voices + scene_mix.wav
```

<a id="rest-api"></a>
### 3. OpenAI-Compatible Local TTS API (Zero GPU)

```bash
# Zero-clone 1-line Docker (CPU-only, Swagger UI at http://127.0.0.1:8780/docs):
docker run -p 8780:8780 ghcr.io/babysor/universal-throat:latest
# Or run locally from repo:
./tools/quickstart.sh --serve
# Or Docker Compose with Open WebUI (http://localhost:3000):
docker compose -f tools/docker/docker-compose.openwebui.yml up --build
```

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8780/v1", api_key="local")
with client.audio.speech.with_streaming_response.create(
    model="universal-throat", voice="nova", input="Every sound comes from air and geometry."
) as resp:
    resp.stream_to_file("speech.wav")
```

```bash
# Or zero-dependency Node 18+ / Bun (see examples/node-tts/)
node examples/node-tts/speech.mjs "Every sound comes from air and geometry." --voice nova --output speech.wav
```

<a id="integrations"></a>
### 4. Ecosystem Integrations &amp; Local Dev

| Integration / Target | Command or Guide |
| :--- | :--- |
| **MCP Server** *(zero npm deps · Claude Code / Cursor / Codex)* | `docker run --rm -i ghcr.io/babysor/universal-throat-mcp:latest` or `node tools/mcp-server/server.mjs` · [docs/mcp.md](docs/mcp.md) · [RFC #1049](https://github.com/babysor/UniversalThroat/issues/1049) |
| **ComfyUI Custom Nodes** *(0 MB VRAM, zero pip deps)* | `cd ComfyUI/custom_nodes && git clone --depth 1 https://github.com/babysor/UniversalThroat.git` · [docs/comfyui.md](docs/comfyui.md) |
| **Open WebUI &amp; SillyTavern** | [docs/open-webui.md](docs/open-webui.md) · [docs/sillytavern.md](docs/sillytavern.md) · [6-Character Voice Pack](examples/character_voices/README.md) |
| **AI Agent Voice Skill** *(Claude Code / Cursor / Codex)* | `npx skills add .` *(or `npx skills add babysor/UniversalThroat`)* |
| **Offline Game NPC Batch Pack** | `python3 examples/batch_npc_voices.py` |
| **DAW Plugin** *(CLAP / VST3 / AU)* | `cargo build --profile plugin -p chimera-plugin` |
| **Local 3D Web Studio** *(Full + EN v1 Studio)* | `cd web && npm install && npm run dev` *(full Studio incl. `EN v1` tab)* · `npm run studio` *(standalone EN v1)* |

<details>
<summary><strong>REST API Endpoints &amp; Voice Cloning CLI</strong></summary>

<br />

| Endpoint | Description |
| :--- | :--- |
| `GET /health` | Engine, Conformer, and voice-clone backend status |
| `GET /v1/voices` | Built-in bodies, 6 EN / 5 ZH / 4 JA presets, 6 character voices, and custom clones |
| `POST /v1/audio/speech` | OpenAI-compatible TTS (`EN`/`ZH`/`JA`/`IPA`, 5 emotions, `.voice.json`, `wav`/`mp3`/`ogg`/`flac`) |
| `POST /v1/voices/clone` | Invert 2–15 s audio into a `~700 B` `.voice.json` profile and register a `voice_id` |
| `POST /v1/audio/sing` | Physical singing synthesis from lyrics + MIDI `[note, beats]` pairs |
| `POST /v1/audio/beatbox` | Pure-FDTD beatbox from presets or step notation |
| `POST /v1/audio/creature` | Cross-species synthesis (`songbird`, `seal`, `alligator`, `elephant`, `wolf`, `cat`, `elk`, `frog`) |

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone -F "file=@reference.wav" -F "mode=fast" -F "name=my_voice"
cargo run --release -p chimera-cli -- diagnose
cargo run --release -p chimera --example bench
```

</details>

---

<a id="architecture"></a>
## Architecture &amp; Benchmarks

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-en-light.svg" />
  <img alt="Universal Throat End-to-End Architecture: Control Front-Ends, 96-192 kHz FDTD Physical Core + WebGPU Cavity, and Browser/DAW/API Surfaces" src="docs/assets/architecture-en-light.svg" width="100%" />
</picture>

| Metric | Result | Verified By |
| :--- | :--- | :--- |
| **Pure-Physics V7 English (Browser Default)** | `0 B` neural post-filter · **0.42%** held16 WER · **~12 MB** on-demand | `cargo test --release -p chimera --test v7_unified` |
| **Spoken Quality (`CHCV0008` / Seed-TTS-Eval EN)** | **`UTMOSv2 3.693`** (80-clip) · **2.09% norm WER** (1,088 utts) · **16–0–0** CJK LoRA blind A/B | `0.00` MOS/UTMOS training loss |
| **5s Physical Voice Cloning (`~700 B .voice.json`)** | **97.2%** studio Top-1 ID (`0.8103` WavLM-SV, `100%` sex acc) | 100% client-side WebGPU / CPU |
| **Real-Time Engine Contract** | **0 B** audio-thread heap alloc · **16–96 kHz** zero-NaN · **~35%** 1-core load (`96 kHz`) | `core_alloc`, `realtime`, `the_voice_holds` |

👉 Engineering deep dive: **[How We Simulated a 3D Physical Vocal Tract in Rust Without a Neural Vocoder](docs/engineering-no-vocoder-fdtd.md)**

<details>
<summary><strong>Full Benchmark Tables, 13-Structure Physics Stack &amp; Repository Map</strong></summary>

<br />

### Detailed Evaluation (48 kHz Production Rust, `0.00` MOS/UTMOS Loss)

| Suite | Metric | Result | Notes |
| :--- | :--- | :---: | :--- |
| **80-Clip EN (`sentences.tsv`)** | `UTMOSv2` (ALL80 / F40 / M40 / Held) | **3.6928 / 3.7029 / 3.6827 / 3.6472** | `UTMOST 4.1868` · `WER 1.66%` |
| **40-Clip Unseen Expressive (`expr40`)** | `UTMOSv2` / WER | **3.6390** / **0.62%** | Unseen expressive sentences |
| **Official `Seed-TTS-Eval EN` (1,088 utts)** | `whisper-large-v3` Mean / Corpus / Norm WER | **2.413% / 2.397% / 2.091%** | `UTMOSv2 3.6357` · **81.43%** exact |
| **6 Studio Cloned Presets (`PRE6`)** | `UTMOSv2` / `UTMOST` (`DEV6` · `VAL12`) | **3.5477 / 3.8733** · **3.5315 / 3.8675** | `ML / MF / MH / FI / FA / FC` |
| **Mandarin &amp; Japanese (`CHCL0003` LoRA)** | Blind A/B vs Plan A · SHEET | **8–0–0** ZH (`1.30%` CER, `4.061`) · **8–0–0** JA (`4.109`) | English output 100% bit-identical |
| **Physical Voice Cloning (Unseen)** | Top-1 ID / `WavLM-SV` / Sex Acc | Studio **97.2% / 0.810** · Clean **50.0% / 0.767** · Wild **40.0% / 0.724** | `100%` sex acc · EN → ZH verified |
| **CSD 50-Song Singing (Pure FDTD)** | Composite Distance (↓) | **0.557** *(0 missed notes)* | Cavity bypassed |

### 13-Structure CGS Physics Core
Solved directly in CGS fluid mechanics ($\rho = 1.14\times 10^{-3}\,\text{g/cm}^3$, $c = 35\,000\,\text{cm/s}$, $\mu = 1.86\times 10^{-4}\,\text{P}$): dynamic Birkholz–Titze zipper glottis, $Re^2$ pitch-synchronous jet aspiration, branched staggered-grid FDTD with Borda–Carnot nonlinear loss, Ishizaka–Flanagan yielding walls + RC viscothermal loss, 650 Hz pharyngeal mucosal resonator, Kolmogorov turbulence + incisor sibilant source, nasal tract, bilateral piriform fossae, epiglottic vallecula, sphenoid sinus, and 3D finite-head baffle radiation.

### Repository Map
- `engine/` — **EN v1 Pure-Physical Route A** standalone Rust FDTD vocal-tract solver (`rust_ut_clean` / `ut-clean` CLI + `159 KB` zero-alloc WASM ABI)
- `brain/` — Inference-only Python neural brain (`universal_throat`: PyTorch forward reference, 78-D `physics_contract`, `VoiceAssetCard` I/O, ONNX Runtime CLI)
- `weights/` — MIT-licensed FP16 ONNX checkpoints (`c1_prosody.onnx`, `c2_renderer.onnx`, `b2_stft_analyzer.onnx`, `mel_enroll.onnx`), `models.json`, and 8 preset EN voice cards
- `crates/chimera/` — Core zero-allocation Rust FDTD vocal-tract engine, pure-physics V7 Unified, G2P, prosody, and 8-species bioacoustics
- `crates/chimera-wasm/` — WASM SIMD128 C-ABI bridge for the Speak Web Worker &amp; AudioWorklet
- `crates/chimera-cli/` — Native offline renderer, daemon, and acoustic diagnostics
- `crates/chimera-plugin/` — Cross-platform CLAP / VST3 / AU DAW plugin
- `web/` — Trilingual (`EN / 中文 / 日本語`) React 3D Studio, WebGPU shaders, Speak Worker, on-demand `.gz` assets, and test suite
- `tools/` — FastAPI OpenAI-compatible server (`tools/api-server/`), ComfyUI nodes (`tools/comfyui/`), Docker Compose (`tools/docker/`), and voice-clone utilities (`tools/voice-clone/`)
- `examples/` — 6-character `.voice.json` pack and batch NPC synthesis scripts
- `docs/` — Multilingual READMEs, integration guides, and engineering notes

</details>

---

## Community, v1 Legacy &amp; License

- **Get Involved:** **[Agent Cross-Species Throat RFC (#1049)](https://github.com/babysor/UniversalThroat/issues/1049)** · **[Start Here &amp; Roadmap (#1045)](https://github.com/babysor/UniversalThroat/issues/1045)** · **[Good First Issues](https://github.com/babysor/UniversalThroat/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)** · **[Showcase (#1044)](https://github.com/babysor/UniversalThroat/issues/1044)** · **[Species Poll (#1039)](https://github.com/babysor/UniversalThroat/issues/1039)**
- **Looking for 2021 PyTorch MockingBird (v1)?** Preserved untouched on the [`v1-legacy`](https://github.com/babysor/UniversalThroat/tree/v1-legacy) branch: `git clone --depth 1 -b v1-legacy https://github.com/babysor/UniversalThroat.git`.
- **Acknowledgments:** Built on the physical vocal-tract synthesis foundation of **[CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)** by Jameson Hodge.
- **License:** **[MIT License](LICENSE)** (zero copyrighted audio distributed). Third-party assets: [CMUdict](web/public/data/CMUDICT-LICENSE.txt) · [Mandarin Pinyin](web/public/data/MANDARIN-PINYIN-LICENSE.txt) · [OpenJTalk Dic](web/public/data/OPENJTALK-DIC-LICENSE.txt) · [UD NLP](web/public/data/NLP-UD-LICENSE.txt) · [BodyParts3D CT](web/public/models/ATTRIBUTION.md).
