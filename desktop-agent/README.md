# Workforce360 Employee Tracker (Windows Desktop Agent)

**Initial Platform Scope:** Windows 10 (19041+) and Windows 11 (64-bit) only.  
**macOS Exclusion:** macOS desktop builds are explicitly excluded from this release scope and will be tracked as a separate future enhancement.

---

## Architecture & Security Highlights
- **GUI Framework:** Python 3.12 + PySide6 (dark enterprise UI, visible tracking banner & Windows system tray indicator).
- **Authentication & Secrets:** Uses FastAPI JWT login (`/api/v1/auth/login`), refresh rotation (`/api/v1/auth/refresh`), explicit session logout (`/api/v1/auth/logout`), and revocable SHA-256 device credentials (`X-Device-Credential` header). Tokens and credentials are protected at rest via **Windows DPAPI** (`CryptProtectData` / `CryptUnprotectData`); plaintext passwords are never stored.
- **Device Enrollment & Approval:** Enrolls via `POST /api/v1/devices/register` (`POST /api/v1/agent/register-device` fallback only on legacy endpoints), polls `GET /api/v1/devices/status`, and enforces admin approval/revocation controls before allowing work sessions.
- **Transparency & Ethical Guardrails:** Never performs keylogging, password/clipboard harvesting, covert capture, webcam/microphone recording, or silent tracking after logout/break/end-work.
- **Offline SQLite Sync Queue:** Persists activity transitions, foreground app intervals, optional domain telemetry, screenshots, and task timer entries in `%LOCALAPPDATA%\Workforce360Agent\agent_local.db` with idempotent `client_event_id` keys and granular statuses (`pending`, `uploading`, `synchronized`, `failed`, `requires_review`).
- **Rotating Scrubbed Logs:** Stored under `%LOCALAPPDATA%\Workforce360Agent\logs\workforce360_agent.log` with automatic secret masking (`Bearer`, `wf360_dev_`, `password`).
- **Signed Update Integrity:** Queries `GET /api/v1/agent/version`, downloads published Windows releases via `GET /api/v1/agent/releases/{id}/download`, and verifies the **SHA-256** checksum before offering interactive installation.

---

## Development Setup & Testing

```powershell
cd desktop-agent
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-packaging.txt Pillow
.\.venv\Scripts\python.exe -m pytest -v
```

---

## Building Windows Executable & Setup Installer

1. Build `dist\Workforce360EmployeeTracker.exe` with PyInstaller:

```powershell
.\scripts\build_windows.ps1
```

2. Build `dist\installer\Workforce360EmployeeTrackerSetup.exe` with Inno Setup 6 (`ISCC.exe`):

```powershell
ISCC.exe .\installer\setup.iss
```
