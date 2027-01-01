# UniThroat — Zero-GPU Offline MCP Server (stdio JSON-RPC 2.0)
# Built for Glama.ai automated MCP inspection, Claude Code, Cursor, VS Code,
# Codex CLI, Windsurf, and Claude Desktop.
# Includes BOTH pure-Rust FDTD engines (`ut-clean` EN v1 Route A + `chimera` 8 Species/Beatbox).

FROM rust:1-slim-bookworm AS builder

WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
COPY engine ./engine

RUN cargo build --release -p chimera-cli \
    && cargo build --release --manifest-path engine/Cargo.toml --bin ut-clean

FROM node:22-bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pip ffmpeg libsndfile1 \
    && pip3 install --no-cache-dir --break-system-packages numpy scipy soundfile onnxruntime \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 mcp \
    && useradd --system --uid 10001 --gid mcp --create-home mcp \
    && mkdir -p /app /tmp/unithroat-mcp \
    && chown -R mcp:mcp /app /tmp/unithroat-mcp

WORKDIR /app

COPY --from=builder --chown=mcp:mcp /src/target/release/chimera ./target/release/chimera
COPY --from=builder --chown=mcp:mcp /src/engine/target/release/ut-clean ./engine/target/release/ut-clean
COPY --chown=mcp:mcp brain ./brain
COPY --chown=mcp:mcp weights ./weights
COPY --chown=mcp:mcp tools/mcp-server/server.mjs ./tools/mcp-server/server.mjs
COPY --chown=mcp:mcp tools/mcp-server/test.mjs ./tools/mcp-server/test.mjs
COPY --chown=mcp:mcp examples/character_voices ./examples/character_voices
COPY --chown=mcp:mcp web/public/data ./web/public/data

ENV CHIMERA_BIN=/app/target/release/chimera \
    CHIMERA_ROOT=/app \
    UT_CLEAN_BIN=/app/engine/target/release/ut-clean \
    UT_WEIGHTS_DIR=/app/weights \
    PYTHONPATH=/app/brain \
    UT_MCP_OUT_DIR=/tmp/unithroat-mcp \
    NODE_ENV=production

LABEL io.modelcontextprotocol.server.name="io.github.babysor/unithroat" \
      org.opencontainers.image.source="https://github.com/babysor/UniThroat" \
      org.opencontainers.image.description="Zero-GPU offline 3D physical vocal tract stdio MCP server (EN v1 Route A + 8 Species Rust FDTD)" \
      org.opencontainers.image.licenses="MIT"

USER mcp

ENTRYPOINT ["node", "/app/tools/mcp-server/server.mjs"]
