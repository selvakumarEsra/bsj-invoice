# Elite BSJ – Patient Intake & Billing

Front-desk billing app for Elite Bone, Spine, Joint and Physiotherapy Center (Ajman).
Flow: cashier sign in → patient registration → cash / insurance → services & bill → A4 tax invoice.
Plus: **All patients** (search, edit, new visit) and **Admin settings** (Users, Physiotherapists,
Services & packages, Clinic details — Admin role only).

- **Spec (contract):** `specs/bsj-billing.md`
- **Design source:** `design/` (Claude Design export; the screens are pixel-matched to it)
- **Stack:** FastAPI + SQLModel (`backend/`), React 18 + Vite + TypeScript (`frontend/`)
- **Database:** PostgreSQL only (development, tests and production)
- **Deployment:** Docker Compose on Coolify — say **"Release"** (or run `scripts/release.sh`)

## Run (development)

```bash
# PostgreSQL 17 on 127.0.0.1:5433 (user / password / database: bsj)
docker compose -f docker-compose.dev.yml up -d --wait

# API — uses that database unless DATABASE_URL says otherwise — creates, upgrades & seeds the schema on start
cd backend && uv sync && uv run uvicorn app.main:app --reload --port 8010

# UI — http://localhost:5173 (proxies /api → :8010)
cd frontend && npm install && npm run dev
```

Demo accounts (seeded on a fresh database): **admin01 / admin123** (Admin) and **cashier01 / elite123**
(Cashier); `cashier02` is seeded Disabled. An older database without an admin gets `admin01` added.
Change these before real use (or start with `BSJ_NO_DEMO_USER=1` and create accounts via the CLI).

## Run (production, single process)

```bash
cd frontend && npm run build          # → frontend/dist, served by FastAPI
cd backend && DATABASE_URL=postgresql+psycopg://… uv run uvicorn app.main:app --host 0.0.0.0 --port 8010
```

## Database

PostgreSQL is the only supported database. `DATABASE_URL` (`postgresql+psycopg://user:pass@host:5432/db`;
`postgres://…` and `postgresql://…` are accepted) picks the server; unset, it is the dev database above
(`postgresql+psycopg://bsj:bsj@127.0.0.1:5433/bsj`). If the server can't be reached the app says so and stops. The schema is created,
upgraded (new columns added) and seeded on start. Emirates ID images are stored as `bytea` in the `patient` table.

Start-up switches: `BSJ_SAMPLE_DATA=0` skips the design's sample patients/visits, `BSJ_NO_DEMO_USER=1` skips
the demo accounts, `BSJ_ADMIN_USERNAME` + `BSJ_ADMIN_PASSWORD` (8+ chars) create the first admin if that account
doesn't exist, and `BSJ_SECURE_COOKIES=1` marks the session cookie `Secure` (HTTPS only).

## Docker

```bash
cp .env.example .env            # set BSJ_ADMIN_PASSWORD and the local Postgres password
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
# → http://localhost:8010  (sign in with BSJ_ADMIN_USERNAME / BSJ_ADMIN_PASSWORD)
```

`docker-compose.yml` is the production stack: the app image (API + built UI on port 8000), PostgreSQL 17
with a persistent `bsj-pgdata` volume, and a Cloudflare Tunnel connector (`cloudflared`, using
`CLOUDFLARED_TUNNEL_TOKEN`) that starts once the app is healthy. It starts with no demo accounts and no sample data.
The local override never starts the tunnel connector, so your machine can't take production traffic; to test the
tunnel deliberately, add `--profile tunnel`.

## Production on Coolify (one-time setup)

1. Coolify → **+ New → Resource → Public/Private Repository** → `selvakumarEsra/bsj-invoice`, branch `main`,
   **Build pack: Docker Compose**, compose file `/docker-compose.yml`.
2. Set the domain on the **app** service (e.g. `https://billing.yourclinic.ae`); Coolify issues the TLS certificate
   and routes it to port 8000. `SERVICE_USER_POSTGRES` / `SERVICE_PASSWORD_POSTGRES` are generated for you.
3. In **Environment Variables** set `BSJ_ADMIN_PASSWORD` (required, 8+ chars) and `CLOUDFLARED_TUNNEL_TOKEN`
   (required), and optionally `BSJ_ADMIN_USERNAME` / `BSJ_ADMIN_NAME`. Leave `BSJ_SAMPLE_DATA=0`.
   In Cloudflare (**Zero Trust → Networks → Tunnels → your tunnel → Public hostnames**) point the hostname at
   service `http://app:8000`. When traffic comes through the tunnel you don't need a Coolify domain in step 2.
4. Turn **off** "Auto Deploy" on push if releases should only go out when you say "Release".
5. Create an API token (**Keys & Tokens → API tokens**, permission *deploy*), copy the resource UUID from its URL,
   and fill `.env.release` (see `.env.release.example`) on the machine you release from.
6. Configure scheduled backups for the `bsj-pgdata` volume / Postgres database in Coolify.

## Release

```bash
scripts/release.sh --dry-run    # tests, UI build, Docker build — no tag, push or deploy
scripts/release.sh              # the above, then tag vYYYY.MM.DD, push main + tag, deploy on Coolify, wait, health-check
```

It refuses to run off `main`, with uncommitted changes, or when `origin/main` is ahead, and stops before pushing
if any check fails.

## Staff accounts (outside the UI, by design)

```bash
cd backend
uv run python -m app.cli create-user cashier03 --name "Fatima" --staff-id EBSJ-ST-003
uv run python -m app.cli create-user admin02 --name "Clinic manager" --role Admin
uv run python -m app.cli reset-password cashier02
uv run python -m app.cli unlock cashier02      # clears a 5-failure / 15-minute lockout
```

Admins edit names, roles, mobile/email and Active/Disabled status on **Admin settings → Users**, and
"Send password reset" issues a one-time temporary password (shown once; no e-mail is sent).

## Admin settings (stored in the database, used everywhere)

| Page | Table | Used by |
|---|---|---|
| Physiotherapists | `staff` | "Assigned physiotherapist" (registration, All patients) and "Doctor / Physiotherapist" (billing) dropdowns |
| Services & packages | `serviceitem` | Quick-add buttons and the "Add a service" list on Billing |
| Clinic details | `setting` (`clinic_*`) | Bill copy header (TRN) and footer (name, address, P.O. Box, phone, email) |
| Users | `user` | Sign-in, roles, Disabled accounts |

Removing a physiotherapist or service hides it from the front desk; saved visits and bills keep it.
Patient edits and admin changes are written to the `auditlog` table. VAT rate (0 or 5), default co-pay %,
FY start month and token prefix stay in `setting`, editable by an Admin via `PUT /api/settings`.
Existing databases are upgraded in place on start (new columns are added automatically).

## Emirates ID image

Registration's **Upload image / Take photo** sends the card picture to `POST /api/eid/scan` (JPG, PNG, HEIC
or WebP, max 8 MB). The read itself is still a mock that returns the sample card, with "nationality"
flagged **Check**. On save, the image is stored in the `patient` table (`eid_image` BLOB with
`eid_image_name` / `eid_image_mime`); `GET /api/patients/{id}/eid-image` returns it (the card picture on the
registration screen links to it). All patients → **Re-scan Emirates ID** replaces it.

## Tests

```bash
docker compose -f docker-compose.dev.yml up -d --wait
cd backend && uv run pytest     # auth/lockout, numbering, bill maths, API flow, admin, patients
# Tests use the `bsj_test` database on the dev server (created if missing; its tables are DROPPED each run).
# Elsewhere: TEST_DATABASE_URL=postgresql+psycopg://… uv run pytest

# UI checks — need the API serving the built SPA on a fresh DB, plus the design served statically:
cd frontend && npm run build
docker compose -f docker-compose.dev.yml exec postgres sh -c 'dropdb -U bsj --if-exists bsj_check && createdb -U bsj bsj_check'
cd backend && DATABASE_URL=postgresql+psycopg://bsj:bsj@127.0.0.1:5433/bsj_check uv run uvicorn app.main:app --port 8010 &
cd design && python3 -I -m http.server 8765 &
python3 tools/pixel_diff.py      # all 10 screens vs their artboards, fails above 1 % differing pixels (run first:
                                 # e2e adds patients that the All patients artboard doesn't have)
python3 tools/e2e.py             # visit flow, image upload, patients, admin → front desk, print, reflow
```

## Notes

- **Emirates ID read** is a mock (it validates and stores the real image, but returns the sample card) until OCR is integrated.
- The MPI barcode is the design's decorative bar pattern, not yet a scannable symbology.
- Document numbers: `EBSJ-PT-NNNNN`, `EBSJ/YY-YY/ENC-NNNNN`, `EBSJ/YY-YY/ORD/RC-NNNNN` (financial year starts April;
  `fy_start_month` setting).
