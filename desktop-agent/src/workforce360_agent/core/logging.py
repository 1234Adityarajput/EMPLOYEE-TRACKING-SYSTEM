import logging
import re
from collections import deque
from logging.handlers import RotatingFileHandler
from pathlib import Path

from workforce360_agent.core.config import get_app_data_dir

_SECRET_PATTERNS = (
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE),
    re.compile(r"(wf360_dev_)[A-Za-z0-9\-._~+/]+"),
    re.compile(r'("?(?:password|refresh_token|access_token|device_credential)"?\s*[:=]\s*"?)[^\s",}]+', re.IGNORECASE),
)


class SecretMaskingFilter(logging.Filter):
    """Scrub JWT tokens, device credentials, and passwords from diagnostic and file logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        for pat in _SECRET_PATTERNS:
            msg = pat.sub(r"\1[REDACTED]", msg)
        record.msg = msg
        record.args = ()
        return True


class MemoryRingLogHandler(logging.Handler):
    """Thread-safe ring buffer handler feeding the desktop Diagnostics console."""

    def __init__(self, capacity: int = 250) -> None:
        super().__init__()
        self._records: deque[str] = deque(maxlen=capacity)

    def emit(self, record: logging.LogRecord) -> None:
        formatted = self.format(record)
        self._records.append(formatted)

    def snapshot(self) -> list[str]:
        return list(self._records)


_ring_handler: MemoryRingLogHandler | None = None
_log_file_path: Path | None = None


def get_agent_log_path() -> Path:
    if _log_file_path is not None:
        return _log_file_path
    return get_app_data_dir() / "logs" / "workforce360_agent.log"


def configure_agent_logging(log_dir: Path | None = None) -> MemoryRingLogHandler:
    """Initialize redacted stdout, rotating file log, and ring buffer logging."""
    global _ring_handler, _log_file_path
    if _ring_handler is not None:
        return _ring_handler

    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    mask_filter = SecretMaskingFilter()

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    stream_handler.addFilter(mask_filter)

    ring_handler = MemoryRingLogHandler(capacity=300)
    ring_handler.setFormatter(formatter)
    ring_handler.addFilter(mask_filter)

    root_logger = logging.getLogger("workforce360_agent")
    root_logger.setLevel(logging.INFO)
    root_logger.addHandler(stream_handler)
    root_logger.addHandler(ring_handler)

    try:
        target_dir = log_dir or (get_app_data_dir() / "logs")
        target_dir.mkdir(parents=True, exist_ok=True)
        _log_file_path = target_dir / "workforce360_agent.log"
        file_handler = RotatingFileHandler(
            _log_file_path,
            maxBytes=2 * 1024 * 1024,
            backupCount=5,
            encoding="utf-8",
        )
        file_handler.setFormatter(formatter)
        file_handler.addFilter(mask_filter)
        root_logger.addHandler(file_handler)
    except OSError:
        pass

    root_logger.propagate = False
    _ring_handler = ring_handler
    return ring_handler
