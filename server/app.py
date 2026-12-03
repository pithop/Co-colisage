#!/usr/bin/env python3
"""
BagVoyage Lightweight Production Server (Python 3.12 stdlib + SQLite WAL).
Designed for low-RAM headless Linux servers (e.g. mini-server-1: 3.7 GiB RAM, eMMC).
Serves both the REST API (/api/*) and the built Vite SPA (dist/).
"""

from __future__ import annotations

import json
import mimetypes
import os
import socket
import sqlite3
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

HOST = os.environ.get("BAGVOYAGE_HOST", "0.0.0.0")
PORT = int(os.environ.get("BAGVOYAGE_PORT", "8080"))
API_ONLY = os.environ.get("BAGVOYAGE_API_ONLY", "0") == "1"
BASE_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = Path(os.environ.get("BAGVOYAGE_DIST_DIR", str(BASE_DIR / "dist"))).resolve()
DATA_DIR = Path(os.environ.get("BAGVOYAGE_DATA_DIR", str(BASE_DIR / "data"))).resolve()
DB_PATH = DATA_DIR / "bagvoyage.db"

DB_LOCK = threading.Lock()
ALLOWED_COLLECTIONS = ("trips", "requests", "conversations")


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS collections (
                name TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            )
            """
        )
        now = int(time.time())
        for name in ALLOWED_COLLECTIONS:
            conn.execute(
                "INSERT OR IGNORE INTO collections(name, payload, updated_at) VALUES (?, '[]', ?)",
                (name, now),
            )
        conn.commit()


def read_all_state() -> dict:
    with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute("SELECT name, payload, updated_at FROM collections").fetchall()
    state: dict = {"trips": [], "requests": [], "conversations": [], "updatedAt": 0}
    max_ts = 0
    for name, payload, ts in rows:
        if name in ALLOWED_COLLECTIONS:
            try:
                state[name] = json.loads(payload)
            except json.JSONDecodeError:
                state[name] = []
            max_ts = max(max_ts, int(ts or 0))
    state["updatedAt"] = max_ts
    return state


def merge_by_id(existing: list[dict], incoming: list[dict]) -> list[dict]:
    by_id: dict[str, dict] = {}
    order: list[str] = []
    for item in incoming:
        if isinstance(item, dict) and item.get("id"):
            item_id = str(item["id"])
            if item_id not in by_id:
                order.append(item_id)
            by_id[item_id] = item
    for item in existing:
        if isinstance(item, dict) and item.get("id"):
            item_id = str(item["id"])
            if item_id not in by_id:
                order.append(item_id)
                by_id[item_id] = item
    return [by_id[i] for i in order]


def upsert_collection(name: str, items: list[dict], replace: bool = False) -> list[dict]:
    now = int(time.time())
    with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
        if replace:
            merged = [x for x in items if isinstance(x, dict)]
        else:
            row = conn.execute("SELECT payload FROM collections WHERE name = ?", (name,)).fetchone()
            existing = json.loads(row[0]) if row else []
            merged = merge_by_id(existing, items)
        conn.execute(
            "INSERT OR REPLACE INTO collections(name, payload, updated_at) VALUES (?, ?, ?)",
            (name, json.dumps(merged, ensure_ascii=False), now),
        )
        conn.commit()
    return merged


class BagVoyageHandler(BaseHTTPRequestHandler):
    server_version = "BagVoyage/1.0"

    def log_message(self, fmt: str, *args) -> None:
        # Compact structured log line for journald
        print(f"[bagvoyage] {self.address_string()} - {fmt % args}", flush=True)

    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def _send_json(self, data: dict | list, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict | list | None:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 5 * 1024 * 1024:
            return None
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/health":
            state = read_all_state()
            self._send_json(
                {
                    "status": "ok",
                    "service": "bagvoyage-api",
                    "host": socket.gethostname(),
                    "db": "sqlite-wal",
                    "counts": {
                        "trips": len(state["trips"]),
                        "requests": len(state["requests"]),
                        "conversations": len(state["conversations"]),
                    },
                    "updatedAt": state["updatedAt"],
                }
            )
            return

        if path == "/api/state":
            self._send_json(read_all_state())
            return

        if path in ("/api/trips", "/api/requests", "/api/conversations"):
            col = path.rsplit("/", 1)[-1]
            self._send_json(read_all_state()[col])
            return

        if path.startswith("/api/"):
            self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)
            return

        if API_ONLY:
            self._send_json(
                {
                    "service": "bagvoyage-api",
                    "mode": "api-only",
                    "frontend": "Vercel (auto-deploy via GitHub)",
                    "endpoints": ["/api/health", "/api/state", "/api/trips", "/api/requests", "/api/conversations"],
                }
            )
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        payload = self._read_json()
        if payload is None:
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return

        if path in ("/api/trips", "/api/requests", "/api/conversations"):
            col = path.rsplit("/", 1)[-1]
            items = payload if isinstance(payload, list) else [payload]
            updated = upsert_collection(col, items, replace=False)
            self._send_json({"ok": True, "count": len(updated)}, HTTPStatus.CREATED)
            return

        self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    def do_PUT(self) -> None:
        path = urlparse(self.path).path
        payload = self._read_json()
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/state":
            for col in ALLOWED_COLLECTIONS:
                if col in payload and isinstance(payload[col], list):
                    upsert_collection(col, payload[col], replace=False)
            self._send_json(read_all_state())
            return

        self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    def _serve_static(self, req_path: str) -> None:
        clean = req_path.lstrip("/")
        target = (DIST_DIR / clean).resolve()

        # Prevent directory traversal outside DIST_DIR
        if DIST_DIR not in target.parents and target != DIST_DIR:
            self._send_json({"error": "forbidden"}, HTTPStatus.FORBIDDEN)
            return

        if target.is_dir():
            target = target / "index.html"

        if not target.is_file():
            target = DIST_DIR / "index.html"

        if not target.is_file():
            self._send_json({"error": "dist_not_built"}, HTTPStatus.NOT_FOUND)
            return

        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"

        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        if "/assets/" in req_path:
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        else:
            self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), BagVoyageHandler)
    print(f"[bagvoyage] Listening on http://{HOST}:{PORT} (dist={DIST_DIR}, db={DB_PATH})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
