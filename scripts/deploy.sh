#!/usr/bin/env bash
# =============================================================================
# Uptime Panel — Production Deploy Script
# Pushes code from local machine directly to EC2 server (no GitHub keys needed)
#
# Features:
#   - Optional git commit + push
#   - Tarball package -> SCP -> remote extract
#   - Ensures PostgreSQL container is running, healthy, and on Docker network
#   - Docker image built with timestamp tag (enables rollback)
#   - Syncs Prisma schema against PostgreSQL before container swap
#   - Health check after container swap (auto-rollback on failure)
#   - Keeps last 5 image tags; prunes older ones
#   - Server-side .env only (never uploads local .env)
# =============================================================================
set -euo pipefail

# ── Config ────────────────────────────────────────────────────────────────────
SSH_KEY="${SSH_KEY:-C:/Users/Deepak_Rawal/Downloads/jatin.pem}"

SERVER_USER="${SERVER_USER:-ubuntu}"
SERVER_IP="${SERVER_IP:-13.234.26.49}"
SERVER_DIR="${SERVER_DIR:-/home/ubuntu/frontend_deployed/uptime_panel}"
HOST_PORT="${HOST_PORT:-3011}"
CONTAINER_PORT="${CONTAINER_PORT:-3011}"
CONTAINER_NAME="uptime_panel"
IMAGE_NAME="uptime-panel"
PG_CONTAINER_NAME="uptime-panel-postgres"
NETWORK="scaninfoga-network"
REPO_BRANCH="main"
HEALTH_CHECK_ATTEMPTS=10  # x 2 sec = up to 20 sec
PG_READY_ATTEMPTS=15      # x 2 sec = up to 30 sec
KEEP_IMAGES=5             # number of timestamped images to retain

# ── Colors ────────────────────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; NC='\033[0m'
err()  { printf "${RED}ERROR: %s${NC}\n" "$*" >&2; }
info() { printf "${GREEN}%s${NC}\n" "$*"; }
warn() { printf "${YELLOW}%s${NC}\n" "$*"; }
head() { printf "\n${BLUE}── %s ──${NC}\n" "$*"; }
ok()   { printf "${GREEN}✓ %s${NC}\n" "$*"; }

# ── Global cleanup trap ──────────────────────────────────────────────────────
TARBALL=""
cleanup() {
  local exit_code=$?
  [[ -n "${TARBALL:-}" && -f "$TARBALL" ]] && rm -f "$TARBALL" 2>/dev/null || true
  if [[ "$exit_code" -ne 0 ]]; then
    echo ""
    printf "${RED}════════════════════════════════════════════${NC}\n"
    printf "${RED}  ✗ DEPLOY FAILED (exit code: ${exit_code})${NC}\n"
    printf "${RED}════════════════════════════════════════════${NC}\n"
  fi
}
trap cleanup EXIT

# ── Sanity checks ─────────────────────────────────────────────────────────────
if [[ ! -f "package.json" ]] || [[ ! -f "Dockerfile" ]] || [[ ! -f "docker-compose.yml" ]]; then
  err "Run this from the project root (package.json, Dockerfile, and docker-compose.yml must exist)"
  exit 1
fi

if [[ ! -f "$SSH_KEY" ]]; then
  err "SSH key not found at $SSH_KEY"
  err "Set custom path: SSH_KEY=/path/to/key.pem bash scripts/deploy.sh"
  exit 1
fi

chmod 400 "$SSH_KEY" 2>/dev/null || true

echo ""
echo "=========================================="
echo "  Uptime Panel — Production Deploy"
echo "=========================================="
echo "  Server:    ${SERVER_USER}@${SERVER_IP}"
echo "  Folder:    ${SERVER_DIR}"
echo "  Port:      ${HOST_PORT} -> ${CONTAINER_PORT}"
echo "  Network:   ${NETWORK}"
echo "  Postgres:  ${PG_CONTAINER_NAME}"
echo "=========================================="

# ── PHASE 1: Git commit + push (optional) ────────────────────────────────────
head "Phase 1: Git status"

if git rev-parse --git-dir > /dev/null 2>&1; then
  DIRTY=$(git status --short | wc -l | tr -d ' ')
  if [[ "$DIRTY" -gt 0 ]]; then
    git status --short | sed 's/^/    /'
    echo ""
    read -rp "Commit message (Enter = skip commit): " COMMIT_MSG
    if [[ -n "$COMMIT_MSG" ]]; then
      git add -A
      git commit -m "$COMMIT_MSG" --quiet
      info "Committed: $(git rev-parse --short=8 HEAD)"
      info "Pushing to origin/${REPO_BRANCH}..."
      git push origin "$REPO_BRANCH" || warn "Push failed — continuing anyway"
    else
      info "Skipping commit — using current HEAD"
    fi
  else
    info "Nothing to commit"
  fi
else
  warn "Not a git repo — skipping git phase"
fi

# ── PHASE 2: Build tarball (excludes everything heavy/local) ─────────────────
head "Phase 2: Packaging project"

TARBALL="/tmp/uptime_panel_$(date +%s).tar.gz"
tar --exclude='node_modules' \
    --exclude='.git' \
    --exclude='.env' \
    --exclude='.env.*' \
    --exclude='*.log' \
    --exclude='tsconfig.tsbuildinfo' \
    --exclude='database/src/generated' \
    --exclude='.DS_Store' \
    --exclude='.vscode' \
    --exclude='.idea' \
    --exclude='scripts/deploy.sh' \
    --exclude='deploy.txt' \
    -czf "$TARBALL" .

SIZE=$(du -h "$TARBALL" | cut -f1)
info "Tarball: $TARBALL ($SIZE)"

# ── PHASE 3: SSH reachability ────────────────────────────────────────────────
head "Phase 3: SSH check"

SSH_OPTS=(-i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 -o ServerAliveInterval=30)
rssh() { ssh "${SSH_OPTS[@]}" "${SERVER_USER}@${SERVER_IP}" "$@"; }

if ! rssh "true" > /dev/null 2>&1; then
  err "Cannot SSH to ${SERVER_USER}@${SERVER_IP} with key ${SSH_KEY}"
  exit 1
fi
ok "Server reachable"

# ── PHASE 4: Upload + extract ────────────────────────────────────────────────
head "Phase 4: Uploading project"

rssh "mkdir -p ${SERVER_DIR}"
scp "${SSH_OPTS[@]}" "$TARBALL" "${SERVER_USER}@${SERVER_IP}:/tmp/uptime_panel_deploy.tar.gz" > /dev/null

rssh "cd ${SERVER_DIR} && tar -xzf /tmp/uptime_panel_deploy.tar.gz && rm -f /tmp/uptime_panel_deploy.tar.gz"
ok "Extracted to ${SERVER_DIR}"

# ── PHASE 5: Server-side Environment Check (NO UPLOAD) ───────────────────────
head "Phase 5: Server .env check"
info "Skipping local .env upload. Validating server-side ${SERVER_DIR}/.env..."

rssh "SERVER_DIR='${SERVER_DIR}' bash -s" <<'ENVCHECK'
set -euo pipefail
ENV_FILE="${SERVER_DIR}/.env"

if [[ ! -f "$ENV_FILE" ]]; then
  cp "${SERVER_DIR}/.env.example" "$ENV_FILE" 2>/dev/null || touch "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "ERROR: ${ENV_FILE} did not exist. A template was created." >&2
  echo "Please configure DB_USER, DB_PASSWORD, DB_NAME, JWT_SECRET, API_BASE_URL, and API_KEY on the server, then re-run deploy." >&2
  exit 1
fi

chmod 600 "$ENV_FILE"

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

MISSING=()
for var in DB_USER DB_PASSWORD DB_NAME JWT_SECRET; do
  if [[ -z "${!var:-}" ]]; then
    MISSING+=("$var")
  fi
done

if [[ "${#MISSING[@]}" -gt 0 ]]; then
  echo "ERROR: Missing required variables in ${ENV_FILE}: ${MISSING[*]}" >&2
  exit 1
fi

if [[ "${JWT_SECRET:-}" == "replace_with_a_long_random_secret_at_least_32_chars" ]]; then
  echo "ERROR: JWT_SECRET in ${ENV_FILE} is still using the default placeholder!" >&2
  exit 1
fi

echo "✓ Server .env validated"
ENVCHECK

# ── PHASE 6: Remote build, Postgres, Prisma sync & deploy ────────────────────
head "Phase 6: Remote build & deploy"

rssh "export SERVER_DIR='${SERVER_DIR}' CONTAINER_NAME='${CONTAINER_NAME}' IMAGE_NAME='${IMAGE_NAME}' PG_CONTAINER_NAME='${PG_CONTAINER_NAME}' NETWORK='${NETWORK}' HOST_PORT='${HOST_PORT}' CONTAINER_PORT='${CONTAINER_PORT}' HEALTH_CHECK_ATTEMPTS='${HEALTH_CHECK_ATTEMPTS}' PG_READY_ATTEMPTS='${PG_READY_ATTEMPTS}' KEEP_IMAGES='${KEEP_IMAGES}'; bash -s" <<'REMOTE'
set -euo pipefail

cd "$SERVER_DIR"
ENV_FILE="${SERVER_DIR}/.env"
ROLLBACK_IMAGE="${IMAGE_NAME}:rollback"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; NC='\033[0m'
info() { printf "${GREEN}%s${NC}\n" "$*"; }
warn() { printf "${YELLOW}%s${NC}\n" "$*"; }
err()  { printf "${RED}%s${NC}\n" "$*" >&2; }
head() { printf "\n${BLUE}── %s ──${NC}\n" "$*"; }

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

# ─── 6.1 Ensure Docker network ────────────────────────────────────────────────
head "6.1 Docker network"
docker network inspect "$NETWORK" > /dev/null 2>&1 || docker network create "$NETWORK"
info "Network ${NETWORK} ready"

# ─── 6.2 Ensure PostgreSQL is running & healthy ───────────────────────────────
head "6.2 PostgreSQL service"
docker compose up -d postgres

# Attach Postgres container to the shared Docker network so the app container can reach it by name
docker network connect "$NETWORK" "$PG_CONTAINER_NAME" 2>/dev/null || true

PG_OK=0
for i in $(seq 1 "$PG_READY_ATTEMPTS"); do
  if docker exec "$PG_CONTAINER_NAME" pg_isready -U "$DB_USER" -d "$DB_NAME" > /dev/null 2>&1; then
    info "PostgreSQL ready (attempt $i/$PG_READY_ATTEMPTS)"
    PG_OK=1
    break
  fi
  echo "  Waiting for PostgreSQL ($i/$PG_READY_ATTEMPTS)..."
  sleep 2
done

if [[ "$PG_OK" != "1" ]]; then
  err "PostgreSQL did not become ready in time"
  docker logs --tail 30 "$PG_CONTAINER_NAME" 2>&1 || true
  exit 1
fi

# ─── 6.3 Save rollback point (before touching the container) ─────────────────
head "6.3 Saving rollback point"
CURRENT_IMAGE=$(docker inspect --format='{{.Config.Image}}' "$CONTAINER_NAME" 2>/dev/null || echo "")
if [[ -n "$CURRENT_IMAGE" ]]; then
  docker tag "$CURRENT_IMAGE" "$ROLLBACK_IMAGE" 2>/dev/null || true
  info "Rollback point: $CURRENT_IMAGE -> $ROLLBACK_IMAGE"
else
  warn "No existing container — first deploy (no rollback point)"
fi

# ─── 6.4 Build new image with timestamp tag ──────────────────────────────────
head "6.4 Building image"
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
IMAGE_TAG="${IMAGE_NAME}:${TIMESTAMP}"
T0=$(date +%s)

docker build \
  --tag "$IMAGE_TAG" \
  --tag "${IMAGE_NAME}:latest" \
  --progress plain \
  .

echo "Built in $(( $(date +%s) - T0 ))s"
info "Image: $IMAGE_TAG"

# ─── 6.5 Sync Prisma schema with PostgreSQL ──────────────────────────────────
head "6.5 Syncing database schema"
docker run --rm \
  --network "$NETWORK" \
  --env-file "$ENV_FILE" \
  -e DB_HOST="$PG_CONTAINER_NAME" \
  -e DB_PORT=5432 \
  -w /app/database \
  "$IMAGE_TAG" \
  bunx prisma db push --schema=prisma/schema

info "Database schema synced"

# ─── 6.6 Replace container ───────────────────────────────────────────────────
head "6.6 Replacing container"
docker stop "$CONTAINER_NAME" 2>/dev/null || true
docker rm "$CONTAINER_NAME" 2>/dev/null || true
info "Old container removed"

docker run -d \
  --name "$CONTAINER_NAME" \
  --restart unless-stopped \
  --network "$NETWORK" \
  --env-file "$ENV_FILE" \
  -e NODE_ENV=production \
  -e PORT="$CONTAINER_PORT" \
  -e DB_HOST="$PG_CONTAINER_NAME" \
  -e DB_PORT=5432 \
  -p "${HOST_PORT}:${CONTAINER_PORT}" \
  --security-opt no-new-privileges:true \
  --log-opt max-size=50m \
  --log-opt max-file=5 \
  "$IMAGE_TAG" > /dev/null

info "New container started"

# ─── 6.7 Health check ────────────────────────────────────────────────────────
head "6.7 Health check (up to $((HEALTH_CHECK_ATTEMPTS * 2))s)"
HEALTH_OK=0
HTTP="000"
for i in $(seq 1 "$HEALTH_CHECK_ATTEMPTS"); do
  sleep 2
  if ! docker ps --filter "name=$CONTAINER_NAME" --filter "status=running" -q | grep -q .; then
    echo "  Attempt $i/$HEALTH_CHECK_ATTEMPTS: container not running"
    break
  fi
  HTTP=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:${HOST_PORT}/" 2>/dev/null || echo "000")
  if [[ "$HTTP" == "200" || "$HTTP" == "307" || "$HTTP" == "302" ]]; then
    echo "  Attempt $i/$HEALTH_CHECK_ATTEMPTS: HTTP $HTTP ✓"
    HEALTH_OK=1
    break
  fi
  echo "  Attempt $i/$HEALTH_CHECK_ATTEMPTS: HTTP $HTTP — retrying..."
done

# ─── 6.8 On failure: rollback ────────────────────────────────────────────────
if [[ "$HEALTH_OK" != "1" ]]; then
  echo ""
  err "❌ Health check FAILED (last HTTP: $HTTP)"
  echo ""
  echo "--- Container logs (last 50 lines) ---"
  docker logs --tail 50 "$CONTAINER_NAME" 2>&1 || true
  echo ""

  if docker image inspect "$ROLLBACK_IMAGE" > /dev/null 2>&1; then
    echo "--- Rolling back to previous working image ---"
    docker stop "$CONTAINER_NAME" 2>/dev/null || true
    docker rm "$CONTAINER_NAME" 2>/dev/null || true

    docker run -d \
      --name "$CONTAINER_NAME" \
      --restart unless-stopped \
      --network "$NETWORK" \
      --env-file "$ENV_FILE" \
      -e NODE_ENV=production \
      -e PORT="$CONTAINER_PORT" \
      -e DB_HOST="$PG_CONTAINER_NAME" \
      -e DB_PORT=5432 \
      -p "${HOST_PORT}:${CONTAINER_PORT}" \
      --security-opt no-new-privileges:true \
      --log-opt max-size=50m \
      --log-opt max-file=5 \
      "$ROLLBACK_IMAGE" > /dev/null

    sleep 3
    ROLLBACK_HTTP=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:${HOST_PORT}/" 2>/dev/null || echo "000")
    if [[ "$ROLLBACK_HTTP" == "200" || "$ROLLBACK_HTTP" == "307" || "$ROLLBACK_HTTP" == "302" ]]; then
      info "✅ Rolled back successfully (HTTP $ROLLBACK_HTTP)"
      err "New image was left tagged: $IMAGE_TAG (inspect with 'docker logs $CONTAINER_NAME')"
    else
      err "⚠ Rollback container started but HTTP $ROLLBACK_HTTP — manual check needed"
    fi
  else
    err "⚠ No rollback image available — container left in failed state"
  fi
  exit 1
fi

info "✅ Health check passed (HTTP $HTTP)"

# ─── 6.9 Cleanup old timestamped images (keep last N) ────────────────────────
head "6.9 Cleaning old images"
OLD_IMAGES=$(docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep "^${IMAGE_NAME}:" \
  | grep -vE ":(latest|rollback)$" \
  | sort -r \
  | tail -n +$((KEEP_IMAGES + 1)) \
  || true)

if [[ -n "$OLD_IMAGES" ]]; then
  echo "$OLD_IMAGES" | while read -r img; do
    [[ -n "$img" ]] && docker rmi "$img" > /dev/null 2>&1 || true
  done
  echo "Removed old timestamped images (kept last $KEEP_IMAGES)"
else
  echo "No old images to clean"
fi

docker image prune -f > /dev/null 2>&1 || true

# ─── 6.10 Final status ───────────────────────────────────────────────────────
head "6.10 Status"
docker ps --filter "name=^/(${CONTAINER_NAME}|${PG_CONTAINER_NAME})$" --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"

echo ""
echo "--- Recent app logs (last 15) ---"
docker logs --tail 15 "$CONTAINER_NAME" 2>&1 || true

echo ""
info "Deployed image: $IMAGE_TAG"
REMOTE

# ── Done (trap handles tarball cleanup) ──────────────────────────────────────
echo ""
info "=========================================="
info "  Deploy Complete"
info "=========================================="
info "  URL: http://${SERVER_IP}:${HOST_PORT}"
info "=========================================="
