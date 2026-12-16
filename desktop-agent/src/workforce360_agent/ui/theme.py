DARK_ENTERPRISE_QSS = """
QMainWindow, QWidget#CentralRoot {
    background-color: #09090b;
    color: #f4f4f5;
    font-family: "Segoe UI", "Inter", sans-serif;
    font-size: 13px;
}

QFrame#Sidebar {
    background-color: #0c0c0f;
    border-right: 1px solid #23232a;
}

QFrame#TopBar {
    background-color: #0c0c0f;
    border-bottom: 1px solid #23232a;
}

QFrame#Card {
    background-color: #111114;
    border: 1px solid #23232a;
    border-radius: 8px;
}

QFrame#BannerNotice {
    background-color: #16141f;
    border: 1px solid #4c1d95;
    border-radius: 8px;
}

QFrame#TrackingActiveBanner {
    background-color: rgba(16, 185, 129, 0.10);
    border: 1px solid rgba(16, 185, 129, 0.40);
    border-radius: 8px;
}

QFrame#TrackingBreakBanner {
    background-color: rgba(245, 158, 11, 0.10);
    border: 1px solid rgba(245, 158, 11, 0.40);
    border-radius: 8px;
}

QLabel#BrandTitle {
    color: #fafafa;
    font-size: 15px;
    font-weight: 700;
}

QLabel#BrandSubtitle {
    color: #71717a;
    font-size: 11px;
}

QLabel#PageTitle {
    color: #fafafa;
    font-size: 20px;
    font-weight: 600;
}

QLabel#MutedText {
    color: #a1a1aa;
    font-size: 12px;
}

QLabel#CardLabel {
    color: #a1a1aa;
    font-size: 11px;
    font-weight: 600;
}

QLabel#CardValue {
    color: #f4f4f5;
    font-size: 18px;
    font-weight: 600;
}

QLabel#TimerValue {
    color: #fafafa;
    font-size: 22px;
    font-weight: 700;
    font-family: "Cascadia Mono", "Consolas", monospace;
}

QLabel#StatusPillOk {
    background-color: rgba(16, 185, 129, 0.14);
    color: #6ee7b7;
    border: 1px solid rgba(16, 185, 129, 0.35);
    border-radius: 6px;
    padding: 3px 9px;
    font-size: 11px;
    font-weight: 600;
}

QLabel#StatusPillWarn {
    background-color: rgba(245, 158, 11, 0.14);
    color: #fcd34d;
    border: 1px solid rgba(245, 158, 11, 0.35);
    border-radius: 6px;
    padding: 3px 9px;
    font-size: 11px;
    font-weight: 600;
}

QLabel#StatusPillError {
    background-color: rgba(239, 68, 68, 0.14);
    color: #fca5a5;
    border: 1px solid rgba(239, 68, 68, 0.35);
    border-radius: 6px;
    padding: 3px 9px;
    font-size: 11px;
    font-weight: 600;
}

QLabel#StatusPillPurple {
    background-color: rgba(139, 92, 246, 0.14);
    color: #c4b5fd;
    border: 1px solid rgba(139, 92, 246, 0.35);
    border-radius: 6px;
    padding: 3px 9px;
    font-size: 11px;
    font-weight: 600;
}

QLineEdit, QComboBox {
    background-color: #09090b;
    color: #f4f4f5;
    border: 1px solid #27272a;
    border-radius: 6px;
    padding: 8px 10px;
    font-size: 13px;
}

QLineEdit:focus, QComboBox:focus {
    border: 1px solid #8b5cf6;
}

QComboBox::drop-down {
    border: none;
    width: 22px;
}

QComboBox QAbstractItemView {
    background-color: #111114;
    color: #f4f4f5;
    border: 1px solid #27272a;
    selection-background-color: #7c3aed;
}

QCheckBox {
    color: #d4d4d8;
    spacing: 8px;
}

QCheckBox::indicator {
    width: 15px;
    height: 15px;
    border-radius: 4px;
    border: 1px solid #3f3f46;
    background-color: #09090b;
}

QCheckBox::indicator:checked {
    background-color: #7c3aed;
    border-color: #8b5cf6;
}

QPushButton#NavButton {
    text-align: left;
    padding: 9px 12px;
    border-radius: 6px;
    border: 1px solid transparent;
    background-color: transparent;
    color: #a1a1aa;
    font-size: 12px;
    font-weight: 500;
}

QPushButton#NavButton:hover {
    background-color: #18181b;
    color: #e4e4e7;
}

QPushButton#NavButton[active="true"] {
    background-color: rgba(139, 92, 246, 0.14);
    border: 1px solid rgba(139, 92, 246, 0.38);
    color: #f4f4f5;
}

QPushButton#PrimaryButton {
    background-color: #7c3aed;
    color: #ffffff;
    border: 1px solid #8b5cf6;
    border-radius: 6px;
    padding: 8px 14px;
    font-size: 12px;
    font-weight: 600;
}

QPushButton#PrimaryButton:hover {
    background-color: #6d28d9;
}

QPushButton#PrimaryButton:disabled {
    background-color: #3f3f46;
    border-color: #52525b;
    color: #a1a1aa;
}

QPushButton#SuccessButton {
    background-color: #059669;
    color: #ffffff;
    border: 1px solid #10b981;
    border-radius: 6px;
    padding: 8px 14px;
    font-size: 12px;
    font-weight: 600;
}

QPushButton#SuccessButton:hover {
    background-color: #047857;
}

QPushButton#SuccessButton:disabled {
    background-color: #27272a;
    border-color: #3f3f46;
    color: #71717a;
}

QPushButton#WarnButton {
    background-color: rgba(245, 158, 11, 0.18);
    color: #fcd34d;
    border: 1px solid rgba(245, 158, 11, 0.45);
    border-radius: 6px;
    padding: 8px 14px;
    font-size: 12px;
    font-weight: 600;
}

QPushButton#WarnButton:hover {
    background-color: rgba(245, 158, 11, 0.28);
}

QPushButton#WarnButton:disabled {
    background-color: #27272a;
    border-color: #3f3f46;
    color: #71717a;
}

QPushButton#DangerButton {
    background-color: rgba(239, 68, 68, 0.16);
    color: #fca5a5;
    border: 1px solid rgba(239, 68, 68, 0.45);
    border-radius: 6px;
    padding: 8px 14px;
    font-size: 12px;
    font-weight: 600;
}

QPushButton#DangerButton:hover {
    background-color: rgba(239, 68, 68, 0.28);
}

QPushButton#DangerButton:disabled {
    background-color: #27272a;
    border-color: #3f3f46;
    color: #71717a;
}

QPushButton#SecondaryButton {
    background-color: #18181b;
    color: #e4e4e7;
    border: 1px solid #27272a;
    border-radius: 6px;
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 500;
}

QPushButton#SecondaryButton:hover {
    background-color: #27272a;
}

QListWidget {
    background-color: #09090b;
    color: #d4d4d8;
    border: 1px solid #23232a;
    border-radius: 6px;
    padding: 4px;
    font-size: 12px;
}

QPlainTextEdit#LogConsole {
    background-color: #09090b;
    color: #d4d4d8;
    border: 1px solid #23232a;
    border-radius: 6px;
    font-family: "Cascadia Mono", "Consolas", monospace;
    font-size: 11px;
    padding: 8px;
}
"""
