# UniThroat for ComfyUI (0 MB VRAM, Zero Extra `pip` Dependencies)

**Give your AI-generated characters and creatures a physical voice — directly inside ComfyUI, without taking a single megabyte of VRAM away from Wan 2.2, LTX-2.5, HunyuanVideo, or Flux.**

Every node runs our pure-Rust 3D physical vocal-tract FDTD engine on CPU and returns ComfyUI's native `AUDIO` contract (`{"waveform": Tensor[1, 1, N], "sample_rate": 48000}`), ready to wire straight into **`PreviewAudio`**, **`SaveAudio`**, **`VHS_VideoCombine`**, or lip-sync nodes.

---

## Included Nodes (`audio/UniThroat`)

| Node | What It Generates | Zero-VRAM Highlights |
| :--- | :--- | :--- |
| **UniThroat — Creature Sound (8 Species, 0 VRAM)** | Single-call Foley & animal singing melodies for **8 living species** (`wolf`, `cat`, `songbird`, `elk`, `elephant`, `alligator`, `seal`, `frog`) | Wolf howl, cat meow, elk bugle, elephant trumpet — or let any species **sing** `melody:twinkle`, `melody:ode`, `melody:jingle`, `melody:birthday`, `melody:lamb`, `melody:penta`! |
| **UniThroat — Speech TTS (0 VRAM, EN/ZH/JA)** | Offline speech in **English, Mandarin Chinese, and Japanese** | Includes **6 built-in `~400 B` character voices** (`iron_commander`, `velvet_rogue`, `arcane_scholar`, `bright_companion`, `cyber_dispatcher`, `young_alchemist`), 5 engine presets, 5 emotions, and speed (`0.5–1.8×`). |
| **UniThroat — FDTD Vocal Beatbox (0 VRAM)** | Pure-FDTD vocal percussion loops | Built-in grooves (`Boom Bap`, `Trap`, `Breakbeat`, `House`, `DnB`) or custom beat notation. |

---

## Installation

### Option 1: Fastest Manual Install (Recommended — Skips ~420 MB Legacy History)
```bash
cd ComfyUI/custom_nodes
git clone --depth 1 https://github.com/babysor/UniThroat.git
```
Restart ComfyUI. **No `pip install` required** (uses Python stdlib `wave` + ComfyUI's built-in `torch`).

### Option 2: ComfyUI-Manager
Search **`UniThroat`** in **ComfyUI-Manager → Custom Nodes Manager** and click **Install**.
*(Note: the repository bundles ~175 MB of offline acoustic & G2P models in `web/public/data/` so there are zero HuggingFace downloads at runtime; a full manager git clone downloads ~625 MB total.)*

---

## Native `chimera` Binary (No Rust Required)

No network calls or builds happen at ComfyUI startup. On first node execution:
1. Checks `CHIMERA_BIN` env var → `<repo>/target/release/chimera` → verified cached `v2.0.1` binary → `chimera` on `PATH`.
2. If not found locally and **`allow_auto_download`** is enabled (and `UT_COMFY_OFFLINE` is not set), downloads the official prebuilt `v2.0.1` archive from [`babysor/UniThroat` Releases](https://github.com/babysor/UniThroat/releases/tag/v2.0.1), **verifies its pinned 64-char SHA-256 digest** before extraction, and caches it under `tools/comfyui/.bin/`.
3. **Offline / Air-gapped / Source-build mode:** Set `UT_COMFY_OFFLINE=1` (or set `allow_auto_download = False`), then either run `cargo build --release -p chimera-cli` inside `custom_nodes/UniThroat` or point `CHIMERA_BIN` to a manually downloaded binary.

---

## Drag-and-Drop Workflows

Drop either JSON directly onto your ComfyUI canvas (uses only built-in `PreviewAudio`):
- [`tools/comfyui/workflows/creature_foley_beatbox.json`](../tools/comfyui/workflows/creature_foley_beatbox.json) — Wolf howl + singing cat (`melody:twinkle`) + FDTD vocal beatbox
- [`tools/comfyui/workflows/zero_vram_character_dialogue.json`](../tools/comfyui/workflows/zero_vram_character_dialogue.json) — Multi-character zero-VRAM dialogue (`iron_commander` + `velvet_rogue`)
