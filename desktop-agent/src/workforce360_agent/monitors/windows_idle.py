import ctypes
from ctypes import wintypes
import os
from dataclasses import dataclass
from typing import Callable


class _LastInputInfo(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.UINT),
        ("dwTime", wintypes.DWORD),
    ]


def get_windows_idle_milliseconds() -> int:
    """Query Windows GetLastInputInfo for OS-level inactivity duration (zero keylogging)."""
    if os.name != "nt":
        return 0
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    kernel32.GetTickCount64.restype = ctypes.c_ulonglong

    info = _LastInputInfo()
    info.cbSize = ctypes.sizeof(_LastInputInfo)
    if not user32.GetLastInputInfo(ctypes.byref(info)):
        return 0

    now_ticks = int(kernel32.GetTickCount64()) & 0xFFFFFFFF
    elapsed_ms = (now_ticks - int(info.dwTime)) & 0xFFFFFFFF
    return max(0, elapsed_ms)


@dataclass(frozen=True)
class IdlePollResult:
    is_idle: bool
    os_idle_seconds: int
    transitioned: bool
    previous_state_duration_seconds: int


class WindowsIdleDetector:
    """Tracks OS-provided Active <-> Idle transitions using configurable idle threshold."""

    def __init__(
        self,
        idle_ms_provider: Callable[[], int] = get_windows_idle_milliseconds,
    ) -> None:
        self._provider = idle_ms_provider
        self.is_idle: bool = False
        self._state_seconds: int = 0

    def reset(self) -> None:
        self.is_idle = False
        self._state_seconds = 0

    def poll(self, idle_threshold_seconds: int, step_seconds: int = 1) -> IdlePollResult:
        idle_ms = max(0, self._provider())
        os_idle_sec = idle_ms // 1000
        if idle_threshold_seconds <= 0:
            next_idle = False
        else:
            next_idle = os_idle_sec >= idle_threshold_seconds

        transitioned = next_idle != self.is_idle
        prev_duration = self._state_seconds
        if transitioned:
            self.is_idle = next_idle
            self._state_seconds = step_seconds
        else:
            self._state_seconds += step_seconds

        return IdlePollResult(
            is_idle=self.is_idle,
            os_idle_seconds=os_idle_sec,
            transitioned=transitioned,
            previous_state_duration_seconds=prev_duration,
        )
