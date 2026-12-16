from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Callable

from PySide6.QtCore import QBuffer, QIODevice
from PySide6.QtGui import QGuiApplication

from workforce360_agent.monitors.windows_apps import (
    ForegroundAppSample,
    is_privacy_excluded,
)


@dataclass(frozen=True)
class ScreenshotCaptureOutcome:
    captured: bool
    skipped_reason: str | None = None
    file_path: Path | None = None
    captured_at: datetime | None = None
    active_application: str | None = None
    image_format: str = "png"
    file_size_bytes: int = 0


def capture_primary_screen_bytes(
    image_format: str = "jpeg",
    quality: int = 75,
) -> bytes | None:
    """Capture primary desktop using Qt GUI screen grabber with configurable JPEG/PNG compression."""
    screen = QGuiApplication.primaryScreen()
    if screen is None:
        return None
    pixmap = screen.grabWindow(0)
    if pixmap.isNull():
        return None
    fmt_clean = "JPEG" if image_format.lower() in ("jpg", "jpeg") else "PNG"
    q_val = max(30, min(95, int(quality))) if fmt_clean == "JPEG" else -1
    buf = QBuffer()
    buf.open(QIODevice.OpenModeFlag.WriteOnly)
    ok = pixmap.save(buf, fmt_clean, q_val)
    buf.close()
    if not ok:
        return None
    return bytes(buf.data())


def capture_primary_screen_png_bytes() -> bytes | None:
    return capture_primary_screen_bytes(image_format="png")


class ScreenshotMonitor:
    """Policy-controlled visible screenshot monitor with privacy exclusions and compression."""

    def __init__(
        self,
        staging_dir: Path,
        screen_capturer: Callable[..., bytes | None] | None = None,
    ) -> None:
        self._staging_dir = staging_dir
        self._capturer = screen_capturer

    def _capture_raw(self, image_format: str, image_quality: int) -> bytes | None:
        if self._capturer is not None:
            try:
                return self._capturer(image_format=image_format, quality=image_quality)
            except TypeError:
                return self._capturer()
        return capture_primary_screen_bytes(
            image_format=image_format, quality=image_quality
        )

    def attempt_capture(
        self,
        *,
        session_active: bool,
        screenshots_enabled: bool,
        privacy_paused: bool,
        foreground_sample: ForegroundAppSample | None,
        excluded_keywords: list[str],
        client_event_id: str,
        image_format: str = "jpeg",
        image_quality: int = 75,
        now: datetime | None = None,
    ) -> ScreenshotCaptureOutcome:
        ts = now or datetime.now(UTC)

        if not session_active:
            return ScreenshotCaptureOutcome(
                captured=False, skipped_reason="No active work session."
            )
        if not screenshots_enabled:
            return ScreenshotCaptureOutcome(
                captured=False, skipped_reason="Screenshots disabled by policy."
            )
        if privacy_paused:
            return ScreenshotCaptureOutcome(
                captured=False, skipped_reason="Paused by employee privacy toggle."
            )
        if is_privacy_excluded(foreground_sample, excluded_keywords):
            return ScreenshotCaptureOutcome(
                captured=False,
                skipped_reason="Protected privacy/login application excluded.",
            )

        raw_bytes = self._capture_raw(image_format, image_quality)
        if not raw_bytes:
            return ScreenshotCaptureOutcome(
                captured=False, skipped_reason="Primary screen unavailable."
            )

        is_png = raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
        actual_fmt = "png" if is_png else "jpeg"
        ext = "png" if is_png else "jpg"

        self._staging_dir.mkdir(parents=True, exist_ok=True)
        out_path = self._staging_dir / f"{client_event_id}.{ext}"
        out_path.write_bytes(raw_bytes)

        return ScreenshotCaptureOutcome(
            captured=True,
            file_path=out_path,
            captured_at=ts,
            active_application=(
                foreground_sample.application_name if foreground_sample else None
            ),
            image_format=actual_fmt,
            file_size_bytes=len(raw_bytes),
        )
