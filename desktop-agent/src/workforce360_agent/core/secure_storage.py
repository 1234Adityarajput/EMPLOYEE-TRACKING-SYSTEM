import base64
import ctypes
from ctypes import wintypes
import os
import sys
from pathlib import Path

_AUTOSTART_REG_PATH = r"Software\Microsoft\Windows\CurrentVersion\Run"
_AUTOSTART_VALUE_NAME = "Workforce360Agent"


class _DataBlob(ctypes.Structure):
    _fields_ = [
        ("cbData", wintypes.DWORD),
        ("pbData", ctypes.POINTER(ctypes.c_byte)),
    ]


def protect_secret(plaintext: str) -> str:
    """Encrypt secret bytes using Windows DPAPI (CurrentUser scope) and encode as base64."""
    if not plaintext:
        return ""
    raw = plaintext.encode("utf-8")
    if os.name != "nt":
        return "b64:" + base64.b64encode(raw).decode("ascii")

    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    buf = ctypes.create_string_buffer(raw)
    blob_in = _DataBlob(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_byte)))
    blob_out = _DataBlob()

    if not crypt32.CryptProtectData(
        ctypes.byref(blob_in),
        "Workforce360AgentToken",
        None,
        None,
        None,
        0x01,  # CRYPTPROTECT_UI_FORBIDDEN
        ctypes.byref(blob_out),
    ):
        raise OSError("Windows DPAPI CryptProtectData failed.")

    try:
        protected = ctypes.string_at(blob_out.pbData, blob_out.cbData)
        return "dpapi:" + base64.b64encode(protected).decode("ascii")
    finally:
        kernel32.LocalFree(blob_out.pbData)


def unprotect_secret(encoded: str | None) -> str | None:
    """Decrypt DPAPI-protected base64 token string for the active Windows user."""
    if not encoded:
        return None
    if encoded.startswith("b64:"):
        try:
            return base64.b64decode(encoded[4:]).decode("utf-8")
        except Exception:
            return None
    if not encoded.startswith("dpapi:"):
        return None
    if os.name != "nt":
        return None

    try:
        raw = base64.b64decode(encoded[6:])
    except Exception:
        return None

    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    buf = ctypes.create_string_buffer(raw)
    blob_in = _DataBlob(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_byte)))
    blob_out = _DataBlob()

    if not crypt32.CryptUnprotectData(
        ctypes.byref(blob_in),
        None,
        None,
        None,
        None,
        0x01,  # CRYPTPROTECT_UI_FORBIDDEN
        ctypes.byref(blob_out),
    ):
        return None

    try:
        decrypted = ctypes.string_at(blob_out.pbData, blob_out.cbData)
        return decrypted.decode("utf-8")
    except Exception:
        return None
    finally:
        kernel32.LocalFree(blob_out.pbData)


def get_autostart_command() -> str:
    if getattr(sys, "frozen", False):
        return f'"{Path(sys.executable).resolve()}"'
    run_script = Path(__file__).resolve().parents[3] / "run_agent.py"
    return f'"{Path(sys.executable).resolve()}" "{run_script}"'


def is_autostart_enabled() -> bool:
    if os.name != "nt":
        return False
    try:
        import winreg

        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER, _AUTOSTART_REG_PATH, 0, winreg.KEY_READ
        ) as key:
            value, _ = winreg.QueryValueEx(key, _AUTOSTART_VALUE_NAME)
            return bool(value)
    except OSError:
        return False


def set_autostart_enabled(enabled: bool) -> bool:
    if os.name != "nt":
        return False
    import winreg

    with winreg.CreateKeyEx(
        winreg.HKEY_CURRENT_USER, _AUTOSTART_REG_PATH, 0, winreg.KEY_SET_VALUE
    ) as key:
        if enabled:
            winreg.SetValueEx(
                key, _AUTOSTART_VALUE_NAME, 0, winreg.REG_SZ, get_autostart_command()
            )
            return True
        try:
            winreg.DeleteValue(key, _AUTOSTART_VALUE_NAME)
        except FileNotFoundError:
            pass
        return False
