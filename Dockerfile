# =============================================================================
# Uptime Panel — Production Dockerfile (Bun + Express + Prisma + Frontend)
# =============================================================================

# ── Stage 1: Install dependencies, generate Prisma client, build frontend ─────
FROM oven/bun:1-slim AS builder

WORKDIR /app

# Install dependencies first for layer caching
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Copy application & database sources
COPY tsconfig.json index.ts server.ts ./
COPY src ./src
COPY database ./database
COPY frontend ./frontend

# Generate Prisma Client (dummy env vars; no DB connection needed for generate)
RUN cd /app/database && \
    DB_USER=build DB_NAME=build bunx prisma generate --schema=prisma/schema

# Build minified CSS and JS bundles for production
RUN bun run build:frontend


# ── Stage 2: Production runtime ───────────────────────────────────────────────
FROM oven/bun:1-slim AS runner

WORKDIR /app

# Install curl for container health checks & ca-certificates for HTTPS monitoring
RUN apt-get update && \
    apt-get install -y --no-install-recommends curl ca-certificates && \
    rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3011

# Copy dependencies and built artifacts from builder
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/index.ts ./index.ts
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/database ./database
COPY --from=builder /app/frontend ./frontend

# Run as non-root user
RUN chown -R bun:bun /app
USER bun

EXPOSE 3011

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS "http://localhost:${PORT:-3011}/" > /dev/null || exit 1

CMD ["bun", "run", "index.ts"]
