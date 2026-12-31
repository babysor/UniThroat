#!/usr/bin/env node
/**
 * Universal Throat — Zero-Dependency Local MCP Server (stdio JSON-RPC 2.0)
 *
 * Gives any MCP-compatible AI Agent (Claude Code, Cursor, Codex, Antigravity, Windsurf,
 * Claude Desktop) a deterministic, zero-VRAM physical vocal tract that speaks human
 * languages, 6 character voices, pure-FDTD beatbox, and 8 living animal species.
 *
 * Zero npm dependencies · Node 18+ stdlib only · 100% offline local synthesis.
 */

import { execFile } from "node:child_process";
import { access, mkdir, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const ENSURE_SCRIPT = join(REPO_ROOT, "tools", "ensure-chimera.sh");
const CHAR_VOICES_DIR = join(REPO_ROOT, "examples", "character_voices");
const DEFAULT_OUT_DIR = process.env.UT_MCP_OUT_DIR
  ? resolve(process.env.UT_MCP_OUT_DIR)
  : join(tmpdir(), "universal-throat-mcp");

const SERVER_INFO = {
  name: "universal-throat",
  version: "2.0.2",
};

const VALID_BODIES = new Set(["male", "female", "child"]);
const VALID_EMOTIONS = new Set(["neutral", "happy", "angry", "sad", "surprise"]);
const VALID_SPECIES = new Set([
  "cat",
  "wolf",
  "songbird",
  "frog",
  "seal",
  "elephant",
  "elk",
  "alligator",
]);

let cachedBinPath = null;

async function fileExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** Resolve native chimera CLI binary via CHIMERA_BIN, local build, cached release, or ensure-chimera.sh. */
async function resolveChimeraBin() {
  if (cachedBinPath && (await fileExists(cachedBinPath))) return cachedBinPath;

  const envBin = process.env.CHIMERA_BIN;
  if (envBin && (await fileExists(envBin))) {
    cachedBinPath = envBin;
    return cachedBinPath;
  }

  const ext = process.platform === "win32" ? ".exe" : "";
  const candidates = [
    join(REPO_ROOT, "target", "release", `chimera${ext}`),
    join(REPO_ROOT, ".cache", "bin", `chimera-v2.0.2${ext}`),
    join(REPO_ROOT, ".cache", "bin", `chimera-v2.0.1${ext}`),
  ];
  for (const c of candidates) {
    if (await fileExists(c)) {
      cachedBinPath = c;
      return cachedBinPath;
    }
  }

  if (process.platform !== "win32" && (await fileExists(ENSURE_SCRIPT))) {
    const { stdout } = await execFileAsync("bash", [ENSURE_SCRIPT], {
      cwd: REPO_ROOT,
      timeout: 120_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const bin = stdout.trim().split(/\r?\n/).pop();
    if (bin && (await fileExists(bin))) {
      cachedBinPath = bin;
      return cachedBinPath;
    }
  }

  throw new Error(
    "Could not locate chimera CLI binary. Run ./tools/quickstart.sh once or set CHIMERA_BIN.",
  );
}

function sanitizeStem(name, fallback) {
  const clean = String(name || fallback)
    .replace(/\.wav$/i, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return clean || fallback;
}

async function resolveOutputStem(outputPath, prefix) {
  if (outputPath && typeof outputPath === "string" && outputPath.trim()) {
    const abs = resolve(outputPath.trim());
    await mkdir(dirname(abs), { recursive: true });
    return abs.replace(/\.wav$/i, "");
  }
  await mkdir(DEFAULT_OUT_DIR, { recursive: true });
  const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return join(DEFAULT_OUT_DIR, `${sanitizeStem(prefix, "ut")}_${stamp}`);
}

async function listCharacterVoices() {
  try {
    const entries = await readdir(CHAR_VOICES_DIR);
    return entries
      .filter((f) => f.endsWith(".voice.json"))
      .map((f) => f.replace(/\.voice\.json$/, ""))
      .sort();
  } catch {
    return [];
  }
}

async function playLocalWav(wavPath) {
  try {
    if (process.platform === "darwin") {
      await execFileAsync("afplay", [wavPath], { timeout: 30_000 });
      return true;
    }
    if (process.platform === "linux") {
      try {
        await execFileAsync("paplay", [wavPath], { timeout: 30_000 });
        return true;
      } catch {
        await execFileAsync("aplay", ["-q", wavPath], { timeout: 30_000 });
        return true;
      }
    }
  } catch {
    // Non-fatal: headless/CI environments may lack an audio device
  }
  return false;
}

const TOOLS = [
  {
    name: "speak",
    description:
      "Synthesize offline, zero-GPU human speech via Universal Throat's deterministic 3D physical vocal tract (Rust FDTD). Returns the path and metadata of the rendered 48 kHz WAV file.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "English text to synthesize (1–2000 characters).",
        },
        voice: {
          type: "string",
          description:
            "Body ('female', 'male', 'child') or character voice name from examples/character_voices (e.g., 'iron_commander', 'velvet_rogue', 'arcane_scholar', 'bright_companion', 'cyber_dispatcher', 'young_alchemist'). Default: 'female'.",
        },
        emotion: {
          type: "string",
          enum: ["neutral", "happy", "angry", "sad", "surprise"],
          description: "Prosodic emotion preset. Default: 'neutral'.",
        },
        emotion_intensity: {
          type: "number",
          description: "Emotion intensity in [0.0, 1.5]. Default: 1.0.",
        },
        output_path: {
          type: "string",
          description: "Optional destination WAV path (auto-generated in temp dir if omitted).",
        },
        play: {
          type: "boolean",
          description: "If true, also play the synthesized WAV through local speakers (macOS/Linux).",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "creature_call",
    description:
      "Synthesize zero-sample cross-species physical animal vocalizations or animal singing melodies across 8 living species (cat, wolf/dog, songbird, frog, seal, elephant, elk, alligator). Lets an AI Agent speak beyond human speech.",
    inputSchema: {
      type: "object",
      properties: {
        species: {
          type: "string",
          enum: ["cat", "wolf", "dog", "songbird", "frog", "seal", "elephant", "elk", "alligator"],
          description: "Target animal species ('dog' maps to canine vocal tract 'wolf').",
        },
        call: {
          type: "string",
          description:
            "Built-in call ID (e.g. cat: 'meow', 'chirp', 'purr', 'hiss'; wolf/dog: 'bark', 'howl', 'whine', 'growl'; songbird: 'trill', 'chirps', 'dawn', 'buzz') or singing melody like 'melody:ode', 'melody:jingle', 'melody:twinkle'.",
        },
        bpm: {
          type: "number",
          description: "Tempo in BPM when using a melody: call (60–200). Default: 120.",
        },
        key_shift: {
          type: "integer",
          description: "Semitone pitch shift (-12 to +12). Default: 0.",
        },
        output_path: {
          type: "string",
          description: "Optional destination WAV path.",
        },
        play: {
          type: "boolean",
          description: "If true, also play the synthesized animal sound through local speakers.",
        },
      },
      required: ["species", "call"],
    },
  },
  {
    name: "beatbox",
    description:
      "Synthesize pure-FDTD physical vocal beatbox (zero samples, zero GPU) into a 48 kHz WAV file.",
    inputSchema: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          description: "Preset name or step pattern (default: 'boom-bap').",
        },
        body: {
          type: "string",
          enum: ["male", "female", "child"],
          description: "Vocal tract body. Default: 'male'.",
        },
        bpm: {
          type: "number",
          description: "Tempo in BPM (60–180). Default: 96.",
        },
        bars: {
          type: "integer",
          description: "Number of bars (1–4). Default: 2.",
        },
        output_dir: {
          type: "string",
          description: "Optional output directory for rendered WAV.",
        },
      },
    },
  },
  {
    name: "list_voices_and_species",
    description:
      "List available human bodies, 6 built-in ~400 B character .voice.json profiles, emotions, and all 8 living animal species with their exact physical call IDs.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

async function handleToolCall(name, args = {}) {
  const bin = await resolveChimeraBin();

  if (name === "list_voices_and_species") {
    const characters = await listCharacterVoices();
    const { stdout } = await execFileAsync(bin, ["list", "creatures", "--json"], {
      cwd: REPO_ROOT,
      env: { ...process.env, CHIMERA_ROOT: REPO_ROOT },
      timeout: 15_000,
    });
    let creatures = [];
    try {
      creatures = JSON.parse(stdout);
    } catch {
      creatures = stdout.trim();
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              bodies: ["female", "male", "child"],
              character_voices: characters,
              emotions: Array.from(VALID_EMOTIONS),
              species_and_calls: creatures,
              browser_studio: "https://babysor.github.io/UniversalThroat/?mode=bestiary",
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === "speak") {
    const text = String(args.text ?? "").trim();
    if (!text) throw new Error("`text` must be a non-empty string.");
    if (text.length > 2000) throw new Error("`text` must be <= 2000 characters.");

    const voiceRaw = String(args.voice ?? "female").trim();
    const emotion = VALID_EMOTIONS.has(String(args.emotion ?? "neutral"))
      ? String(args.emotion ?? "neutral")
      : "neutral";
    const intensity = Math.max(0, Math.min(1.5, Number(args.emotion_intensity ?? 1.0) || 1.0));
    const stem = await resolveOutputStem(args.output_path, "speak");
    const wavPath = `${stem}.wav`;

    let body = "female";
    let profilePath = null;
    if (VALID_BODIES.has(voiceRaw)) {
      body = voiceRaw;
    } else {
      const candidate = join(CHAR_VOICES_DIR, `${sanitizeStem(voiceRaw, "")}.voice.json`);
      if (await fileExists(candidate)) {
        profilePath = candidate;
      }
    }

    const cliArgs = ["render", "text", stem, text, body, "--conformer"];
    if (profilePath) cliArgs.push("--profile", profilePath);
    if (emotion !== "neutral") {
      cliArgs.push("--emotion", emotion, "--emotion-intensity", String(intensity));
    }

    const t0 = Date.now();
    await execFileAsync(bin, cliArgs, {
      cwd: REPO_ROOT,
      env: { ...process.env, CHIMERA_ROOT: REPO_ROOT },
      timeout: 60_000,
    });
    const info = await stat(wavPath);
    const played = args.play ? await playLocalWav(wavPath) : false;

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: true,
              wav_path: wavPath,
              bytes: info.size,
              render_ms: Date.now() - t0,
              voice: profilePath ? voiceRaw : body,
              emotion,
              played,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === "creature_call") {
    const rawSpecies = String(args.species ?? "").trim().toLowerCase();
    const species = rawSpecies === "dog" ? "wolf" : rawSpecies;
    if (!VALID_SPECIES.has(species)) {
      throw new Error(`Unsupported species '${rawSpecies}'. Valid: cat, wolf, dog, songbird, frog, seal, elephant, elk, alligator.`);
    }
    const call = String(args.call ?? "").trim();
    if (!call || call.length > 64) throw new Error("`call` must be a non-empty call ID or melody:name.");
    const bpm = Math.max(60, Math.min(200, Math.round(Number(args.bpm ?? 120) || 120)));
    const keyShift = Math.max(-12, Math.min(12, Math.round(Number(args.key_shift ?? 0) || 0)));

    const stem = await resolveOutputStem(args.output_path, `${species}_${call}`);
    const wavPath = `${stem}.wav`;

    const baseCliArgs = [
      "render",
      "creature-call",
      species,
      call,
      stem,
      "--bpm",
      String(bpm),
      "--key-shift",
      String(keyShift),
    ];
    const t0 = Date.now();
    let usedBioCavity = true;
    try {
      await execFileAsync(bin, [...baseCliArgs, "--bio-cavity"], {
        cwd: REPO_ROOT,
        env: { ...process.env, CHIMERA_ROOT: REPO_ROOT },
        timeout: 45_000,
      });
    } catch (err) {
      const msg = String(err?.stderr || err?.message || err);
      if (msg.includes("BioCavity") || msg.includes("bio-cavity")) {
        usedBioCavity = false;
        await execFileAsync(bin, baseCliArgs, {
          cwd: REPO_ROOT,
          env: { ...process.env, CHIMERA_ROOT: REPO_ROOT },
          timeout: 45_000,
        });
      } else {
        throw err;
      }
    }
    const info = await stat(wavPath);
    const played = args.play ? await playLocalWav(wavPath) : false;

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: true,
              species,
              call,
              wav_path: wavPath,
              bytes: info.size,
              render_ms: Date.now() - t0,
              bio_cavity: usedBioCavity,
              played,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === "beatbox") {
    const preset = String(args.preset ?? "boom-bap").trim() || "boom-bap";
    const body = VALID_BODIES.has(String(args.body ?? "male")) ? String(args.body ?? "male") : "male";
    const bpm = Math.max(60, Math.min(180, Math.round(Number(args.bpm ?? 96) || 96)));
    const bars = Math.max(1, Math.min(4, Math.round(Number(args.bars ?? 2) || 2)));
    const outDir = args.output_dir ? resolve(String(args.output_dir)) : join(DEFAULT_OUT_DIR, `beatbox_${Date.now().toString(36)}`);
    await mkdir(outDir, { recursive: true });

    const t0 = Date.now();
    const { stdout } = await execFileAsync(
      bin,
      ["render", "beatbox", outDir, preset, body, String(bpm), String(bars)],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, CHIMERA_ROOT: REPO_ROOT },
        timeout: 45_000,
      },
    );
    const files = (await readdir(outDir)).filter((f) => f.endsWith(".wav")).map((f) => join(outDir, f));
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: true,
              out_dir: outDir,
              wav_files: files,
              render_ms: Date.now() - t0,
              summary: stdout.trim(),
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

// ── Minimal Stdio JSON-RPC 2.0 Transport (supports newline-delimited JSON-RPC) ──

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;

  // Notifications have no id and expect no response
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      const clientProto = typeof params?.protocolVersion === "string" ? params.protocolVersion : "2024-11-05";
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: clientProto,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
      return;
    }

    if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }

    if (method === "tools/call") {
      const res = await handleToolCall(params?.name, params?.arguments ?? {});
      send({ jsonrpc: "2.0", id, result: res });
      return;
    }

    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    send({
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
      },
    });
  }
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  while (true) {
    const nl = buffer.indexOf("\n");
    if (nl === -1) break;
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    try {
      const parsed = JSON.parse(line);
      void handleMessage(parsed);
    } catch {
      // Ignore malformed / header lines if any
    }
  }
});
