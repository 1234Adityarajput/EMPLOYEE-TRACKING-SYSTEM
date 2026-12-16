# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path

project_root = Path(SPECPATH)

a = Analysis(
    [str(project_root / "run_agent.py")],
    pathex=[str(project_root / "src")],
    binaries=[],
    datas=[
        (str(project_root / "assets"), "assets"),
        (str(project_root / ".env.example"), "."),
    ],
    hiddenimports=[
        "workforce360_agent",
        "workforce360_agent.main",
        "workforce360_agent.core.config",
        "workforce360_agent.core.secure_storage",
        "workforce360_agent.monitors.windows_idle",
        "workforce360_agent.monitors.windows_apps",
        "workforce360_agent.monitors.windows_websites",
        "workforce360_agent.monitors.screenshot_monitor",
        "workforce360_agent.services.agent_controller",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="Workforce360Agent",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(project_root / "assets" / "workforce360.ico"),
    version=str(project_root / "version_info.txt"),
)
