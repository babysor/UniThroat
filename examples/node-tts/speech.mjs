#!/usr/bin/env node

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_BASE_URL = "http://127.0.0.1:8780/v1";

export async function synthesizeSpeech({
  text,
  voice = "nova",
  baseUrl = process.env.UT_API_URL ?? DEFAULT_BASE_URL,
  apiKey = process.env.UT_API_KEY ?? "local",
  output = "speech.wav",
  fetchImpl = fetch,
}) {
  if (!text?.trim()) {
    throw new TypeError("Text to synthesize is required.");
  }

  const response = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/audio/speech`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "unithroat",
      voice,
      input: text,
      response_format: "wav",
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`TTS request failed (${response.status}): ${details}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("audio/")) {
    throw new Error(`Expected an audio response, received ${contentType || "no Content-Type"}.`);
  }

  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length === 0) {
    throw new Error("TTS server returned an empty audio response.");
  }

  const outputPath = resolve(output);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, audio);
  return outputPath;
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      voice: { type: "string", default: "nova" },
      output: { type: "string", short: "o", default: "speech.wav" },
      "base-url": {
        type: "string",
        default: process.env.UT_API_URL ?? DEFAULT_BASE_URL,
      },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help || positionals.length === 0) {
    console.log(
      'Usage: node examples/node-tts/speech.mjs "Text to speak" [--voice nova] [--output speech.wav] [--base-url http://127.0.0.1:8780/v1]',
    );
    if (!values.help) {
      process.exitCode = 1;
    }
    return;
  }

  const outputPath = await synthesizeSpeech({
    text: positionals.join(" "),
    voice: values.voice,
    output: values.output,
    baseUrl: values["base-url"],
  });
  console.log(`Saved WAV audio to ${outputPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
