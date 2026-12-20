#!/usr/bin/env bash
# "Release": test → tag → push to GitHub → deploy on Coolify → wait → health-check (REQ-BSJ-015.A4).
#
#   scripts/release.sh            # full release
#   scripts/release.sh --dry-run  # run every check, but do not tag, push or deploy
#
# Needs .env.release (see .env.release.example): COOLIFY_URL, COOLIFY_TOKEN, COOLIFY_APP_UUID
# and optionally BSJ_PUBLIC_URL.
set -euo pipefail
cd "$(dirname "$0")/.."

DRY_RUN=0
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=1
say() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

if [[ -f .env.release ]]; then set -a; . ./.env.release; set +a; fi
if (( ! DRY_RUN )); then
  : "${COOLIFY_URL:?COOLIFY_URL missing — copy .env.release.example to .env.release}"
  : "${COOLIFY_TOKEN:?COOLIFY_TOKEN missing in .env.release}"
  : "${COOLIFY_APP_UUID:?COOLIFY_APP_UUID missing in .env.release}"
fi

say "Checking the working tree"
[[ "$(git rev-parse --abbrev-ref HEAD)" == "main" ]] || die "Releases are cut from main."
[[ -z "$(git status --porcelain)" ]] || die "Uncommitted changes — commit or stash them first."
git fetch --quiet origin main
[[ -z "$(git rev-list HEAD..origin/main)" ]] || die "origin/main has commits you don't have — pull first."

say "Backend tests (PostgreSQL from docker-compose.dev.yml)"
docker compose -f docker-compose.dev.yml up -d --wait >/dev/null
(cd backend && uv run python -m pytest -q)

say "Frontend typecheck + build"
(cd frontend && npm ci --no-audit --no-fund --silent && npm run build)

say "Docker image build"
docker build --quiet -t bsj-invoice:release-check . >/dev/null

base="v$(date +%Y.%m.%d)"
version="$base"; n=2
while git rev-parse -q --verify "refs/tags/$version" >/dev/null || git ls-remote --exit-code --tags origin "$version" >/dev/null 2>&1; do
  version="$base.$n"; n=$((n + 1))
done

if (( DRY_RUN )); then
  say "Dry run OK — would tag $version, push main and deploy on Coolify."
  exit 0
fi

say "Tagging $version and pushing to GitHub"
git tag -a "$version" -m "Release $version"
git push origin main
git push origin "$version"

say "Triggering the Coolify deployment"
api="${COOLIFY_URL%/}/api/v1"
resp=$(curl -fsS -X POST "$api/deploy?uuid=${COOLIFY_APP_UUID}&force=false" -H "Authorization: Bearer ${COOLIFY_TOKEN}") \
  || die "Coolify refused the deploy request (check COOLIFY_URL / COOLIFY_TOKEN / COOLIFY_APP_UUID)."
dep=$(printf '%s' "$resp" | python3 -c 'import json,sys; d=json.load(sys.stdin); print((d.get("deployments") or [{}])[0].get("deployment_uuid",""))')
[[ -n "$dep" ]] || die "Coolify did not return a deployment id: $resp"
echo "deployment $dep"

say "Waiting for the deployment"
for _ in $(seq 1 120); do
  status=$(curl -fsS "$api/deployments/$dep" -H "Authorization: Bearer ${COOLIFY_TOKEN}" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin).get("status",""))' || true)
  case "$status" in
    finished) break ;;
    failed|cancelled*|error) die "Coolify deployment $dep $status — see the deployment log in Coolify." ;;
  esac
  printf '.'; sleep 10
done
[[ "${status:-}" == "finished" ]] || die "Timed out waiting for deployment $dep (last status: ${status:-unknown})."

if [[ -n "${BSJ_PUBLIC_URL:-}" ]]; then
  say "Health check"
  curl -fsS "${BSJ_PUBLIC_URL%/}/api/health" || die "Deployed, but ${BSJ_PUBLIC_URL}/api/health is not answering."
  echo
fi
say "Released $version 🎉"
