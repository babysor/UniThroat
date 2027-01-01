# Node / Bun Local TTS

Synthesize speech through UniThroat's OpenAI-compatible local API with no npm packages. Node 18+ and Bun provide the required `fetch` API.

## Start the local server

From the repository root:

```bash
./tools/quickstart.sh --serve
```

The API listens at `http://127.0.0.1:8780/v1` by default.

## Generate a WAV file

```bash
node examples/node-tts/speech.mjs "Every sound comes from air and geometry." \
  --voice nova \
  --output out/speech.wav
```

With Bun, replace `node` with `bun`; the script and its imports are unchanged.

The command posts to `/v1/audio/speech`, checks that the response contains audio, creates the output directory if needed, and writes the WAV file. It prints server errors instead of saving an error response as audio.

Optional settings:

- `--base-url URL` or `UT_API_URL`: use a different server. Keep the `/v1` suffix.
- `UT_API_KEY`: set the bearer token. The local default is `local`.
- `--voice NAME`: choose any voice listed by `curl http://127.0.0.1:8780/v1/voices`.

## Run the example tests

```bash
node --test examples/node-tts/speech.test.mjs
# Or: bun test examples/node-tts/speech.test.mjs
```

The tests start a temporary loopback HTTP server and verify the request body, authorization header, WAV output, and error handling. They do not require the synthesizer, npm dependencies, or network access.
