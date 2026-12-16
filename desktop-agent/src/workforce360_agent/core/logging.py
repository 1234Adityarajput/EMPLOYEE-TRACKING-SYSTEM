import logging
from collections import deque


class MemoryRingLogHandler(logging.Handler):
    """Thread-safe ring buffer handler feeding the desktop Diagnostics console."""

    def __init__(self, capacity: int = 200) -> None:
        super().__init__()
        self._records: deque[str] = deque(maxlen=capacity)

    def emit(self, record: logging.LogRecord) -> None:
        formatted = self.format(record)
        self._records.append(formatted)

    def snapshot(self) -> list[str]:
        return list(self._records)


_ring_handler: MemoryRingLogHandler | None = None


def configure_agent_logging() -> MemoryRingLogHandler:
    """Initialize stdout and in-memory ring buffer logging for the desktop agent."""
    global _ring_handler
    if _ring_handler is not None:
        return _ring_handler

    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
        datefmt="%H:%M:%S",
    )

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)

    ring_handler = MemoryRingLogHandler(capacity=250)
    ring_handler.setFormatter(formatter)

    root_logger = logging.getLogger("workforce360_agent")
    root_logger.setLevel(logging.INFO)
    root_logger.addHandler(stream_handler)
    root_logger.addHandler(ring_handler)
    root_logger.propagate = False

    _ring_handler = ring_handler
    return ring_handler
