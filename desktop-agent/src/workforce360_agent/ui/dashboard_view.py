from datetime import datetime

from PySide6.QtCore import Signal
from PySide6.QtWidgets import (
    QComboBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QListWidget,
    QMessageBox,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from workforce360_agent.services.agent_controller import AgentStateSnapshot


def _fmt_hms(seconds: int) -> str:
    s = max(0, int(seconds))
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{h:02d}:{m:02d}:{sec:02d}"


class DashboardView(QWidget):
    """Employee Dashboard with visible tracking indicator, timers, session and break controls."""

    start_work_requested = Signal()
    stop_work_requested = Signal()
    start_break_requested = Signal(str)
    end_break_requested = Signal()
    privacy_pause_toggled = Signal()
    sync_requested = Signal()
    task_start_requested = Signal(str, str, str)
    task_pause_requested = Signal()
    task_resume_requested = Signal()
    task_stop_requested = Signal()
    tasks_refresh_requested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._build_ui()

    def _build_ui(self) -> None:
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.Shape.NoFrame)
        scroll.setStyleSheet("QScrollArea { background: transparent; border: none; }")

        container = QWidget()
        container.setStyleSheet("background: transparent;")
        layout = QVBoxLayout(container)
        layout.setContentsMargins(0, 0, 6, 0)
        layout.setSpacing(12)
        scroll.setWidget(container)
        outer.addWidget(scroll)

        self._error_banner = QLabel("")
        self._error_banner.setObjectName("StatusPillError")
        self._error_banner.setWordWrap(True)
        self._error_banner.hide()
        layout.addWidget(self._error_banner)

        # Visible Transparency / Tracking Indicator Banner
        self._tracking_banner = QFrame()
        self._tracking_banner.setObjectName("BannerNotice")
        banner_layout = QHBoxLayout(self._tracking_banner)
        banner_layout.setContentsMargins(14, 10, 14, 10)
        self._banner_title = QLabel("Tracking Inactive")
        self._banner_title.setStyleSheet("color: #f4f4f5; font-weight: 600; font-size: 12px;")
        self._banner_desc = QLabel(
            "No work session running. Click Start Work to begin tracking."
        )
        self._banner_desc.setObjectName("MutedText")
        banner_text_col = QVBoxLayout()
        banner_text_col.setSpacing(2)
        banner_text_col.addWidget(self._banner_title)
        banner_text_col.addWidget(self._banner_desc)
        banner_layout.addLayout(banner_text_col, 1)

        self._privacy_btn = QPushButton("Pause Screenshots")
        self._privacy_btn.setObjectName("SecondaryButton")
        self._privacy_btn.clicked.connect(self.privacy_pause_toggled.emit)
        banner_layout.addWidget(self._privacy_btn)
        layout.addWidget(self._tracking_banner)

        # Employee & Device Header Card
        profile_card = QFrame()
        profile_card.setObjectName("Card")
        profile_grid = QGridLayout(profile_card)
        profile_grid.setContentsMargins(16, 14, 16, 14)
        profile_grid.setSpacing(10)

        self._emp_name_lbl = QLabel("Employee")
        self._emp_name_lbl.setObjectName("CardValue")
        self._emp_meta_lbl = QLabel("ID: --  |  Department: --")
        self._emp_meta_lbl.setObjectName("MutedText")
        self._device_lbl = QLabel("Device: --")
        self._device_lbl.setObjectName("MutedText")
        self._date_lbl = QLabel(datetime.now().strftime("%A, %b %d, %Y"))
        self._date_lbl.setObjectName("CardLabel")

        self._work_status_pill = QLabel("Not Started")
        self._work_status_pill.setObjectName("StatusPillPurple")
        self._conn_status_pill = QLabel("Online")
        self._conn_status_pill.setObjectName("StatusPillOk")

        profile_grid.addWidget(self._emp_name_lbl, 0, 0)
        profile_grid.addWidget(self._work_status_pill, 0, 1)
        profile_grid.addWidget(self._conn_status_pill, 0, 2)
        profile_grid.addWidget(self._emp_meta_lbl, 1, 0, 1, 2)
        profile_grid.addWidget(self._date_lbl, 1, 2)
        profile_grid.addWidget(self._device_lbl, 2, 0, 1, 3)
        layout.addWidget(profile_card)

        # Metric Timers Row (Session, Active, Idle, Break)
        timers_row = QHBoxLayout()
        timers_row.setSpacing(10)
        self._session_timer_lbl = self._make_timer_card(timers_row, "WORK SESSION", "00:00:00")
        self._active_timer_lbl = self._make_timer_card(timers_row, "ACTIVE TIME", "00:00:00")
        self._idle_timer_lbl = self._make_timer_card(timers_row, "IDLE TIME", "00:00:00")
        self._break_timer_lbl = self._make_timer_card(timers_row, "BREAK TIME", "00:00:00")
        layout.addLayout(timers_row)

        # Work Session & Break Controls Card
        controls_card = QFrame()
        controls_card.setObjectName("Card")
        controls_layout = QVBoxLayout(controls_card)
        controls_layout.setContentsMargins(16, 14, 16, 14)
        controls_layout.setSpacing(10)

        ctrl_title = QLabel("Work Session & Break Controls")
        ctrl_title.setObjectName("CardLabel")
        controls_layout.addWidget(ctrl_title)

        btn_row = QHBoxLayout()
        btn_row.setSpacing(8)
        self._start_work_btn = QPushButton("Start Work")
        self._start_work_btn.setObjectName("SuccessButton")
        self._start_work_btn.clicked.connect(self.start_work_requested.emit)

        self._stop_work_btn = QPushButton("Stop Work")
        self._stop_work_btn.setObjectName("DangerButton")
        self._stop_work_btn.clicked.connect(self._confirm_stop_work)

        self._break_combo = QComboBox()
        self._break_combo.addItem("Lunch Break", "lunch")
        self._break_combo.addItem("Tea Break", "tea")
        self._break_combo.addItem("Personal Break", "personal")
        self._break_combo.addItem("Other Break", "other")

        self._start_break_btn = QPushButton("Start Break")
        self._start_break_btn.setObjectName("WarnButton")
        self._start_break_btn.clicked.connect(
            lambda: self.start_break_requested.emit(str(self._break_combo.currentData()))
        )

        self._end_break_btn = QPushButton("End Break")
        self._end_break_btn.setObjectName("SuccessButton")
        self._end_break_btn.clicked.connect(self.end_break_requested.emit)

        btn_row.addWidget(self._start_work_btn)
        btn_row.addWidget(self._stop_work_btn)
        btn_row.addSpacing(8)
        btn_row.addWidget(self._break_combo)
        btn_row.addWidget(self._start_break_btn)
        btn_row.addWidget(self._end_break_btn)
        controls_layout.addLayout(btn_row)
        layout.addWidget(controls_card)

        # Active Task Time Tracking Card
        task_card = QFrame()
        task_card.setObjectName("Card")
        task_layout = QVBoxLayout(task_card)
        task_layout.setContentsMargins(14, 12, 14, 12)
        task_layout.setSpacing(8)

        task_hdr_row = QHBoxLayout()
        task_hdr = QLabel("TASK TIME TRACKING")
        task_hdr.setObjectName("CardLabel")
        self._task_timer_lbl = QLabel("00:00:00")
        self._task_timer_lbl.setStyleSheet(
            "color: #a78bfa; font-size: 16px; font-weight: 700; font-family: Consolas, monospace;"
        )
        self._task_status_lbl = QLabel("No active task timer")
        self._task_status_lbl.setObjectName("MutedText")
        task_hdr_row.addWidget(task_hdr)
        task_hdr_row.addSpacing(12)
        task_hdr_row.addWidget(self._task_status_lbl, 1)
        task_hdr_row.addWidget(self._task_timer_lbl)
        task_layout.addLayout(task_hdr_row)

        task_ctrl_row = QHBoxLayout()
        task_ctrl_row.setSpacing(8)
        self._task_combo = QComboBox()
        self._task_combo.addItem("Select assigned task...", "")
        self._task_refresh_btn = QPushButton("Refresh")
        self._task_refresh_btn.setObjectName("SecondaryButton")
        self._task_refresh_btn.clicked.connect(self.tasks_refresh_requested.emit)
        self._task_start_btn = QPushButton("Start Task")
        self._task_start_btn.setObjectName("SuccessButton")
        self._task_start_btn.clicked.connect(self._emit_task_start)
        self._task_pause_btn = QPushButton("Pause")
        self._task_pause_btn.setObjectName("WarnButton")
        self._task_pause_btn.clicked.connect(self.task_pause_requested.emit)
        self._task_resume_btn = QPushButton("Resume")
        self._task_resume_btn.setObjectName("SuccessButton")
        self._task_resume_btn.clicked.connect(self.task_resume_requested.emit)
        self._task_stop_btn = QPushButton("Stop Task")
        self._task_stop_btn.setObjectName("DangerButton")
        self._task_stop_btn.clicked.connect(self.task_stop_requested.emit)

        task_ctrl_row.addWidget(self._task_combo, 1)
        task_ctrl_row.addWidget(self._task_refresh_btn)
        task_ctrl_row.addWidget(self._task_start_btn)
        task_ctrl_row.addWidget(self._task_pause_btn)
        task_ctrl_row.addWidget(self._task_resume_btn)
        task_ctrl_row.addWidget(self._task_stop_btn)
        task_layout.addLayout(task_ctrl_row)
        layout.addWidget(task_card)

        # Bottom Split: Current App + Screenshots & Break History
        bottom_row = QHBoxLayout()
        bottom_row.setSpacing(12)

        activity_card = QFrame()
        activity_card.setObjectName("Card")
        activity_card.setMinimumHeight(250)
        act_layout = QVBoxLayout(activity_card)
        act_layout.setContentsMargins(14, 14, 14, 14)
        act_layout.setSpacing(8)
        act_hdr = QLabel("FOREGROUND APPLICATION & TELEMETRY")
        act_hdr.setObjectName("CardLabel")
        self._app_name_lbl = QLabel("No active foreground window recorded")
        self._app_name_lbl.setStyleSheet("color: #f4f4f5; font-size: 14px; font-weight: 600;")
        self._app_class_lbl = QLabel("Classification: Unclassified")
        self._app_class_lbl.setObjectName("MutedText")
        self._website_lbl = QLabel("Website Domain: None detected (domain-only when active)")
        self._website_lbl.setObjectName("MutedText")
        self._screenshot_status_lbl = QLabel("Screenshots: Inactive outside work session")
        self._screenshot_status_lbl.setObjectName("MutedText")
        self._sync_status_lbl = QLabel("Sync queue: 0 pending")
        self._sync_status_lbl.setObjectName("MutedText")
        self._app_summary_hdr = QLabel("DAILY APPLICATION SUMMARY")
        self._app_summary_hdr.setObjectName("CardLabel")
        self._app_summary_list = QListWidget()
        self._app_summary_list.setMinimumHeight(76)
        self._app_summary_list.setMaximumHeight(110)
        self._sync_btn = QPushButton("Synchronize Queue Now")
        self._sync_btn.setObjectName("SecondaryButton")
        self._sync_btn.clicked.connect(self.sync_requested.emit)
        act_layout.addWidget(act_hdr)
        act_layout.addWidget(self._app_name_lbl)
        act_layout.addWidget(self._app_class_lbl)
        act_layout.addWidget(self._website_lbl)
        act_layout.addWidget(self._screenshot_status_lbl)
        act_layout.addWidget(self._sync_status_lbl)
        act_layout.addWidget(self._app_summary_hdr)
        act_layout.addWidget(self._app_summary_list, 1)
        act_layout.addWidget(self._sync_btn)

        breaks_card = QFrame()
        breaks_card.setObjectName("Card")
        breaks_card.setMinimumHeight(250)
        brk_layout = QVBoxLayout(breaks_card)
        brk_layout.setContentsMargins(14, 14, 14, 14)
        brk_layout.setSpacing(6)
        brk_hdr = QLabel("RECENT BREAK HISTORY")
        brk_hdr.setObjectName("CardLabel")
        self._breaks_list = QListWidget()
        brk_layout.addWidget(brk_hdr)
        brk_layout.addWidget(self._breaks_list, 1)

        bottom_row.addWidget(activity_card, 1)
        bottom_row.addWidget(breaks_card, 1)
        layout.addLayout(bottom_row, 1)

    def _make_timer_card(self, parent_row: QHBoxLayout, label: str, initial: str) -> QLabel:
        card = QFrame()
        card.setObjectName("Card")
        v = QVBoxLayout(card)
        v.setContentsMargins(14, 12, 14, 12)
        v.setSpacing(4)
        lbl = QLabel(label)
        lbl.setObjectName("CardLabel")
        val = QLabel(initial)
        val.setObjectName("TimerValue")
        v.addWidget(lbl)
        v.addWidget(val)
        parent_row.addWidget(card, 1)
        return val

    def _emit_task_start(self) -> None:
        data = self._task_combo.currentData()
        if not isinstance(data, tuple) or not data[0]:
            return
        task_id, task_title, project_id = data
        self.task_start_requested.emit(str(task_id), str(task_title), str(project_id or ""))

    def _confirm_stop_work(self) -> None:
        answer = QMessageBox.question(
            self,
            "Stop Work Session",
            "End your active work session now and stop desktop tracking?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
        )
        if answer == QMessageBox.StandardButton.Yes:
            self.stop_work_requested.emit()

    def apply_state(self, s: AgentStateSnapshot) -> None:
        if s.last_error_message:
            self._error_banner.setText(s.last_error_message)
            self._error_banner.show()
        else:
            self._error_banner.hide()

        self._emp_name_lbl.setText(s.employee_name or s.employee_email or "Authenticated Employee")
        self._emp_meta_lbl.setText(
            f"ID: {s.employee_code or '--'}  |  Dept: {s.department_name or '--'}  |  "
            f"Shift: {s.assigned_shift}  |  Break Allowance: {s.break_allowance_minutes}m"
        )
        approval_labels = {
            "active": "Approved",
            "pending": "Pending Approval",
            "pending_approval": "Pending Approval",
            "disabled": "Disabled by Admin",
            "revoked": "Revoked by Admin",
            "rejected": "Rejected",
            "not_registered": "Not Registered",
        }
        reg_text = approval_labels.get(s.device_approval_status, s.device_approval_status.title())
        self._device_lbl.setText(
            f"Device: {s.device_name} ({s.device_identifier})  |  Status: {reg_text}  |  Policy: {s.tracking_policy.upper()}"
        )

        self._session_timer_lbl.setText(_fmt_hms(s.session_seconds))
        self._active_timer_lbl.setText(_fmt_hms(s.active_seconds))
        self._idle_timer_lbl.setText(_fmt_hms(s.idle_seconds))
        self._break_timer_lbl.setText(_fmt_hms(s.break_seconds))

        has_session = s.session_id is not None and s.work_status != "not_started"
        on_break = s.work_status == "on_break"

        self._start_work_btn.setEnabled(not has_session and s.device_registered)
        self._stop_work_btn.setEnabled(has_session)
        self._break_combo.setEnabled(has_session and not on_break)
        self._start_break_btn.setEnabled(has_session and not on_break)
        self._end_break_btn.setEnabled(has_session and on_break)

        self._privacy_btn.setVisible(has_session and s.screenshots_enabled and s.allow_privacy_pause)
        self._privacy_btn.setText(
            "Resume Screenshots" if s.privacy_paused else "Pause Screenshots"
        )

        # Task combo refresh without resetting selection
        selected_task_id = s.active_task_id
        if not selected_task_id:
            cur_data = self._task_combo.currentData()
            if isinstance(cur_data, tuple) and cur_data[0]:
                selected_task_id = str(cur_data[0])
        self._task_combo.blockSignals(True)
        self._task_combo.clear()
        if not s.assigned_tasks:
            self._task_combo.addItem("No assigned active tasks", ("", "", ""))
        else:
            self._task_combo.addItem("Select assigned task...", ("", "", ""))
            for t in s.assigned_tasks:
                tid = str(t.get("id", ""))
                code = str(t.get("task_code", ""))
                title = str(t.get("title", tid))
                proj = str(t.get("project_id") or "")
                label = f"[{code}] {title}" if code else title
                self._task_combo.addItem(label, (tid, title, proj))
                if selected_task_id and tid == selected_task_id:
                    self._task_combo.setCurrentIndex(self._task_combo.count() - 1)
        self._task_combo.blockSignals(False)

        self._task_timer_lbl.setText(_fmt_hms(s.active_task_seconds))
        task_running = s.active_task_status == "running"
        task_paused = s.active_task_status == "paused"
        has_active_task = bool(s.active_task_id) and (task_running or task_paused)
        can_start_task = (
            has_session
            and not on_break
            and not has_active_task
            and len(s.assigned_tasks) > 0
        )
        self._task_combo.setEnabled(not has_active_task)
        self._task_start_btn.setEnabled(can_start_task)
        self._task_pause_btn.setEnabled(task_running)
        self._task_resume_btn.setEnabled(has_session and not on_break and task_paused)
        self._task_stop_btn.setEnabled(has_active_task)
        if task_running:
            self._task_status_lbl.setText(f"Tracking: {s.active_task_title or s.active_task_id}")
        elif task_paused:
            self._task_status_lbl.setText(f"Paused: {s.active_task_title or s.active_task_id}")
        elif not has_session:
            self._task_status_lbl.setText("Start work session to track task time")
        else:
            self._task_status_lbl.setText("Select a task and click Start Task")

        # Status pills & visible awareness banner
        if not has_session:
            if s.tracking_unavailable_reason:
                self._work_status_pill.setText("Approval / Policy Hold")
                self._work_status_pill.setObjectName("StatusPillError")
                self._tracking_banner.setObjectName("TrackingBreakBanner")
                self._banner_title.setText("Tracking Unavailable (Not Zero Activity)")
                self._banner_desc.setText(s.tracking_unavailable_reason)
            else:
                self._work_status_pill.setText("Not Started")
                self._work_status_pill.setObjectName("StatusPillPurple")
                self._tracking_banner.setObjectName("BannerNotice")
                self._banner_title.setText("Monitoring Inactive")
                self._banner_desc.setText(
                    "No authorized work session is active. OS tracking is off."
                )
        elif on_break:
            self._work_status_pill.setText(f"On Break ({(s.current_break_type or 'break').title()})")
            self._work_status_pill.setObjectName("StatusPillWarn")
            self._tracking_banner.setObjectName("TrackingBreakBanner")
            self._banner_title.setText("Monitoring Paused — Authorized Break")
            self._banner_desc.setText(
                "Activity & screenshot capture are paused until you click End Break."
            )
        elif s.work_status == "idle":
            self._work_status_pill.setText("Currently Idle")
            self._work_status_pill.setObjectName("StatusPillWarn")
            self._tracking_banner.setObjectName("TrackingBreakBanner")
            self._banner_title.setText("Visible Tracking Active — Idle Detected")
            self._banner_desc.setText(
                f"No OS input detected for >= {s.idle_threshold_seconds}s threshold."
            )
        else:
            self._work_status_pill.setText("Currently Active")
            self._work_status_pill.setObjectName("StatusPillOk")
            self._tracking_banner.setObjectName("TrackingActiveBanner")
            shot_note = (
                "Screenshots Paused (Privacy)"
                if s.privacy_paused
                else f"Policy Screenshots: Every {max(1, s.screenshot_interval_seconds // 60)}m"
                if s.screenshots_enabled
                else "Screenshots Disabled"
            )
            self._banner_title.setText("Visible Tracking Active")
            self._banner_desc.setText(
                f"Tracking OS activity & foreground app usage transparently. {shot_note}."
            )

        if s.offline_mode or not s.backend_online:
            self._conn_status_pill.setText(
                f"Offline ({s.pending_sync_count} queued)"
                if s.pending_sync_count
                else "Offline / Disconnected"
            )
            self._conn_status_pill.setObjectName("StatusPillError")
        else:
            self._conn_status_pill.setText("Backend Connected")
            self._conn_status_pill.setObjectName("StatusPillOk")

        for w in (self._work_status_pill, self._conn_status_pill, self._tracking_banner):
            w.style().unpolish(w)
            w.style().polish(w)

        pid_suffix = f" (PID {s.current_process_id})" if s.current_process_id else ""
        self._app_name_lbl.setText(
            f"{s.current_application}{pid_suffix}"
            if s.current_application
            else "Waiting for foreground focus..."
        )
        self._app_class_lbl.setText(
            f"Classification: {s.current_app_classification.title()}"
        )
        if s.current_website_domain:
            self._website_lbl.setText(
                f"Website Domain: {s.current_website_domain} ({s.current_website_classification.title()})"
            )
        else:
            self._website_lbl.setText(
                "Website Domain: None detected (domain-only when browser active)"
            )
        self._screenshot_status_lbl.setText(f"Screenshots: {s.last_screenshot_status}")
        synced_text = (
            f"Last sync: {s.last_synced_at[:19].replace('T', ' ')}"
            if s.last_synced_at
            else "Not synced yet"
        )
        bdown = s.sync_status_breakdown or {}
        err_suffix = f"  |  Error: {s.last_error_message}" if s.last_error_message else ""
        self._sync_status_lbl.setText(
            f"Sync Queue: {s.pending_sync_count} pending (Failed: {bdown.get('failed', 0)}, Review: {bdown.get('requires_review', 0)})  |  {synced_text}{err_suffix}"
        )

        self._app_summary_list.clear()
        if not s.app_usage_summary:
            self._app_summary_list.addItem("No completed application usage intervals recorded today.")
        else:
            for item in s.app_usage_summary[:6]:
                dur = int(item.get("duration_seconds", 0))
                cat = str(item.get("category", "unclassified")).title()
                app = str(item.get("application_name", item.get("executable_name", "App")))
                self._app_summary_list.addItem(f"{app}  |  {dur // 60}m {dur % 60}s  |  {cat}")

        self._breaks_list.clear()
        if not s.breaks_history:
            self._breaks_list.addItem("No breaks recorded in this session yet.")
        else:
            for item in s.breaks_history[:8]:
                btype = str(item.get("break_type", "break")).title()
                started = str(item.get("started_at", ""))[:19].replace("T", " ")
                ended = item.get("ended_at")
                dur = int(item.get("duration_seconds", 0))
                status_txt = f"{dur // 60}m {dur % 60}s" if ended else "Ongoing"
                self._breaks_list.addItem(f"{btype} Break  |  {started}  |  {status_txt}")
