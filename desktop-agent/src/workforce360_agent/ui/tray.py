from PySide6.QtCore import Qt, Signal
from PySide6.QtGui import QAction, QColor, QFont, QIcon, QPainter, QPixmap
from PySide6.QtWidgets import QMenu, QSystemTrayIcon, QWidget


def create_agent_icon(accent_hex: str = "#8b5cf6") -> QIcon:
    """Render a crisp programmatic Workforce360 badge icon."""
    pixmap = QPixmap(64, 64)
    pixmap.fill(Qt.GlobalColor.transparent)

    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    painter.setBrush(QColor("#18181b"))
    painter.setPen(QColor(accent_hex))
    painter.drawRoundedRect(4, 4, 56, 56, 12, 12)

    painter.setPen(QColor("#f4f4f5"))
    font = QFont("Segoe UI", 20, QFont.Weight.Bold)
    painter.setFont(font)
    painter.drawText(pixmap.rect(), Qt.AlignmentFlag.AlignCenter, "W3")
    painter.end()
    return QIcon(pixmap)


class AgentTrayIcon(QSystemTrayIcon):
    """System tray indicator ensuring visible employee awareness while minimized."""

    open_requested = Signal()
    health_check_requested = Signal()
    quit_requested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(create_agent_icon(), parent)
        self.setToolTip("Workforce360 Agent — Tracking Inactive")

        menu = QMenu(parent)
        self._status_action = QAction("Status: Tracking Inactive", menu)
        self._status_action.setEnabled(False)

        show_action = QAction("Open Workforce360 Agent", menu)
        show_action.triggered.connect(self.open_requested.emit)

        probe_action = QAction("Test Backend Connectivity", menu)
        probe_action.triggered.connect(self.health_check_requested.emit)

        quit_action = QAction("Exit Agent", menu)
        quit_action.triggered.connect(self.quit_requested.emit)

        menu.addAction(self._status_action)
        menu.addSeparator()
        menu.addAction(show_action)
        menu.addAction(probe_action)
        menu.addSeparator()
        menu.addAction(quit_action)

        self.setContextMenu(menu)
        self.activated.connect(self._on_activated)

    def update_status(self, work_status: str, offline: bool) -> None:
        labels = {
            "active": ("Tracking Active", "#10b981"),
            "idle": ("Idle Detected", "#f59e0b"),
            "on_break": ("On Break (Paused)", "#f59e0b"),
            "offline": ("Offline", "#ef4444"),
            "not_started": ("Tracking Inactive", "#8b5cf6"),
        }
        text, color = labels.get(work_status, ("Tracking Inactive", "#8b5cf6"))
        if offline and work_status in ("active", "idle"):
            text = f"{text} · Offline Queue"
        self.setIcon(create_agent_icon(color))
        self.setToolTip(f"Workforce360 Agent — {text}")
        self._status_action.setText(f"Status: {text}")

    def show_notification(self, title: str, message: str) -> None:
        self.showMessage(title, message, QSystemTrayIcon.MessageIcon.Information, 4000)

    def _on_activated(self, reason: QSystemTrayIcon.ActivationReason) -> None:
        if reason in (
            QSystemTrayIcon.ActivationReason.Trigger,
            QSystemTrayIcon.ActivationReason.DoubleClick,
        ):
            self.open_requested.emit()
