import threading
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

import httpx

from workforce360_agent.core.config import AgentConfig, DeviceIdentity


@dataclass(frozen=True)
class HealthCheckResult:
    ok: bool
    api_base: str
    service_status: str
    database_status: str
    environment: str | None = None
    error_message: str | None = None
    http_status: int | None = None


class AgentApiError(Exception):
    """Structured API/network error raised by BackendClient."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        code: str = "AGENT_API_ERROR",
        is_network_error: bool = False,
        is_auth_expired: bool = False,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.is_network_error = is_network_error
        self.is_auth_expired = is_auth_expired


class BackendClient:
    """Thread-safe HTTP client for Workforce360 FastAPI backend APIs."""

    def __init__(
        self,
        config: AgentConfig,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._config = config
        self._transport = transport
        self._access_token: str | None = None
        self._refresh_token: str | None = None
        self._device_credential: str | None = None
        self._lock = threading.RLock()

    def set_access_token(self, token: str | None) -> None:
        with self._lock:
            self._access_token = token

    def get_access_token(self) -> str | None:
        with self._lock:
            return self._access_token

    def set_refresh_token(self, token: str | None) -> None:
        with self._lock:
            self._refresh_token = token

    def get_refresh_token(self) -> str | None:
        with self._lock:
            return self._refresh_token

    def set_device_credential(self, token: str | None) -> None:
        with self._lock:
            self._device_credential = token

    def get_device_credential(self) -> str | None:
        with self._lock:
            return self._device_credential

    def _headers(self) -> dict[str, str]:
        headers = {
            "Accept": "application/json",
            "User-Agent": f"Workforce360-Windows-Agent/{self._config.agent_version}",
        }
        with self._lock:
            if self._access_token:
                headers["Authorization"] = f"Bearer {self._access_token}"
            if self._device_credential:
                headers["X-Device-Credential"] = self._device_credential
        return headers

    def _new_client(self) -> httpx.Client:
        return httpx.Client(
            timeout=self._config.request_timeout,
            verify=self._config.verify_tls,
            transport=self._transport,
        )

    def _extract_error(self, resp: httpx.Response) -> AgentApiError:
        message = f"HTTP {resp.status_code}"
        code = "HTTP_ERROR"
        try:
            body = resp.json()
            if isinstance(body, dict):
                err = body.get("error")
                if isinstance(err, dict):
                    message = str(err.get("message") or message)
                    code = str(err.get("code") or code)
                elif "detail" in body:
                    message = str(body["detail"])
        except ValueError:
            pass
        return AgentApiError(
            message,
            status_code=resp.status_code,
            code=code,
            is_auth_expired=(resp.status_code == 401 and code != "INVALID_DEVICE_CREDENTIAL"),
        )

    def _request_json(
        self,
        method: str,
        path: str,
        *,
        json_body: Any = None,
        params: dict[str, Any] | None = None,
        max_retries: int = 2,
    ) -> Any:
        url = f"{self._config.api_base}/{path.lstrip('/')}"
        delay = 0.4
        last_exc: Exception | None = None

        for attempt in range(max_retries + 1):
            try:
                with self._lock, self._new_client() as client:
                    resp = client.request(
                        method,
                        url,
                        json=json_body,
                        params=params,
                        headers=self._headers(),
                    )
                if resp.status_code >= 500 and attempt < max_retries:
                    time.sleep(delay)
                    delay *= 2
                    continue
                if resp.status_code >= 400:
                    raise self._extract_error(resp)
                if resp.status_code == 204 or not resp.content:
                    return None
                return resp.json()
            except AgentApiError:
                raise
            except (httpx.TimeoutException, httpx.ConnectError, httpx.RequestError) as exc:
                last_exc = exc
                if attempt < max_retries:
                    time.sleep(delay)
                    delay *= 2
                    continue
                raise AgentApiError(
                    f"Server unreachable ({exc.__class__.__name__}).",
                    code="NETWORK_UNAVAILABLE",
                    is_network_error=True,
                ) from exc

        raise AgentApiError(
            f"Server request failed: {last_exc}",
            code="NETWORK_UNAVAILABLE",
            is_network_error=True,
        )

    def check_health(self) -> HealthCheckResult:
        url = f"{self._config.api_base}/health"
        try:
            with self._new_client() as client:
                response = client.get(url, headers=self._headers())
        except httpx.RequestError as exc:
            return HealthCheckResult(
                ok=False,
                api_base=self._config.api_base,
                service_status="unreachable",
                database_status="unknown",
                error_message=str(exc),
            )

        if response.status_code >= 400:
            return HealthCheckResult(
                ok=False,
                api_base=self._config.api_base,
                service_status="error",
                database_status="unknown",
                http_status=response.status_code,
                error_message=f"HTTP {response.status_code}",
            )

        try:
            payload = response.json()
        except ValueError:
            return HealthCheckResult(
                ok=False,
                api_base=self._config.api_base,
                service_status="invalid_response",
                database_status="unknown",
                http_status=response.status_code,
                error_message="Non-JSON response from health endpoint",
            )

        db_info = payload.get("database", {}) if isinstance(payload, dict) else {}
        return HealthCheckResult(
            ok=payload.get("status") == "healthy",
            api_base=self._config.api_base,
            service_status=str(payload.get("status", "unknown")),
            database_status=str(db_info.get("status", "unknown")),
            environment=payload.get("environment"),
            http_status=response.status_code,
        )

    def login(self, email: str, password: str) -> dict[str, Any]:
        data = self._request_json(
            "POST",
            "/auth/login",
            json_body={"email": email.strip(), "password": password},
            max_retries=1,
        )
        token = data.get("access_token") if isinstance(data, dict) else None
        if not token:
            raise AgentApiError("Login response missing access token.")
        self.set_access_token(token)
        if isinstance(data, dict) and data.get("refresh_token"):
            self.set_refresh_token(str(data["refresh_token"]))
        return data

    def refresh_session(self, refresh_token: str | None = None) -> dict[str, Any]:
        rtok = refresh_token or self.get_refresh_token()
        if not rtok:
            raise AgentApiError("No refresh token available.", status_code=401, is_auth_expired=True)
        data = self._request_json(
            "POST",
            "/auth/refresh",
            json_body={"refresh_token": rtok},
            max_retries=0,
        )
        token = data.get("access_token") if isinstance(data, dict) else None
        if not token:
            raise AgentApiError("Refresh response missing access token.", status_code=401, is_auth_expired=True)
        self.set_access_token(token)
        if data.get("refresh_token"):
            self.set_refresh_token(str(data["refresh_token"]))
        return data

    def logout(self) -> None:
        try:
            self._request_json("POST", "/auth/logout", max_retries=0)
        except AgentApiError:
            pass
        self.set_access_token(None)
        self.set_refresh_token(None)

    def get_me(self) -> dict[str, Any]:
        return self._request_json("GET", "/auth/me", max_retries=1)

    def register_device(
        self,
        *,
        device_identifier: str,
        identity: DeviceIdentity,
        agent_version: str,
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/register-device",
            json_body={
                "device_identifier": device_identifier,
                "device_name": identity.hostname,
                "os_name": identity.os_name,
                "os_version": identity.os_version,
                "agent_version": agent_version,
            },
        )

    def register_windows_device(
        self,
        *,
        device_identifier: str,
        identity: DeviceIdentity,
        agent_version: str,
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/devices/register",
            json_body={
                "device_identifier": device_identifier,
                "device_name": identity.hostname,
                "os_name": identity.os_name,
                "os_version": identity.os_version,
                "agent_version": agent_version,
            },
            max_retries=1,
        )

    def get_device_status(self, device_identifier: str) -> dict[str, Any]:
        return self._request_json(
            "GET",
            "/devices/status",
            params={"device_identifier": device_identifier},
            max_retries=1,
        )

    def get_my_devices(self, device_identifier: str | None = None) -> list[dict[str, Any]]:
        params = {"device_identifier": device_identifier} if device_identifier else None
        res = self._request_json("GET", "/devices/me", params=params, max_retries=1)
        return res if isinstance(res, list) else []

    def get_agent_latest_version(self, current_version: str) -> dict[str, Any]:
        return self._request_json(
            "GET",
            "/agent/version",
            params={"current_version": current_version},
            max_retries=1,
        )

    def report_update_status(
        self,
        *,
        device_identifier: str,
        installed_version: str,
        target_version: str | None,
        state: str,
        error_message: str | None = None,
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/update-status",
            json_body={
                "device_identifier": device_identifier,
                "installed_version": installed_version,
                "target_version": target_version,
                "state": state,
                "error_message": error_message,
            },
            max_retries=1,
        )

    def download_verified_installer(
        self,
        *,
        release_id: str,
        dest_path: Path,
        expected_sha256: str | None = None,
    ) -> str:
        import hashlib

        url = f"{self._config.api_base}/agent/releases/{release_id}/download"
        try:
            with self._lock, self._new_client() as client:
                resp = client.get(url, headers=self._headers())
            if resp.status_code >= 400:
                raise self._extract_error(resp)
            raw = resp.content
        except AgentApiError:
            raise
        except (httpx.TimeoutException, httpx.ConnectError, httpx.RequestError) as exc:
            raise AgentApiError(
                f"Download failed ({exc.__class__.__name__}).",
                code="NETWORK_UNAVAILABLE",
                is_network_error=True,
            ) from exc

        actual_sha = hashlib.sha256(raw).hexdigest()
        server_hdr_sha = resp.headers.get("X-Agent-SHA256")
        check_sha = (expected_sha256 or server_hdr_sha or "").strip().lower()
        if check_sha and actual_sha.lower() != check_sha:
            raise AgentApiError(
                "Installer integrity check (SHA-256) failed. Download aborted.",
                code="INSTALLER_CHECKSUM_MISMATCH",
            )
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        dest_path.write_bytes(raw)
        return actual_sha

    def get_policy(self) -> dict[str, Any]:
        return self._request_json("GET", "/agent/policy")

    def get_active_session(self) -> dict[str, Any] | None:
        return self._request_json("GET", "/sessions/active", max_retries=1)

    def start_work_session(
        self, *, device_identifier: str, application_name: str | None = None
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/sessions/start",
            json_body={
                "device_identifier": device_identifier,
                "application_name": application_name,
            },
            max_retries=1,
        )

    def end_work_session(
        self, *, session_id: str | None, device_identifier: str
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/sessions/end",
            json_body={
                "session_id": session_id,
                "device_identifier": device_identifier,
            },
            max_retries=1,
        )

    def start_break(
        self,
        *,
        session_id: str | None,
        device_identifier: str,
        break_type: str,
        reason: str | None = None,
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/sessions/break/start",
            json_body={
                "session_id": session_id,
                "device_identifier": device_identifier,
                "break_type": break_type,
                "reason": reason,
            },
            max_retries=1,
        )

    def end_break(
        self, *, session_id: str | None, device_identifier: str
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/sessions/break/end",
            json_body={
                "session_id": session_id,
                "device_identifier": device_identifier,
            },
            max_retries=1,
        )

    def get_breaks(self, session_id: str | None = None) -> list[dict[str, Any]]:
        params = {"session_id": session_id} if session_id else None
        res = self._request_json("GET", "/sessions/breaks", params=params, max_retries=1)
        return res if isinstance(res, list) else []

    def send_heartbeat(
        self,
        *,
        device_identifier: str,
        agent_version: str,
        current_session_id: str | None,
        connection_status: str,
        current_application: str | None,
        timestamp: datetime,
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/heartbeat",
            json_body={
                "device_identifier": device_identifier,
                "agent_version": agent_version,
                "current_session_id": current_session_id,
                "connection_status": connection_status,
                "current_application": current_application,
                "timestamp": timestamp.isoformat(),
            },
            max_retries=1,
        )

    def send_activity_event(
        self,
        *,
        device_identifier: str,
        session_id: str | None,
        event_type: str,
        occurred_at: datetime,
        duration_seconds: int = 0,
        idle_seconds: int = 0,
        application_name: str | None = None,
        client_event_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/activity-event",
            json_body={
                "device_identifier": device_identifier,
                "session_id": session_id,
                "event_type": event_type,
                "occurred_at": occurred_at.isoformat(),
                "duration_seconds": duration_seconds,
                "idle_seconds": idle_seconds,
                "application_name": application_name,
                "client_event_id": client_event_id,
            },
            max_retries=1,
        )

    def send_app_usage_batch(
        self,
        *,
        device_identifier: str,
        session_id: str | None,
        items: list[dict[str, Any]],
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/application-usage",
            json_body={
                "device_identifier": device_identifier,
                "session_id": session_id,
                "items": items,
            },
            max_retries=1,
        )

    def send_website_usage_batch(
        self,
        *,
        device_identifier: str,
        session_id: str | None,
        items: list[dict[str, Any]],
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/website-usage",
            json_body={
                "device_identifier": device_identifier,
                "session_id": session_id,
                "items": items,
            },
            max_retries=1,
        )

    def sync_offline_events(
        self,
        *,
        device_identifier: str,
        events: list[dict[str, Any]],
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/sync-events",
            json_body={
                "device_identifier": device_identifier,
                "events": events,
            },
            max_retries=1,
        )

    def upload_screenshot(
        self,
        *,
        file_path: Path,
        device_identifier: str,
        session_id: str,
        captured_at: str,
        active_application: str | None,
        client_event_id: str,
    ) -> dict[str, Any]:
        url = f"{self._config.api_base}/agent/screenshots"
        raw = file_path.read_bytes()
        mime = (
            "image/jpeg"
            if file_path.suffix.lower() in (".jpg", ".jpeg") or raw.startswith(b"\xff\xd8\xff")
            else "image/png"
        )
        data = {
            "device_identifier": device_identifier,
            "session_id": session_id,
            "captured_at": captured_at,
            "client_event_id": client_event_id,
        }
        if active_application:
            data["active_application"] = active_application

        try:
            with self._lock, self._new_client() as client:
                resp = client.post(
                    url,
                    data=data,
                    files={"file": (file_path.name, raw, mime)},
                    headers=self._headers(),
                )
            if resp.status_code >= 400:
                raise self._extract_error(resp)
            return resp.json()
        except AgentApiError:
            raise
        except (httpx.TimeoutException, httpx.ConnectError, httpx.RequestError) as exc:
            raise AgentApiError(
                f"Server unreachable ({exc.__class__.__name__}).",
                code="NETWORK_UNAVAILABLE",
                is_network_error=True,
            ) from exc

    def get_screenshot_upload_status(self, limit: int = 20) -> dict[str, Any]:
        return self._request_json(
            "GET",
            "/agent/screenshots/upload-status",
            params={"limit": limit},
            max_retries=1,
        )

    def get_agent_tasks(self) -> list[dict[str, Any]]:
        data = self._request_json("GET", "/agent/tasks", max_retries=1)
        return list(data) if isinstance(data, list) else []

    def sync_task_time_entries(
        self,
        *,
        device_identifier: str,
        entries: list[dict[str, Any]],
    ) -> dict[str, Any]:
        return self._request_json(
            "POST",
            "/agent/task-time-entries",
            json_body={
                "device_identifier": device_identifier,
                "entries": entries,
            },
            max_retries=2,
        )
