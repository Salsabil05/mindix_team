"""SQLite persistence for users and analysis history."""
import json
import os
import sqlite3
from contextlib import contextmanager

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(ROOT, "app.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    company_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    inputs_json TEXT NOT NULL,
    outputs_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_analyses_user ON analyses(user_id);
"""


@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with get_db() as conn:
        conn.executescript(SCHEMA)


# ---------------- users ----------------

def create_user(full_name, company_name, email, password_hash, salt):
    with get_db() as conn:
        cur = conn.execute(
            "INSERT INTO users (full_name, company_name, email, password_hash, salt)"
            " VALUES (?,?,?,?,?)",
            (full_name, company_name, email.lower(), password_hash, salt),
        )
        return cur.lastrowid


def get_user_by_email(email):
    with get_db() as conn:
        return conn.execute(
            "SELECT * FROM users WHERE email = ?", (email.lower(),)
        ).fetchone()


def get_user_by_id(user_id):
    with get_db() as conn:
        return conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()


def update_password(user_id, password_hash, salt):
    with get_db() as conn:
        conn.execute(
            "UPDATE users SET password_hash=?, salt=? WHERE id=?",
            (password_hash, salt, user_id),
        )


# ---------------- analyses ----------------

def save_analysis(user_id, type_, inputs, outputs):
    with get_db() as conn:
        cur = conn.execute(
            "INSERT INTO analyses (user_id, type, inputs_json, outputs_json)"
            " VALUES (?,?,?,?)",
            (user_id, type_, json.dumps(inputs), json.dumps(outputs)),
        )
        return cur.lastrowid


def list_analyses(user_id, limit=50):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM analyses WHERE user_id=? ORDER BY id DESC LIMIT ?",
            (user_id, limit),
        ).fetchall()
    out = []
    for r in rows:
        out.append(
            {
                "id": r["id"],
                "type": r["type"],
                "inputs": json.loads(r["inputs_json"]),
                "outputs": json.loads(r["outputs_json"]),
                "created_at": r["created_at"],
            }
        )
    return out


def get_analysis(user_id, analysis_id):
    with get_db() as conn:
        r = conn.execute(
            "SELECT * FROM analyses WHERE id=? AND user_id=?", (analysis_id, user_id)
        ).fetchone()
    if not r:
        return None
    return {
        "id": r["id"],
        "type": r["type"],
        "inputs": json.loads(r["inputs_json"]),
        "outputs": json.loads(r["outputs_json"]),
        "created_at": r["created_at"],
    }


def delete_analysis(user_id, analysis_id):
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM analyses WHERE id=? AND user_id=?", (analysis_id, user_id)
        )
        return cur.rowcount > 0


def count_analyses(user_id):
    with get_db() as conn:
        return conn.execute(
            "SELECT COUNT(*) c FROM analyses WHERE user_id=?", (user_id,)
        ).fetchone()["c"]
