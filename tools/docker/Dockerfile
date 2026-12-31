# Universal Throat — Zero-GPU OpenAI-Compatible Local TTS Server
# Builds the pure-Rust 96–192 kHz FDTD engine (`chimera-cli`) and serves
# `/v1/audio/speech`, `/v1/voices/clone`, `/v1/audio/sing`, `/v1/audio/beatbox`,
# and `/v1/audio/creature` on port 8780 (compatible with Open WebUI & OpenAI SDKs).

FROM rust:1.86-slim-bookworm AS builder

WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates

RUN cargo build --release -p chimera-cli

FROM python:3.12-slim-bookworm AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY tools/api-server/requirements.txt ./tools/api-server/requirements.txt
RUN pip install --no-cache-dir -r tools/api-server/requirements.txt

COPY --from=builder /src/target/release/chimera ./target/release/chimera
COPY tools/api-server/server.py ./tools/api-server/server.py
COPY web/src/ui/voicePresets.ts ./web/src/ui/voicePresets.ts
COPY web/public/data ./web/public/data
COPY examples/character_voices ./examples/character_voices

ENV UT_VOICE_STORE=/data/voices
RUN mkdir -p /data/voices

EXPOSE 8780

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8780/health || exit 1

ENTRYPOINT ["python3", "tools/api-server/server.py", "--host", "0.0.0.0", "--port", "8780"]
