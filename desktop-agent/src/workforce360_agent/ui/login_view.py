from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)


class LoginView(QWidget):
    """Employee authentication view for Workforce360 Windows Agent."""

    login_submitted = Signal(str, str, bool)
    health_check_requested = Signal()

    def __init__(self, api_base: str, remembered_email: str = "", parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._api_base = api_base
        self._build_ui(remembered_email)

    def _build_ui(self, remembered_email: str) -> None:
        outer = QVBoxLayout(self)
        outer.setAlignment(Qt.AlignmentFlag.AlignCenter)
        outer.setContentsMargins(24, 24, 24, 24)

        card = QFrame()
        card.setObjectName("Card")
        card.setFixedWidth(420)
        layout = QVBoxLayout(card)
        layout.setContentsMargins(28, 28, 28, 24)
        layout.setSpacing(14)

        # Header / Badge
        brand_row = QHBoxLayout()
        badge = QLabel("W3")
        badge.setAlignment(Qt.AlignmentFlag.AlignCenter)
        badge.setFixedSize(38, 38)
        badge.setStyleSheet(
            "background-color: #18181b; border: 1px solid #8b5cf6; "
            "border-radius: 8px; color: #f4f4f5; font-size: 15px; font-weight: 700;"
        )
        title_col = QVBoxLayout()
        title_col.setSpacing(2)
        title = QLabel("Workforce360 Employee Tracker")
        title.setObjectName("PageTitle")
        subtitle = QLabel("Windows Desktop Agent · Sign in to start tracking")
        subtitle.setObjectName("MutedText")
        title_col.addWidget(title)
        title_col.addWidget(subtitle)
        brand_row.addWidget(badge)
        brand_row.addSpacing(10)
        brand_row.addLayout(title_col, 1)
        layout.addLayout(brand_row)

        # Error box
        self._error_label = QLabel("")
        self._error_label.setObjectName("StatusPillError")
        self._error_label.setWordWrap(True)
        self._error_label.hide()
        layout.addWidget(self._error_label)

        # Email
        email_label = QLabel("Employee Email")
        email_label.setObjectName("CardLabel")
        self._email_input = QLineEdit()
        self._email_input.setPlaceholderText("name@company.com")
        if remembered_email:
            self._email_input.setText(remembered_email)
        layout.addWidget(email_label)
        layout.addWidget(self._email_input)

        # Password
        pw_label = QLabel("Password")
        pw_label.setObjectName("CardLabel")
        self._password_input = QLineEdit()
        self._password_input.setEchoMode(QLineEdit.EchoMode.Password)
        self._password_input.setPlaceholderText("Enter your password")
        self._password_input.returnPressed.connect(self._on_submit)
        layout.addWidget(pw_label)
        layout.addWidget(self._password_input)

        # Remember Me
        self._remember_cb = QCheckBox("Remember me securely on this Windows device")
        self._remember_cb.setChecked(True)
        layout.addWidget(self._remember_cb)

        # Submit
        self._login_btn = QPushButton("Sign In to Workforce360")
        self._login_btn.setObjectName("PrimaryButton")
        self._login_btn.clicked.connect(self._on_submit)
        layout.addWidget(self._login_btn)

        outer.addWidget(card)

    def _on_submit(self) -> None:
        email = self._email_input.text().strip()
        password = self._password_input.text()
        if not email or "@" not in email:
            self.set_error("Please enter a valid employee email address.")
            return
        if not password:
            self.set_error("Please enter your password.")
            return
        self._error_label.hide()
        self._login_btn.setEnabled(False)
        self._login_btn.setText("Signing in...")
        self.login_submitted.emit(email, password, self._remember_cb.isChecked())

    def clear_password(self) -> None:
        self._password_input.clear()

    def set_loading(self, loading: bool) -> None:
        self._login_btn.setEnabled(not loading)
        self._login_btn.setText("Signing in..." if loading else "Sign In to Workforce360")

    def set_error(self, message: str) -> None:
        self.set_loading(False)
        if message:
            self._error_label.setText(message)
            self._error_label.show()
        else:
            self._error_label.hide()

    def set_backend_status(self, ok: bool, detail: str) -> None:
        return
