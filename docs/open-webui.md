# UniThroat + Open WebUI (Zero-GPU Physical Voice Backend)

Give your local LLM in [Open WebUI](https://docs.openwebui.com/features/voice/text-to-speech/) a **100% offline, CPU-only, OpenAI-compatible voice** powered by UniThroat's pure-Rust FDTD vocal tract engine (`11.81 MB` pure-physics English default, zero neural vocoder, zero VRAM required).

---

## Option 1: One-Command Docker Compose (Fresh Stack)

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
docker compose -f tools/docker/docker-compose.openwebui.yml up --build
```

- **Open WebUI:** `http://localhost:3000` (pre-wired to `http://unithroat:8780/v1`)
- **UniThroat Swagger UI:** `http://localhost:8780/docs`

---

## Option 2: Connect to an Existing Open WebUI Instance

### 1. Start UniThroat Locally (No Docker Needed)

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
./tools/quickstart.sh --serve
```

*(Requires Rust `cargo` + Python 3; installs `tools/api-server/requirements.txt` automatically. Install `ffmpeg` if you want `mp3` transcoding in addition to `wav`.)*

### 2. Configure Open WebUI

In Open WebUI, open **Admin Panel → Settings → Audio → Text-to-Speech**:

| Setting | Value |
| :--- | :--- |
| **Text-to-Speech Engine** | `OpenAI` |
| **API Base URL** | `http://127.0.0.1:8780/v1` *(or `http://host.docker.internal:8780/v1` if Open WebUI runs in Docker)* |
| **API Key** | `local` *(any non-empty string)* |
| **TTS Model** | `unithroat` |
| **TTS Voice** | `nova` *(or any voice ID below)* |
| **Additional Params** *(recommended for Safari/iOS)* | `{"response_format":"mp3"}` *(matches Open WebUI's `.mp3` audio cache)* |

Click **Save**, then click the speaker icon under any LLM response to hear it synthesized locally in real time.

---

## Built-in Voices & OpenAI Aliases

UniThroat defaults to **Pure-Physical Route A EN v1** (8 built-in 32 kHz voice cards `en_01`–`en_08` / `maya`–`reid`, zero neural vocoder), maps standard OpenAI voice names automatically, and keeps ZH / JA fallback + custom cloned voices:

| OpenAI Alias | UniThroat Route A Voice | Style / Language |
| :--- | :--- | :--- |
| `nova` / `alloy` *(recommended)* | `en_01` (`maya`) | Studio female — Route A EN v1 |
| `echo` / `onyx` | `en_02` (`arthur`) | Studio male — Route A EN v1 |
| `shimmer` | `en_03` (`clara`) | Studio female — Route A EN v1 |
| `fable` | `en_04` (`owen`) | Studio male — Route A EN v1 |
| `sage` / `ash` | `en_05` (`iris`) / `en_06` (`leo`) | Studio female / male — Route A EN v1 |
| — | `en_07` (`elena`) / `en_08` (`reid`) | Studio female / male — Route A EN v1 |
| — | `zh_qinghe` / `zh_chenye` | Mandarin (`chimera` fallback; `zh_female`/`zh_male` aliases supported) |
| — | `ja_haruka` / `ja_kenji` | Japanese (`chimera` fallback) |

List all available voices (including any custom clones):
```bash
curl http://127.0.0.1:8780/v1/voices
```

---

## Bonus: Clone a Voice in 3 Seconds or Reconstruct Speech

Register a local 3-second voice card in-process via `mel_enroll.onnx` and use its returned `voice_id` directly as Open WebUI's **TTS Voice**:

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone \
  -F "file=@reference_3s.wav" -F "name=my_assistant"
```

You can also decompose any speech clip into 78-D vocal-tract trajectories and reconstruct it via FDTD with **`POST /v1/audio/mimic`**:

```bash
curl -X POST http://127.0.0.1:8780/v1/audio/mimic \
  -F "file=@speech.wav" --output mimic.wav
```

Every cloned card is stored locally — zero audio samples leave your machine.
