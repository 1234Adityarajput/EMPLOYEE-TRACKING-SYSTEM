import json
import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class LocalStoreStats:
    db_path: Path
    initialized: bool
    pending_events_count: int
    pending_app_usage_count: int = 0
    pending_website_usage_count: int = 0
    pending_screenshots_count: int = 0
    pending_task_time_count: int = 0


class LocalStore:
    """SQLite-backed local storage for session restoration and offline event queueing."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def initialize(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS kv_state (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pending_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_event_id TEXT,
                    event_type TEXT NOT NULL,
                    occurred_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    synced INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            self._ensure_column(conn, "pending_events", "client_event_id", "TEXT")
            self._ensure_column(
                conn,
                "pending_events",
                "occurred_at",
                "TEXT NOT NULL DEFAULT ''",
            )
            conn.execute(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS ix_pending_events_cid
                ON pending_events (client_event_id)
                WHERE client_event_id IS NOT NULL
                """
            )

            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pending_app_usage (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_event_id TEXT NOT NULL UNIQUE,
                    session_id TEXT,
                    application_name TEXT NOT NULL,
                    executable_name TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    ended_at TEXT NOT NULL,
                    duration_seconds INTEGER NOT NULL,
                    process_id INTEGER,
                    synced INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            self._ensure_column(conn, "pending_app_usage", "process_id", "INTEGER")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pending_website_usage (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_event_id TEXT NOT NULL UNIQUE,
                    session_id TEXT,
                    domain TEXT NOT NULL,
                    browser_name TEXT NOT NULL,
                    browser_executable TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    ended_at TEXT NOT NULL,
                    duration_seconds INTEGER NOT NULL,
                    synced INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pending_screenshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_event_id TEXT NOT NULL UNIQUE,
                    session_id TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    captured_at TEXT NOT NULL,
                    active_application TEXT,
                    synced INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS local_breaks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    break_type TEXT NOT NULL,
                    reason TEXT,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    duration_seconds INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS pending_task_time_entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    entry_uuid TEXT NOT NULL UNIQUE,
                    task_id TEXT NOT NULL,
                    task_title TEXT NOT NULL DEFAULT '',
                    project_id TEXT,
                    work_session_id TEXT,
                    started_at TEXT NOT NULL,
                    ended_at TEXT NOT NULL,
                    duration_seconds INTEGER NOT NULL DEFAULT 0,
                    notes TEXT,
                    synced INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_pending_task_time_synced ON pending_task_time_entries(synced)"
            )
            for tbl in (
                "pending_events",
                "pending_app_usage",
                "pending_website_usage",
                "pending_screenshots",
                "pending_task_time_entries",
            ):
                self._ensure_column(conn, tbl, "sync_status", "TEXT NOT NULL DEFAULT 'pending'")
                self._ensure_column(conn, tbl, "error_message", "TEXT")
            conn.commit()

    def _ensure_column(
        self, conn: sqlite3.Connection, table: str, column: str, definition: str
    ) -> None:
        cols = {
            row["name"]
            for row in conn.execute(f"PRAGMA table_info({table})").fetchall()
        }
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")

    def set_kv(self, key: str, value: str) -> None:
        now = datetime.now(UTC).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO kv_state (key, value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
                """,
                (key, value, now),
            )
            conn.commit()

    def get_kv(self, key: str, default: str | None = None) -> str | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT value FROM kv_state WHERE key = ?", (key,)
            ).fetchone()
            return str(row["value"]) if row is not None else default

    def delete_kv(self, key: str) -> None:
        with self._connect() as conn:
            conn.execute("DELETE FROM kv_state WHERE key = ?", (key,))
            conn.commit()

    def set_json(self, key: str, data: Any) -> None:
        self.set_kv(key, json.dumps(data))

    def get_json(self, key: str, default: Any = None) -> Any:
        raw = self.get_kv(key)
        if raw is None:
            return default
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return default

    def enqueue_activity_event(
        self,
        *,
        client_event_id: str,
        event_type: str,
        occurred_at: str,
        payload: dict[str, Any],
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO pending_events (
                    client_event_id, event_type, occurred_at, payload_json, synced
                ) VALUES (?, ?, ?, ?, 0)
                """,
                (client_event_id, event_type, occurred_at, json.dumps(payload)),
            )
            conn.commit()

    def list_unsynced_activity_events(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, client_event_id, event_type, occurred_at, payload_json
                FROM pending_events
                WHERE synced = 0
                ORDER BY id ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            out: list[dict[str, Any]] = []
            for row in rows:
                payload = json.loads(row["payload_json"])
                payload["local_id"] = row["id"]
                payload["client_event_id"] = row["client_event_id"]
                payload["event_type"] = row["event_type"]
                payload["occurred_at"] = row["occurred_at"]
                out.append(payload)
            return out

    def mark_activity_events_synced(self, client_event_ids: list[str]) -> None:
        if not client_event_ids:
            return
        placeholders = ",".join("?" for _ in client_event_ids)
        with self._connect() as conn:
            conn.execute(
                f"UPDATE pending_events SET synced = 1 WHERE client_event_id IN ({placeholders})",
                tuple(client_event_ids),
            )
            conn.commit()

    def enqueue_app_usage(
        self,
        *,
        client_event_id: str,
        session_id: str | None,
        application_name: str,
        executable_name: str,
        started_at: str,
        ended_at: str,
        duration_seconds: int,
        process_id: int | None = None,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO pending_app_usage (
                    client_event_id, session_id, application_name, executable_name,
                    started_at, ended_at, duration_seconds, process_id, synced
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    client_event_id,
                    session_id,
                    application_name,
                    executable_name,
                    started_at,
                    ended_at,
                    duration_seconds,
                    process_id,
                ),
            )
            conn.commit()

    def list_unsynced_app_usage(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, client_event_id, session_id, application_name, executable_name,
                       started_at, ended_at, duration_seconds, process_id
                FROM pending_app_usage
                WHERE synced = 0
                ORDER BY id ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(row) for row in rows]

    def mark_app_usage_synced(self, client_event_ids: list[str]) -> None:
        if not client_event_ids:
            return
        placeholders = ",".join("?" for _ in client_event_ids)
        with self._connect() as conn:
            conn.execute(
                f"UPDATE pending_app_usage SET synced = 1 WHERE client_event_id IN ({placeholders})",
                tuple(client_event_ids),
            )
            conn.commit()

    def enqueue_website_usage(
        self,
        *,
        client_event_id: str,
        session_id: str | None,
        domain: str,
        browser_name: str,
        browser_executable: str,
        started_at: str,
        ended_at: str,
        duration_seconds: int,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO pending_website_usage (
                    client_event_id, session_id, domain, browser_name, browser_executable,
                    started_at, ended_at, duration_seconds, synced
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    client_event_id,
                    session_id,
                    domain,
                    browser_name,
                    browser_executable,
                    started_at,
                    ended_at,
                    duration_seconds,
                ),
            )
            conn.commit()

    def list_unsynced_website_usage(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, client_event_id, session_id, domain, browser_name, browser_executable,
                       started_at, ended_at, duration_seconds
                FROM pending_website_usage
                WHERE synced = 0
                ORDER BY id ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(row) for row in rows]

    def mark_website_usage_synced(self, client_event_ids: list[str]) -> None:
        if not client_event_ids:
            return
        placeholders = ",".join("?" for _ in client_event_ids)
        with self._connect() as conn:
            conn.execute(
                f"UPDATE pending_website_usage SET synced = 1 WHERE client_event_id IN ({placeholders})",
                tuple(client_event_ids),
            )
            conn.commit()

    def enqueue_screenshot(
        self,
        *,
        client_event_id: str,
        session_id: str,
        file_path: str,
        captured_at: str,
        active_application: str | None,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO pending_screenshots (
                    client_event_id, session_id, file_path, captured_at, active_application, synced
                ) VALUES (?, ?, ?, ?, ?, 0)
                """,
                (client_event_id, session_id, file_path, captured_at, active_application),
            )
            conn.commit()

    def list_unsynced_screenshots(self, limit: int = 20) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, client_event_id, session_id, file_path, captured_at, active_application, sync_status
                FROM pending_screenshots
                WHERE synced = 0
                ORDER BY id ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(row) for row in rows]

    def mark_screenshot_synced(self, client_event_id: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE pending_screenshots SET synced = 1 WHERE client_event_id = ?",
                (client_event_id,),
            )
            conn.commit()

    def record_break_start(self, break_type: str, reason: str | None, started_at: str) -> int:
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO local_breaks (break_type, reason, started_at)
                VALUES (?, ?, ?)
                """,
                (break_type, reason, started_at),
            )
            conn.commit()
            return int(cur.lastrowid or 0)

    def record_break_end(self, ended_at: str, duration_seconds: int) -> None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id FROM local_breaks WHERE ended_at IS NULL ORDER BY id DESC LIMIT 1"
            ).fetchone()
            if row is not None:
                conn.execute(
                    "UPDATE local_breaks SET ended_at = ?, duration_seconds = ? WHERE id = ?",
                    (ended_at, duration_seconds, row["id"]),
                )
                conn.commit()

    def list_recent_breaks(self, limit: int = 15) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, break_type, reason, started_at, ended_at, duration_seconds
                FROM local_breaks
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(row) for row in rows]

    def get_stats(self) -> LocalStoreStats:
        if not self.db_path.exists():
            return LocalStoreStats(
                db_path=self.db_path, initialized=False, pending_events_count=0
            )
        with self._connect() as conn:
            tables = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            initialized = {"kv_state", "pending_events"}.issubset(tables)
            pending_events = 0
            pending_apps = 0
            pending_websites = 0
            pending_shots = 0
            if "pending_events" in tables:
                pending_events = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM pending_events WHERE synced = 0"
                    ).fetchone()[0]
                )
            if "pending_app_usage" in tables:
                pending_apps = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM pending_app_usage WHERE synced = 0"
                    ).fetchone()[0]
                )
            if "pending_website_usage" in tables:
                pending_websites = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM pending_website_usage WHERE synced = 0"
                    ).fetchone()[0]
                )
            if "pending_screenshots" in tables:
                pending_shots = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM pending_screenshots WHERE synced = 0"
                    ).fetchone()[0]
                )
            pending_task_time = 0
            if "pending_task_time_entries" in tables:
                pending_task_time = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM pending_task_time_entries WHERE synced = 0"
                    ).fetchone()[0]
                )
            return LocalStoreStats(
                db_path=self.db_path,
                initialized=initialized,
                pending_events_count=pending_events,
                pending_app_usage_count=pending_apps,
                pending_website_usage_count=pending_websites,
                pending_screenshots_count=pending_shots,
                pending_task_time_count=pending_task_time,
            )

    def enqueue_task_time_entry(
        self,
        *,
        entry_uuid: str,
        task_id: str,
        task_title: str = "",
        project_id: str | None = None,
        work_session_id: str | None = None,
        started_at: str,
        ended_at: str,
        duration_seconds: int,
        notes: str | None = None,
        created_at: str,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO pending_task_time_entries (
                    entry_uuid, task_id, task_title, project_id, work_session_id,
                    started_at, ended_at, duration_seconds, notes, synced, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    entry_uuid,
                    task_id,
                    task_title,
                    project_id,
                    work_session_id,
                    started_at,
                    ended_at,
                    max(0, int(duration_seconds)),
                    notes,
                    created_at,
                ),
            )
            conn.commit()

    def list_unsynced_task_time_entries(self, limit: int = 100) -> list[dict]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT entry_uuid, task_id, task_title, project_id, work_session_id,
                       started_at, ended_at, duration_seconds, notes
                FROM pending_task_time_entries
                WHERE synced = 0
                ORDER BY id ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [
            {
                "entry_uuid": row["entry_uuid"],
                "task_id": row["task_id"],
                "task_title": row["task_title"],
                "project_id": row["project_id"],
                "work_session_id": row["work_session_id"],
                "started_at": row["started_at"],
                "ended_at": row["ended_at"],
                "duration_seconds": int(row["duration_seconds"]),
                "notes": row["notes"],
            }
            for row in rows
        ]

    def mark_task_time_entries_synced(self, entry_uuids: list[str]) -> None:
        if not entry_uuids:
            return
        placeholders = ",".join("?" for _ in entry_uuids)
        with self._connect() as conn:
            conn.execute(
                f"UPDATE pending_task_time_entries SET synced = 1, sync_status = 'synchronized', error_message = NULL WHERE entry_uuid IN ({placeholders})",
                tuple(entry_uuids),
            )
            conn.commit()

    def mark_queue_status(
        self,
        table: str,
        key_column: str,
        keys: list[str],
        sync_status: str,
        error_message: str | None = None,
    ) -> None:
        allowed_tables = {
            "pending_events",
            "pending_app_usage",
            "pending_website_usage",
            "pending_screenshots",
            "pending_task_time_entries",
        }
        allowed_cols = {"client_event_id", "entry_uuid"}
        if table not in allowed_tables or key_column not in allowed_cols or not keys:
            return
        placeholders = ",".join("?" for _ in keys)
        with self._connect() as conn:
            conn.execute(
                f"UPDATE {table} SET sync_status = ?, error_message = ? WHERE {key_column} IN ({placeholders})",
                (sync_status, error_message, *keys),
            )
            conn.commit()

    def get_sync_status_breakdown(self) -> dict[str, int]:
        counts = {
            "pending": 0,
            "uploading": 0,
            "synchronized": 0,
            "failed": 0,
            "requires_review": 0,
        }
        with self._connect() as conn:
            tables = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            for tbl in (
                "pending_events",
                "pending_app_usage",
                "pending_website_usage",
                "pending_screenshots",
                "pending_task_time_entries",
            ):
                if tbl not in tables:
                    continue
                rows = conn.execute(
                    f"SELECT synced, sync_status, COUNT(*) AS cnt FROM {tbl} GROUP BY synced, sync_status"
                ).fetchall()
                for row in rows:
                    if int(row["synced"]) == 1:
                        counts["synchronized"] += int(row["cnt"])
                    else:
                        st = str(row["sync_status"] or "pending")
                        if st not in counts:
                            st = "pending"
                        counts[st] += int(row["cnt"])
        return counts
