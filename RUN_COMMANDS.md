# Quick Start — Run the Project

## Easiest: Docker

Requires Docker Desktop to be running. From the project root:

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
- **Facility Manager** — reviews department reports, records cleaning crew/work assignment, resolves jobs
- **Super Admin** — manages users and Facility Managers, full analytics and CSV export

Public registration creates **User** accounts only. Facility Manager and Super Admin accounts are created by the Super Admin via `/pages/admin-facility-managers.html` or `scripts/create_admin.py`.

## Prerequisites
- Python 3.14+ with an existing virtualenv at the project root: `.venv`
- PostgreSQL running on port **5434** (dev cluster)

## Step-by-step commands

### 1. Start PostgreSQL (if not already running)
```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D "C:\Users\yasha\AppData\Local\Temp\opencode\scw-pgdata" -l "C:\Users\yasha\AppData\Local\Temp\opencode\scw-pgdata\server.log" -o "-p 5434" start
```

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

Expected: `22 passed`

Tests run against the temporary test database `smart_campus_test` and truncate tables between tests.
