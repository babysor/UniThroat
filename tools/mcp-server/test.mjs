#!/usr/bin/env node
/**
 * End-to-end integration test for tools/mcp-server/server.mjs:
 * verifies JSON-RPC initialize, tools/list, list_voices_and_species, creature_call, and speak.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER = join(__dirname, "server.mjs");

const child = spawn(process.execPath, [SERVER], {
  stdio: ["pipe", "pipe", "pipe"],
  cwd: resolve(__dirname, "..", ".."),
});

let buf = "";
const pending = new Map();
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  buf += chunk;
  while (true) {
    const nl = buf.indexOf("\n");
    if (nl === -1) break;
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    const resolveFn = pending.get(msg.id);
    if (resolveFn) {
      pending.delete(msg.id);
      resolveFn(msg);
    }
  }
});

let nextId = 1;
function rpc(method, params = {}) {
  const id = nextId++;
  return new Promise((resolveFn, rejectFn) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      rejectFn(new Error(`Timeout waiting for ${method}`));
    }, 60_000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolveFn(msg);
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}

function assertNonSilentWav(bufBytes, label) {
  assert.equal(bufBytes.toString("ascii", 0, 4), "RIFF", `${label}: missing RIFF header`);
  assert.equal(bufBytes.toString("ascii", 8, 12), "WAVE", `${label}: missing WAVE header`);
  assert.ok(bufBytes.length > 4096, `${label}: WAV too short (${bufBytes.length} B)`);
  let peak = 0;
  for (let i = 44; i + 1 < bufBytes.length; i += 2) {
    const a = Math.abs(bufBytes.readInt16LE(i));
    if (a > peak) peak = a;
  }
  assert.ok(peak > 300, `${label}: WAV appears silent (peak=${peak})`);
}

const createdFiles = [];
try {
  const init = await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "ut-mcp-test", version: "1.0.0" },
  });
  assert.equal(init.result.serverInfo.name, "unithroat");

  const list = await rpc("tools/list");
  const names = list.result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    "beatbox",
    "clone_voice",
    "creature_call",
    "list_voices_and_species",
    "physical_mimic",
    "speak",
  ]);

  const catalog = await rpc("tools/call", { name: "list_voices_and_species", arguments: {} });
  assert.ok(!catalog.result.isError, `list_voices_and_species failed: ${JSON.stringify(catalog.result)}`);
  const catJson = JSON.parse(catalog.result.content[0].text);
  assert.equal(Object.keys(catJson.route_a_voices).length, 8, "Expected 8 Pure-Physical Route A EN v1 voice cards");
  assert.ok(catJson.character_voices.length >= 6, "Expected >= 6 character voices");

  const catRes = await rpc("tools/call", {
    name: "creature_call",
    arguments: { species: "cat", call: "chirp" },
  });
  assert.ok(!catRes.result.isError, `creature_call failed: ${JSON.stringify(catRes.result)}`);
  const catData = JSON.parse(catRes.result.content[0].text);
  createdFiles.push(catData.wav_path);
  assertNonSilentWav(await readFile(catData.wav_path), "cat chirp");

  const spkRes = await rpc("tools/call", {
    name: "speak",
    arguments: { text: "Air and geometry.", voice: "en_01" },
  });
  assert.ok(!spkRes.result.isError, `speak failed: ${JSON.stringify(spkRes.result)}`);
  const spkData = JSON.parse(spkRes.result.content[0].text);
  createdFiles.push(spkData.wav_path);
  assertNonSilentWav(await readFile(spkData.wav_path), "speak");

  let mimicBytes = 0;
  let cloneBytes = 0;
  if (catJson.route_a_en_v1_ready && spkData.engine === "unithroat-route-a-fdtd") {
    const mimicRes = await rpc("tools/call", {
      name: "physical_mimic",
      arguments: { input_audio_path: spkData.wav_path },
    });
    assert.ok(!mimicRes.result.isError, `physical_mimic failed: ${JSON.stringify(mimicRes.result)}`);
    const mimicData = JSON.parse(mimicRes.result.content[0].text);
    createdFiles.push(mimicData.wav_path);
    assertNonSilentWav(await readFile(mimicData.wav_path), "physical_mimic");
    mimicBytes = mimicData.bytes;

    const cloneRes = await rpc("tools/call", {
      name: "clone_voice",
      arguments: { ref_audio_path: spkData.wav_path, text: "Cloned in three seconds." },
    });
    assert.ok(!cloneRes.result.isError, `clone_voice failed: ${JSON.stringify(cloneRes.result)}`);
    const cloneData = JSON.parse(cloneRes.result.content[0].text);
    createdFiles.push(cloneData.wav_path);
    assertNonSilentWav(await readFile(cloneData.wav_path), "clone_voice");
    cloneBytes = cloneData.bytes;
  }

  console.log("MCP E2E TEST PASSED:", {
    tools: names,
    routeAReady: catJson.route_a_en_v1_ready,
    speakEngine: spkData.engine,
    catChirpBytes: catData.bytes,
    catChirpMs: catData.render_ms,
    speakBytes: spkData.bytes,
    speakMs: spkData.render_ms,
    mimicBytes,
    cloneBytes,
  });
} finally {
  child.kill();
  for (const f of createdFiles) {
    await rm(f, { force: true }).catch(() => {});
  }
}
