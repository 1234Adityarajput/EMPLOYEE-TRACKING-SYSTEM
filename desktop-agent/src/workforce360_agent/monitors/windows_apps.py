import ctypes
from ctypes import wintypes
import os
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Callable


_DISPLAY_NAME_MAP: dict[str, str] = {
    "code.exe": "Visual Studio Code",
    "cursor.exe": "Cursor IDE",
    "pycharm64.exe": "PyCharm",
    "idea64.exe": "IntelliJ IDEA",
    "msedge.exe": "Microsoft Edge",
    "chrome.exe": "Google Chrome",
    "firefox.exe": "Mozilla Firefox",
    "explorer.exe": "Windows Explorer",
    "windowsterminal.exe": "Windows Terminal",
    "powershell.exe": "Windows PowerShell",
    "pwsh.exe": "PowerShell",
    "cmd.exe": "Command Prompt",
    "slack.exe": "Slack",
    "ms-teams.exe": "Microsoft Teams",
    "teams.exe": "Microsoft Teams",
    "zoom.exe": "Zoom",
    "outlook.exe": "Microsoft Outlook",
    "excel.exe": "Microsoft Excel",
    "winword.exe": "Microsoft Word",
    "postman.exe": "Postman",
    "figma.exe": "Figma",
    "spotify.exe": "Spotify",
    "discord.exe": "Discord",
    "notepad.exe": "Notepad",
}


@dataclass(frozen=True)
class ForegroundAppSample:
    application_name: str
    executable_name: str
    window_title_for_privacy_check: str
    process_id: int | None = None


@dataclass(frozen=True)
class CompletedAppSegment:
    application_name: str
    executable_name: str
    started_at: datetime
    ended_at: datetime
    duration_seconds: int
    process_id: int | None = None


def _normalize_app_name(exe_name: str) -> str:
    lower = exe_name.lower()
    if lower in _DISPLAY_NAME_MAP:
        return _DISPLAY_NAME_MAP[lower]
    stem = Path(exe_name).stem.replace("_", " ").replace("-", " ").strip()
    return stem.title() if stem else "Desktop Application"


def get_windows_foreground_app() -> ForegroundAppSample | None:
    """Read active foreground executable name via Windows API without recording typed content."""
    if os.name != "nt":
        return None
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32

    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None

    pid = wintypes.DWORD(0)
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if not pid.value:
        return None

    # PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    handle = kernel32.OpenProcess(0x1000, False, pid.value)
    exe_name = ""
    if handle:
        try:
            buf = ctypes.create_unicode_buffer(512)
            size = wintypes.DWORD(512)
            if kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
                exe_name = Path(buf.value).name
        finally:
            kernel32.CloseHandle(handle)

    if not exe_name:
        return None

    # Read title solely in memory to check privacy keywords before screenshots (never persisted/sent)
    title_buf = ctypes.create_unicode_buffer(256)
    user32.GetWindowTextW(hwnd, title_buf, 256)

    return ForegroundAppSample(
        application_name=_normalize_app_name(exe_name),
        executable_name=exe_name.lower(),
        window_title_for_privacy_check=title_buf.value or "",
        process_id=int(pid.value),
    )


def is_privacy_excluded(
    sample: ForegroundAppSample | None, excluded_keywords: list[str]
) -> bool:
    if sample is None or not excluded_keywords:
        return False
    haystack = (
        f"{sample.application_name} {sample.executable_name} "
        f"{sample.window_title_for_privacy_check}"
    ).lower()
    return any(kw.strip().lower() in haystack for kw in excluded_keywords if kw.strip())


class WindowsForegroundAppTracker:
    """Aggregates time spent in each foreground application without capturing content."""

    def __init__(
        self,
        sampler: Callable[[], ForegroundAppSample | None] = get_windows_foreground_app,
    ) -> None:
        self._sampler = sampler
        self.current_sample: ForegroundAppSample | None = None
        self._segment_started_at: datetime | None = None

    def reset(self) -> None:
        self.current_sample = None
        self._segment_started_at = None

    def poll(self, now: datetime | None = None) -> CompletedAppSegment | None:
        ts = now or datetime.now(UTC)
        sample = self._sampler()
        if sample is None:
            return None

        if self.current_sample is None or self._segment_started_at is None:
            self.current_sample = sample
            self._segment_started_at = ts
            return None

        if sample.executable_name != self.current_sample.executable_name:
            duration = max(1, int((ts - self._segment_started_at).total_seconds()))
            finished = CompletedAppSegment(
                application_name=self.current_sample.application_name,
                executable_name=self.current_sample.executable_name,
                started_at=self._segment_started_at,
                ended_at=ts,
                duration_seconds=duration,
                process_id=self.current_sample.process_id,
            )
            self.current_sample = sample
            self._segment_started_at = ts
            return finished

        return None

    def flush(self, now: datetime | None = None) -> CompletedAppSegment | None:
        if self.current_sample is None or self._segment_started_at is None:
            return None
        ts = now or datetime.now(UTC)
        duration = int((ts - self._segment_started_at).total_seconds())
        if duration < 1:
            return None
        segment = CompletedAppSegment(
            application_name=self.current_sample.application_name,
            executable_name=self.current_sample.executable_name,
            started_at=self._segment_started_at,
            ended_at=ts,
            duration_seconds=duration,
            process_id=self.current_sample.process_id,
        )
        self._segment_started_at = ts
        return segment
