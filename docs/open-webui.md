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

UniThroat maps standard OpenAI voice names automatically, plus exposes native EN / ZH / JA studio profiles and custom `~700 B` cloned voices:

| OpenAI Alias | UniThroat Voice | Style / Language |
| :--- | :--- | :--- |
| `nova` *(recommended)* | `fa` | Bright studio female (EN) |
| `shimmer` | `fc` | Clear studio female (EN) |
| `onyx` | `ml` | Warm baritone male (EN) |
| `fable` | `mf` | Studio male (EN) |
| `alloy` / `echo` | `female` / `male` | Base physical vocal tracts |
| — | `zh_qinghe` / `zh_chenye` | Mandarin (`CHCL0003` CJK LoRA; `zh_female`/`zh_male` aliases supported) |
| — | `ja_haruka` / `ja_kenji` | Japanese (`CHCL0003` CJK LoRA) |

List all available voices (including any custom clones):
```bash
curl http://127.0.0.1:8780/v1/voices
```

---

## Bonus: Clone a Custom Voice in 5 Seconds (~700 B `.voice.json`)

Register a local voice profile and use its returned `voice_id` directly as Open WebUI's **TTS Voice**:

```bash
curl -X POST http://127.0.0.1:8780/v1/voices/clone \
  -F "file=@reference.wav" -F "mode=fast" -F "name=my_assistant"
```

Every cloned profile is stored as pure physical vocal-tract geometry (`~700 B`) — zero audio samples leave your machine.
