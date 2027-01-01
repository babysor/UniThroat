# Universal Throat — Zero-GPU Offline MCP Server (stdio JSON-RPC 2.0)
# Built for Glama.ai automated MCP inspection, Claude Code, Cursor, VS Code,
# Codex CLI, Windsurf, and Claude Desktop.
#
# Local build & E2E verification:
#   docker build -f tools/mcp-server/Dockerfile -t universal-throat-mcp .
#   docker run --rm --entrypoint node universal-throat-mcp /app/tools/mcp-server/test.mjs
#
# Run as an interactive stdio MCP server:
#   docker run --rm -i universal-throat-mcp

FROM rust:1-slim-bookworm AS builder

WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates

RUN cargo build --release -p chimera-cli

FROM node:22-bookworm-slim AS runtime

RUN groupadd --system --gid 10001 mcp \
    && useradd --system --uid 10001 --gid mcp --create-home mcp \
    && mkdir -p /app /tmp/universal-throat-mcp \
    && chown -R mcp:mcp /app /tmp/universal-throat-mcp

WORKDIR /app

COPY --from=builder --chown=mcp:mcp /src/target/release/chimera ./target/release/chimera
COPY --chown=mcp:mcp tools/mcp-server/server.mjs ./tools/mcp-server/server.mjs
COPY --chown=mcp:mcp tools/mcp-server/test.mjs ./tools/mcp-server/test.mjs
COPY --chown=mcp:mcp examples/character_voices ./examples/character_voices
COPY --chown=mcp:mcp web/public/data ./web/public/data

ENV CHIMERA_BIN=/app/target/release/chimera \
    CHIMERA_ROOT=/app \
    UT_MCP_OUT_DIR=/tmp/universal-throat-mcp \
    NODE_ENV=production

LABEL io.modelcontextprotocol.server.name="io.github.babysor/universal-throat" \
      org.opencontainers.image.source="https://github.com/babysor/UniversalThroat" \
      org.opencontainers.image.description="Zero-GPU offline 3D physical vocal tract stdio MCP server (Rust FDTD)" \
      org.opencontainers.image.licenses="MIT"

USER mcp

ENTRYPOINT ["node", "/app/tools/mcp-server/server.mjs"]
