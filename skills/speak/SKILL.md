---
name: speak
description: Offline pure-Rust 3D physical vocal tract speech, batch NPC narration, beatbox, and 8-species creature audio synthesis via Universal Throat (zero API keys, zero GPU required).
---

# speak (Universal Throat v2)

Synthesize 48 kHz WAV audio 100% locally using **Universal Throat** — a zero-allocation Rust 96–192 kHz FDTD physical vocal tract engine (`11.81 MB` pure-physics English default, zero neural vocoder, zero API keys, zero GPU required).

## Triggers

- text to speech / speak / say / tts / read aloud
- offline voice synthesis / zero-GPU TTS / OpenAI `/v1/audio/speech` local server
- batch game NPC dialogue / voice pack generation
- animal vocalization / creature sound effects (songbird, cat, wolf, elephant, bullfrog, elk, seal, alligator)
- articulatory beatbox synthesis

## Prerequisites

Option A — **Zero-clone Docker** (no Git clone, no Rust, no GPU):

```bash
# OpenAI-compatible local TTS server (http://127.0.0.1:8780/v1/audio/speech)
docker run -p 8780:8780 ghcr.io/babysor/universal-throat:latest

# Or zero-GPU stdio MCP server (Official MCP Registry: io.github.babysor/universal-throat)
claude mcp add universal-throat -- docker run --rm -i ghcr.io/babysor/universal-throat-mcp:latest
```

Option B — **Local prebuilt CLI (`v2.0.2`, no Rust required)** via shallow clone (saves ~420 MB):

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat
./tools/quickstart.sh
```

*(Auto-fetches SHA-256 verified prebuilt `v2.0.2` binaries for Linux/macOS/Windows — no Rust toolchain, Python packages, GPU, or API keys are needed for native CLI or MCP rendering.)*

## Usage

### 1. Single Utterance (`speak.sh` or `chimera-cli`)

```bash
# Default female studio pure-physics English (48 kHz WAV)
bash skills/speak/scripts/speak.sh "Every sound here is air moving through a throat." out/hello female

# Male or child vocal tract
bash skills/speak/scripts/speak.sh "Systems nominal. Standing by." out/status male
bash skills/speak/scripts/speak.sh "Look at that!" out/child child

# With a ~700 B cloned or sculpted .voice.json profile
./target/release/chimera render text out/cloned "No samples. Just physics." female --conformer --profile speaker.voice.json
```

### 2. Multi-Character Parallel Batch Rendering (NPC Dialogue / Podcasts)

Create a JSON job array (`jobs.json`):

```json
[
  {"stem": "01_captain", "text": "All engines ahead full.", "body": {"female": 0.0, "child": 0.0}},
  {"stem": "02_navigator", "text": "Course plotted and locked in.", "body": {"female": 1.0, "child": 0.0}}
]
```

Render all lines in parallel across CPU cores:

```bash
./target/release/chimera render texts jobs.json out/dialogue --conformer --jobs 4
```

Or run the included ready-made demo pack:

```bash
python3 examples/batch_npc_voices.py
```

### 3. Cross-Species Creature Audio, Ethogram Events & Beatbox (100% Pure FDTD)

```bash
# Supported species: songbird, cat, wolf, elephant, elk, frog, seal, alligator
./target/release/chimera render creature wolf out/creatures
./target/release/chimera render creature songbird out/creatures

# Individual call rendering with Bio-Cavity acoustics
./target/release/chimera render creature-call cat chirp out/cat_trill --bio-cavity
./target/release/chimera render creature-call wolf whine out/dog_whine --bio-cavity

# Articulatory beatbox
./target/release/chimera render beatbox out/beats "Boots and cats" male 110 2
```

For browser & Agent cross-species workflows, see **[docs/pet-ethogram.md](../../docs/pet-ethogram.md)** (26 expressive cat/dog/songbird vocalizations, physical `!click / !sneeze / !pant / !sniff / !snap` events, continuous Arousal/Urgency modulation, and dual-worklet live duet/dialogue) and **[Agent Cross-Species Throat RFC #1049](https://github.com/babysor/UniversalThroat/issues/1049)**.

### 4. Local OpenAI-Compatible TTS Server (for Open WebUI / Voice Agents)

```bash
./tools/quickstart.sh --serve   # Serves POST http://127.0.0.1:8780/v1/audio/speech (Swagger at /docs)
```

> **Need the legacy v1 cloud/Kokoro SRT workflow?** Preserved untouched on the `v1-legacy` branch (`git clone --depth 1 -b v1-legacy https://github.com/babysor/UniversalThroat.git`).
