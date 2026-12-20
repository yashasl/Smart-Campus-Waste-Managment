# Quick Start — Run the Project

This guide covers both the Docker Compose path and a local PowerShell setup. For architecture, configuration, and API details, see [README.md](README.md).

## Contents

- [Easiest: Docker](#easiest-docker)
- [Without Docker](#without-docker)
- [Roles](#roles-new-model)
- [Prerequisites](#prerequisites)
- [Step-by-step commands](#step-by-step-commands)
- [Open in your browser](#open-in-your-browser)
- [Default test credentials](#default-test-credentials)
- [Run tests](#run-tests)
- [Troubleshooting](#troubleshooting)

## Easiest: Docker

Requires Docker (Docker Engine + Compose plugin on Linux, or Docker Desktop on macOS/Windows) to be running. From the project root:

```powershell
docker compose up -d --build
```

Open http://127.0.0.1:8000 and log in as `admin@campus.edu` / `Campus1234`.
Migrations, seed data and the Super Admin are set up automatically on start.

| Task | Command |
|------|---------|
| Start | `docker compose up -d` |
| Stop | `docker compose down` |
| View logs | `docker compose logs -f app` |
| Rebuild after code changes | `docker compose up -d --build` |
| Wipe the database and start fresh | `docker compose down -v` |

Database data lives in a Docker volume, so it survives restarts.

## Without Docker

These are the PowerShell commands to run the Smart Campus Waste Management System locally (no Docker).

## Roles (new model)

- **User** — submits reports, tracks own status
- **Facility Manager** — works only on complaints the Super Admin assigned to them, records cleaning crew/work assignment, resolves jobs
- **Super Admin** — reviews every new complaint and assigns it to a Facility Manager, manages users and Facility Managers, full analytics and CSV export

Public registration creates **User** accounts only. Facility Manager and Super Admin accounts are created by the Super Admin via `/pages/admin-facility-managers.html` or `scripts/create_admin.py`.

## Prerequisites
- Python 3.14+ with an existing virtualenv at the project root: `.venv`
- PostgreSQL running on port **5434** (dev cluster)

## Step-by-step commands

### 1. Start PostgreSQL (if not already running)
```powershell
$PGDATA = "$env:TEMP\opencode\scw-pgdata"
& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D $PGDATA -l "$PGDATA\server.log" -o "-p 5434" start
```
> Adjust the PostgreSQL `bin` path if you installed a different major version or location.

### 2. Verify PostgreSQL is accepting connections
```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_isready.exe" -p 5434 -h 127.0.0.1
```
Expected output: `127.0.0.1:5434 - accepting connections`

### 3. Activate the virtual environment
```powershell
.venv\Scripts\Activate.ps1
```

### 4. Install dependencies (first time only)
```powershell
pip install -r requirements.txt
```

### 5. Enter the backend directory
```powershell
cd backend
```

### 6. Run database migrations
```powershell
alembic upgrade head
```

### 7. Seed reference data (optional but recommended)
```powershell
python scripts/seed_data.py
```

### 8. Create the first Super Admin (no default password shipped)
```powershell
$env:ADMIN_PASSWORD="Campus1234"; python scripts/create_admin.py --full-name "Campus Super Admin" --email admin@campus.edu
```

### 9. Start the server
```powershell
python -m uvicorn app.main:app --reload
```

### 10. Stop the server and database
```powershell
# stop the API server with Ctrl+C in its terminal, then:
& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D $PGDATA stop
```

To reset the local database, drop and recreate it, then re-run migrations and seeds:
```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -p 5434 -U postgres -c "DROP DATABASE smart_campus;"
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -p 5434 -U postgres -c "CREATE DATABASE smart_campus OWNER smartcampus;"
alembic upgrade head
python scripts/seed_data.py
```

## Open in your browser
| Page | URL |
|------|-----|
| App (home) | http://127.0.0.1:8000 |
| Login | http://127.0.0.1:8000/login.html |
| Register (User) | http://127.0.0.1:8000/register.html |
| User Dashboard | http://127.0.0.1:8000/pages/user-dashboard.html |
| Facility Manager Dashboard | http://127.0.0.1:8000/pages/facility-manager-dashboard.html |
| FM Complaints Queue | http://127.0.0.1:8000/pages/facility-manager-complaints.html |
| Super Admin Dashboard | http://127.0.0.1:8000/pages/super-admin-dashboard.html |
| Admin Users | http://127.0.0.1:8000/pages/admin-users.html |
| Admin Facility Managers | http://127.0.0.1:8000/pages/admin-facility-managers.html |
| Admin Complaints | http://127.0.0.1:8000/pages/admin-complaints.html |
| Admin Categories | http://127.0.0.1:8000/pages/admin-categories.html |
| Admin Departments | http://127.0.0.1:8000/pages/admin-departments.html |
| Admin Locations | http://127.0.0.1:8000/pages/admin-locations.html |
| Admin Reports | http://127.0.0.1:8000/pages/admin-reports.html |
| Profile | http://127.0.0.1:8000/pages/profile.html |
| API docs | http://127.0.0.1:8000/docs |

## Default test credentials
| Role | Email | Password |
|------|-------|----------|
| Super Admin | `admin@campus.edu` | `Campus1234` |
| Facility Manager | `fiona.manager@campus.edu` | `ManagerPass123` |
| User | `sara@campus.edu` | `UserPass12345` |

> Credentials above are created by `seed_data.py` / `create_admin.py` during setup. On a fresh database only the Super Admin exists until you create Facility Managers in the admin UI or users self-register.

## Run tests
```powershell
cd backend
pytest -q
```

Expected: `24 passed`

Tests run against the temporary test database `smart_campus_test` and truncate tables between tests.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `pg_ctl: could not find ...` | Update the PostgreSQL `bin` path to match your installation. |
| `connection refused` on port 5434 | Start the database (step 1) and re-run `pg_isready`. |
| `401 Unauthorized` | Sign in again; the short-lived JWT has expired. |
| `invalid csrf token` | Reload the page so the CSRF cookie is refreshed, then retry. |
| `relation ... does not exist` | Run `alembic upgrade head` from `backend/`. |
| `pytest` cannot find `smart_campus_test` | Create the test database and check `TEST_DATABASE_URL`. |
| Port 8000 already in use | Stop the other process or run uvicorn with `--port 8001`. |

## Related docs

- [README.md](README.md) — architecture, configuration, API overview, and design decisions.
- [.env.example](.env.example) — every supported environment variable with safe defaults.
