import logging
import sys

from PySide6.QtWidgets import QApplication, QSystemTrayIcon

from workforce360_agent.api.client import BackendClient
from workforce360_agent.core.config import get_device_identity, load_agent_config
from workforce360_agent.core.logging import configure_agent_logging
from workforce360_agent.storage.local_store import LocalStore
from workforce360_agent.ui.main_window import MainWindow
from workforce360_agent.ui.theme import DARK_ENTERPRISE_QSS
from workforce360_agent.ui.tray import AgentTrayIcon


def run() -> int:
    """Bootstrap and run the Workforce360 PySide6 Desktop Agent."""
    ring_handler = configure_agent_logging()
    logger = logging.getLogger("workforce360_agent.main")

    config = load_agent_config()
    identity = get_device_identity()
    local_store = LocalStore(config.local_db_path)
    local_store.initialize()

    client = BackendClient(config)
    logger.info(
        "Initialized Workforce360 Agent v%s on %s (%s %s)",
        config.agent_version,
        identity.hostname,
        identity.os_name,
        identity.os_version,
    )

    app = QApplication(sys.argv)
    app.setApplicationName("Workforce360 Employee Tracker")
    app.setOrganizationName("Workforce360")
    app.setStyleSheet(DARK_ENTERPRISE_QSS)

    tray: AgentTrayIcon | None = None
    window = MainWindow(
        config=config,
        identity=identity,
        client=client,
        local_store=local_store,
        ring_handler=ring_handler,
    )

    if QSystemTrayIcon.isSystemTrayAvailable():
        tray = AgentTrayIcon()
        window.attach_tray(tray)
        tray.open_requested.connect(window._show_and_focus)
        tray.health_check_requested.connect(window.trigger_health_check)

        def _quit_app() -> None:
            window.prepare_exit()
            app.quit()

        tray.quit_requested.connect(_quit_app)
        app.aboutToQuit.connect(tray.hide)
        tray.show()

    window.show()
    return app.exec()
