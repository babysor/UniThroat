import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { synthesizeSpeech } from "./speech.mjs";

const execFileAsync = promisify(execFile);
const speechPath = fileURLToPath(new URL("./speech.mjs", import.meta.url));

async function withServer(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}/v1`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test("posts an OpenAI-compatible request and saves the returned WAV", async () => {
  const wav = Buffer.from("RIFF-test-WAVE-data");
  let received;
  const directory = await mkdtemp(join(tmpdir(), "unithroat-node-"));
  const output = join(directory, "audio", "speech.wav");

  try {
    await withServer(
      async (request, response) => {
        const chunks = [];
        for await (const chunk of request) {
          chunks.push(chunk);
        }
        received = {
          method: request.method,
          url: request.url,
          authorization: request.headers.authorization,
          body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
        };
        response.writeHead(200, { "content-type": "audio/wav" });
        response.end(wav);
      },
      async (baseUrl) => {
        const { stdout } = await execFileAsync(process.execPath, [
          speechPath,
          "Hello from Node",
          "--base-url",
          baseUrl,
          "--output",
          output,
        ]);
        assert.match(stdout, /Saved WAV audio to/);
      },
    );

    assert.deepEqual(received, {
      method: "POST",
      url: "/v1/audio/speech",
      authorization: "Bearer local",
      body: {
        model: "unithroat",
        voice: "nova",
        input: "Hello from Node",
        response_format: "wav",
      },
    });
    assert.deepEqual(await readFile(output), wav);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("reports server errors without writing an output file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "unithroat-node-"));
  const output = join(directory, "speech.wav");

  try {
    await withServer(
      (request, response) => {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ detail: "invalid token" }));
      },
      async (baseUrl) => {
        await assert.rejects(
          synthesizeSpeech({ text: "Hello", baseUrl, output }),
          /401.*invalid token/,
        );
      },
    );
    await assert.rejects(readFile(output), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
