# CLAUDE.md — bsj-invoice

Front-desk billing app for Elite BSJ (Ajman). FastAPI + SQLModel backend (`backend/`), React + Vite frontend
(`frontend/`), pixel-matched to the Claude Design export in `design/`. The contract is `specs/bsj-billing.md`.

## "Release" means deploy to production

When the user says **"Release"**, run `scripts/release.sh` from the repo root:

1. Commit any finished work first (ask if the tree has unrelated changes); the script refuses a dirty tree.
2. `scripts/release.sh --dry-run` runs the checks; then `scripts/release.sh` tags `vYYYY.MM.DD[.N]`, pushes `main`
   and the tag to `origin` (github.com/selvakumarEsra/bsj-invoice), triggers the Coolify deployment through its
   API, waits for it to finish and health-checks `BSJ_PUBLIC_URL`.
3. It reads `.env.release` (git-ignored; template `.env.release.example`). If that file is missing, ask the user
   for the Coolify URL, API token and resource UUID — never commit them.
4. Report the tag, the Coolify deployment status and the health check result.

## Commands

- Backend: `cd backend && uv run uvicorn app.main:app --reload --port 8010` · tests `uv run pytest`
  (any engine: `TEST_DATABASE_URL=postgresql+psycopg://… uv run pytest` — drops tables in that DB)
- Frontend: `cd frontend && npm run dev` (proxies `/api` → :8010) · `npx tsc --noEmit -p .`
- UI checks (need the built SPA served on a fresh DB, and `design/` served on :8765):
  `python3 tools/pixel_diff.py` **before** `python3 tools/e2e.py`
- Local production stack: `docker compose -f docker-compose.yml -f docker-compose.local.yml up --build`

## Conventions

- Spec first: add/adjust requirements in `specs/bsj-billing.md` before code; `specship lint specs/bsj-billing.md`.
- Database: `DATABASE_URL` selects SQLite (unset) / PostgreSQL / MariaDB. New model columns are added on start
  by `app/db.py:_add_missing_columns` — keep new fields defaulted.
- Port 8000 on this machine is taken by Docker; dev API uses 8010.
