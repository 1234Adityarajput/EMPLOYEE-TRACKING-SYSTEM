from PySide6.QtCore import Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QMessageBox,
    QPlainTextEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from workforce360_agent.core.config import AgentConfig, DeviceIdentity
from workforce360_agent.core.logging import get_agent_log_path
from workforce360_agent.services.agent_controller import AgentStateSnapshot


class SettingsView(QWidget):
    """Agent settings, device registration info, updates, privacy policy, logs, and logout."""

    autostart_toggled = Signal(bool)
    notifications_toggled = Signal(bool)
    health_check_requested = Signal()
    check_updates_requested = Signal()
    install_update_requested = Signal()
    refresh_logs_requested = Signal()
    logout_requested = Signal()

    def __init__(
        self,
        config: AgentConfig,
        identity: DeviceIdentity,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._config = config
        self._identity = identity
        self._has_active_session = False
        self._build_ui()

    def _build_ui(self) -> None:
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(12)

        # Device & Backend Card
        info_card = QFrame()
        info_card.setObjectName("Card")
        grid = QGridLayout(info_card)
        grid.setContentsMargins(16, 14, 16, 14)
        grid.setSpacing(8)

        grid.addWidget(QLabel("WORKSPACE SERVER"), 0, 0)
        self._api_lbl = QLabel(self._config.api_base)
        grid.addWidget(self._api_lbl, 0, 1)
        probe_btn = QPushButton("Test Connection")
        probe_btn.setObjectName("SecondaryButton")
        probe_btn.clicked.connect(self.health_check_requested.emit)
        grid.addWidget(probe_btn, 0, 2)

        grid.addWidget(QLabel("AGENT VERSION"), 1, 0)
        self._ver_lbl = QLabel(f"v{self._config.agent_version} ({self._config.environment}) · Windows")
        grid.addWidget(self._ver_lbl, 1, 1)
        update_btns = QHBoxLayout()
        self._check_upd_btn = QPushButton("Check Updates")
        self._check_upd_btn.setObjectName("SecondaryButton")
        self._check_upd_btn.clicked.connect(self.check_updates_requested.emit)
        self._install_upd_btn = QPushButton("Download Update")
        self._install_upd_btn.setObjectName("PrimaryButton")
        self._install_upd_btn.setEnabled(False)
        self._install_upd_btn.clicked.connect(self.install_update_requested.emit)
        update_btns.addWidget(self._check_upd_btn)
        update_btns.addWidget(self._install_upd_btn)
        grid.addLayout(update_btns, 1, 2)

        grid.addWidget(QLabel("WINDOWS DEVICE"), 2, 0)
        self._dev_lbl = QLabel(f"{self._identity.hostname} ({self._identity.os_name} {self._identity.os_version})")
        grid.addWidget(self._dev_lbl, 2, 1, 1, 2)

        grid.addWidget(QLabel("LOCAL CACHE & LOGS"), 3, 0)
        grid.addWidget(QLabel(f"{self._config.local_db_path}  |  Log: {get_agent_log_path()}"), 3, 1, 1, 2)
        layout.addWidget(info_card)

        # Preferences & Privacy Card
        pref_card = QFrame()
        pref_card.setObjectName("Card")
        pref_layout = QVBoxLayout(pref_card)
        pref_layout.setContentsMargins(16, 14, 16, 14)
        pref_layout.setSpacing(8)

        pref_title = QLabel("PREFERENCES & TRANSPARENCY")
        pref_title.setObjectName("CardLabel")
        pref_layout.addWidget(pref_title)

        self._autostart_cb = QCheckBox("Start Workforce360 Agent automatically when signing into Windows")
        self._autostart_cb.toggled.connect(self.autostart_toggled.emit)
        self._notif_cb = QCheckBox("Show desktop tray notifications for work sessions, breaks, and sync")
        self._notif_cb.toggled.connect(self.notifications_toggled.emit)
        pref_layout.addWidget(self._autostart_cb)
        pref_layout.addWidget(self._notif_cb)

        privacy_note = QLabel(
            "Privacy Guarantee: Workforce360 uses Windows OS idle timers and active executable metadata only during "
            "authorized work sessions. Keystrokes, clipboard contents, passwords, webcam, and microphone are NEVER captured."
        )
        privacy_note.setObjectName("MutedText")
        privacy_note.setWordWrap(True)
        pref_layout.addWidget(privacy_note)
        layout.addWidget(pref_card)

        # Diagnostics Console
        log_card = QFrame()
        log_card.setObjectName("Card")
        log_layout = QVBoxLayout(log_card)
        log_layout.setContentsMargins(14, 12, 14, 12)
        log_hdr_row = QHBoxLayout()
        log_lbl = QLabel("AGENT DIAGNOSTICS LOG")
        log_lbl.setObjectName("CardLabel")
        refresh_btn = QPushButton("Refresh")
        refresh_btn.setObjectName("SecondaryButton")
        refresh_btn.clicked.connect(self.refresh_logs_requested.emit)
        log_hdr_row.addWidget(log_lbl)
        log_hdr_row.addStretch(1)
        log_hdr_row.addWidget(refresh_btn)

        self._log_console = QPlainTextEdit()
        self._log_console.setObjectName("LogConsole")
        self._log_console.setReadOnly(True)
        log_layout.addLayout(log_hdr_row)
        log_layout.addWidget(self._log_console, 1)
        layout.addWidget(log_card, 1)

        # Footer Logout
        footer = QHBoxLayout()
        footer.addStretch(1)
        logout_btn = QPushButton("Log Out")
        logout_btn.setObjectName("DangerButton")
        logout_btn.clicked.connect(self._on_logout_clicked)
        footer.addWidget(logout_btn)
        layout.addLayout(footer)

    def _on_logout_clicked(self) -> None:
        if self._has_active_session:
            ans = QMessageBox.question(
                self,
                "Active Work Session",
                "Logging out will disconnect this desktop app while your active work session remains open unless stopped first. Continue logout?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                QMessageBox.StandardButton.No,
            )
            if ans != QMessageBox.StandardButton.Yes:
                return
        self.logout_requested.emit()

    def apply_state(self, s: AgentStateSnapshot) -> None:
        self._has_active_session = s.session_id is not None and s.work_status != "not_started"
        cred_tag = "Credential Verified" if s.device_credential_loaded else "No Credential"
        self._dev_lbl.setText(
            f"{s.device_name} | ID: {s.device_identifier} | Approval: {s.device_approval_status} | {cred_tag}"
        )
        self._ver_lbl.setText(
            f"v{self._config.agent_version} ({self._config.environment}) · {s.update_status_text}"
        )
        self._install_upd_btn.setEnabled(bool(s.update_available and s.recommended_release_id))
        self._autostart_cb.blockSignals(True)
        self._autostart_cb.setChecked(s.autostart_enabled)
        self._autostart_cb.blockSignals(False)

        self._notif_cb.blockSignals(True)
        self._notif_cb.setChecked(s.notifications_enabled)
        self._notif_cb.blockSignals(False)

    def set_logs(self, lines: list[str]) -> None:
        self._log_console.setPlainText("\n".join(lines))
