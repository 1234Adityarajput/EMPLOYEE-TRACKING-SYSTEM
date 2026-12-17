import os
import platform
import socket
import sys
import uuid
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


@dataclass(frozen=True)
class DeviceIdentity:
    hostname: str
    os_name: str
    os_version: str
    machine: str


@dataclass(frozen=True)
class AgentConfig:
    api_url: str
    api_v1_prefix: str
    environment: str
    request_timeout: float
    verify_tls: bool
    local_db_path: Path
    agent_version: str = "0.1.0"

    @property
    def api_base(self) -> str:
        base = self.api_url.rstrip("/")
        prefix = self.api_v1_prefix if self.api_v1_prefix.startswith("/") else f"/{self.api_v1_prefix}"
        return f"{base}{prefix.rstrip('/')}"

    @property
    def screenshot_staging_dir(self) -> Path:
        return self.local_db_path.parent / "staging_screenshots"


def get_app_data_dir() -> Path:
    """Return writable per-user Windows AppData directory (safe when packaged into Program Files)."""
    local_app_data = os.getenv("LOCALAPPDATA")
    if local_app_data:
        return Path(local_app_data) / "Workforce360Agent"
    return Path.home() / ".workforce360_agent"


def _resolve_resource_root() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[3]


def _default_data_dir(agent_root: Path) -> Path:
    if getattr(sys, "frozen", False):
        return get_app_data_dir()
    return agent_root / "data"


def load_agent_config(env_path: Path | None = None) -> AgentConfig:
    agent_root = _resolve_resource_root()
    candidate_env = env_path
    if candidate_env is None:
        if getattr(sys, "frozen", False):
            appdata_env = get_app_data_dir() / ".env"
            candidate_env = appdata_env if appdata_env.exists() else (agent_root / ".env")
        else:
            candidate_env = agent_root / ".env"

    if candidate_env.exists():
        load_dotenv(candidate_env, override=False)

    api_url = os.getenv("WORKFORCE360_API_URL", "https://employee-tracking-system-vzoy.onrender.com")
    api_v1_prefix = os.getenv("WORKFORCE360_API_V1_PREFIX", "/api/v1")
    environment = os.getenv("WORKFORCE360_AGENT_ENV", "development")
    timeout_raw = os.getenv("WORKFORCE360_REQUEST_TIMEOUT", "25.0")
    verify_tls = os.getenv("WORKFORCE360_VERIFY_TLS", "true").lower() in ("1", "true", "yes")
    agent_version = os.getenv("WORKFORCE360_AGENT_VERSION", "0.1.0")

    default_db = _default_data_dir(agent_root) / "agent_local.db"
    db_raw = os.getenv("WORKFORCE360_LOCAL_DB_PATH")
    local_db_path = Path(db_raw) if db_raw else default_db

    return AgentConfig(
        api_url=api_url,
        api_v1_prefix=api_v1_prefix,
        environment=environment,
        request_timeout=float(timeout_raw),
        verify_tls=verify_tls,
        local_db_path=local_db_path,
        agent_version=agent_version,
    )


def get_device_identity() -> DeviceIdentity:
    return DeviceIdentity(
        hostname=socket.gethostname() or "windows-workstation",
        os_name=platform.system() or "Windows",
        os_version=platform.version() or platform.release(),
        machine=platform.machine() or "AMD64",
    )


def get_stable_machine_identifier() -> str:
    """Read Windows MachineGuid when available, falling back to MAC-based hardware ID."""
    if os.name == "nt":
        try:
            import winreg

            with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"SOFTWARE\Microsoft\Cryptography",
            ) as key:
                guid, _ = winreg.QueryValueEx(key, "MachineGuid")
                if guid:
                    return f"WIN-{str(guid).strip().upper()}"
        except OSError:
            pass

    node_hex = f"{uuid.getnode():012X}"
    host_clean = (socket.gethostname() or "HOST").upper().replace(" ", "-")[:16]
    return f"WIN-{host_clean}-{node_hex}"
