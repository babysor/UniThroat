# UniThroat — Zero-GPU Offline MCP Server

Give any **Model Context Protocol (MCP)** AI Agent (**Claude Code**, **Cursor**, **Codex CLI**, **Antigravity**, **Windsurf**, **Claude Desktop**) a deterministic, **0 MB VRAM**, 100% offline physical vocal tract that speaks both **human languages** and **8 living animal species**.

- **Zero `npm install`:** Pure Node.js 18+ standard library (`tools/mcp-server/server.mjs`)
- **Zero Rust required:** Auto-fetches SHA-256 verified prebuilt `chimera` binaries via `tools/ensure-chimera.sh`
- **Zero GPU / Zero API keys:** Runs locally on CPU at >5× realtime

---

## 1. Quick Setup (30 Seconds)

```bash
git clone --depth 1 https://github.com/babysor/UniThroat.git
cd UniThroat
./tools/quickstart.sh   # verifies prebuilt CLI binary once (no Rust needed)
node tools/mcp-server/test.mjs
```

---

## 2. Connect to Your AI Client

### Claude Code / Cursor / Windsurf / Antigravity (`mcp.json`)

```json
{
  "mcpServers": {
    "unithroat": {
      "command": "node",
      "args": ["/ABS/PATH/TO/UniThroat/tools/mcp-server/server.mjs"]
    }
  }
}
```

### Claude Code CLI One-Liner

```bash
claude mcp add unithroat -- node /ABS/PATH/TO/UniThroat/tools/mcp-server/server.mjs
```

### VS Code CLI One-Liner

```bash
code --add-mcp '{"name":"unithroat","command":"node","args":["/ABS/PATH/TO/UniThroat/tools/mcp-server/server.mjs"]}'
```

### Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.unithroat]
command = "node"
args = ["/ABS/PATH/TO/UniThroat/tools/mcp-server/server.mjs"]
```

---

## 3. Available MCP Tools

| Tool | What It Does | Example Arguments |
| :--- | :--- | :--- |
| **`speak`** | Offline zero-GPU speech synthesis — defaults to **Pure-Physical Route A EN v1** (8 voice cards `en_01`–`en_08` / `maya`–`reid`, 32 kHz FDTD, zero neural vocoder), with legacy `chimera` fallback for `zh`/`ja` & character voices | `{"text": "Every sound comes from air and geometry.", "voice": "en_01", "play": true}` |
| **`clone_voice`** | **3-second physical voice cloning** (`mel_enroll.onnx`) — extracts a portable `VoiceAssetCard` from a short WAV clip and synthesizes new text through the FDTD vocal tract | `{"ref_audio_path": "/path/to/ref_3s.wav", "text": "Air and geometry.", "play": true}` |
| **`physical_mimic`** | **Voice X-Ray** — decomposes input speech via `b2_stft_analyzer` into 78-D vocal-tract anatomy & articulatory trajectories and reconstructs it through the pure FDTD engine | `{"input_audio_path": "/path/to/input.wav", "play": true}` |
| **`creature_call`** | Zero-sample cross-species vocalizations & singing across 8 living species (`cat`, `wolf`/`dog`, `songbird`, `frog`, `seal`, `elephant`, `elk`, `alligator`) | `{"species": "cat", "call": "chirp", "play": true}` or `{"species": "dog", "call": "melody:jingle", "bpm": 132}` |
| **`beatbox`** | Pure-FDTD vocal beatbox synthesis | `{"preset": "boom-bap", "body": "male", "bpm": 96, "bars": 2}` |
| **`list_voices_and_species`** | Returns Route A EN v1 readiness + 8 voice cards (`en_01`–`en_08`), legacy character voices, emotions, and all 8 living species + call IDs | `{}` |

---

## 4. Zero-Clone Docker / Official MCP Registry / Glama Inspection (`stdio` Container)

To run the stdio MCP server in an isolated, non-root Linux container (published to GHCR with `io.modelcontextprotocol.server.name="io.github.babysor/unithroat"` for Official MCP Registry & Glama.ai automated security inspection):

```bash
# Zero-clone 1-line connect via GHCR:
claude mcp add unithroat -- docker run --rm -i ghcr.io/babysor/unithroat-mcp:latest

# Or build & E2E self-test locally:
docker build -f tools/mcp-server/Dockerfile -t unithroat-mcp .
docker run --rm --entrypoint node unithroat-mcp /app/tools/mcp-server/test.mjs
```

---

## 5. Environment Variables (Optional)

- `UT_CLEAN_BIN`: Explicit path to the Pure-Physical Route A `ut-clean` Rust binary (defaults to `engine/target/release/ut-clean`).
- `UT_PYTHON`: Python 3 interpreter with `numpy`, `scipy`, and `onnxruntime` for Route A EN v1 inference (defaults to `python3`).
- `CHIMERA_BIN`: Explicit path to a custom `chimera` CLI binary (used for `creature_call`, `beatbox`, and `zh`/`ja` fallback).
- `UT_MCP_OUT_DIR`: Directory for rendered `.wav` files when `output_path` is omitted (defaults to `$TMPDIR/unithroat-mcp`).

👉 Want to build multi-agent pet dialogue or embodied voice agents on top of this? Join **[RFC #1049](https://github.com/babysor/UniThroat/issues/1049)**!
