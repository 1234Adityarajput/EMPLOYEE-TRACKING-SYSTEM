import logging
import os
import subprocess

from PySide6.QtCore import QTimer
from PySide6.QtGui import QCloseEvent
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QMessageBox,
    QPushButton,
    QStackedWidget,
    QSystemTrayIcon,
    QVBoxLayout,
    QWidget,
)

from workforce360_agent.api.client import BackendClient, HealthCheckResult
from workforce360_agent.core.config import AgentConfig, DeviceIdentity
from workforce360_agent.core.logging import MemoryRingLogHandler
from workforce360_agent.services.agent_controller import AgentController, AgentStateSnapshot
from workforce360_agent.storage.local_store import LocalStore
from workforce360_agent.ui.dashboard_view import DashboardView
from workforce360_agent.ui.login_view import LoginView
from workforce360_agent.ui.settings_view import SettingsView
from workforce360_agent.ui.tray import AgentTrayIcon, create_agent_icon

logger = logging.getLogger("workforce360_agent.ui")


class MainWindow(QMainWindow):
    """Workforce360 Windows Desktop Agent Main Application Window."""

    def __init__(
        self,
        config: AgentConfig,
        identity: DeviceIdentity,
        client: BackendClient,
        local_store: LocalStore,
        ring_handler: MemoryRingLogHandler,
        tray: AgentTrayIcon | None = None,
    ) -> None:
        super().__init__()
        self._config = config
        self._identity = identity
        self._ring_handler = ring_handler
        self._tray = tray
        self._force_exit = False
        self._minimized_notice_shown = False

        self.controller = AgentController(
            config=config,
            identity=identity,
            client=client,
            local_store=local_store,
        )

        self.setWindowTitle("Workforce360 Employee Tracker")
        self.setWindowIcon(create_agent_icon())
        self.resize(1060, 780)
        self.setMinimumSize(880, 620)

        self._build_ui()
        self._wire_signals()

        restored = self.controller.try_restore_authentication()
        self._outer_stack.setCurrentIndex(1 if restored else 0)
        QTimer.singleShot(80, self.trigger_health_check)

    def _build_ui(self) -> None:
        self._outer_stack = QStackedWidget()
        self._outer_stack.setObjectName("CentralRoot")
        self.setCentralWidget(self._outer_stack)

        # Page 0: Login View
        self._login_view = LoginView(
            api_base=self._config.api_base,
            remembered_email=self.controller.get_remembered_email(),
        )
        self._outer_stack.addWidget(self._login_view)

        # Page 1: Authenticated Shell (Sidebar + Content Stack)
        shell = QWidget()
        shell.setObjectName("CentralRoot")
        shell_layout = QHBoxLayout(shell)
        shell_layout.setContentsMargins(0, 0, 0, 0)
        shell_layout.setSpacing(0)

        sidebar = QFrame()
        sidebar.setObjectName("Sidebar")
        sidebar.setFixedWidth(210)
        side_layout = QVBoxLayout(sidebar)
        side_layout.setContentsMargins(14, 18, 14, 16)
        side_layout.setSpacing(6)

        brand_title = QLabel("Workforce360")
        brand_title.setObjectName("BrandTitle")
        brand_sub = QLabel(f"Windows Agent · v{self._config.agent_version}")
        brand_sub.setObjectName("BrandSubtitle")
        side_layout.addWidget(brand_title)
        side_layout.addWidget(brand_sub)
        side_layout.addSpacing(16)

        self._nav_buttons: list[QPushButton] = []
        for idx, label in enumerate(("Employee Dashboard", "Settings & Logs")):
            btn = QPushButton(label)
            btn.setObjectName("NavButton")
            btn.setProperty("active", "true" if idx == 0 else "false")
            btn.clicked.connect(lambda _=False, i=idx: self._switch_app_page(i))
            self._nav_buttons.append(btn)
            side_layout.addWidget(btn)

        side_layout.addStretch(1)
        self._side_status_pill = QLabel("Tracking Inactive")
        self._side_status_pill.setObjectName("StatusPillPurple")
        side_layout.addWidget(self._side_status_pill)
        shell_layout.addWidget(sidebar)

        right_col = QVBoxLayout()
        right_col.setContentsMargins(0, 0, 0, 0)
        right_col.setSpacing(0)

        top_bar = QFrame()
        top_bar.setObjectName("TopBar")
        top_bar.setFixedHeight(54)
        top_layout = QHBoxLayout(top_bar)
        top_layout.setContentsMargins(20, 0, 20, 0)
        self._top_title = QLabel("Employee Dashboard")
        self._top_title.setStyleSheet("font-size: 14px; font-weight: 600; color: #fafafa;")
        self._top_env_pill = QLabel(self._config.environment.upper())
        self._top_env_pill.setObjectName("StatusPillPurple")
        top_layout.addWidget(self._top_title)
        top_layout.addStretch(1)
        top_layout.addWidget(self._top_env_pill)
        right_col.addWidget(top_bar)

        self._app_stack = QStackedWidget()
        body_wrap = QWidget()
        body_layout = QVBoxLayout(body_wrap)
        body_layout.setContentsMargins(20, 18, 20, 18)
        body_layout.addWidget(self._app_stack)
        right_col.addWidget(body_wrap, 1)

        self._dashboard_view = DashboardView()
        self._settings_view = SettingsView(self._config, self._identity)
        self._app_stack.addWidget(self._dashboard_view)
        self._app_stack.addWidget(self._settings_view)

        shell_layout.addLayout(right_col, 1)
        self._outer_stack.addWidget(shell)

    def _wire_signals(self) -> None:
        self._login_view.login_submitted.connect(self.controller.login)
        self._login_view.health_check_requested.connect(self.trigger_health_check)

        self._dashboard_view.start_work_requested.connect(self.controller.start_work)
        self._dashboard_view.stop_work_requested.connect(self.controller.stop_work)
        self._dashboard_view.start_break_requested.connect(self.controller.start_break)
        self._dashboard_view.end_break_requested.connect(self.controller.end_break)
        self._dashboard_view.privacy_pause_toggled.connect(
            self.controller.toggle_privacy_pause
        )
        self._dashboard_view.sync_requested.connect(self.controller.trigger_sync_now)
        self._dashboard_view.task_start_requested.connect(
            lambda tid, title, pid: self.controller.start_task_timer(
                tid, title, pid or None
            )
        )
        self._dashboard_view.task_pause_requested.connect(
            lambda: self.controller.pause_task_timer()
        )
        self._dashboard_view.task_resume_requested.connect(
            self.controller.resume_task_timer
        )
        self._dashboard_view.task_stop_requested.connect(
            self.controller.stop_task_timer
        )
        self._dashboard_view.tasks_refresh_requested.connect(
            self.controller.refresh_assigned_tasks
        )

        self._settings_view.autostart_toggled.connect(
            self.controller.set_autostart_preference
        )
        self._settings_view.notifications_toggled.connect(
            self.controller.set_notifications_enabled
        )
        self._settings_view.health_check_requested.connect(self.trigger_health_check)
        self._settings_view.check_updates_requested.connect(
            self.controller.check_for_updates
        )
        self._settings_view.install_update_requested.connect(
            self.controller.download_and_prepare_update
        )
        self._settings_view.refresh_logs_requested.connect(self._refresh_logs)
        self._settings_view.logout_requested.connect(self._handle_logout)

        self.controller.auth_succeeded.connect(self._on_auth_succeeded)
        self.controller.auth_failed.connect(self._login_view.set_error)
        self.controller.session_expired.connect(self._on_session_expired)
        self.controller.state_changed.connect(self._on_state_changed)
        self.controller.health_checked.connect(self._on_health_checked)
        self.controller.notify_user.connect(self._on_notify_user)
        self.controller.update_ready.connect(self._on_update_ready)

    def _switch_app_page(self, index: int) -> None:
        self._app_stack.setCurrentIndex(index)
        titles = ("Employee Dashboard", "Settings & Diagnostics")
        self._top_title.setText(titles[index])
        for idx, btn in enumerate(self._nav_buttons):
            btn.setProperty("active", "true" if idx == index else "false")
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        if index == 1:
            self._refresh_logs()

    def _on_auth_succeeded(self) -> None:
        self._login_view.set_loading(False)
        self._login_view.clear_password()
        self._switch_app_page(0)
        self._outer_stack.setCurrentIndex(1)

    def _on_session_expired(self, message: str) -> None:
        self._outer_stack.setCurrentIndex(0)
        self._login_view.set_error(message)
        self._show_and_focus()

    def _handle_logout(self) -> None:
        self.controller.logout()
        self._outer_stack.setCurrentIndex(0)
        self._login_view.set_error("")

    def _on_state_changed(self, state: AgentStateSnapshot) -> None:
        self._dashboard_view.apply_state(state)
        self._settings_view.apply_state(state)

        status_map = {
            "active": ("Tracking Active", "StatusPillOk"),
            "idle": ("Idle Detected", "StatusPillWarn"),
            "on_break": ("On Break", "StatusPillWarn"),
            "offline": ("Offline", "StatusPillError"),
            "not_started": ("Tracking Inactive", "StatusPillPurple"),
        }
        txt, style_id = status_map.get(
            state.work_status, ("Tracking Inactive", "StatusPillPurple")
        )
        self._side_status_pill.setText(txt)
        self._side_status_pill.setObjectName(style_id)
        self._side_status_pill.style().unpolish(self._side_status_pill)
        self._side_status_pill.style().polish(self._side_status_pill)

        if self._tray is not None:
            self._tray.update_status(state.work_status, state.offline_mode)

    def _on_health_checked(self, result: HealthCheckResult) -> None:
        detail = result.database_status if result.ok else (result.error_message or result.service_status)
        self._login_view.set_backend_status(result.ok, detail)

    def _on_notify_user(self, title: str, message: str) -> None:
        logger.info("%s: %s", title, message)
        if self._tray is not None:
            self._tray.show_notification(title, message)

    def _on_update_ready(self, installer_path: str, version: str) -> None:
        ans = QMessageBox.question(
            self,
            "Verified Windows Update Ready",
            f"Workforce360 Employee Tracker v{version} passed SHA-256 integrity verification.\n"
            f"Launch installer now?\n\n{installer_path}",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
        )
        if ans == QMessageBox.StandardButton.Yes and os.name == "nt":
            try:
                subprocess.Popen([installer_path])
            except OSError as exc:
                logger.warning("Failed to launch verified installer: %s", exc)

    def _refresh_logs(self) -> None:
        self._settings_view.set_logs(self._ring_handler.snapshot())

    def trigger_health_check(self) -> None:
        self.controller.check_backend_health()

    def attach_tray(self, tray: AgentTrayIcon) -> None:
        self._tray = tray

    def _show_and_focus(self) -> None:
        self.showNormal()
        self.raise_()
        self.activateWindow()

    def prepare_exit(self) -> None:
        self._force_exit = True
        self.close()

    def closeEvent(self, event: QCloseEvent) -> None:
        has_active_session = (
            self.controller.state.session_id is not None
            and self.controller.state.work_status != "not_started"
        )
        if not self._force_exit and has_active_session:
            ans = QMessageBox.question(
                self,
                "Close Workforce360 Employee Tracker",
                "A work session is still open. Closing this app will stop local desktop tracking and exit completely. Continue?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                QMessageBox.StandardButton.Yes,
            )
            if ans != QMessageBox.StandardButton.Yes:
                event.ignore()
                return

        self.controller._tick_timer.stop()
        if self._tray is not None:
            self._tray.hide()
        event.accept()
        super().closeEvent(event)
