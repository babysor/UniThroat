# Universal Throat — Zero-GPU Offline MCP Server

Give any **Model Context Protocol (MCP)** AI Agent (**Claude Code**, **Cursor**, **Codex CLI**, **Antigravity**, **Windsurf**, **Claude Desktop**) a deterministic, **0 MB VRAM**, 100% offline physical vocal tract that speaks both **human languages** and **8 living animal species**.

- **Zero `npm install`:** Pure Node.js 18+ standard library (`tools/mcp-server/server.mjs`)
- **Zero Rust required:** Auto-fetches SHA-256 verified prebuilt `chimera` binaries via `tools/ensure-chimera.sh`
- **Zero GPU / Zero API keys:** Runs locally on CPU at >5× realtime

---

## 1. Quick Setup (30 Seconds)

```bash
git clone --depth 1 https://github.com/babysor/UniversalThroat.git
cd UniversalThroat
./tools/quickstart.sh   # verifies prebuilt CLI binary once (no Rust needed)
node tools/mcp-server/test.mjs
```

---

## 2. Connect to Your AI Client

### Claude Code / Cursor / Windsurf / Antigravity (`mcp.json`)

```json
{
  "mcpServers": {
    "universal-throat": {
      "command": "node",
      "args": ["/ABS/PATH/TO/UniversalThroat/tools/mcp-server/server.mjs"]
    }
  }
}
```

### Claude Code CLI One-Liner

```bash
claude mcp add universal-throat -- node /ABS/PATH/TO/UniversalThroat/tools/mcp-server/server.mjs
```

### VS Code CLI One-Liner

```bash
code --add-mcp '{"name":"universal-throat","command":"node","args":["/ABS/PATH/TO/UniversalThroat/tools/mcp-server/server.mjs"]}'
```

### Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.universal_throat]
command = "node"
args = ["/ABS/PATH/TO/UniversalThroat/tools/mcp-server/server.mjs"]
```

---

## 3. Available MCP Tools

| Tool | What It Does | Example Arguments |
| :--- | :--- | :--- |
| **`speak`** | Offline zero-GPU speech synthesis (human bodies + 6 character voices + 5 emotions) | `{"text": "Every sound comes from air and geometry.", "voice": "velvet_rogue", "emotion": "happy", "play": true}` |
| **`creature_call`** | Zero-sample cross-species vocalizations & singing across 8 living species (`cat`, `wolf`/`dog`, `songbird`, `frog`, `seal`, `elephant`, `elk`, `alligator`) | `{"species": "cat", "call": "chirp", "play": true}` or `{"species": "dog", "call": "melody:jingle", "bpm": 132}` |
| **`beatbox`** | Pure-FDTD vocal beatbox synthesis | `{"preset": "boom-bap", "body": "male", "bpm": 96, "bars": 2}` |
| **`list_voices_and_species`** | Returns all available bodies, 6 `~400 B` character `.voice.json` voices, emotions, and all 8 living species + call IDs | `{}` |

---

## 4. Zero-Clone Docker / Official MCP Registry / Glama Inspection (`stdio` Container)

To run the stdio MCP server in an isolated, non-root Linux container (published to GHCR with `io.modelcontextprotocol.server.name="io.github.babysor/universal-throat"` for Official MCP Registry & Glama.ai automated security inspection):

```bash
# Zero-clone 1-line connect via GHCR:
claude mcp add universal-throat -- docker run --rm -i ghcr.io/babysor/universal-throat-mcp:latest

# Or build & E2E self-test locally:
docker build -f tools/mcp-server/Dockerfile -t universal-throat-mcp .
docker run --rm --entrypoint node universal-throat-mcp /app/tools/mcp-server/test.mjs
```

---

## 5. Environment Variables (Optional)

- `CHIMERA_BIN`: Explicit path to a custom `chimera` CLI binary.
- `UT_MCP_OUT_DIR`: Directory for rendered `.wav` files when `output_path` is omitted (defaults to `$TMPDIR/universal-throat-mcp`).

👉 Want to build multi-agent pet dialogue or embodied voice agents on top of this? Join **[RFC #1049](https://github.com/babysor/UniversalThroat/issues/1049)**!
