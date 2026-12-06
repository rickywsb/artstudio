"""SQLite storage for the proof of concept.

One database for every teacher; every row a teacher owns carries ``owner_id``
and every query filters on it. (ChessClinic keeps one database per coach; for a
demo one file is simpler, and the owner filter keeps accounts apart.)
"""
from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime, timezone

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Students and classes (ChessClinic: people, classes, class_members).
CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    nickname TEXT NOT NULL DEFAULT '',
    age INTEGER,
    started_on TEXT,
    goals TEXT NOT NULL DEFAULT '',
    parent_contact TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    schedule TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS class_members (
    class_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    PRIMARY KEY (class_id, person_id)
);

-- Portfolio: a collection holds works; a work holds images (stages).
CREATE TABLE IF NOT EXISTS collections (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS works (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    collection_id TEXT,
    person_id TEXT,
    title TEXT NOT NULL,
    medium TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    year TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'done')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS works_person ON works(owner_id, person_id);
CREATE TABLE IF NOT EXISTS work_images (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    work_id TEXT NOT NULL,
    storage_key TEXT NOT NULL,
    thumb_key TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    taken_at TEXT NOT NULL,
    stage_note TEXT NOT NULL DEFAULT '',
    lesson_id TEXT,
    sort INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS work_images_work ON work_images(work_id, taken_at);
CREATE TABLE IF NOT EXISTS annotations (
    id TEXT PRIMARY KEY,
    image_id TEXT NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    text TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    work_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_kind TEXT NOT NULL CHECK (author_kind IN ('teacher', 'parent')),
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);

-- After-class capture: a lesson is one class meeting; each entry is one
-- student's photo that day, filed onto a work's progress line.
CREATE TABLE IF NOT EXISTS lessons (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    class_id TEXT NOT NULL,
    date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    plan_id TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lesson_entries (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    work_id TEXT NOT NULL,
    image_id TEXT NOT NULL,
    progress TEXT NOT NULL CHECK (progress IN ('new', 'continue', 'done')),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

-- Read-only links for parents and visitors (ChessClinic: share_links).
CREATE TABLE IF NOT EXISTS share_links (
    token TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('student', 'collection', 'salon')),
    target_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revoked_at TEXT
);

-- Inspiration lab.
CREATE TABLE IF NOT EXISTS themes (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS theme_items (
    id TEXT PRIMARY KEY,
    theme_id TEXT NOT NULL,
    source TEXT NOT NULL,
    source_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    artist TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    link TEXT NOT NULL DEFAULT '',
    credit TEXT NOT NULL DEFAULT '',
    license TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS lesson_plans (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    theme_id TEXT,
    title TEXT NOT NULL,
    goals TEXT NOT NULL DEFAULT '',
    steps TEXT NOT NULL DEFAULT '',
    materials TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

-- Salon critiques.
CREATE TABLE IF NOT EXISTS salons (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    class_id TEXT,
    title TEXT NOT NULL,
    criteria TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    moderate INTEGER NOT NULL DEFAULT 1,
    summary TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS salon_entries (
    id TEXT PRIMARY KEY,
    salon_id TEXT NOT NULL,
    work_id TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS salon_votes (
    id TEXT PRIMARY KEY,
    salon_id TEXT NOT NULL,
    entry_id TEXT NOT NULL,
    voter TEXT NOT NULL,
    is_teacher INTEGER NOT NULL DEFAULT 0,
    scores TEXT NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    approved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id() -> str:
    return uuid.uuid4().hex[:16]


def init(path: str) -> None:
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA journal_mode = WAL")
    conn.executescript(SCHEMA)
    conn.close()


def connect(path: str) -> sqlite3.Connection:
    """One connection per request (see app.get_db)."""
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def rows(cursor) -> list[dict]:
    return [dict(r) for r in cursor.fetchall()]


def row(cursor):
    r = cursor.fetchone()
    return dict(r) if r else None
