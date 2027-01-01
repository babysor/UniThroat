#!/usr/bin/env node
/**
 * UniThroat — Zero-Dependency Local MCP Server (stdio JSON-RPC 2.0)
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
const WEIGHTS_DIR = process.env.UT_WEIGHTS_DIR
  ? resolve(process.env.UT_WEIGHTS_DIR)
  : join(REPO_ROOT, "weights");
const BRAIN_DIR = join(REPO_ROOT, "brain");
const DEFAULT_OUT_DIR = process.env.UT_MCP_OUT_DIR
  ? resolve(process.env.UT_MCP_OUT_DIR)
  : join(tmpdir(), "unithroat-mcp");

const ROUTE_A_VOICES = {
  en_01: { label: "Maya", gender: "female" },
  en_02: { label: "Arthur", gender: "male" },
  en_03: { label: "Clara", gender: "female" },
  en_04: { label: "Owen", gender: "male" },
  en_05: { label: "Iris", gender: "female" },
  en_06: { label: "Leo", gender: "male" },
  en_07: { label: "Elena", gender: "female" },
  en_08: { label: "Reid", gender: "male" },
};
const ROUTE_A_ALIASES = {
  maya: "en_01", female: "en_01", alloy: "en_01", nova: "en_01", coral: "en_01", default: "en_01",
  arthur: "en_02", male: "en_02", echo: "en_02", onyx: "en_02",
  clara: "en_03", shimmer: "en_03",
  owen: "en_04", fable: "en_04",
  iris: "en_05", sage: "en_05",
  leo: "en_06", ash: "en_06",
  elena: "en_07",
  reid: "en_08",
};

const SERVER_INFO = {
  name: "unithroat",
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
let cachedUtCleanBin = null;

async function fileExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function resolveUtCleanBin() {
  if (cachedUtCleanBin && (await fileExists(cachedUtCleanBin))) return cachedUtCleanBin;
  const envBin = process.env.UT_CLEAN_BIN;
  if (envBin && (await fileExists(envBin))) {
    cachedUtCleanBin = envBin;
    return cachedUtCleanBin;
  }
  const ext = process.platform === "win32" ? ".exe" : "";
  for (const c of [
    join(REPO_ROOT, "engine", "target", "release", `ut-clean${ext}`),
    join(REPO_ROOT, "engine", "target", "debug", `ut-clean${ext}`),
  ]) {
    if (await fileExists(c)) {
      cachedUtCleanBin = c;
      return cachedUtCleanBin;
    }
  }
  return null;
}

async function runRouteAInfer(cliArgs) {
  const utCleanBin = await resolveUtCleanBin();
  if (!utCleanBin) throw new Error("`ut-clean` engine binary not found. Build via `cd engine && cargo build --release --bin ut-clean`.");
  const modelsJson = join(WEIGHTS_DIR, "models.json");
  if (!(await fileExists(modelsJson))) throw new Error(`Missing Route A weights at ${WEIGHTS_DIR}`);
  const py = process.env.UT_PYTHON || "python3";
  const prevPyPath = process.env.PYTHONPATH || "";
  const pyPath = prevPyPath ? `${BRAIN_DIR}:${prevPyPath}` : BRAIN_DIR;
  await execFileAsync(
    py,
    ["-m", "universal_throat.infer", "--weights-dir", WEIGHTS_DIR, "--engine-bin", utCleanBin, ...cliArgs],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, PYTHONPATH: pyPath, UT_CLEAN_BIN: utCleanBin, UT_WEIGHTS_DIR: WEIGHTS_DIR },
      timeout: 120_000,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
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
      "Synthesize offline, zero-GPU human speech via UniThroat's Pure-Physical Route A EN v1 vocal tract (64 kHz Rust FDTD, zero neural vocoder). Supports 8 preset voice cards (en_01..en_08 / Maya..Reid), OpenAI aliases, explicit 'ipa:' strings, and legacy character voices.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "English text or explicit 'ipa: ...' string to synthesize (1–2000 characters).",
        },
        voice: {
          type: "string",
          description:
            "EN v1 voice card ('en_01'..'en_08' or 'maya', 'arthur', 'clara', 'owen', 'iris', 'leo', 'elena', 'reid'), OpenAI alias ('alloy', 'nova', 'echo'), 'female'/'male', or legacy character voice. Default: 'en_01'.",
        },
        nfe: {
          type: "integer",
          enum: [1, 4],
          description: "Route A prosody CFM solver steps (4 = best quality, 1 = fastest). Default: 4.",
        },
        seed: {
          type: "integer",
          description: "Deterministic prosody seed. Default: 303.",
        },
        emotion: {
          type: "string",
          enum: ["neutral", "happy", "angry", "sad", "surprise"],
          description: "Prosodic emotion preset (legacy fallback). Default: 'neutral'.",
        },
        emotion_intensity: {
          type: "number",
          description: "Emotion intensity in [0.0, 1.5] (legacy fallback). Default: 1.0.",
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
    name: "clone_voice",
    description:
      "Clone a voice from 3–10 seconds of speech and use it to speak new English text with UniThroat.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "English text or 'ipa: ...' string to speak in the cloned voice.",
        },
        ref_audio_path: {
          type: "string",
          description: "Path to a 3–10 second reference speech audio file (WAV/FLAC).",
        },
        save_card_dir: {
          type: "string",
          description: "Optional directory to save the portable VoiceAssetCard pair (.bin + _c1.bin).",
        },
        output_path: {
          type: "string",
          description: "Optional destination WAV path.",
        },
        play: {
          type: "boolean",
          description: "If true, also play the synthesized WAV through local speakers.",
        },
      },
      required: ["text", "ref_audio_path"],
    },
  },
  {
    name: "physical_mimic",
    description:
      "Voice X-Ray estimates vocal tract movements from a speech recording. Recreate the sound with UniThroat and return the resulting audio.",
    inputSchema: {
      type: "object",
      properties: {
        input_audio_path: {
          type: "string",
          description: "Path to the input speech recording (WAV/FLAC).",
        },
        output_path: {
          type: "string",
          description: "Optional destination WAV path.",
        },
        play: {
          type: "boolean",
          description: "If true, also play the reconstructed WAV through local speakers.",
        },
      },
      required: ["input_audio_path"],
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
    const utCleanBin = await resolveUtCleanBin();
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
              route_a_en_v1_ready: Boolean(utCleanBin),
              route_a_voices: ROUTE_A_VOICES,
              bodies: ["female", "male", "child"],
              character_voices: characters,
              emotions: Array.from(VALID_EMOTIONS),
              species_and_calls: creatures,
              browser_studio: "https://babysor.github.io/UniThroat/",
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === "clone_voice") {
    const text = String(args.text ?? "").trim();
    const refPath = resolve(String(args.ref_audio_path ?? "").trim());
    if (!text) throw new Error("`text` must be a non-empty string.");
    if (!(await fileExists(refPath))) throw new Error(`Reference audio not found: ${refPath}`);
    const stem = await resolveOutputStem(args.output_path, "clone");
    const wavPath = `${stem}.wav`;
    const cliArgs = ["--mode", "clone", "--text", text, "--ref", refPath, "--out", wavPath];
    if (args.save_card_dir) cliArgs.push("--save-card", resolve(String(args.save_card_dir)));
    const t0 = Date.now();
    await runRouteAInfer(cliArgs);
    const info = await stat(wavPath);
    const played = args.play ? await playLocalWav(wavPath) : false;
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: true,
              engine: "unithroat-route-a-fdtd",
              wav_path: wavPath,
              bytes: info.size,
              render_ms: Date.now() - t0,
              ref_audio_path: refPath,
              played,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === "physical_mimic") {
    const inPath = resolve(String(args.input_audio_path ?? "").trim());
    if (!(await fileExists(inPath))) throw new Error(`Input audio not found: ${inPath}`);
    const stem = await resolveOutputStem(args.output_path, "mimic");
    const wavPath = `${stem}.wav`;
    const t0 = Date.now();
    await runRouteAInfer(["--mode", "mimic", "--in", inPath, "--out", wavPath]);
    const info = await stat(wavPath);
    const played = args.play ? await playLocalWav(wavPath) : false;
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ok: true,
              engine: "unithroat-route-a-fdtd",
              wav_path: wavPath,
              bytes: info.size,
              render_ms: Date.now() - t0,
              input_audio_path: inPath,
              played,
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

    const voiceRaw = String(args.voice ?? "en_01").trim();
    const voiceLow = voiceRaw.toLowerCase();
    const routeAVoice = ROUTE_A_VOICES[voiceLow] ? voiceLow : ROUTE_A_ALIASES[voiceLow] || null;
    const emotion = VALID_EMOTIONS.has(String(args.emotion ?? "neutral"))
      ? String(args.emotion ?? "neutral")
      : "neutral";
    const intensity = Math.max(0, Math.min(1.5, Number(args.emotion_intensity ?? 1.0) || 1.0));
    const stem = await resolveOutputStem(args.output_path, "speak");
    const wavPath = `${stem}.wav`;

    // Prefer Pure-Physical Route A EN v1 engine when available and using a Route A voice.
    if (routeAVoice && emotion === "neutral") {
      try {
        const t0 = Date.now();
        const nfe = Number(args.nfe) === 1 ? "1" : "4";
        const seed = Number.isFinite(Number(args.seed)) ? String(Math.round(Number(args.seed))) : "303";
        await runRouteAInfer(["--mode", "tts", "--text", text, "--voice", routeAVoice, "--nfe", nfe, "--seed", seed, "--out", wavPath]);
        const info = await stat(wavPath);
        const played = args.play ? await playLocalWav(wavPath) : false;
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  ok: true,
                  engine: "unithroat-route-a-fdtd",
                  wav_path: wavPath,
                  bytes: info.size,
                  render_ms: Date.now() - t0,
                  voice: routeAVoice,
                  played,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch {
        // Gracefully fall back to native chimera CLI if Python/onnxruntime is not installed locally.
      }
    }

    let body = "female";
    let profilePath = null;
    if (VALID_BODIES.has(voiceRaw)) {
      body = voiceRaw;
    } else if (routeAVoice) {
      body = ROUTE_A_VOICES[routeAVoice].gender;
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
              engine: "unithroat-fdtd",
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
