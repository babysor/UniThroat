# UniThroat — Zero-GPU OpenAI-Compatible Local TTS & Vocal Physics Server
# Builds BOTH pure-Rust FDTD engines:
#   - `engine/target/release/ut-clean` (EN v1 Pure-Physical Route A: TTS, 3s Clone, Voice X-Ray)
#   - `target/release/chimera` (8 Species, Beatbox, Sing, Multi-language fallback)
# Serves `/v1/audio/speech`, `/v1/voices/clone`, `/v1/audio/mimic`, `/v1/audio/creature`,
# `/v1/audio/beatbox`, and `/v1/audio/sing` on port 8780.

FROM rust:1-slim-bookworm AS builder

WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
COPY engine ./engine

RUN cargo build --release -p chimera-cli \
    && cargo build --release --manifest-path engine/Cargo.toml --bin ut-clean

FROM python:3.12-slim-bookworm AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY tools/api-server/requirements.txt ./tools/api-server/requirements.txt
RUN pip install --no-cache-dir -r tools/api-server/requirements.txt

COPY --from=builder /src/target/release/chimera ./target/release/chimera
COPY --from=builder /src/engine/target/release/ut-clean ./engine/target/release/ut-clean
COPY brain ./brain
COPY weights ./weights
COPY tools/api-server/route_a_backend.py ./tools/api-server/route_a_backend.py
COPY tools/api-server/server.py ./tools/api-server/server.py
COPY web/src/ui/voicePresets.ts ./web/src/ui/voicePresets.ts
COPY web/public/data ./web/public/data
COPY examples/character_voices ./examples/character_voices

ENV UT_VOICE_STORE=/data/voices \
    UT_WEIGHTS_DIR=/app/weights \
    UT_CLEAN_BIN=/app/engine/target/release/ut-clean
RUN mkdir -p /data/voices

EXPOSE 8780

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8780/health || exit 1

ENTRYPOINT ["python3", "tools/api-server/server.py", "--host", "0.0.0.0", "--port", "8780"]
