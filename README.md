<div align="center">

**English** · [简体中文](docs/README_ZH.md) · [日本語](docs/README_JA.md)
&nbsp;&nbsp;|&nbsp;&nbsp;
[Live Studio](https://babysor.github.io/UniThroat/) · [Release Notes 1.0](docs/RELEASE_NOTES_v1.0.md) · [Quick Start](#quick-start) · [Integrations](#integrations) · [Architecture](#architecture)

<br />

<a href="https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4">
  <img src="docs/banner.jpg" alt="UniThroat — Clone the voices of the world (watch with sound)" width="100%" />
</a>

<h3>UniThroat · Clone the voices of the world.</h3>

We started with **0.7 seconds of our cat’s meow**. Then we gave the cat a duet partner. A dog.

[![Try Live 3D Studio](https://img.shields.io/badge/Try_Live_3D_Studio-Zero_Install-0E7C66?style=for-the-badge&logo=googlechrome&logoColor=white)](https://babysor.github.io/UniThroat/)
&nbsp;
[![Watch Film](https://img.shields.io/badge/Watch_Film-Sound_On-C4452D?style=for-the-badge&logo=youtube&logoColor=white)](https://storage.googleapis.com/noiz_video_public/universal-throat/Universal-Throat-Atlas-Web.mp4)
&nbsp;
[![Prebuilt CLI v2.0.2](https://img.shields.io/badge/Download_CLI-v2.0.2-181715?style=for-the-badge&logo=rust&logoColor=white)](https://github.com/babysor/UniThroat/releases/latest)

<sub>
Jump straight into the browser studio:
<a href="https://babysor.github.io/UniThroat/?mode=en-v1">Voice X-Ray</a> ·
<a href="https://babysor.github.io/UniThroat/?mode=speak">Clone your voice</a> ·
<a href="https://babysor.github.io/UniThroat/?mode=sing">Sing</a> ·
<a href="https://babysor.github.io/UniThroat/?duet=newyear&amp;lang=en"><strong>2027 Cat × Dog Duet</strong></a> ·
<a href="https://babysor.github.io/UniThroat/?mode=bestiary">Meet 8 species</a> ·
<a href="https://babysor.github.io/UniThroat/?mode=beatbox">Beatbox</a>
&nbsp;·&nbsp;
<a href="https://github.com/babysor/UniThroat/stargazers"><img src="https://img.shields.io/github/stars/babysor/UniThroat?style=flat&amp;color=D97706&amp;label=%E2%98%85%20Star" alt="GitHub Stars" align="absmiddle" /></a>
<a href="https://github.com/babysor/UniThroat/actions/workflows/ci.yml"><img src="https://github.com/babysor/UniThroat/actions/workflows/ci.yml/badge.svg" alt="Rust Engine CI" align="absmiddle" /></a>
</sub>

</div>

---

## One meow. A whole song.

[Listen to the original and the clone](https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-en.mp4). Then [try a clip of your own cat or dog](https://babysor.github.io/UniThroat/?mode=bestiary&tab=clone&lang=en). The same voice can greet you, sing a melody or trade lines with another animal.

- **Clone your voice.** Record three seconds of speech in EN v1. Give your new voice a line you’ve never said.
- **Voice X-Ray.** Say “I’ve been waiting for you.” Slow it down to see how your tongue, jaw, lips and vocal folds move together. The animation estimates the movements from your recording.
- **Every emotion is editable.** Try “You came back!” and “You came back?” Adjust pitch, pace, breath and vocal fold tension independently.
- **Zero neural networks in the sound engine.** Air and vibration produce the waveform in a simulated vocal tract. Neural networks help analyze recordings and plan speech.

Explore [26 animal calls](docs/pet-ethogram.md) · [Play a vocal gesture](docs/examples/Atlas-Hum.json) · [Cross-species voices for agents](https://github.com/babysor/UniThroat/issues/1049)

<table>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/my-cat-product-demo-en.mp4">
        <img src="docs/assets/demo-cat-clone-en.jpg" alt="My real cat 0.7s meow cloned into a 3D physical vocal tract — A/B similarity, expressions, and singing Ode to Joy (Click to watch 8s demo, Sound On)" width="100%" />
      </a>
      <sub>0.7 seconds of meowing. Then the cat sings <em>Ode to Joy</em>. <a href="https://babysor.github.io/UniThroat/?mode=bestiary&amp;lang=en">Upload a ≤15s video of your pet ↗</a></sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="https://storage.googleapis.com/noiz_video_public/universal-throat/cat-dog-duet-en.mp4">
        <img src="docs/assets/demo-cat-dog-duet-en.jpg" alt="Cross-species Cat & Dog Physical Throat Duet — clone cat throat + clone dog throat → 2-part Jingle Bells duet with pure-FDTD beatbox (Click to watch 12s demo, Sound On)" width="100%" />
      </a>
      <sub>A cat and dog sing <em>Jingle Bells</em>. Turn on the sound. <a href="https://babysor.github.io/UniThroat/?duet=jingle&amp;lang=en">Play live Cat × Dog duet ↗</a></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniThroat/">
        <img src="docs/assets/demo-ct-airway.gif" alt="Real-time 3D CT vocal tract and FDTD airflow simulation" width="100%" />
      </a>
      <sub>Watch the tongue move as air passes through the vocal tract.</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://babysor.github.io/UniThroat/">
        <img src="docs/assets/demo-13-parts.gif" alt="13 coupled anatomical structures with simulated muscle activity and acoustic telemetry" width="100%" />
      </a>
      <sub>Follow the action from the vocal folds to the lips.</sub>
    </td>
  </tr>
</table>

---

<a id="quick-start"></a>
## Quick Start

> Use `--depth 1` to skip legacy history and save ~420 MB.

### 1. EN v1 Pure-Physical Route A (TTS · 3s Voice Clone · Voice X-Ray)
Build the standalone zero-allocation Rust FDTD engine (`engine/`) and run inference with the bundled MIT ONNX weights (`weights/`):

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
(cd engine && cargo test --release && cargo build --release --bin ut-clean)
pip install -e brain

# Preset TTS (en_01..en_08), 3-second zero-shot cloning, or voice reconstruction:
unithroat --mode tts --text "I have been waiting for you." --voice en_01 --out tts.wav
unithroat --mode clone --text "Do you remember my voice?" --ref speaker_3s.wav --out cloned.wav
unithroat --mode mimic --in web/public/ut-clean/demos/demo_f01.wav --out mimic.wav
```

### 2. Multi-Language Native CLI (30 Seconds, No Rust Required)
Prebuilt binaries for Linux (`x86_64`), macOS (`arm64` / `x86_64`), and Windows (`x86_64`) are verified by SHA-256 automatically:

```bash
./tools/quickstart.sh          # macOS / Linux / Git Bash -> quickstart.wav
# Windows PowerShell: .\tools\quickstart.ps1
```

Or run `chimera-cli` / character packs directly:
```bash
cargo run --release -p chimera-cli -- render text speech "I have been waiting for you." female --conformer
cargo run --release -p chimera-cli -- render creature-call wolf howl wolf_howl --bio-cavity
python3 examples/character_voices/render_scene.py   # 6 distinct ~400 B voices + scene_mix.wav
```

<a id="rest-api"></a>
### 3. OpenAI-Compatible Local TTS API (Zero GPU)

```bash
# Zero-clone 1-line Docker (CPU-only, Swagger UI at http://127.0.0.1:8780/docs):
docker run -p 8780:8780 ghcr.io/babysor/unithroat:latest
# Or run locally from repo:
./tools/quickstart.sh --serve
# Or Docker Compose with Open WebUI (http://localhost:3000):
docker compose -f tools/docker/docker-compose.openwebui.yml up --build
```

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8780/v1", api_key="local")
with client.audio.speech.with_streaming_response.create(
    model="unithroat", voice="nova", input="I have been waiting for you."
) as resp:
    resp.stream_to_file("speech.wav")
```

```bash
# Or zero-dependency Node 18+ / Bun (see examples/node-tts/)
node examples/node-tts/speech.mjs "I have been waiting for you." --voice nova --output speech.wav
```

<a id="integrations"></a>
### 4. Ecosystem Integrations &amp; Local Dev

| Integration / Target | Command or Guide |
| :--- | :--- |
| **MCP Server** *(zero npm deps · Claude Code / Cursor / Codex)* | `docker run --rm -i ghcr.io/babysor/unithroat-mcp:latest` or `node tools/mcp-server/server.mjs` · [docs/mcp.md](docs/mcp.md) · [RFC #1049](https://github.com/babysor/UniThroat/issues/1049) |
| **ComfyUI Custom Nodes** *(0 MB VRAM, zero pip deps)* | `cd ComfyUI/custom_nodes && git clone --depth 1 https://github.com/babysor/UniThroat.git` · [docs/comfyui.md](docs/comfyui.md) |
| **Open WebUI &amp; SillyTavern** | [docs/open-webui.md](docs/open-webui.md) · [docs/sillytavern.md](docs/sillytavern.md) · [6-Character Voice Pack](examples/character_voices/README.md) |
| **AI Agent Voice Skill** *(Claude Code / Cursor / Codex)* | `npx skills add .` *(or `npx skills add babysor/UniThroat`)* |
| **Offline Game NPC Batch Pack** | `python3 examples/batch_npc_voices.py` |
| **DAW Plugin** *(CLAP / VST3 / AU)* | `cargo build --profile plugin -p chimera-plugin` |
| **Local 3D Web Studio** *(Full + EN v1 Studio)* | `cd web && npm install && npm run dev` *(full Studio incl. `EN v1` tab)* · `npm run studio` *(standalone EN v1)* |

<details>
<summary><strong>REST API Endpoints &amp; Voice Cloning CLI</strong></summary>

<br />

| Endpoint | Description |
| :--- | :--- |
| `GET /health` | Route A EN v1 (`ut-clean` + ONNX) and legacy Chimera engine status |
| `GET /v1/voices` | 8 Route A EN v1 voice cards (`en_01`–`en_08`), cloned cards, legacy ZH/JA & character voices |
| `POST /v1/audio/speech` | OpenAI-compatible TTS — **Pure-Physical Route A EN v1 default** (`32 kHz` FDTD, zero vocoder) + `ZH`/`JA` fallback |
| `POST /v1/voices/clone` | In-process 3 s voice cloning (`mel_enroll.onnx`) -> portable `VoiceAssetCard` + `voice_id` |
| `POST /v1/audio/mimic` | Voice X-Ray — decompose speech via `b2_stft_analyzer` into 78-D vocal-tract geometry & reconstruct via FDTD |
| `POST /v1/audio/sing` | Physical singing synthesis from lyrics + MIDI `[note, beats]` pairs |
| `POST /v1/audio/beatbox` | Pure-FDTD beatbox from presets or step notation |
| `POST /v1/audio/creature` | Cross-species synthesis (`songbird`, `seal`, `alligator`, `elephant`, `wolf`, `cat`, `elk`, `frog`) |

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone -F "file=@reference_3s.wav" -F "name=my_voice"
curl -X POST http://127.0.0.1:8780/v1/audio/mimic -F "file=@speech.wav" --output mimic.wav
cargo run --release -p chimera-cli -- diagnose
```

</details>

---

<a id="architecture"></a>
## Architecture &amp; Benchmarks

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-en-light.svg" />
  <img alt="UniThroat End-to-End Architecture: Control Front-Ends, 96-192 kHz FDTD Physical Core + WebGPU Cavity, and Browser/DAW/API Surfaces" src="docs/assets/architecture-en-light.svg" width="100%" />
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

- **Get Involved:** **[Agent Cross-Species Throat RFC (#1049)](https://github.com/babysor/UniThroat/issues/1049)** · **[Start Here &amp; Roadmap (#1045)](https://github.com/babysor/UniThroat/issues/1045)** · **[Good First Issues](https://github.com/babysor/UniThroat/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)** · **[Showcase (#1044)](https://github.com/babysor/UniThroat/issues/1044)** · **[Species Poll (#1039)](https://github.com/babysor/UniThroat/issues/1039)**
- **Looking for 2021 PyTorch MockingBird (v1)?** Preserved untouched on the [`v1-legacy`](https://github.com/babysor/UniThroat/tree/v1-legacy) branch: `git clone --depth 1 -b v1-legacy https://github.com/babysor/UniThroat.git`.
- **Acknowledgments:** Built on the physical vocal-tract synthesis foundation of **[CHIMERA](https://github.com/jamesondh/chimera-vocal-synth)** by Jameson Hodge.
- **License:** **[MIT License](LICENSE)** (zero copyrighted audio distributed). Third-party assets: [CMUdict](web/public/data/CMUDICT-LICENSE.txt) · [Mandarin Pinyin](web/public/data/MANDARIN-PINYIN-LICENSE.txt) · [OpenJTalk Dic](web/public/data/OPENJTALK-DIC-LICENSE.txt) · [UD NLP](web/public/data/NLP-UD-LICENSE.txt) · [BodyParts3D CT](web/public/models/ATTRIBUTION.md).
