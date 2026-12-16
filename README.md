# Workforce360 — Employee Tracking & Work From Home Management System

Workforce360 is an enterprise Employee Tracking & Work From Home (WFH) Operations platform built with three independent, integrated applications in one repository (no Docker, no unnecessary microservices):

1. **`backend/`** — Python FastAPI, SQLAlchemy 2.0, Alembic, and PostgreSQL (`psycopg3`).
2. **`frontend/`** — Next.js (App Router), TypeScript, and Tailwind CSS dark enterprise console.
3. **`desktop-agent/`** — Python + PySide6 Windows desktop application with local SQLite buffering foundation and tray awareness.

---

## Repository Structure

```text
EMPLOYEE-TRACKING-SYSTEM/
├── .env.example
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── alembic.ini
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── alembic/
│   │   ├── env.py
│   │   ├── script.py.mako
│   │   └── versions/
│   │       └── 0001_initial_foundation.py
│   ├── app/
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── deps.py
│   │   │   └── v1/
│   │   │       ├── router.py
│   │   │       └── endpoints/
│   │   │           ├── auth.py
│   │   │           ├── health.py
│   │   │           └── system.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── exceptions.py
│   │   │   ├── logging.py
│   │   │   └── security.py
│   │   ├── db/
│   │   │   ├── base.py
│   │   │   └── session.py
│   │   ├── models/
│   │   │   ├── device.py
│   │   │   ├── user.py
│   │   │   └── work_session.py
│   │   └── schemas/
│   │       ├── auth.py
│   │       ├── common.py
│   │       └── health.py
│   └── tests/
├── frontend/
│   ├── .env.example
│   ├── next.config.ts
│   ├── package.json
│   ├── postcss.config.mjs
│   ├── tsconfig.json
│   └── src/
│       ├── app/
│       │   ├── page.tsx
│       │   ├── connectivity/page.tsx
│       │   ├── agent/page.tsx
│       │   └── security/page.tsx
│       ├── components/
│       │   ├── charts/TelemetryChart.tsx
│       │   ├── layout/
│       │   ├── tables/ModuleReadinessTable.tsx
│       │   └── ui/
│       ├── lib/
│       │   ├── api-client.ts
│       │   ├── env.ts
│       │   └── sample-data.ts
│       └── types/api.ts
└── desktop-agent/
    ├── .env.example
    ├── pyproject.toml
    ├── requirements.txt
    ├── run_agent.py
    ├── src/workforce360_agent/
    │   ├── main.py
    │   ├── api/client.py
    │   ├── core/
    │   │   ├── config.py
    │   │   └── logging.py
    │   ├── storage/local_store.py
    │   └── ui/
    │       ├── main_window.py
    │       ├── theme.py
    │       └── tray.py
    └── tests/
```

---

## Stage 1 Foundation Scope

Implemented in this initial foundation:
- **FastAPI Backend**: Settings via `pydantic-settings`, centralized exception envelope (`X-Request-ID`), CORS, OpenAPI (`/docs`, `/redoc`), health/liveness/readiness probes (`/api/v1/health`, `/api/v1/health/live`, `/api/v1/health/ready`), Argon2id + JWT authentication foundation (`/api/v1/auth/register`, `/login`, `/me`), and RBAC guard (`/api/v1/system/admin-check`).
- **PostgreSQL & SQLAlchemy 2.0**: Engine/session lifecycle, `SELECT 1` database health probe, Alembic migration (`0001_initial_foundation.py`) defining `users`, `devices`, and `work_sessions` foundation tables.
- **Next.js Dark Enterprise Console**: Overview dashboard, live Frontend-to-Backend probe & JWT/RBAC diagnostic tester (`/connectivity`), Desktop Agent contract view (`/agent`), and Environment & Security posture (`/security`), clearly distinguishing live backend signals from explicitly tagged `SIMULATED SAMPLE` Phase 2 previews.
- **PySide6 Windows Desktop Agent**: Professional dark desktop shell, live asynchronous backend health probe, local SQLite offline queue initialization, system tray icon, and diagnostics log viewer.

---

## Prerequisites

- **Python** 3.12+ (verified on Python 3.15)
- **Node.js** 20+ and **npm**
- **PostgreSQL** 14+ running locally on Windows (no Docker)

---

## 1. PostgreSQL Setup

Create a database named `workforce360` in your local PostgreSQL instance (using `psql` or pgAdmin):

```sql
CREATE DATABASE workforce360;
```

---

## 2. Backend Setup & Run (`backend/`)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

Copy-Item .env.example .env
```

Edit `backend/.env` and set:
- `DATABASE_URL=postgresql+psycopg://postgres:<YOUR_POSTGRES_PASSWORD>@localhost:5432/workforce360`
- `SECRET_KEY` — generate a secure random hex secret:
  ```powershell
  python -c "import secrets; print(secrets.token_hex(32))"
  ```

Run database migrations and start FastAPI:

```powershell
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

API docs will be available at:
- Swagger UI: `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/api/v1/health`

Run backend tests:
```powershell
pytest
```

---

## 3. Frontend Setup & Run (`frontend/`)

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:3000` in your browser and visit **API & Auth Diagnostics** (`/connectivity`) to verify live frontend-to-backend connectivity.

---

## 4. Desktop Agent Setup & Run (`desktop-agent/`)

```powershell
cd desktop-agent
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

Copy-Item .env.example .env
python run_agent.py
```

Run desktop agent tests:
```powershell
pytest
```
