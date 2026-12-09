"""SQLite 持久化：视频库、AI 图片、录制与任务。使用标准库 sqlite3，简单可靠。"""
import json
import sqlite3
import threading
from datetime import datetime

from app.config import DB_PATH, ensure_dirs

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None


def _get_conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        ensure_dirs()
        _conn = sqlite3.connect(str(DB_PATH), timeout=30.0, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.execute("PRAGMA busy_timeout=30000")
        _conn.execute("PRAGMA synchronous=NORMAL")
        _init_schema(_conn)
    return _conn


def _init_schema(conn: sqlite3.Connection):
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS videos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            filename TEXT NOT NULL UNIQUE,
            size INTEGER DEFAULT 0,
            duration REAL,
            width INTEGER,
            height INTEGER,
            cover TEXT,
            source_platform TEXT,
            source_url TEXT,
            quality_score REAL,
            quality_json TEXT,
            analysis_status TEXT DEFAULT 'pending',
            analysis_error TEXT DEFAULT '',
            analysis_json TEXT,
            chenze_style INTEGER DEFAULT 0,
            chenze_json TEXT,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS narrato_imports (
            task_id TEXT PRIMARY KEY,
            video_id INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS recordings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            url TEXT NOT NULL,
            platform TEXT,
            title TEXT,
            filename TEXT,
            status TEXT NOT NULL DEFAULT 'recording',
            size INTEGER DEFAULT 0,
            duration REAL,
            error TEXT,
            video_id INTEGER,
            segments_json TEXT,
            quality TEXT DEFAULT 'best',
            fps INTEGER DEFAULT 0,
            chenze_style INTEGER DEFAULT 0,
            chenze_json TEXT,
            created_at TEXT NOT NULL,
            started_at TEXT,
            finished_at TEXT
        );
        -- legacy: 保留旧表以兼容历史数据库（自动监控主播功能已移除）
        CREATE TABLE IF NOT EXISTS watchers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            platform TEXT NOT NULL,
            url TEXT NOT NULL,
            name TEXT DEFAULT '',
            quality TEXT DEFAULT 'best',
            fps INTEGER DEFAULT 0,
            enabled INTEGER DEFAULT 1,
            live INTEGER DEFAULT 0,
            active_recording_id INTEGER,
            last_checked_at TEXT,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ai_images (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT NOT NULL UNIQUE,
            title TEXT DEFAULT '',
            prompt TEXT DEFAULT '',
            size INTEGER DEFAULT 0,
            width INTEGER,
            height INTEGER,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS maintenance_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            enabled INTEGER DEFAULT 0,
            interval_hours INTEGER DEFAULT 24,
            retention_days INTEGER DEFAULT 7,
            clean_logs INTEGER DEFAULT 1,
            clear_videos INTEGER DEFAULT 0,
            last_run_at TEXT,
            next_run_at TEXT,
            last_result TEXT
        );
        -- legacy: 保留旧表以兼容历史数据库（自动发布功能已移除）
        CREATE TABLE IF NOT EXISTS publish_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT NOT NULL,
            video_id INTEGER,
            video_title TEXT DEFAULT '',
            platform TEXT NOT NULL,
            account TEXT DEFAULT 'default',
            title TEXT DEFAULT '',
            desc TEXT DEFAULT '',
            tags TEXT DEFAULT '',
            schedule TEXT,
            status TEXT NOT NULL DEFAULT 'running',
            log TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            finished_at TEXT
        );
        CREATE TABLE IF NOT EXISTS narration_tasks (
            id TEXT PRIMARY KEY,
            video_id INTEGER,
            title TEXT NOT NULL,
            content_type TEXT DEFAULT 'auto',
            mode TEXT DEFAULT 'auto',
            aspect TEXT,
            voice_name TEXT,
            target_duration INTEGER,
            status TEXT NOT NULL DEFAULT 'queued',
            progress REAL DEFAULT 0,
            message TEXT DEFAULT '',
            error TEXT DEFAULT '',
            engine_task_id TEXT,
            output_video_id INTEGER,
            request_json TEXT,
            result_json TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            finished_at TEXT
        );
        CREATE TABLE IF NOT EXISTS inspirations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            url TEXT NOT NULL,
            note TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_videos_source ON videos(source_platform, source_url);
        CREATE INDEX IF NOT EXISTS idx_videos_created ON videos(created_at);
        CREATE INDEX IF NOT EXISTS idx_recordings_status ON recordings(status);
        CREATE INDEX IF NOT EXISTS idx_inspirations_created ON inspirations(id);
        """
    )
    # 老库兼容：只增列，不删除历史数据。
    cols = [r[1] for r in conn.execute("PRAGMA table_info(recordings)").fetchall()]
    if "quality" not in cols:
        conn.execute("ALTER TABLE recordings ADD COLUMN quality TEXT DEFAULT 'best'")
    if "fps" not in cols:
        conn.execute("ALTER TABLE recordings ADD COLUMN fps INTEGER DEFAULT 0")
    if "started_at" not in cols:
        conn.execute("ALTER TABLE recordings ADD COLUMN started_at TEXT")
    if "segments_json" not in cols:
        conn.execute("ALTER TABLE recordings ADD COLUMN segments_json TEXT")
    if "chenze_style" not in cols:
        conn.execute("ALTER TABLE recordings ADD COLUMN chenze_style INTEGER DEFAULT 0")
    if "chenze_json" not in cols:
        conn.execute("ALTER TABLE recordings ADD COLUMN chenze_json TEXT")
    video_cols = [r[1] for r in conn.execute("PRAGMA table_info(videos)").fetchall()]
    for name, definition in (
        ("quality_score", "REAL"),
        ("quality_json", "TEXT"),
        ("analysis_status", "TEXT DEFAULT 'pending'"),
        ("analysis_error", "TEXT DEFAULT ''"),
        ("analysis_json", "TEXT"),
        ("chenze_style", "INTEGER DEFAULT 0"),
        ("chenze_json", "TEXT"),
    ):
        if name not in video_cols:
            conn.execute(f"ALTER TABLE videos ADD COLUMN {name} {definition}")
    conn.execute("INSERT OR IGNORE INTO maintenance_settings (id) VALUES (1)")
    conn.commit()


def _attach_chenze(item: dict) -> dict:
    raw = item.get("chenze_json")
    parsed = None
    if raw:
        try:
            parsed = json.loads(raw)
        except (TypeError, ValueError):
            parsed = None
    item["chenze_style"] = bool(item.get("chenze_style"))
    item["chenze"] = parsed if isinstance(parsed, dict) else None
    return item


def _video_row(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    item = dict(row)
    for column, key in (("analysis_json", "analysis"), ("quality_json", "quality")):
        raw = item.get(column)
        if raw:
            try:
                item[key] = json.loads(raw)
            except (TypeError, ValueError):
                item[key] = None
    return _attach_chenze(item)


def add_video(**fields) -> dict:
    fields.setdefault("created_at", datetime.now().isoformat(timespec="seconds"))
    keys = ",".join(fields.keys())
    marks = ",".join("?" for _ in fields)
    with _lock:
        conn = _get_conn()
        cur = conn.execute(f"INSERT INTO videos ({keys}) VALUES ({marks})", list(fields.values()))
        conn.commit()
        row = conn.execute("SELECT * FROM videos WHERE id=?", (cur.lastrowid,)).fetchone()
        return _video_row(row) or dict(row)


def _serialize_json(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        return value
    try:
        return json.dumps(value, ensure_ascii=False)
    except (TypeError, ValueError):
        return None


def _narration_row(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    item = dict(row)
    for field in ("request_json", "result_json"):
        raw = item.get(field)
        if raw:
            try:
                item[field[:-5]] = json.loads(raw)
            except (TypeError, ValueError):
                item[field[:-5]] = None
    item.pop("request_json", None)
    item.pop("result_json", None)
    return item


def create_narration_task(**fields) -> dict:
    now = datetime.now().isoformat(timespec="seconds")
    fields.setdefault("created_at", now)
    fields.setdefault("updated_at", now)
    fields.setdefault("status", "queued")
    fields.setdefault("progress", 0)
    fields["request_json"] = _serialize_json(fields.get("request_json"))
    fields["result_json"] = _serialize_json(fields.get("result_json"))
    keys = ",".join(fields.keys())
    marks = ",".join("?" for _ in fields)
    with _lock:
        conn = _get_conn()
        conn.execute(f"INSERT INTO narration_tasks ({keys}) VALUES ({marks})", list(fields.values()))
        conn.commit()
        row = conn.execute("SELECT * FROM narration_tasks WHERE id=?", (fields["id"],)).fetchone()
        return _narration_row(row)


def update_narration_task(task_id: str, **fields) -> dict | None:
    if not fields:
        return get_narration_task(task_id)
    for field in ("request_json", "result_json"):
        if field in fields:
            fields[field] = _serialize_json(fields[field])
    fields["updated_at"] = datetime.now().isoformat(timespec="seconds")
    sets = ",".join(f"{key}=?" for key in fields)
    with _lock:
        conn = _get_conn()
        conn.execute(f"UPDATE narration_tasks SET {sets} WHERE id=?", [*fields.values(), task_id])
        conn.commit()
        row = conn.execute("SELECT * FROM narration_tasks WHERE id=?", (task_id,)).fetchone()
        return _narration_row(row)


def get_narration_task(task_id: str) -> dict | None:
    with _lock:
        row = _get_conn().execute("SELECT * FROM narration_tasks WHERE id=?", (task_id,)).fetchone()
        return _narration_row(row)


def list_narration_tasks(limit: int = 50) -> list[dict]:
    limit = max(1, min(int(limit or 50), 200))
    with _lock:
        rows = _get_conn().execute(
            "SELECT * FROM narration_tasks ORDER BY created_at DESC, rowid DESC LIMIT ?", (limit,)
        ).fetchall()
        return [_narration_row(row) for row in rows]


def add_publish_record(task_id: str, video_id: int | None, video_title: str,
                       platform: str, title: str, desc: str = "",
                       tags: list[str] | str | None = None, account: str = "default",
                       schedule: str | None = None) -> int:
    """发布记录：此前 publish.py / publisher.py 引用的函数在 db.py 里根本不存在，
    导致发布路由即使挂载也会在运行时 NameError；tags 在库里存为逗号字符串，
    与前端 PublishRecord.tags: string 的契约一致。"""
    tags_text = ",".join(tags) if isinstance(tags, list) else (str(tags or ""))
    now = datetime.now().isoformat(timespec="seconds")
    with _lock:
        conn = _get_conn()
        cur = conn.execute(
            "INSERT INTO publish_records (task_id, video_id, video_title, platform,"
            " account, title, desc, tags, schedule, status, created_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (task_id, video_id, video_title or "", platform, account, title,
             desc or "", tags_text, schedule, "running", now),
        )
        conn.commit()
        return cur.lastrowid


def finish_publish_record(record_id: int, status: str, log: str = "") -> None:
    with _lock:
        conn = _get_conn()
        conn.execute(
            "UPDATE publish_records SET status=?, log=?, finished_at=? WHERE id=?",
            (status, log or "", datetime.now().isoformat(timespec="seconds"), record_id),
        )
        conn.commit()


def list_publish_records(limit: int = 100) -> list[dict]:
    with _lock:
        rows = _get_conn().execute(
            "SELECT * FROM publish_records ORDER BY id DESC LIMIT ?",
            (max(1, min(int(limit or 100), 500)),),
        ).fetchall()
        return [dict(r) for r in rows]


def add_ai_image(**fields) -> dict:
    fields.setdefault("created_at", datetime.now().isoformat(timespec="seconds"))
    keys = ",".join(fields.keys())
    marks = ",".join("?" for _ in fields)
    with _lock:
        conn = _get_conn()
        cur = conn.execute(f"INSERT INTO ai_images ({keys}) VALUES ({marks})", list(fields.values()))
        conn.commit()
        row = conn.execute("SELECT * FROM ai_images WHERE id=?", (cur.lastrowid,)).fetchone()
        return dict(row)


def list_ai_images(limit: int = 100) -> list[dict]:
    with _lock:
        rows = _get_conn().execute(
            "SELECT * FROM ai_images ORDER BY created_at DESC, id DESC LIMIT ?", (max(1, min(limit, 300)),)
        ).fetchall()
        return [dict(row) for row in rows]


def get_ai_image(image_id: int) -> dict | None:
    with _lock:
        row = _get_conn().execute("SELECT * FROM ai_images WHERE id=?", (image_id,)).fetchone()
        return dict(row) if row else None


def delete_ai_image(image_id: int) -> None:
    with _lock:
        conn = _get_conn()
        conn.execute("DELETE FROM ai_images WHERE id=?", (image_id,))
        conn.commit()


def get_maintenance_settings() -> dict:
    with _lock:
        row = _get_conn().execute("SELECT * FROM maintenance_settings WHERE id=1").fetchone()
        return dict(row) if row else {}


def update_maintenance_settings(**fields) -> dict:
    if "last_result" in fields:
        fields["last_result"] = _serialize_json(fields["last_result"])
    sets = ",".join(f"{key}=?" for key in fields)
    with _lock:
        conn = _get_conn()
        conn.execute(f"UPDATE maintenance_settings SET {sets} WHERE id=1", list(fields.values()))
        conn.commit()
        row = conn.execute("SELECT * FROM maintenance_settings WHERE id=1").fetchone()
        return dict(row) if row else {}


def clear_video_references() -> None:
    """视频被全部删除后，清理任务/录制记录里的悬空 video_id。"""
    with _lock:
        conn = _get_conn()
        conn.execute("UPDATE narration_tasks SET output_video_id=NULL WHERE output_video_id IS NOT NULL")
        conn.execute("UPDATE recordings SET video_id=NULL WHERE video_id IS NOT NULL")
        conn.execute("DELETE FROM narrato_imports")
        conn.commit()


def link_narration_video(task_id: str, video_id: int) -> dict | None:
    return update_narration_task(task_id, output_video_id=video_id)


def add_narrato_video(task_id: str, **fields) -> dict:
    """视频记录与 NarratoAI 导入台账在同一事务中提交。"""
    fields.setdefault("created_at", datetime.now().isoformat(timespec="seconds"))
    keys = ",".join(fields.keys())
    marks = ",".join("?" for _ in fields)
    with _lock:
        conn = _get_conn()
        try:
            conn.execute("BEGIN IMMEDIATE")
            existing = conn.execute(
                "SELECT video_id FROM narrato_imports WHERE task_id=?", (task_id,)
            ).fetchone()
            if existing:
                row = conn.execute("SELECT * FROM videos WHERE id=?", (existing["video_id"],)).fetchone()
                conn.commit()
                return dict(row)
            cur = conn.execute(f"INSERT INTO videos ({keys}) VALUES ({marks})", list(fields.values()))
            conn.execute("INSERT INTO narrato_imports (task_id, video_id) VALUES (?, ?)", (task_id, cur.lastrowid))
            conn.commit()
            row = conn.execute("SELECT * FROM videos WHERE id=?", (cur.lastrowid,)).fetchone()
            return dict(row)
        except Exception:
            conn.rollback()
            raise


def get_video(video_id: int) -> dict | None:
    with _lock:
        row = _get_conn().execute("SELECT * FROM videos WHERE id=?", (video_id,)).fetchone()
        return _video_row(row)


def get_video_by_filename(filename: str) -> dict | None:
    with _lock:
        row = _get_conn().execute("SELECT * FROM videos WHERE filename=?", (filename,)).fetchone()
        return _video_row(row)


def get_video_by_source(source_platform: str, source_url: str) -> dict | None:
    with _lock:
        row = _get_conn().execute(
            "SELECT * FROM videos WHERE source_platform=? AND source_url=?",
            (source_platform, source_url),
        ).fetchone()
        return _video_row(row)


def list_videos() -> list[dict]:
    with _lock:
        rows = _get_conn().execute("SELECT * FROM videos ORDER BY id DESC").fetchall()
        return [_video_row(row) for row in rows]


def _json_list(raw) -> list:
    if not raw:
        return []
    try:
        parsed = json.loads(raw) if isinstance(raw, str) else raw
    except (TypeError, ValueError):
        return []
    return parsed if isinstance(parsed, list) else []


def list_videos_for_library() -> list[dict]:
    """素材库列表不读整份 analysis_json（里面有抽帧和轨迹），只取出卡片要用的摘要。"""
    with _lock:
        rows = _get_conn().execute(
            """
            SELECT id, title, filename, size, duration, width, height, cover,
                   source_platform, source_url, quality_score, analysis_status,
                   analysis_error, created_at, chenze_style, chenze_json,
                   json_extract(analysis_json, '$.summary') AS summary,
                   json_extract(analysis_json, '$.people') AS people,
                   json_extract(analysis_json, '$.scenes') AS scenes,
                   json_extract(analysis_json, '$.emotion_tags') AS emotion_tags
            FROM videos ORDER BY id DESC
            """
        ).fetchall()
    items = []
    for row in rows:
        item = dict(row)
        summary = item.pop("summary", None)
        people = _json_list(item.pop("people", None))
        scenes = _json_list(item.pop("scenes", None))
        tags = _json_list(item.pop("emotion_tags", None))
        item["analysis"] = {"summary": summary, "people": people, "scenes": scenes, "emotion_tags": tags} if summary or people or scenes or tags else None
        item["quality"] = None
        items.append(_attach_chenze(item))
    return items


def update_video(video_id: int, **fields):
    if not fields:
        return
    sets = ",".join(f"{k}=?" for k in fields)
    with _lock:
        conn = _get_conn()
        conn.execute(f"UPDATE videos SET {sets} WHERE id=?", [*fields.values(), video_id])
        conn.commit()


def delete_video(video_id: int):
    with _lock:
        conn = _get_conn()
        conn.execute("DELETE FROM videos WHERE id=?", (video_id,))
        conn.commit()


# ---------- 直播录制 ----------

def add_recording(url: str, platform: str, title: str, filename: str,
                  quality: str = "best", fps: int = 0,
                  chenze_style: int = 0, chenze_json: str | None = None) -> int:
    with _lock:
        conn = _get_conn()
        cur = conn.execute(
            "INSERT INTO recordings (url, platform, title, filename, status, quality, fps,"
            " chenze_style, chenze_json, created_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?)",
            (url, platform, title, filename, "recording", quality, fps,
             1 if chenze_style else 0, chenze_json,
             datetime.now().isoformat(timespec="seconds")),
        )
        conn.commit()
        return cur.lastrowid


def update_recording(rec_id: int, **fields):
    if not fields:
        return
    sets = ",".join(f"{k}=?" for k in fields)
    with _lock:
        conn = _get_conn()
        conn.execute(f"UPDATE recordings SET {sets} WHERE id=?", [*fields.values(), rec_id])
        conn.commit()


def get_recording(rec_id: int) -> dict | None:
    with _lock:
        row = _get_conn().execute("SELECT * FROM recordings WHERE id=?", (rec_id,)).fetchone()
        return dict(row) if row else None


def list_recordings(limit: int = 100) -> list[dict]:
    with _lock:
        rows = _get_conn().execute(
            "SELECT * FROM recordings ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
        return [dict(r) for r in rows]


def list_recordings_by_status(status: str) -> list[dict]:
    with _lock:
        rows = _get_conn().execute(
            "SELECT * FROM recordings WHERE status=? ORDER BY id", (status,)
        ).fetchall()
        return [dict(row) for row in rows]


def delete_recording(rec_id: int):
    with _lock:
        conn = _get_conn()
        conn.execute("DELETE FROM recordings WHERE id=?", (rec_id,))
        conn.commit()


def fail_interrupted_recordings():
    """服务重启后，此前 recording 状态的任务实际已中断（ffmpeg 子进程不存活）。"""
    with _lock:
        conn = _get_conn()
        conn.execute(
            "UPDATE recordings SET status='failed', error='服务重启，录制中断',"
            " finished_at=? WHERE status='recording'",
            (datetime.now().isoformat(timespec="seconds"),),
        )
        conn.commit()


def add_inspiration(url: str, note: str = "") -> dict:
    now = datetime.now().isoformat(timespec="seconds")
    with _lock:
        conn = _get_conn()
        cursor = conn.execute(
            "INSERT INTO inspirations (url, note, created_at) VALUES (?,?,?)",
            (url, note, now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM inspirations WHERE id=?", (cursor.lastrowid,)).fetchone()
        return dict(row)


def list_inspirations(limit: int = 100) -> list[dict]:
    with _lock:
        rows = _get_conn().execute(
            "SELECT * FROM inspirations ORDER BY id DESC LIMIT ?", (max(1, min(limit, 500)),)
        ).fetchall()
        return [dict(row) for row in rows]


def delete_inspiration(inspiration_id: int) -> None:
    with _lock:
        conn = _get_conn()
        conn.execute("DELETE FROM inspirations WHERE id=?", (inspiration_id,))
        conn.commit()
