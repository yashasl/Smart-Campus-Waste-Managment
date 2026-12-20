# Smart Campus Waste Reporting & Management System

CampusCycle helps a campus close the waste-management loop:

**Report → Assign → Resolve → Learn.**

Users report overflowing bins, spills, and litter with a photo and exact location. The Super Admin reviews each report and assigns it by hand to a Facility Manager. That manager records the cleaning crew and resolves the job with a resolution note, and the Super Admin tracks workloads, hotspots, and resolution trends across the campus. The system never assigns complaints on its own.

This repository can run with Docker Compose (recommended, works on Linux, macOS and Windows) or as a local setup:
- **Backend:** FastAPI + SQLAlchemy + PostgreSQL + Alembic + pytest
- **Frontend:** vanilla HTML/CSS/JavaScript served by the same FastAPI app
- **Auth:** short-lived JWT in an `HttpOnly` cookie + double-submit CSRF (`scw_access_token`, `scw_csrf_token`) on `X-CSRF-Token`

> **Easiest path: Docker.** With Docker installed you don't need Python, Node or PostgreSQL on your machine — see [Quick start with Docker](#quick-start-with-docker). The local setup below is for development without Docker.

## Contents

- [Quick start with Docker](#quick-start-with-docker)
- [Project layout](#project-layout)
- [Prerequisites](#prerequisites)
- [Backend setup](#1-backend-setup)
- [Frontend](#2-frontend)
- [Running tests](#3-running-tests)
- [API overview](#4-api-overview)
- [Key design decisions](#5-key-design-decisions)
- [Known limitations](#6-known-limitations)
- [Troubleshooting](#7-troubleshooting)
- [Quick commands](#8-quick-commands)
- [Contributing](#9-contributing)
- [Contributors](#10-contributors)

## Quick start with Docker

**Requirements:** Docker Engine with the Compose plugin (Linux), or Docker Desktop (macOS/Windows). Nothing else needs to be installed.

On Linux, to run Docker without `sudo`, add your user to the `docker` group once, then log out and back in:

```bash
sudo usermod -aG docker $USER
```

From the repository root:

```bash
docker compose up -d --build
```

Open http://127.0.0.1:8000 and sign in as `admin@campus.edu` / `Campus1234`. On start, the app container runs migrations, seeds reference data and creates the Super Admin automatically. PostgreSQL 18 runs in its own container, and its data is kept in a Docker volume, so it survives restarts.

| Task | Command |
|------|---------|
| Start (build if needed) | `docker compose up -d --build` |
| Start (existing images) | `docker compose up -d` |
| Check container status | `docker compose ps` |
| Follow app logs | `docker compose logs -f app` |
| Follow database logs | `docker compose logs -f db` |
| Stop | `docker compose down` |
| Rebuild after code changes | `docker compose up -d --build` |
| Open a shell in the app container | `docker compose exec app sh` |
| Open `psql` on the database | `docker compose exec db psql -U smartcampus -d smart_campus` |
| Wipe the database and uploads, start fresh | `docker compose down -v` |

You can override these settings with environment variables or a `.env` file in the repository root: `APP_PORT` (default `8000`), `POSTGRES_PASSWORD`, `SECRET_KEY`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. For example:

```bash
APP_PORT=8080 docker compose up -d --build
```

> Set a strong `SECRET_KEY` and `ADMIN_PASSWORD` before using this anywhere other than your own machine.

## Project layout

```
Smart-Campus-Waste-Managment/
├── backend/                # FastAPI application
│   ├── app/                # routes, services, models, schemas, core
│   ├── alembic/            # database migrations
│   ├── scripts/            # seed_data.py, create_admin.py
│   └── tests/              # pytest suite
├── frontend/               # vanilla UI served by FastAPI StaticFiles
│   ├── index.html          # public landing page
│   ├── login.html, register.html
│   ├── pages/              # user, facility-manager, super-admin views
│   └── assets/css, assets/js
├── uploads/                # runtime attachment storage (not publicly mounted)
├── .env                    # local dev config (gitignored)
├── .env.example            # documented config template
├── requirements.txt        # pinned Python dependencies
└── README.md
```

## Prerequisites

- Python **3.14+** with `venv`
- **PostgreSQL** installed locally (not Docker)
  - macOS/Homebrew: `brew install postgresql@18`, then `brew services start postgresql@18`
  - Windows: PostgreSQL installer from https://www.postgresql.org/
  - Fedora: `sudo dnf install postgresql-server postgresql`, then `sudo postgresql-setup --initdb && sudo systemctl enable --now postgresql`
  - Ubuntu/Debian: `sudo apt install postgresql`, then `sudo systemctl enable --now postgresql`
- A database role and database for the app

## 1. Backend setup

Create and activate the virtual environment:

```bash
cd Smart-Campus-Waste-Managment/backend
python -m venv .venv
.venv\Scripts\activate   # Windows PowerShell
# source .venv/bin/activate   # macOS/Linux

pip install --upgrade pip
pip install -r ../requirements.txt   # requirements.txt lives at the repository root
```

### Local PostgreSQL database

Create a role and database that match your `.env`. Example (PostgreSQL superuser):

```sql
CREATE ROLE smartcampus WITH LOGIN PASSWORD 'smartcampus';
CREATE DATABASE smart_campus OWNER smartcampus;
CREATE DATABASE smart_campus_test OWNER smartcampus;
```

On Windows you may use `psql -U postgres` if your local install trusts local connections.

### Environment variables

Copy `.env.example` to `.env` and edit the database URL/ports:

```bash
cp .env.example .env
```

Important `.env` keys:

| Key | Meaning |
|---|---|
| `DATABASE_URL` | app database connection string |
| `TEST_DATABASE_URL` | test database connection string (must end `_test`) |
| `SECRET_KEY` | JWT signing key (change in production) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT lifetime |
| `COOKIE_SECURE` | `true` only behind HTTPS |
| `COOKIE_DOMAIN` | cookie domain, leave empty for localhost |
| `MAX_UPLOAD_MB` | max attachment size (default `5`) |
| `MAX_ATTACHMENTS` | max photos per report (default `3`) |

Your local `.env` is gitignored and should point at your local PostgreSQL instance. `.env.example` documents the defaults.

### Migrate the schema

```bash
alembic upgrade head
```

### Seed reference data

```bash
python scripts/seed_data.py
```

Seed creates departments, buildings, campus areas, floors, and waste categories.

### Create the first Super Admin

No default password is shipped:

```bash
ADMIN_PASSWORD='Campus1234' python scripts/create_admin.py \
  --full-name "Campus Super Admin" --email admin@campus.edu
```

Use `--update-password` to rotate an existing Super Admin's password.

### Run the API server

```bash
python -m uvicorn app.main:app --reload
```

Open:

- API root/docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/api/v1/health`
- Frontend app: `http://127.0.0.1:8000/`

The same process serves the API and the static frontend.

## 2. Frontend

The frontend is plain HTML/CSS/JavaScript under `frontend/`, served by FastAPI at `http://127.0.0.1:8000/`. No build step or Node is required.

Roles and landing pages:

- `/` — public landing page (report workflow, role guides, FAQ)
- `/login.html` / `/register.html` — sign in / create a user account
- `pages/user-dashboard.html` — user: own reports, status, submit a new issue
- `pages/complaint-create.html` — submit a waste report with photos
- `pages/complaint-detail.html?id=<id>` — follow one report
- `pages/facility-manager-dashboard.html` — Facility Manager: complaints assigned to them, work assignments
- `pages/facility-manager-complaints.html` — Facility Manager queue of assigned complaints with status actions
- `pages/super-admin-dashboard.html` — Super Admin: operations overview
- `pages/admin-complaints.html` — review all reports and assign them to Facility Managers
- `pages/admin-users.html` — manage user accounts
- `pages/admin-facility-managers.html` — manage Facility Manager accounts
- `pages/admin-departments.html` — responsible teams
- `pages/admin-categories.html` — waste categories
- `pages/admin-locations.html` — buildings, areas, floors
- `pages/admin-reports.html` — analytics and CSV export
- `pages/profile.html` — personal details and password

User registration is open. Facility Manager and Super Admin accounts are provisioned by the Super Admin through `/pages/admin-facility-managers.html` or `scripts/create_admin.py`.

### Default / test credentials

| Role | Email | Password | How to get |
|------|-------|----------|------------|
| Super Admin | `admin@campus.edu` | `Campus1234` | `scripts/create_admin.py` |
| Facility Manager | `fiona.manager@campus.edu` | `ManagerPass123` | Super Admin creates via `/pages/admin-facility-managers.html` |
| User | `sara@campus.edu` | `UserPass12345` | Self-register via `/register.html` |

## 3. Running tests

Tests require a test database named `smart_campus_test` (the `_test` suffix is enforced by the test fixture). From `backend`:

```bash
pytest -q
```

Expected result:

```
24 passed, 2 warnings in ~30s
```

Tests run against the temporary test database, truncate tables between tests, and exercise auth, submission, manual manager assignment, work assignment, status transitions, analytics, and upload validation.

## 4. API overview

All endpoints are under `/api/v1`.

### Auth
- `POST /auth/register` — user registration
- `POST /auth/login` — sign in; sets `scw_access_token` and `scw_csrf_token` cookies
- `GET /auth/me` — current user
- `PATCH /auth/me` — update name and/or password (requires current password for password change)
- `POST /auth/logout`

### Complaints
- `POST /complaints` — submit a report (multipart: `payload` JSON + optional `files`)
- `GET /complaints/mine` — user's own complaints
- `GET /complaints` — Super Admin: all complaints; Facility Manager: only complaints assigned to them. Filters include `assigned_manager_id` and `unassigned=true`
- `PATCH /complaints/{id}/assign-manager` — Super Admin assigns or reassigns a Facility Manager (submitted → under_review)
- `GET /complaints/{id}` — complaint detail, attachments, history
- `PATCH /complaints/{id}/work-assignment` — Facility Manager records cleaning crew (moves to in_progress)
- `PATCH /complaints/{id}/status` — Facility Manager/Super Admin change status (under_review → in_progress → resolved; reject)
- `GET /complaints/{id}/attachments/{attachment_id}` — authorized attachment download

### Configuration
- `GET /config/buildings`, `/categories`, `/departments`, `/priorities`
- `GET /config/upload-policy` — attachment limits and accepted types

### Administration
- `GET/POST/PATCH/DELETE /admin/departments`
- `GET/POST/PATCH/DELETE /admin/buildings`
- `GET/POST/PATCH/DELETE /admin/areas`
- `GET/POST/PATCH/DELETE /admin/floors`
- `GET/POST/PATCH/DELETE /admin/categories`
- `GET/POST/PATCH /admin/facility-managers` — manage Facility Manager accounts
- `GET/PATCH/DELETE /admin/users` — manage user accounts
- `GET /admin/locations` — combined building/area/floor tree

### Dashboards & analytics
- `GET /dashboard/user` — user dashboard
- `GET /dashboard/facility-manager` — Facility Manager dashboard
- `GET /dashboard/super-admin` — Super Admin dashboard
- `GET /analytics/overview`, `/by-department`, `/by-category`, `/hotspots`

### Reports
- `GET /reports/complaints.csv` — admin CSV export with filters and date range

## 5. Key design decisions

- **Docker optional.** Docker Compose runs the app and PostgreSQL with no host dependencies; the local setup uses a PostgreSQL service or manually initialized cluster, with `.env` controlling connection details.
- **JWT in HttpOnly cookie**, never stored in browser `localStorage`. CSRF double-submit protects state-changing browser requests.
- **Cleaning crew identity hidden from reporters** unless the crew is recorded on the complaint via work assignment.
- **Reference IDs** generated transactionally as `SWR-YYYY-NNNNN` with a row-locked counter table.
- **Manual assignment only:** new complaints have no department or manager. The Super Admin reviews each one and assigns it to an active Facility Manager; the complaint takes that manager's department. Facility Managers only see and act on complaints assigned to them, and the admin can reassign an open complaint at any time.
- **Status workflow:** Submitted → Under Review → In Progress → Resolved; Submitted/Under Review can be Rejected. Resolved is terminal and requires a resolution note.
- **Optimistic locking** via `version`; concurrent updates return `409 version_conflict`.
- **Uploads:** max 3 images, 5 MB each, JPG/PNG/WebP validated by magic byte and extension, stored outside public web root and served only through authorized endpoints.

## 6. Known limitations

- Notifications/email are not implemented.
- Refresh-token revocation is not implemented; short access tokens reduce the window.
- Reports are immutable after submission to preserve the audit trail.
- No separate frontend build process; the UI is served statically by FastAPI.

## 7. Troubleshooting

- **`connection refused` / `could not connect to server`** — PostgreSQL is not running or `DATABASE_URL` points at the wrong port. Start the service and confirm with `pg_isready`.
- **`401 Unauthorized` after login** — the access token expired; sign in again. State-changing requests also need an `X-CSRF-Token` header matching the `scw_csrf_token` cookie.
- **`invalid csrf token`** — reload the page so the frontend re-reads the CSRF cookie, then retry.
- **`409 version_conflict`** — someone else changed the same report; refresh and re-apply your update.
- **`relation "..." does not exist`** — migrations were not applied; run `alembic upgrade head` from `backend/`.
- **`pytest` fails looking for `smart_campus_test`** — create the test database (`CREATE DATABASE smart_campus_test OWNER smartcampus;`) or fix `TEST_DATABASE_URL`.
- **Upload rejected** — only JPG/PNG/WebP up to 5 MB, max 3 files per report (see `MAX_UPLOAD_MB`, `MAX_ATTACHMENTS`).

## 8. Quick commands

```bash
# from the repository root
python -m venv .venv
.venv\Scripts\activate            # Windows PowerShell
# source .venv/bin/activate       # macOS/Linux
pip install -r requirements.txt

cd backend
alembic upgrade head
python scripts/seed_data.py
ADMIN_PASSWORD='Campus1234' python scripts/create_admin.py --full-name "Campus Super Admin" --email admin@campus.edu
python -m uvicorn app.main:app --reload

# in a second terminal, from backend/
pytest -q

# open the docs
start http://127.0.0.1:8000/docs   # Windows
open http://127.0.0.1:8000/docs    # macOS
```

> On Windows PowerShell, set the admin password with `$env:ADMIN_PASSWORD="Campus1234"` instead of the `ADMIN_PASSWORD=...` prefix. See [RUN_COMMANDS.md](RUN_COMMANDS.md) for the full PowerShell walkthrough.

## 9. Contributing

Contributions, bug reports, and documentation improvements are welcome.

1. Fork the repository and create a feature branch.
2. Make your changes, keeping them focused and consistent with the existing code style.
3. Run the test suite (`pytest -q` from `backend`) before opening a pull request.
4. Describe your change clearly in the pull request.

## 10. Contributors

Thanks to everyone who has contributed to this project.

- Project maintained by [yashasl](https://github.com/yashasl)
- README and documentation improvements by [sahithi0422](https://github.com/sahithi0422)
- Documentation improvements by [snehasacharya908](https://github.com/snehasacharya908)
- Documentation fixes by [rohithaskarna-arch](https://github.com/rohithaskarna-arch)
