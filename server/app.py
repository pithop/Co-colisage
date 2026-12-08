#!/usr/bin/env python3
"""
BagVoyage Production Relational Backend (Python 3.12 stdlib + SQLite WAL).
Zero external pip dependencies. Tuned for low-RAM servers (mini-server-1: 3.7 GiB RAM, eMMC).
Serves REST API (/api/*) and optionally the built Vite SPA (dist/).
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import hmac
import html
import json
import mimetypes
import os
import re
import secrets
import smtplib
import socket
import sqlite3
import ssl
import threading
import time
import urllib.error
import urllib.parse
from urllib.parse import urlparse
import urllib.request
import uuid
from email.message import EmailMessage
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
SERVER_DIR = Path(__file__).resolve().parent


def load_dotenv() -> None:
    """Load key=value pairs from .env without failing if missing or overriding OS env."""
    candidates = [
        Path("/home/serveur/bagvoyage/.env"),
        BASE_DIR / ".env",
        SERVER_DIR / ".env",
    ]
    seen: set[Path] = set()
    for path in candidates:
        try:
            resolved = path.resolve()
        except OSError:
            continue
        if resolved in seen or not resolved.is_file():
            continue
        seen.add(resolved)
        try:
            lines = resolved.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        for raw_line in lines:
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[7:].strip()
            if "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if not key or not re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", key):
                continue
            if len(val) >= 2 and ((val[0] == val[-1] == '"') or (val[0] == val[-1] == "'")):
                val = val[1:-1]
            os.environ.setdefault(key, val)


load_dotenv()

HOST = os.environ.get("BAGVOYAGE_HOST", "0.0.0.0")
PORT = int(os.environ.get("BAGVOYAGE_PORT", "8080"))
API_ONLY = os.environ.get("BAGVOYAGE_API_ONLY", "0") == "1"
DIST_DIR = Path(os.environ.get("BAGVOYAGE_DIST_DIR", str(BASE_DIR / "dist"))).resolve()
DATA_DIR = Path(os.environ.get("BAGVOYAGE_DATA_DIR", str(BASE_DIR / "data"))).resolve()
DB_PATH = DATA_DIR / "bagvoyage.db"

DB_LOCK = threading.RLock()
ALLOWED_COLLECTIONS = ("trips", "requests", "conversations")
ALLOWED_KYC_DOC_TYPES = ("passport", "cni", "selfie", "proof_of_address")
MAX_JSON_BYTES = 6 * 1024 * 1024
MAX_KYC_FILE_BYTES = 3 * 1024 * 1024
SESSION_TTL_SECONDS = 30 * 24 * 3600
OTP_TTL_SECONDS = 10 * 60
OTP_MAX_ATTEMPTS = 5
PIN_MAX_ATTEMPTS = 5
PIN_LOCK_SECONDS = 300
PBKDF2_ITERATIONS = 210_000
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
HANDOVER_HMAC_SECRET = (
    os.environ.get("BAGVOYAGE_HANDOVER_HMAC_SECRET")
    or os.environ.get("VITE_HANDOVER_HMAC_SECRET")
    or "bv_handover_hmac_dev_key_2026"
)


class ProviderNotConfiguredError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class ProviderDeliveryError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def iso_to_epoch(value: str | None) -> int:
    if not value:
        return 0
    try:
        normalized = value.replace("Z", "+00:00")
        return int(dt.datetime.fromisoformat(normalized).timestamp())
    except ValueError:
        return 0


def env_str(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def get_config_status() -> dict[str, bool]:
    has_smtp = bool(env_str("SMTP_HOST") and env_str("SMTP_USER") and env_str("SMTP_PASS"))
    has_resend = bool(env_str("RESEND_API_KEY"))
    has_twilio = bool(
        env_str("TWILIO_ACCOUNT_SID")
        and env_str("TWILIO_AUTH_TOKEN")
        and env_str("TWILIO_FROM_NUMBER")
    )
    has_sms_webhook = bool(env_str("SMS_WEBHOOK_URL"))
    return {
        "googleOAuth": bool(env_str("BAGVOYAGE_GOOGLE_CLIENT_ID")),
        "email": has_smtp or has_resend,
        "sms": has_twilio or has_sms_webhook,
        "stripe": bool(env_str("STRIPE_SECRET_KEY")),
    }


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    actual_salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        actual_salt.encode("utf-8"),
        PBKDF2_ITERATIONS,
    ).hex()
    return digest, actual_salt


def verify_password(password: str, stored_hash: str | None, salt: str | None) -> bool:
    if not stored_hash or not salt:
        return False
    candidate, _ = hash_password(password, salt)
    return hmac.compare_digest(candidate, stored_hash)


def hash_code(code: str) -> str:
    return hashlib.sha256(code.strip().encode("utf-8")).hexdigest()


def generate_otp_code(digits: int = 6) -> str:
    bound = 10**digits
    return f"{secrets.randbelow(bound):0{digits}d}"


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with DB_LOCK, get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                username TEXT UNIQUE,
                first_name TEXT,
                last_name TEXT,
                name TEXT NOT NULL,
                password_hash TEXT,
                salt TEXT,
                phone TEXT,
                phone_verified INTEGER DEFAULT 0,
                email_verified INTEGER DEFAULT 0,
                google_sub TEXT UNIQUE,
                avatar TEXT,
                city TEXT,
                country TEXT,
                home_airport TEXT,
                role TEXT DEFAULT 'voyageur',
                roles_json TEXT,
                profile_selection TEXT DEFAULT 'both',
                active_platform TEXT DEFAULT 'voyageur',
                kyc_status TEXT DEFAULT 'unverified',
                iban TEXT,
                bio TEXT,
                trust_score INTEGER DEFAULT 50,
                rating REAL DEFAULT 0,
                reviews_count INTEGER DEFAULT 0,
                pro_verified INTEGER DEFAULT 0,
                is_admin INTEGER DEFAULT 0,
                created_at TEXT,
                updated_at TEXT
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

            CREATE TABLE IF NOT EXISTS verification_codes (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                target TEXT NOT NULL,
                channel TEXT NOT NULL,
                purpose TEXT NOT NULL,
                code_hash TEXT NOT NULL,
                expires_at INTEGER NOT NULL,
                attempts INTEGER DEFAULT 0,
                verified_at INTEGER,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_verification_lookup
                ON verification_codes(target, channel, purpose, created_at);

            CREATE TABLE IF NOT EXISTS kyc_submissions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                title TEXT,
                file_name TEXT,
                mime_type TEXT,
                file_data TEXT,
                status TEXT DEFAULT 'pending',
                reviewer_note TEXT,
                submitted_at TEXT NOT NULL,
                reviewed_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_kyc_user_id ON kyc_submissions(user_id, submitted_at);

            CREATE TABLE IF NOT EXISTS trips (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                payload_json TEXT NOT NULL,
                ticket_verified INTEGER DEFAULT 0,
                pnr TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS requests (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                participant_ids_json TEXT,
                payload_json TEXT NOT NULL,
                stage TEXT DEFAULT 'discussion',
                amount REAL DEFAULT 0,
                pickup_code TEXT,
                delivery_code TEXT,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS locker_reservations (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                airport_code TEXT,
                terminal_id TEXT,
                code_hash TEXT,
                expires_at INTEGER,
                used_at INTEGER,
                created_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_lockers_user_id ON locker_reservations(user_id);

            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                category TEXT,
                title TEXT,
                body TEXT,
                target_hash TEXT,
                read INTEGER DEFAULT 0,
                created_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id, created_at);

            CREATE TABLE IF NOT EXISTS collections (
                name TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            """
        )
        migrate_legacy_collections(conn)
        conn.commit()


def migrate_legacy_collections(conn: sqlite3.Connection) -> None:
    """Seamlessly import any trips/requests/conversations stored in legacy collections table."""
    now_iso = utc_now_iso()
    rows = conn.execute("SELECT name, payload, updated_at FROM collections").fetchall()
    for row in rows:
        name = row["name"]
        if name not in ALLOWED_COLLECTIONS:
            continue
        try:
            items = json.loads(row["payload"])
        except (TypeError, json.JSONDecodeError):
            continue
        if not isinstance(items, list):
            continue
        ts_val = int(row["updated_at"] or 0)
        ts_iso = (
            dt.datetime.fromtimestamp(ts_val, tz=dt.timezone.utc)
            .replace(microsecond=0)
            .isoformat()
            .replace("+00:00", "Z")
            if ts_val > 0
            else now_iso
        )
        for item in items:
            if not isinstance(item, dict) or not item.get("id"):
                continue
            item_id = str(item["id"])
            payload_str = json.dumps(item, ensure_ascii=False)
            if name == "trips":
                ticket_scan = item.get("ticketScan") if isinstance(item.get("ticketScan"), dict) else {}
                ticket_verified = 1 if (
                    item.get("isTicketVerified")
                    or item.get("ticketVerified")
                    or ticket_scan.get("ticketVerified")
                ) else 0
                pnr = item.get("pnr") or ticket_scan.get("pnr")
                conn.execute(
                    """
                    INSERT OR IGNORE INTO trips(id, user_id, payload_json, ticket_verified, pnr, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (item_id, item.get("userId"), payload_str, ticket_verified, pnr, ts_iso, ts_iso),
                )
            elif name == "requests":
                conn.execute(
                    """
                    INSERT OR IGNORE INTO requests(id, user_id, payload_json, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (item_id, item.get("userId"), payload_str, ts_iso, ts_iso),
                )
            elif name == "conversations":
                participants = item.get("participantIds")
                participants_json = json.dumps(participants if isinstance(participants, list) else [])
                stage = str(item.get("stage") or "discussion")
                amount = float(item.get("amount") or 0)
                pickup_code = str(item.get("pickupCode") or generate_otp_code(4))
                delivery_code = str(item.get("deliveryCode") or generate_otp_code(4))
                conn.execute(
                    """
                    INSERT OR IGNORE INTO conversations(
                        id, participant_ids_json, payload_json, stage, amount, pickup_code, delivery_code, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item_id,
                        participants_json,
                        payload_str,
                        stage,
                        amount,
                        pickup_code,
                        delivery_code,
                        ts_iso,
                    ),
                )


def serialize_user(row: sqlite3.Row | dict) -> dict:
    roles_raw = row["roles_json"]
    try:
        roles = json.loads(roles_raw) if roles_raw else [row["role"] or "voyageur"]
    except (TypeError, json.JSONDecodeError):
        roles = [row["role"] or "voyageur"]
    return {
        "id": row["id"],
        "email": row["email"],
        "username": row["username"],
        "firstName": row["first_name"] or "",
        "lastName": row["last_name"] or "",
        "name": row["name"],
        "phone": row["phone"] or "",
        "phoneVerified": bool(row["phone_verified"]),
        "emailVerified": bool(row["email_verified"]),
        "googleSub": row["google_sub"],
        "avatar": row["avatar"] or "",
        "city": row["city"] or "",
        "country": row["country"] or "",
        "homeAirport": row["home_airport"] or "",
        "role": row["role"] or "voyageur",
        "roles": roles,
        "profileSelection": row["profile_selection"] or "both",
        "activePlatform": row["active_platform"] or "voyageur",
        "kycStatus": row["kyc_status"] or "unverified",
        "iban": row["iban"] or "",
        "bio": row["bio"] or "",
        "trustScore": int(row["trust_score"] if row["trust_score"] is not None else 50),
        "rating": float(row["rating"] if row["rating"] is not None else 0),
        "reviewsCount": int(row["reviews_count"] if row["reviews_count"] is not None else 0),
        "proVerified": bool(row["pro_verified"]),
        "isAdmin": bool(row["is_admin"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def create_notification(
    conn: sqlite3.Connection,
    user_id: str | None,
    category: str,
    title: str,
    body: str,
    target_hash: str = "",
) -> str:
    notif_id = f"notif_{uuid.uuid4().hex[:16]}"
    conn.execute(
        """
        INSERT INTO notifications(id, user_id, category, title, body, target_hash, read, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (notif_id, user_id, category, title, body, target_hash, utc_now_iso()),
    )
    return notif_id


def create_session(conn: sqlite3.Connection, user_id: str) -> str:
    token = secrets.token_urlsafe(36)
    now = int(time.time())
    conn.execute(
        "INSERT INTO sessions(token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
        (token, user_id, now + SESSION_TTL_SECONDS, now),
    )
    return token


def send_email_real(to_email: str, subject: str, html_body: str) -> str:
    """Send a real transactional email via Resend HTTPS API or SMTP. Raises if unconfigured."""
    resend_key = env_str("RESEND_API_KEY")
    smtp_host = env_str("SMTP_HOST")
    smtp_user = env_str("SMTP_USER")
    smtp_pass = env_str("SMTP_PASS")

    if resend_key:
        from_addr = env_str("RESEND_FROM", env_str("SMTP_FROM", "BagVoyage <noreply@bagvoyage.app>"))
        payload = json.dumps(
            {
                "from": from_addr,
                "to": [to_email],
                "subject": subject,
                "html": html_body,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload,
            method="POST",
            headers={
                "Authorization": f"Bearer {resend_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "BagVoyage-Server/2.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                if resp.status >= 400:
                    raise ProviderDeliveryError("email_delivery_failed", f"Resend HTTP {resp.status}")
            return "resend"
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")[:300]
            raise ProviderDeliveryError("email_delivery_failed", f"Resend error {exc.code}: {detail}") from exc
        except (urllib.error.URLError, OSError) as exc:
            raise ProviderDeliveryError("email_delivery_failed", f"Resend network error: {exc}") from exc

    if smtp_host and smtp_user and smtp_pass:
        smtp_port = int(env_str("SMTP_PORT", "587") or "587")
        use_ssl = env_str("SMTP_USE_SSL", "0") == "1" or smtp_port == 465
        use_tls = env_str("SMTP_USE_TLS", "1") != "0"
        from_addr = env_str("SMTP_FROM", smtp_user)

        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = from_addr
        msg["To"] = to_email
        plain_text = re.sub(r"<[^>]+>", " ", html_body)
        msg.set_content(html.unescape(re.sub(r"\s+", " ", plain_text)).strip())
        msg.add_alternative(html_body, subtype="html")

        try:
            ctx = ssl.create_default_context()
            if use_ssl:
                with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=12, context=ctx) as client:
                    client.login(smtp_user, smtp_pass)
                    client.send_message(msg)
            else:
                with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as client:
                    client.ehlo()
                    if use_tls:
                        client.starttls(context=ctx)
                        client.ehlo()
                    client.login(smtp_user, smtp_pass)
                    client.send_message(msg)
            return "smtp"
        except (smtplib.SMTPException, OSError) as exc:
            raise ProviderDeliveryError("email_delivery_failed", f"SMTP delivery error: {exc}") from exc

    raise ProviderNotConfiguredError(
        "email_provider_not_configured",
        "Email delivery is not configured (set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS in .env).",
    )


def send_sms_real(to_phone: str, text_body: str) -> str:
    """Send a real SMS via Twilio REST API or SMS_WEBHOOK_URL. Raises if unconfigured."""
    tw_sid = env_str("TWILIO_ACCOUNT_SID")
    tw_token = env_str("TWILIO_AUTH_TOKEN")
    tw_from = env_str("TWILIO_FROM_NUMBER")
    webhook_url = env_str("SMS_WEBHOOK_URL")

    if tw_sid and tw_token and tw_from:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{urllib.parse.quote(tw_sid)}/Messages.json"
        data = urllib.parse.urlencode({"To": to_phone, "From": tw_from, "Body": text_body}).encode("utf-8")
        creds = base64.b64encode(f"{tw_sid}:{tw_token}".encode("utf-8")).decode("ascii")
        req = urllib.request.Request(
            url,
            data=data,
            method="POST",
            headers={
                "Authorization": f"Basic {creds}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                if resp.status >= 400:
                    raise ProviderDeliveryError("sms_delivery_failed", f"Twilio HTTP {resp.status}")
            return "twilio"
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")[:300]
            raise ProviderDeliveryError("sms_delivery_failed", f"Twilio error {exc.code}: {detail}") from exc
        except (urllib.error.URLError, OSError) as exc:
            raise ProviderDeliveryError("sms_delivery_failed", f"Twilio network error: {exc}") from exc

    if webhook_url:
        payload = json.dumps({"to": to_phone, "message": text_body}).encode("utf-8")
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        secret = env_str("SMS_WEBHOOK_SECRET")
        if secret:
            headers["X-Webhook-Secret"] = secret
        req = urllib.request.Request(webhook_url, data=payload, method="POST", headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                if resp.status >= 400:
                    raise ProviderDeliveryError("sms_delivery_failed", f"SMS webhook HTTP {resp.status}")
            return "webhook"
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")[:300]
            raise ProviderDeliveryError("sms_delivery_failed", f"SMS webhook error {exc.code}: {detail}") from exc
        except (urllib.error.URLError, OSError) as exc:
            raise ProviderDeliveryError("sms_delivery_failed", f"SMS webhook network error: {exc}") from exc

    raise ProviderNotConfiguredError(
        "sms_provider_not_configured",
        "SMS delivery is not configured (set TWILIO_* or SMS_WEBHOOK_URL in .env).",
    )


def verify_google_id_token(credential: str) -> dict:
    url = f"https://oauth2.googleapis.com/tokeninfo?id_token={urllib.parse.quote(credential)}"
    req = urllib.request.Request(url, method="GET", headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            info = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise ValueError(f"Google token rejected ({exc.code})") from exc
    except (urllib.error.URLError, json.JSONDecodeError, OSError) as exc:
        raise ValueError(f"Google verification unavailable: {exc}") from exc

    if not isinstance(info, dict) or not info.get("sub") or not info.get("email"):
        raise ValueError("Missing Google token claims")
    if str(info.get("email_verified", "")).lower() != "true":
        raise ValueError("Google email is not verified")
    expected_client_id = env_str("BAGVOYAGE_GOOGLE_CLIENT_ID")
    if expected_client_id and info.get("aud") != expected_client_id:
        raise ValueError("Google token audience mismatch")
    return info


def read_relational_state() -> dict:
    with DB_LOCK, get_conn() as conn:
        trips_rows = conn.execute(
            "SELECT id, user_id, payload_json, ticket_verified, pnr, updated_at FROM trips ORDER BY updated_at DESC"
        ).fetchall()
        req_rows = conn.execute(
            "SELECT id, user_id, payload_json, updated_at FROM requests ORDER BY updated_at DESC"
        ).fetchall()
        conv_rows = conn.execute(
            """
            SELECT id, participant_ids_json, payload_json, stage, amount, pickup_code, delivery_code, updated_at
            FROM conversations ORDER BY updated_at DESC
            """
        ).fetchall()

    trips: list[dict] = []
    requests_list: list[dict] = []
    conversations: list[dict] = []
    max_ts = 0

    for row in trips_rows:
        max_ts = max(max_ts, iso_to_epoch(row["updated_at"]))
        try:
            obj = json.loads(row["payload_json"])
        except json.JSONDecodeError:
            continue
        if isinstance(obj, dict):
            if row["user_id"] and not obj.get("userId"):
                obj["userId"] = row["user_id"]
            if row["ticket_verified"]:
                obj["isTicketVerified"] = True
            if row["pnr"] and not obj.get("pnr"):
                obj["pnr"] = row["pnr"]
            trips.append(obj)

    for row in req_rows:
        max_ts = max(max_ts, iso_to_epoch(row["updated_at"]))
        try:
            obj = json.loads(row["payload_json"])
        except json.JSONDecodeError:
            continue
        if isinstance(obj, dict):
            if row["user_id"] and not obj.get("userId"):
                obj["userId"] = row["user_id"]
            requests_list.append(obj)

    for row in conv_rows:
        max_ts = max(max_ts, iso_to_epoch(row["updated_at"]))
        try:
            obj = json.loads(row["payload_json"])
        except json.JSONDecodeError:
            continue
        if isinstance(obj, dict):
            obj["stage"] = row["stage"] or obj.get("stage") or "discussion"
            if row["amount"] is not None:
                obj["amount"] = row["amount"]
            if row["pickup_code"]:
                obj["pickupCode"] = row["pickup_code"]
            if row["delivery_code"]:
                obj["deliveryCode"] = row["delivery_code"]
            conversations.append(obj)

    return {
        "trips": trips,
        "requests": requests_list,
        "conversations": conversations,
        "updatedAt": max_ts,
    }


def upsert_trips(conn: sqlite3.Connection, items: list[dict], actor_user_id: str | None) -> list[str]:
    now_iso = utc_now_iso()
    saved_ids: list[str] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        trip_id = str(item.get("id") or f"trip_{uuid.uuid4().hex[:12]}")
        item["id"] = trip_id
        owner_id = str(item.get("userId") or actor_user_id or "") or None
        if owner_id:
            item["userId"] = owner_id
        ticket_scan = item.get("ticketScan") if isinstance(item.get("ticketScan"), dict) else {}
        ticket_verified = 1 if (
            item.get("isTicketVerified")
            or item.get("ticketVerified")
            or ticket_scan.get("ticketVerified")
        ) else 0
        pnr = item.get("pnr") or ticket_scan.get("pnr")
        existing = conn.execute("SELECT created_at, user_id FROM trips WHERE id = ?", (trip_id,)).fetchone()
        created_at = existing["created_at"] if existing else now_iso
        if existing and existing["user_id"] and not owner_id:
            owner_id = existing["user_id"]
        payload_str = json.dumps(item, ensure_ascii=False)
        conn.execute(
            """
            INSERT INTO trips(id, user_id, payload_json, ticket_verified, pnr, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                user_id = COALESCE(excluded.user_id, trips.user_id),
                payload_json = excluded.payload_json,
                ticket_verified = excluded.ticket_verified,
                pnr = COALESCE(excluded.pnr, trips.pnr),
                updated_at = excluded.updated_at
            """,
            (trip_id, owner_id, payload_str, ticket_verified, pnr, created_at, now_iso),
        )
        saved_ids.append(trip_id)
    return saved_ids


def upsert_requests(conn: sqlite3.Connection, items: list[dict], actor_user_id: str | None) -> list[str]:
    now_iso = utc_now_iso()
    saved_ids: list[str] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        req_id = str(item.get("id") or f"req_{uuid.uuid4().hex[:12]}")
        item["id"] = req_id
        owner_id = str(item.get("userId") or actor_user_id or "") or None
        if owner_id:
            item["userId"] = owner_id
        existing = conn.execute("SELECT created_at, user_id FROM requests WHERE id = ?", (req_id,)).fetchone()
        created_at = existing["created_at"] if existing else now_iso
        if existing and existing["user_id"] and not owner_id:
            owner_id = existing["user_id"]
        payload_str = json.dumps(item, ensure_ascii=False)
        conn.execute(
            """
            INSERT INTO requests(id, user_id, payload_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                user_id = COALESCE(excluded.user_id, requests.user_id),
                payload_json = excluded.payload_json,
                updated_at = excluded.updated_at
            """,
            (req_id, owner_id, payload_str, created_at, now_iso),
        )
        saved_ids.append(req_id)
    return saved_ids


def upsert_conversations(conn: sqlite3.Connection, items: list[dict], actor_user_id: str | None) -> list[str]:
    now_iso = utc_now_iso()
    saved_ids: list[str] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        conv_id = str(item.get("id") or f"conv_{uuid.uuid4().hex[:12]}")
        item["id"] = conv_id
        existing = conn.execute(
            "SELECT pickup_code, delivery_code, participant_ids_json FROM conversations WHERE id = ?",
            (conv_id,),
        ).fetchone()

        participants = item.get("participantIds")
        if not isinstance(participants, list):
            if existing and existing["participant_ids_json"]:
                try:
                    participants = json.loads(existing["participant_ids_json"])
                except json.JSONDecodeError:
                    participants = []
            else:
                participants = [actor_user_id] if actor_user_id else []
        elif actor_user_id and actor_user_id not in participants:
            participants = list(participants) + [actor_user_id]
        item["participantIds"] = participants

        stage = str(item.get("stage") or "discussion")
        amount = float(item.get("amount") or 0)
        pickup_code = str(
            item.get("pickupCode") or (existing["pickup_code"] if existing else "") or generate_otp_code(4)
        )
        delivery_code = str(
            item.get("deliveryCode") or (existing["delivery_code"] if existing else "") or generate_otp_code(4)
        )
        item["pickupCode"] = pickup_code
        item["deliveryCode"] = delivery_code

        payload_str = json.dumps(item, ensure_ascii=False)
        conn.execute(
            """
            INSERT INTO conversations(
                id, participant_ids_json, payload_json, stage, amount, pickup_code, delivery_code, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                participant_ids_json = excluded.participant_ids_json,
                payload_json = excluded.payload_json,
                stage = excluded.stage,
                amount = excluded.amount,
                pickup_code = excluded.pickup_code,
                delivery_code = excluded.delivery_code,
                updated_at = excluded.updated_at
            """,
            (
                conv_id,
                json.dumps(participants, ensure_ascii=False),
                payload_str,
                stage,
                amount,
                pickup_code,
                delivery_code,
                now_iso,
            ),
        )
        saved_ids.append(conv_id)
    return saved_ids


def get_health_counts() -> dict[str, int]:
    with DB_LOCK, get_conn() as conn:
        now = int(time.time())
        return {
            "users": conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],
            "sessions": conn.execute("SELECT COUNT(*) FROM sessions WHERE expires_at > ?", (now,)).fetchone()[0],
            "kycSubmissions": conn.execute("SELECT COUNT(*) FROM kyc_submissions").fetchone()[0],
            "trips": conn.execute("SELECT COUNT(*) FROM trips").fetchone()[0],
            "requests": conn.execute("SELECT COUNT(*) FROM requests").fetchone()[0],
            "conversations": conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0],
            "lockerReservations": conn.execute("SELECT COUNT(*) FROM locker_reservations").fetchone()[0],
            "notifications": conn.execute("SELECT COUNT(*) FROM notifications").fetchone()[0],
        }


class BagVoyageHandler(BaseHTTPRequestHandler):
    server_version = "BagVoyage/2.0"

    def log_message(self, fmt: str, *args) -> None:
        print(f"[bagvoyage] {self.address_string()} - {fmt % args}", flush=True)

    def _send_cors(self) -> None:
        origin = self.headers.get("Origin")
        self.send_header("Access-Control-Allow-Origin", origin if origin else "*")
        if origin:
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Key")
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, data: dict | list, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> tuple[dict | list | None, int | None]:
        raw_len = self.headers.get("Content-Length", "0") or "0"
        try:
            length = int(raw_len)
        except ValueError:
            return None, HTTPStatus.BAD_REQUEST
        if length <= 0:
            return {}, None
        if length > MAX_JSON_BYTES:
            return None, HTTPStatus.REQUEST_ENTITY_TOO_LARGE
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8")), None
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, HTTPStatus.BAD_REQUEST

    def _extract_bearer_token(self) -> str | None:
        auth = self.headers.get("Authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
            return token or None
        return None

    def _get_current_user(self) -> sqlite3.Row | None:
        token = self._extract_bearer_token()
        if not token:
            return None
        now = int(time.time())
        with DB_LOCK, get_conn() as conn:
            row = conn.execute(
                """
                SELECT u.*, s.expires_at AS session_expires_at
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ?
                """,
                (token,),
            ).fetchone()
            if not row:
                return None
            if int(row["session_expires_at"]) <= now:
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                conn.commit()
                return None
            return row

    def _require_auth(self) -> sqlite3.Row | None:
        user = self._get_current_user()
        if not user:
            self._send_json({"error": "unauthorized", "message": "Authentication required."}, HTTPStatus.UNAUTHORIZED)
            return None
        return user

    def _is_admin_authorized(self) -> tuple[bool, sqlite3.Row | None]:
        admin_key = env_str("BAGVOYAGE_ADMIN_KEY")
        header_key = self.headers.get("X-Admin-Key", "").strip()
        if admin_key and header_key and hmac.compare_digest(header_key, admin_key):
            return True, self._get_current_user()
        user = self._get_current_user()
        if user and int(user["is_admin"] or 0) == 1:
            return True, user
        return False, user

    def _require_admin(self) -> tuple[bool, sqlite3.Row | None]:
        ok, user = self._is_admin_authorized()
        if not ok:
            status = HTTPStatus.FORBIDDEN if user else HTTPStatus.UNAUTHORIZED
            self._send_json({"error": "admin_required", "message": "Admin privileges required."}, status)
            return False, None
        return True, user

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        if path == "/api/health":
            state = read_relational_state()
            self._send_json(
                {
                    "status": "ok",
                    "service": "bagvoyage-api",
                    "host": socket.gethostname(),
                    "db": "sqlite-wal",
                    "counts": get_health_counts(),
                    "updatedAt": state["updatedAt"],
                    "timestamp": utc_now_iso(),
                }
            )
            return

        if path == "/api/config/status":
            self._send_json(get_config_status())
            return

        if path == "/api/auth/me":
            user = self._require_auth()
            if user:
                self._send_json({"user": serialize_user(user)})
            return

        if path == "/api/kyc/status":
            user = self._require_auth()
            if not user:
                return
            include_data = query.get("includeData", ["0"])[0] == "1" and bool(user["is_admin"])
            with DB_LOCK, get_conn() as conn:
                docs = conn.execute(
                    """
                    SELECT id, user_id, doc_type, title, file_name, mime_type, file_data, status, reviewer_note, submitted_at, reviewed_at
                    FROM kyc_submissions
                    WHERE user_id = ?
                    ORDER BY submitted_at DESC
                    """,
                    (user["id"],),
                ).fetchall()
            items = []
            for d in docs:
                entry = {
                    "id": d["id"],
                    "docType": d["doc_type"],
                    "title": d["title"] or "",
                    "fileName": d["file_name"] or "",
                    "mimeType": d["mime_type"] or "",
                    "status": d["status"],
                    "reviewerNote": d["reviewer_note"] or "",
                    "submittedAt": d["submitted_at"],
                    "reviewedAt": d["reviewed_at"],
                }
                if include_data:
                    entry["fileData"] = d["file_data"] or ""
                items.append(entry)
            self._send_json({"kycStatus": user["kyc_status"] or "unverified", "documents": items})
            return

        if path == "/api/admin/overview":
            ok, _ = self._require_admin()
            if not ok:
                return
            with DB_LOCK, get_conn() as conn:
                pending_rows = conn.execute(
                    """
                    SELECT k.id, k.user_id, k.doc_type, k.title, k.file_name, k.mime_type, k.file_data,
                           k.status, k.reviewer_note, k.submitted_at,
                           u.email AS user_email, u.name AS user_name, u.city AS user_city, u.kyc_status AS user_kyc_status
                    FROM kyc_submissions k
                    LEFT JOIN users u ON u.id = k.user_id
                    WHERE k.status = 'pending'
                    ORDER BY k.submitted_at DESC
                    """
                ).fetchall()
                user_rows = conn.execute(
                    "SELECT * FROM users ORDER BY created_at DESC LIMIT 100"
                ).fetchall()
            state = read_relational_state()
            pending_kyc = [
                {
                    "id": r["id"],
                    "userId": r["user_id"],
                    "userEmail": r["user_email"],
                    "userName": r["user_name"],
                    "userCity": r["user_city"] or "",
                    "userKycStatus": r["user_kyc_status"],
                    "docType": r["doc_type"],
                    "title": r["title"] or "",
                    "fileName": r["file_name"] or "",
                    "mimeType": r["mime_type"] or "",
                    "fileData": r["file_data"] or "",
                    "status": r["status"],
                    "submittedAt": r["submitted_at"],
                }
                for r in pending_rows
            ]
            self._send_json(
                {
                    "counts": get_health_counts(),
                    "pendingKycCount": len(pending_kyc),
                    "pendingKyc": pending_kyc,
                    "users": [serialize_user(u) for u in user_rows],
                    "trips": state["trips"],
                    "requests": state["requests"],
                    "conversations": state["conversations"],
                }
            )
            return

        if path == "/api/notifications":
            user = self._require_auth()
            if not user:
                return
            with DB_LOCK, get_conn() as conn:
                rows = conn.execute(
                    """
                    SELECT id, category, title, body, target_hash, read, created_at
                    FROM notifications
                    WHERE user_id = ?
                    ORDER BY created_at DESC
                    LIMIT 100
                    """,
                    (user["id"],),
                ).fetchall()
            notifs = [
                {
                    "id": r["id"],
                    "category": r["category"] or "system",
                    "title": r["title"] or "",
                    "body": r["body"] or "",
                    "targetHash": r["target_hash"] or "",
                    "read": bool(r["read"]),
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
            unread = sum(1 for n in notifs if not n["read"])
            self._send_json({"notifications": notifs, "unreadCount": unread})
            return

        if path == "/api/state":
            self._send_json(read_relational_state())
            return

        if path in ("/api/trips", "/api/requests", "/api/conversations"):
            col = path.rsplit("/", 1)[-1]
            self._send_json(read_relational_state()[col])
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
                    "endpoints": [
                        "/api/health",
                        "/api/config/status",
                        "/api/auth/register",
                        "/api/auth/login",
                        "/api/auth/me",
                        "/api/auth/google",
                        "/api/kyc/submit",
                        "/api/kyc/status",
                        "/api/admin/overview",
                        "/api/admin/kyc/review",
                        "/api/state",
                        "/api/trips",
                        "/api/requests",
                        "/api/conversations",
                        "/api/lockers/reserve",
                        "/api/lockers/verify",
                        "/api/notifications",
                    ],
                }
            )
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        payload, err_status = self._read_json()
        if err_status is not None:
            err_code = "payload_too_large" if err_status == HTTPStatus.REQUEST_ENTITY_TOO_LARGE else "invalid_json"
            self._send_json({"error": err_code}, err_status)
            return

        # --- Auth endpoints ---
        if path == "/api/auth/register":
            self._handle_register(payload)
            return
        if path == "/api/auth/login":
            self._handle_login(payload)
            return
        if path == "/api/auth/logout":
            self._handle_logout()
            return
        if path == "/api/auth/google":
            self._handle_google_auth(payload)
            return
        if path == "/api/auth/send-email-code":
            self._handle_send_email_code(payload)
            return
        if path == "/api/auth/verify-email-code":
            self._handle_verify_email_code(payload)
            return
        if path == "/api/auth/send-sms-code":
            self._handle_send_sms_code(payload)
            return
        if path == "/api/auth/verify-sms-code":
            self._handle_verify_sms_code(payload)
            return
        if path == "/api/auth/forgot-password":
            self._handle_forgot_password(payload)
            return
        if path == "/api/auth/reset-password":
            self._handle_reset_password(payload)
            return

        # --- KYC & Admin ---
        if path == "/api/kyc/submit":
            self._handle_kyc_submit(payload)
            return
        if path == "/api/admin/kyc/review":
            self._handle_admin_kyc_review(payload)
            return

        # --- Lockers ---
        if path == "/api/lockers/reserve":
            self._handle_locker_reserve(payload)
            return
        if path == "/api/lockers/verify":
            self._handle_locker_verify(payload)
            return

        # --- Notifications ---
        if path == "/api/notifications/read":
            self._handle_notifications_read(payload)
            return

        # --- Conversations sub-routes ---
        if path.startswith("/api/conversations/") and path.endswith("/messages"):
            conv_id = urllib.parse.unquote(path[len("/api/conversations/") : -len("/messages")].strip("/"))
            self._handle_conversation_message(conv_id, payload)
            return
        if path.startswith("/api/conversations/") and path.endswith("/verify-pin"):
            conv_id = urllib.parse.unquote(path[len("/api/conversations/") : -len("/verify-pin")].strip("/"))
            self._handle_conversation_verify_pin(conv_id, payload)
            return

        # --- Collections CRUD ---
        if path in ("/api/trips", "/api/requests", "/api/conversations"):
            if not isinstance(payload, (dict, list)):
                self._send_json({"error": "invalid_payload"}, HTTPStatus.BAD_REQUEST)
                return
            items = payload if isinstance(payload, list) else [payload]
            user = self._get_current_user()
            actor_id = user["id"] if user else None
            with DB_LOCK, get_conn() as conn:
                if path == "/api/trips":
                    saved = upsert_trips(conn, items, actor_id)
                    total = conn.execute("SELECT COUNT(*) FROM trips").fetchone()[0]
                elif path == "/api/requests":
                    saved = upsert_requests(conn, items, actor_id)
                    total = conn.execute("SELECT COUNT(*) FROM requests").fetchone()[0]
                else:
                    saved = upsert_conversations(conn, items, actor_id)
                    total = conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0]
                conn.commit()
            self._send_json({"ok": True, "count": total, "ids": saved}, HTTPStatus.CREATED)
            return

        self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    def do_PUT(self) -> None:
        path = urlparse(self.path).path
        payload, err_status = self._read_json()
        if err_status is not None or not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, err_status or HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/auth/me":
            self._handle_update_me(payload)
            return

        if path == "/api/state":
            user = self._get_current_user()
            actor_id = user["id"] if user else None
            with DB_LOCK, get_conn() as conn:
                if isinstance(payload.get("trips"), list):
                    upsert_trips(conn, payload["trips"], actor_id)
                if isinstance(payload.get("requests"), list):
                    upsert_requests(conn, payload["requests"], actor_id)
                if isinstance(payload.get("conversations"), list):
                    upsert_conversations(conn, payload["conversations"], actor_id)
                conn.commit()
            self._send_json(read_relational_state())
            return

        self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    def do_PATCH(self) -> None:
        path = urlparse(self.path).path
        payload, err_status = self._read_json()
        if err_status is not None or not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, err_status or HTTPStatus.BAD_REQUEST)
            return

        if path == "/api/auth/me":
            self._handle_update_me(payload)
            return

        self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        for prefix, table in (("/api/trips/", "trips"), ("/api/requests/", "requests")):
            if path.startswith(prefix):
                item_id = urllib.parse.unquote(path[len(prefix) :].strip("/"))
                if not item_id or "/" in item_id:
                    self._send_json({"error": "invalid_id"}, HTTPStatus.BAD_REQUEST)
                    return
                user = self._get_current_user()
                with DB_LOCK, get_conn() as conn:
                    row = conn.execute(f"SELECT id, user_id FROM {table} WHERE id = ?", (item_id,)).fetchone()
                    if not row:
                        self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)
                        return
                    owner_id = row["user_id"]
                    if owner_id:
                        if not user:
                            self._send_json({"error": "unauthorized"}, HTTPStatus.UNAUTHORIZED)
                            return
                        if user["id"] != owner_id and not bool(user["is_admin"]):
                            self._send_json({"error": "forbidden"}, HTTPStatus.FORBIDDEN)
                            return
                    conn.execute(f"DELETE FROM {table} WHERE id = ?", (item_id,))
                    conn.commit()
                self._send_json({"ok": True, "deleted": item_id})
                return

        self._send_json({"error": "not_found"}, HTTPStatus.NOT_FOUND)

    # --- Handlers ---

    def _handle_register(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        email = str(payload.get("email") or "").strip().lower()
        password = str(payload.get("password") or "")
        if not EMAIL_RE.match(email):
            self._send_json({"error": "invalid_email", "message": "Adresse e-mail invalide."}, HTTPStatus.BAD_REQUEST)
            return
        if len(password) < 8:
            self._send_json(
                {"error": "weak_password", "message": "Le mot de passe doit contenir au moins 8 caractères."},
                HTTPStatus.BAD_REQUEST,
            )
            return

        username_raw = str(payload.get("username") or "").strip()
        username = username_raw.lower() if username_raw else None
        first_name = str(payload.get("firstName") or payload.get("first_name") or "").strip()
        last_name = str(payload.get("lastName") or payload.get("last_name") or "").strip()
        full_name = str(payload.get("name") or f"{first_name} {last_name}".strip() or email.split("@", 1)[0]).strip()
        city = str(payload.get("city") or "").strip()
        country = str(payload.get("country") or "").strip()
        home_airport = str(payload.get("homeAirport") or payload.get("home_airport") or "").strip()
        phone = str(payload.get("phone") or "").strip()
        role = str(payload.get("role") or "voyageur").strip() or "voyageur"
        profile_selection = str(payload.get("profileSelection") or "both").strip() or "both"
        active_platform = str(payload.get("activePlatform") or role or "voyageur").strip()

        admin_email = env_str("BAGVOYAGE_ADMIN_EMAIL").lower()
        is_admin = 1 if (admin_email and email == admin_email) else 0

        pw_hash, salt = hash_password(password)
        user_id = f"usr_{uuid.uuid4().hex[:16]}"
        now_iso = utc_now_iso()

        with DB_LOCK, get_conn() as conn:
            if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
                self._send_json(
                    {"error": "email_already_exists", "message": "Un compte existe déjà avec cet e-mail."},
                    HTTPStatus.CONFLICT,
                )
                return
            if username and conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
                self._send_json(
                    {"error": "username_already_exists", "message": "Ce nom d'utilisateur est déjà pris."},
                    HTTPStatus.CONFLICT,
                )
                return
            conn.execute(
                """
                INSERT INTO users(
                    id, email, username, first_name, last_name, name, password_hash, salt,
                    phone, city, country, home_airport, role, roles_json,
                    profile_selection, active_platform, kyc_status, trust_score, is_admin,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unverified', 50, ?, ?, ?)
                """,
                (
                    user_id,
                    email,
                    username,
                    first_name,
                    last_name,
                    full_name,
                    pw_hash,
                    salt,
                    phone,
                    city,
                    country,
                    home_airport,
                    role,
                    json.dumps([role]),
                    profile_selection,
                    active_platform,
                    is_admin,
                    now_iso,
                    now_iso,
                ),
            )
            token = create_session(conn, user_id)
            create_notification(
                conn,
                user_id,
                "account",
                "Bienvenue sur BagVoyage",
                "Votre compte a été créé. Pensez à vérifier votre identité KYC pour débloquer tous les transferts.",
            )
            user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            conn.commit()

        self._send_json({"user": serialize_user(user_row), "token": token}, HTTPStatus.CREATED)

    def _handle_login(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        identifier = str(payload.get("email") or payload.get("identifier") or payload.get("username") or "").strip().lower()
        password = str(payload.get("password") or "")
        if not identifier or not password:
            self._send_json({"error": "missing_credentials"}, HTTPStatus.BAD_REQUEST)
            return

        with DB_LOCK, get_conn() as conn:
            user_row = conn.execute(
                "SELECT * FROM users WHERE email = ? OR username = ?",
                (identifier, identifier),
            ).fetchone()
            if not user_row or not verify_password(password, user_row["password_hash"], user_row["salt"]):
                self._send_json(
                    {"error": "invalid_credentials", "message": "Identifiants incorrects."},
                    HTTPStatus.UNAUTHORIZED,
                )
                return
            token = create_session(conn, user_row["id"])
            conn.commit()

        self._send_json({"user": serialize_user(user_row), "token": token})

    def _handle_logout(self) -> None:
        token = self._extract_bearer_token()
        if token:
            with DB_LOCK, get_conn() as conn:
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                conn.commit()
        self._send_json({"ok": True})

    def _handle_update_me(self, payload: dict) -> None:
        user = self._require_auth()
        if not user:
            return
        allowed_map = {
            "name": "name",
            "firstName": "first_name",
            "lastName": "last_name",
            "phone": "phone",
            "city": "city",
            "country": "country",
            "homeAirport": "home_airport",
            "bio": "bio",
            "iban": "iban",
            "activePlatform": "active_platform",
            "profileSelection": "profile_selection",
            "avatar": "avatar",
            "role": "role",
        }
        updates: dict[str, object] = {}
        for api_key, col_name in allowed_map.items():
            if api_key in payload and payload[api_key] is not None:
                val = str(payload[api_key]).strip()
                if api_key == "name" and not val:
                    continue
                updates[col_name] = val

        if "roles" in payload and isinstance(payload["roles"], list):
            updates["roles_json"] = json.dumps([str(r) for r in payload["roles"] if str(r).strip()])

        if "phone" in updates and updates["phone"] != (user["phone"] or ""):
            updates["phone_verified"] = 0

        if not updates:
            self._send_json({"user": serialize_user(user)})
            return

        updates["updated_at"] = utc_now_iso()
        set_clause = ", ".join(f"{col} = ?" for col in updates)
        values = list(updates.values()) + [user["id"]]

        with DB_LOCK, get_conn() as conn:
            conn.execute(f"UPDATE users SET {set_clause} WHERE id = ?", values)
            updated_row = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
            conn.commit()

        self._send_json({"user": serialize_user(updated_row)})

    def _handle_google_auth(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        credential = str(payload.get("credential") or "").strip()
        if not credential or credential.count(".") != 2:
            self._send_json(
                {"error": "invalid_credential", "message": "Un jeton Google JWT valide (credential) est requis."},
                HTTPStatus.BAD_REQUEST,
            )
            return

        try:
            info = verify_google_id_token(credential)
        except ValueError as exc:
            self._send_json({"error": "google_auth_failed", "message": str(exc)}, HTTPStatus.UNAUTHORIZED)
            return

        sub = str(info["sub"])
        email = str(info["email"]).strip().lower()
        first_name = str(info.get("given_name") or "").strip()
        last_name = str(info.get("family_name") or "").strip()
        full_name = str(info.get("name") or f"{first_name} {last_name}".strip() or email.split("@", 1)[0]).strip()
        avatar = str(info.get("picture") or "").strip()
        admin_email = env_str("BAGVOYAGE_ADMIN_EMAIL").lower()
        now_iso = utc_now_iso()

        with DB_LOCK, get_conn() as conn:
            existing = conn.execute(
                "SELECT * FROM users WHERE google_sub = ? OR email = ?",
                (sub, email),
            ).fetchone()
            if existing:
                is_admin = 1 if (existing["is_admin"] or (admin_email and email == admin_email)) else 0
                conn.execute(
                    """
                    UPDATE users
                    SET google_sub = ?,
                        email_verified = 1,
                        name = COALESCE(NULLIF(name, ''), ?),
                        first_name = COALESCE(NULLIF(first_name, ''), ?),
                        last_name = COALESCE(NULLIF(last_name, ''), ?),
                        avatar = COALESCE(NULLIF(avatar, ''), ?),
                        is_admin = ?,
                        updated_at = ?
                    WHERE id = ?
                    """,
                    (sub, full_name, first_name, last_name, avatar, is_admin, now_iso, existing["id"]),
                )
                user_id = existing["id"]
            else:
                user_id = f"usr_{uuid.uuid4().hex[:16]}"
                is_admin = 1 if (admin_email and email == admin_email) else 0
                conn.execute(
                    """
                    INSERT INTO users(
                        id, email, first_name, last_name, name, google_sub, email_verified, avatar,
                        role, roles_json, profile_selection, active_platform, kyc_status,
                        trust_score, is_admin, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'voyageur', '["voyageur"]', 'both', 'voyageur', 'unverified', 55, ?, ?, ?)
                    """,
                    (user_id, email, first_name, last_name, full_name, sub, avatar, is_admin, now_iso, now_iso),
                )
                create_notification(
                    conn,
                    user_id,
                    "account",
                    "Compte Google connecté",
                    "Votre adresse e-mail est vérifiée via Google.",
                )
            token = create_session(conn, user_id)
            user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            conn.commit()

        self._send_json({"user": serialize_user(user_row), "token": token})

    def _issue_verification_code(
        self,
        user_id: str | None,
        target: str,
        channel: str,
        purpose: str,
    ) -> tuple[str, str]:
        code_id = f"otp_{uuid.uuid4().hex[:16]}"
        code = generate_otp_code(6)
        now = int(time.time())
        with DB_LOCK, get_conn() as conn:
            conn.execute(
                """
                INSERT INTO verification_codes(
                    id, user_id, target, channel, purpose, code_hash, expires_at, attempts, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (code_id, user_id, target, channel, purpose, hash_code(code), now + OTP_TTL_SECONDS, now),
            )
            conn.commit()
        return code_id, code

    def _delete_verification_code(self, code_id: str) -> None:
        with DB_LOCK, get_conn() as conn:
            conn.execute("DELETE FROM verification_codes WHERE id = ?", (code_id,))
            conn.commit()

    def _verify_code_record(
        self,
        target: str,
        channel: str,
        purpose: str,
        code: str,
        user_id: str | None = None,
    ) -> tuple[bool, str, int, sqlite3.Row | None]:
        now = int(time.time())
        with DB_LOCK, get_conn() as conn:
            if user_id:
                row = conn.execute(
                    """
                    SELECT * FROM verification_codes
                    WHERE target = ? AND channel = ? AND purpose = ? AND verified_at IS NULL
                      AND (user_id = ? OR user_id IS NULL)
                    ORDER BY created_at DESC LIMIT 1
                    """,
                    (target, channel, purpose, user_id),
                ).fetchone()
            else:
                row = conn.execute(
                    """
                    SELECT * FROM verification_codes
                    WHERE target = ? AND channel = ? AND purpose = ? AND verified_at IS NULL
                    ORDER BY created_at DESC LIMIT 1
                    """,
                    (target, channel, purpose),
                ).fetchone()

            if not row:
                return False, "code_not_found", HTTPStatus.BAD_REQUEST, None
            if int(row["expires_at"]) < now:
                return False, "code_expired", HTTPStatus.BAD_REQUEST, None
            if int(row["attempts"] or 0) >= OTP_MAX_ATTEMPTS:
                return False, "too_many_attempts", HTTPStatus.TOO_MANY_REQUESTS, None

            if not hmac.compare_digest(hash_code(code), row["code_hash"]):
                conn.execute(
                    "UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?",
                    (row["id"],),
                )
                conn.commit()
                return False, "invalid_code", HTTPStatus.BAD_REQUEST, None

            conn.execute("UPDATE verification_codes SET verified_at = ? WHERE id = ?", (now, row["id"]))
            conn.commit()
            return True, "ok", HTTPStatus.OK, row

    def _handle_send_email_code(self, payload: dict | list | None) -> None:
        if payload is not None and not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        body = payload or {}
        user = self._get_current_user()
        target_email = str(body.get("email") or (user["email"] if user else "")).strip().lower()
        if not EMAIL_RE.match(target_email):
            self._send_json({"error": "invalid_email"}, HTTPStatus.BAD_REQUEST)
            return

        user_id = user["id"] if user else None
        if not user_id:
            with DB_LOCK, get_conn() as conn:
                u = conn.execute("SELECT id FROM users WHERE email = ?", (target_email,)).fetchone()
                user_id = u["id"] if u else None

        code_id, code = self._issue_verification_code(user_id, target_email, "email", "email_verify")
        html_body = (
            "<div style='font-family:sans-serif;max-width:480px;margin:auto'>"
            "<h2>BagVoyage — Vérification e-mail</h2>"
            f"<p>Votre code de vérification à usage unique est : "
            f"<strong style='font-size:24px;letter-spacing:4px'>{html.escape(code)}</strong></p>"
            "<p>Ce code expire dans 10 minutes.</p></div>"
        )
        try:
            provider = send_email_real(target_email, "Votre code de vérification BagVoyage", html_body)
        except ProviderNotConfiguredError as exc:
            self._delete_verification_code(code_id)
            self._send_json({"error": exc.code, "message": exc.message}, HTTPStatus.SERVICE_UNAVAILABLE)
            return
        except ProviderDeliveryError as exc:
            self._delete_verification_code(code_id)
            self._send_json({"error": exc.code, "message": exc.message}, HTTPStatus.BAD_GATEWAY)
            return

        self._send_json({"ok": True, "sent": True, "channel": "email", "provider": provider, "expiresIn": OTP_TTL_SECONDS})

    def _handle_verify_email_code(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        user = self._get_current_user()
        target_email = str(payload.get("email") or (user["email"] if user else "")).strip().lower()
        code = str(payload.get("code") or "").strip()
        if not EMAIL_RE.match(target_email) or not code:
            self._send_json({"error": "invalid_request"}, HTTPStatus.BAD_REQUEST)
            return

        ok, err_code, status, code_row = self._verify_code_record(
            target_email, "email", "email_verify", code, user["id"] if user else None
        )
        if not ok or not code_row:
            self._send_json({"error": err_code}, status)
            return

        updated_user = None
        target_uid = user["id"] if user else code_row["user_id"]
        with DB_LOCK, get_conn() as conn:
            now_iso = utc_now_iso()
            if target_uid:
                conn.execute(
                    "UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?",
                    (now_iso, target_uid),
                )
                updated_user = conn.execute("SELECT * FROM users WHERE id = ?", (target_uid,)).fetchone()
            else:
                conn.execute(
                    "UPDATE users SET email_verified = 1, updated_at = ? WHERE email = ?",
                    (now_iso, target_email),
                )
                updated_user = conn.execute("SELECT * FROM users WHERE email = ?", (target_email,)).fetchone()
            conn.commit()

        self._send_json(
            {
                "ok": True,
                "emailVerified": True,
                "user": serialize_user(updated_user) if updated_user else None,
            }
        )

    def _handle_send_sms_code(self, payload: dict | list | None) -> None:
        if payload is not None and not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        body = payload or {}
        user = self._get_current_user()
        phone = str(body.get("phone") or (user["phone"] if user else "")).strip()
        if not phone or len(re.sub(r"[^0-9+]", "", phone)) < 8:
            self._send_json({"error": "invalid_phone", "message": "Numéro de téléphone invalide."}, HTTPStatus.BAD_REQUEST)
            return

        user_id = user["id"] if user else None
        code_id, code = self._issue_verification_code(user_id, phone, "sms", "sms_verify")
        try:
            provider = send_sms_real(phone, f"BagVoyage: votre code de verification est {code} (valable 10 min).")
        except ProviderNotConfiguredError as exc:
            self._delete_verification_code(code_id)
            self._send_json({"error": exc.code, "message": exc.message}, HTTPStatus.SERVICE_UNAVAILABLE)
            return
        except ProviderDeliveryError as exc:
            self._delete_verification_code(code_id)
            self._send_json({"error": exc.code, "message": exc.message}, HTTPStatus.BAD_GATEWAY)
            return

        self._send_json({"ok": True, "sent": True, "channel": "sms", "provider": provider, "expiresIn": OTP_TTL_SECONDS})

    def _handle_verify_sms_code(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        user = self._get_current_user()
        phone = str(payload.get("phone") or (user["phone"] if user else "")).strip()
        code = str(payload.get("code") or "").strip()
        if not phone or not code:
            self._send_json({"error": "invalid_request"}, HTTPStatus.BAD_REQUEST)
            return

        ok, err_code, status, code_row = self._verify_code_record(
            phone, "sms", "sms_verify", code, user["id"] if user else None
        )
        if not ok or not code_row:
            self._send_json({"error": err_code}, status)
            return

        updated_user = None
        target_uid = user["id"] if user else code_row["user_id"]
        with DB_LOCK, get_conn() as conn:
            now_iso = utc_now_iso()
            if target_uid:
                conn.execute(
                    "UPDATE users SET phone = ?, phone_verified = 1, updated_at = ? WHERE id = ?",
                    (phone, now_iso, target_uid),
                )
                updated_user = conn.execute("SELECT * FROM users WHERE id = ?", (target_uid,)).fetchone()
            conn.commit()

        self._send_json(
            {
                "ok": True,
                "phoneVerified": True,
                "user": serialize_user(updated_user) if updated_user else None,
            }
        )

    def _handle_forgot_password(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        email = str(payload.get("email") or "").strip().lower()
        if not EMAIL_RE.match(email):
            self._send_json({"error": "invalid_email"}, HTTPStatus.BAD_REQUEST)
            return

        if not get_config_status()["email"]:
            self._send_json(
                {
                    "error": "email_provider_not_configured",
                    "message": "Email delivery is not configured (set RESEND_API_KEY or SMTP_* in .env).",
                },
                HTTPStatus.SERVICE_UNAVAILABLE,
            )
            return

        with DB_LOCK, get_conn() as conn:
            user_row = conn.execute("SELECT id, name FROM users WHERE email = ?", (email,)).fetchone()

        if not user_row:
            self._send_json({"ok": True, "sent": True, "expiresIn": OTP_TTL_SECONDS})
            return

        code_id, code = self._issue_verification_code(user_row["id"], email, "email", "password_reset")
        html_body = (
            "<div style='font-family:sans-serif;max-width:480px;margin:auto'>"
            "<h2>BagVoyage — Réinitialisation de mot de passe</h2>"
            f"<p>Votre code de réinitialisation est : "
            f"<strong style='font-size:24px;letter-spacing:4px'>{html.escape(code)}</strong></p>"
            "<p>Ce code expire dans 10 minutes. Ignorez cet e-mail si vous n'êtes pas à l'origine de la demande.</p>"
            "</div>"
        )
        try:
            send_email_real(email, "Réinitialisation mot de passe BagVoyage", html_body)
        except ProviderNotConfiguredError as exc:
            self._delete_verification_code(code_id)
            self._send_json({"error": exc.code, "message": exc.message}, HTTPStatus.SERVICE_UNAVAILABLE)
            return
        except ProviderDeliveryError as exc:
            self._delete_verification_code(code_id)
            self._send_json({"error": exc.code, "message": exc.message}, HTTPStatus.BAD_GATEWAY)
            return

        self._send_json({"ok": True, "sent": True, "expiresIn": OTP_TTL_SECONDS})

    def _handle_reset_password(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        email = str(payload.get("email") or "").strip().lower()
        code = str(payload.get("code") or "").strip()
        new_password = str(payload.get("newPassword") or payload.get("password") or "")
        if not EMAIL_RE.match(email) or not code:
            self._send_json({"error": "invalid_request"}, HTTPStatus.BAD_REQUEST)
            return
        if len(new_password) < 8:
            self._send_json(
                {"error": "weak_password", "message": "Le mot de passe doit contenir au moins 8 caractères."},
                HTTPStatus.BAD_REQUEST,
            )
            return

        ok, err_code, status, _ = self._verify_code_record(email, "email", "password_reset", code)
        if not ok:
            self._send_json({"error": err_code}, status)
            return

        pw_hash, salt = hash_password(new_password)
        with DB_LOCK, get_conn() as conn:
            user_row = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
            if not user_row:
                self._send_json({"error": "user_not_found"}, HTTPStatus.NOT_FOUND)
                return
            conn.execute(
                "UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?",
                (pw_hash, salt, utc_now_iso(), user_row["id"]),
            )
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_row["id"],))
            conn.commit()

        self._send_json({"ok": True})

    def _handle_kyc_submit(self, payload: dict | list | None) -> None:
        user = self._require_auth()
        if not user:
            return
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return

        doc_type = str(payload.get("docType") or payload.get("doc_type") or "").strip().lower()
        if doc_type not in ALLOWED_KYC_DOC_TYPES:
            self._send_json(
                {"error": "invalid_doc_type", "allowed": list(ALLOWED_KYC_DOC_TYPES)},
                HTTPStatus.BAD_REQUEST,
            )
            return

        file_data = str(payload.get("fileData") or payload.get("file_data") or "")
        if not file_data:
            self._send_json({"error": "missing_file_data"}, HTTPStatus.BAD_REQUEST)
            return
        if len(file_data.encode("utf-8")) > MAX_KYC_FILE_BYTES:
            self._send_json(
                {"error": "file_too_large", "message": "Le document ne doit pas dépasser 3 Mo."},
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
            )
            return

        title = str(payload.get("title") or doc_type).strip()
        file_name = str(payload.get("fileName") or payload.get("file_name") or "").strip()
        mime_type = str(payload.get("mimeType") or payload.get("mime_type") or "application/octet-stream").strip()
        sub_id = f"kyc_{uuid.uuid4().hex[:16]}"
        now_iso = utc_now_iso()

        with DB_LOCK, get_conn() as conn:
            conn.execute(
                """
                INSERT INTO kyc_submissions(
                    id, user_id, doc_type, title, file_name, mime_type, file_data, status, submitted_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
                """,
                (sub_id, user["id"], doc_type, title, file_name, mime_type, file_data, now_iso),
            )
            conn.execute(
                "UPDATE users SET kyc_status = 'pending', updated_at = ? WHERE id = ?",
                (now_iso, user["id"]),
            )
            create_notification(
                conn,
                user["id"],
                "kyc",
                "Document KYC envoyé",
                f"Votre document ({doc_type}) a été transmis et est en attente de validation manuelle.",
            )
            conn.commit()

        self._send_json(
            {
                "ok": True,
                "kycStatus": "pending",
                "submission": {
                    "id": sub_id,
                    "docType": doc_type,
                    "title": title,
                    "fileName": file_name,
                    "mimeType": mime_type,
                    "status": "pending",
                    "submittedAt": now_iso,
                },
            },
            HTTPStatus.CREATED,
        )

    def _handle_admin_kyc_review(self, payload: dict | list | None) -> None:
        ok, _ = self._require_admin()
        if not ok:
            return
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return

        user_id = str(payload.get("userId") or payload.get("user_id") or "").strip()
        submission_id = str(payload.get("submissionId") or payload.get("submission_id") or "").strip()
        decision = str(payload.get("decision") or "").strip().lower()
        reason = str(payload.get("reason") or "").strip()

        if decision not in ("verified", "rejected"):
            self._send_json({"error": "invalid_decision", "allowed": ["verified", "rejected"]}, HTTPStatus.BAD_REQUEST)
            return
        if not user_id and not submission_id:
            self._send_json({"error": "missing_user_or_submission_id"}, HTTPStatus.BAD_REQUEST)
            return

        now_iso = utc_now_iso()
        with DB_LOCK, get_conn() as conn:
            if submission_id and not user_id:
                sub = conn.execute("SELECT user_id FROM kyc_submissions WHERE id = ?", (submission_id,)).fetchone()
                if not sub:
                    self._send_json({"error": "submission_not_found"}, HTTPStatus.NOT_FOUND)
                    return
                user_id = sub["user_id"]

            user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not user_row:
                self._send_json({"error": "user_not_found"}, HTTPStatus.NOT_FOUND)
                return

            if submission_id:
                cur = conn.execute(
                    """
                    UPDATE kyc_submissions
                    SET status = ?, reviewer_note = ?, reviewed_at = ?
                    WHERE id = ? AND user_id = ?
                    """,
                    (decision, reason, now_iso, submission_id, user_id),
                )
                if cur.rowcount == 0:
                    self._send_json({"error": "submission_not_found"}, HTTPStatus.NOT_FOUND)
                    return
            else:
                conn.execute(
                    """
                    UPDATE kyc_submissions
                    SET status = ?, reviewer_note = ?, reviewed_at = ?
                    WHERE user_id = ? AND status = 'pending'
                    """,
                    (decision, reason, now_iso, user_id),
                )

            new_trust = max(int(user_row["trust_score"] or 50), 85) if decision == "verified" else int(user_row["trust_score"] or 50)
            conn.execute(
                "UPDATE users SET kyc_status = ?, trust_score = ?, updated_at = ? WHERE id = ?",
                (decision, new_trust, now_iso, user_id),
            )
            title = "Identité vérifiée" if decision == "verified" else "Vérification KYC refusée"
            body = (
                "Votre dossier KYC a été approuvé par notre équipe."
                if decision == "verified"
                else f"Votre dossier KYC a été refusé. Motif : {reason or 'document non conforme'}."
            )
            create_notification(conn, user_id, "kyc", title, body)
            conn.commit()

        email_notified = False
        if get_config_status()["email"] and user_row["email"]:
            try:
                send_email_real(
                    user_row["email"],
                    f"BagVoyage — {title}",
                    f"<p>{html.escape(body)}</p>",
                )
                email_notified = True
            except (ProviderNotConfiguredError, ProviderDeliveryError):
                email_notified = False

        self._send_json(
            {
                "ok": True,
                "userId": user_id,
                "submissionId": submission_id or None,
                "decision": decision,
                "kycStatus": decision,
                "emailNotified": email_notified,
            }
        )

    def _verify_handover_token(self, token: str, conv_id: str, pin_type: str) -> bool:
        if not token.startswith("BV-SEC1:"):
            return False
        try:
            raw_b64 = token[len("BV-SEC1:") :]
            decoded = base64.b64decode(raw_b64).decode("utf-8")
            signed_token = json.loads(decoded)
            if not isinstance(signed_token, dict):
                return False
            token_payload = signed_token.get("payload")
            signature = signed_token.get("signature")
            if not isinstance(token_payload, dict) or not isinstance(signature, str):
                return False
            if str(token_payload.get("orderId") or "") != conv_id:
                return False
            if str(token_payload.get("stage") or "") != pin_type:
                return False
            if int(token_payload.get("expiresAt") or 0) < int(time.time() * 1000):
                return False
            serialized = json.dumps(token_payload, separators=(",", ":"), ensure_ascii=False)
            expected_sig = hmac.new(
                HANDOVER_HMAC_SECRET.encode("utf-8"),
                serialized.encode("utf-8"),
                hashlib.sha256,
            ).hexdigest()
            return hmac.compare_digest(expected_sig, signature.lower())
        except Exception:
            return False

    def _handle_conversation_message(self, conv_id: str, payload: dict | list | None) -> None:
        if not conv_id or not isinstance(payload, dict):
            self._send_json({"error": "invalid_request"}, HTTPStatus.BAD_REQUEST)
            return

        with DB_LOCK, get_conn() as conn:
            row = conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
            if not row:
                self._send_json({"error": "conversation_not_found"}, HTTPStatus.NOT_FOUND)
                return
            try:
                conv = json.loads(row["payload_json"])
            except json.JSONDecodeError:
                conv = {"id": conv_id, "messages": []}

            raw_msg = payload.get("message") if isinstance(payload.get("message"), dict) else payload
            msg: dict[str, object] = {
                "id": str(raw_msg.get("id") or f"msg_{uuid.uuid4().hex[:12]}"),
                "text": str(raw_msg.get("text") or ""),
                "mine": bool(raw_msg.get("mine", True)),
                "time": str(raw_msg.get("time") or dt.datetime.now(dt.timezone.utc).strftime("%H:%M")),
            }
            if raw_msg.get("system") is not None:
                msg["system"] = bool(raw_msg.get("system"))
            event_type = raw_msg.get("eventType")
            if isinstance(event_type, str) and event_type.strip():
                msg["eventType"] = event_type.strip()
            if isinstance(raw_msg.get("meta"), dict):
                msg["meta"] = raw_msg.get("meta")
            qr_val = raw_msg.get("qr")
            if isinstance(qr_val, str) and qr_val.strip():
                msg["qr"] = qr_val
            if raw_msg.get("official") is not None:
                msg["official"] = bool(raw_msg.get("official"))
            if isinstance(raw_msg.get("audio"), dict):
                msg["audio"] = raw_msg.get("audio")

            messages = conv.get("messages")
            if not isinstance(messages, list):
                messages = []
            messages.append(msg)
            conv["messages"] = messages
            now_iso = utc_now_iso()
            conv["lastUpdatedAt"] = now_iso
            conn.execute(
                "UPDATE conversations SET payload_json = ?, updated_at = ? WHERE id = ?",
                (json.dumps(conv, ensure_ascii=False), now_iso, conv_id),
            )
            conn.commit()

        self._send_json({"ok": True, "message": msg, "conversation": conv}, HTTPStatus.CREATED)

    def _handle_conversation_verify_pin(self, conv_id: str, payload: dict | list | None) -> None:
        if not conv_id or not isinstance(payload, dict):
            self._send_json({"error": "invalid_request"}, HTTPStatus.BAD_REQUEST)
            return
        pin = str(payload.get("pin") or payload.get("code") or "").strip()
        if not pin:
            self._send_json(
                {"error": "missing_pin", "message": "Code PIN ou jeton manquant."},
                HTTPStatus.BAD_REQUEST,
            )
            return

        method = str(payload.get("method") or "pin").strip().lower()
        if method not in ("camera", "pin", "import", "simulation"):
            method = "pin"

        with DB_LOCK, get_conn() as conn:
            row = conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
            if not row:
                self._send_json({"error": "conversation_not_found"}, HTTPStatus.NOT_FOUND)
                return
            try:
                conv = json.loads(row["payload_json"])
            except json.JSONDecodeError:
                conv = {"id": conv_id, "messages": []}

            current_stage = str(row["stage"] or conv.get("stage") or "discussion")
            pin_type = str(payload.get("type") or "").strip().lower()
            if pin_type not in ("pickup", "delivery"):
                pin_type = "delivery" if current_stage == "collected" else "pickup"

            pin_security = conv.get("pinSecurity")
            if not isinstance(pin_security, dict):
                pin_security = {}
            if pin_security.get("type") and pin_security.get("type") != pin_type:
                pin_security = {}

            now_epoch = int(time.time())
            locked_until_iso = str(pin_security.get("lockedUntil") or "")
            locked_until_epoch = iso_to_epoch(locked_until_iso)
            if locked_until_epoch > now_epoch:
                self._send_json(
                    {
                        "error": "pin_locked",
                        "message": "Trop de tentatives erronées. Nouvel essai possible dans quelques minutes.",
                        "lockedUntil": locked_until_iso,
                        "remainingAttempts": 0,
                    },
                    HTTPStatus.TOO_MANY_REQUESTS,
                )
                return

            expected = str((row["pickup_code"] if pin_type == "pickup" else row["delivery_code"]) or "")
            is_valid = False
            if method in ("camera", "import") and pin.startswith("BV-SEC1:"):
                is_valid = self._verify_handover_token(pin, conv_id, pin_type)
            elif pin.startswith(f"entre-particuliers:{conv_id}:{pin_type}:"):
                candidate_pin = pin.split(":")[-1]
                is_valid = bool(expected) and hmac.compare_digest(candidate_pin, expected)
            else:
                is_valid = bool(expected) and hmac.compare_digest(pin, expected)

            if not is_valid:
                prev_attempts = 0 if locked_until_epoch > 0 else int(pin_security.get("attempts") or 0)
                attempts = prev_attempts + 1
                now_iso = utc_now_iso()
                if attempts >= PIN_MAX_ATTEMPTS:
                    lock_until_dt = dt.datetime.now(dt.timezone.utc).replace(microsecond=0) + dt.timedelta(
                        seconds=PIN_LOCK_SECONDS
                    )
                    lock_until_str = lock_until_dt.isoformat().replace("+00:00", "Z")
                    conv["pinSecurity"] = {
                        "attempts": attempts,
                        "lockedUntil": lock_until_str,
                        "type": pin_type,
                    }
                    conn.execute(
                        "UPDATE conversations SET payload_json = ?, updated_at = ? WHERE id = ?",
                        (json.dumps(conv, ensure_ascii=False), now_iso, conv_id),
                    )
                    conn.commit()
                    self._send_json(
                        {
                            "error": "pin_locked",
                            "message": "Trop de tentatives erronées. Nouvel essai possible dans quelques minutes.",
                            "lockedUntil": lock_until_str,
                            "remainingAttempts": 0,
                        },
                        HTTPStatus.TOO_MANY_REQUESTS,
                    )
                    return

                remaining = PIN_MAX_ATTEMPTS - attempts
                conv["pinSecurity"] = {
                    "attempts": attempts,
                    "type": pin_type,
                }
                conn.execute(
                    "UPDATE conversations SET payload_json = ?, updated_at = ? WHERE id = ?",
                    (json.dumps(conv, ensure_ascii=False), now_iso, conv_id),
                )
                conn.commit()
                self._send_json(
                    {
                        "error": "invalid_pin",
                        "message": f"Code PIN incorrect. Il vous reste {remaining} tentative{'s' if remaining > 1 else ''}.",
                        "remainingAttempts": remaining,
                    },
                    HTTPStatus.BAD_REQUEST,
                )
                return

            conv["pinSecurity"] = {"attempts": 0}
            new_stage = "collected" if pin_type == "pickup" else "delivered"
            conv["stage"] = new_stage
            now_iso = utc_now_iso()

            seal_number = str(payload.get("sealNumber") or "").strip() or None
            place = str(payload.get("place") or "").strip() or None
            location = payload.get("location") if isinstance(payload.get("location"), dict) else None
            photo_sha256 = str(payload.get("photoSha256") or "").strip() or None
            checklist = payload.get("checklist") if isinstance(payload.get("checklist"), dict) else None

            if seal_number and pin_type == "pickup":
                conv["sealNumber"] = seal_number

            handover_record: dict[str, object] = {
                "stage": pin_type,
                "at": now_iso,
                "method": method,
            }
            if seal_number:
                handover_record["sealNumber"] = seal_number
            if place:
                handover_record["place"] = place
            if location:
                handover_record["location"] = location
            if photo_sha256:
                handover_record["photoSha256"] = photo_sha256
            if checklist:
                handover_record["checklist"] = checklist

            handovers = conv.get("handovers") if isinstance(conv.get("handovers"), list) else []
            handovers.append(handover_record)
            conv["handovers"] = handovers

            audit_time = dt.datetime.now(dt.timezone.utc).strftime("%H:%M")
            if pin_type == "pickup":
                audit_text = "Prise en charge validée : le voyageur a récupéré le colis."
            else:
                audit_text = "Livraison confirmée : colis remis au destinataire."
            if seal_number:
                audit_text += f" Scellé {seal_number} vérifié."
            if place:
                audit_text += f" Lieu : {place}."
            audit_meta: dict[str, object] = {}
            if seal_number:
                audit_meta["sealNumber"] = seal_number
            if place:
                audit_meta["place"] = place

            messages = conv.get("messages") if isinstance(conv.get("messages"), list) else []
            messages.append(
                {
                    "id": f"msg_{uuid.uuid4().hex[:12]}",
                    "text": audit_text,
                    "mine": False,
                    "system": True,
                    "eventType": pin_type,
                    "time": audit_time,
                    "meta": audit_meta,
                }
            )
            conv["messages"] = messages
            conv["lastUpdatedAt"] = now_iso

            conn.execute(
                "UPDATE conversations SET stage = ?, payload_json = ?, updated_at = ? WHERE id = ?",
                (new_stage, json.dumps(conv, ensure_ascii=False), now_iso, conv_id),
            )
            conn.commit()

        self._send_json({"ok": True, "stage": new_stage, "pinType": pin_type, "conversation": conv})

    def _handle_locker_reserve(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        airport_code = str(payload.get("airportCode") or payload.get("airport_code") or "").strip().upper()
        terminal_id = str(payload.get("terminalId") or payload.get("terminal_id") or "").strip()
        if not airport_code or not terminal_id:
            self._send_json({"error": "missing_airport_or_terminal"}, HTTPStatus.BAD_REQUEST)
            return

        ttl_minutes = int(payload.get("ttlMinutes") or 24 * 60)
        ttl_minutes = max(5, min(ttl_minutes, 7 * 24 * 60))
        user = self._get_current_user()
        res_id = f"lck_{uuid.uuid4().hex[:14]}"
        code = generate_otp_code(6)
        now = int(time.time())
        expires_at = now + ttl_minutes * 60
        now_iso = utc_now_iso()

        with DB_LOCK, get_conn() as conn:
            conn.execute(
                """
                INSERT INTO locker_reservations(
                    id, user_id, airport_code, terminal_id, code_hash, expires_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (res_id, user["id"] if user else None, airport_code, terminal_id, hash_code(code), expires_at, now_iso),
            )
            if user:
                create_notification(
                    conn,
                    user["id"],
                    "locker",
                    f"Casier réservé ({airport_code})",
                    f"Terminal {terminal_id} réservé. Utilisez votre code PIN sur la borne.",
                )
            conn.commit()

        self._send_json(
            {
                "ok": True,
                "id": res_id,
                "reservationId": res_id,
                "airportCode": airport_code,
                "terminalId": terminal_id,
                "code": code,
                "expiresAt": expires_at,
                "createdAt": now_iso,
            },
            HTTPStatus.CREATED,
        )

    def _handle_locker_verify(self, payload: dict | list | None) -> None:
        if not isinstance(payload, dict):
            self._send_json({"error": "invalid_json"}, HTTPStatus.BAD_REQUEST)
            return
        res_id = str(payload.get("reservationId") or payload.get("reservation_id") or payload.get("id") or "").strip()
        code = str(payload.get("code") or payload.get("pin") or "").strip()
        if not res_id or not code:
            self._send_json({"error": "missing_reservation_or_code"}, HTTPStatus.BAD_REQUEST)
            return

        now = int(time.time())
        with DB_LOCK, get_conn() as conn:
            row = conn.execute("SELECT * FROM locker_reservations WHERE id = ?", (res_id,)).fetchone()
            if not row:
                self._send_json({"error": "reservation_not_found"}, HTTPStatus.NOT_FOUND)
                return
            if row["used_at"] is not None:
                self._send_json({"error": "reservation_already_used"}, HTTPStatus.GONE)
                return
            if int(row["expires_at"] or 0) < now:
                self._send_json({"error": "reservation_expired"}, HTTPStatus.GONE)
                return
            if not hmac.compare_digest(hash_code(code), row["code_hash"] or ""):
                self._send_json({"error": "invalid_locker_code"}, HTTPStatus.BAD_REQUEST)
                return
            conn.execute("UPDATE locker_reservations SET used_at = ? WHERE id = ?", (now, res_id))
            conn.commit()

        self._send_json(
            {
                "ok": True,
                "verified": True,
                "reservationId": res_id,
                "airportCode": row["airport_code"],
                "terminalId": row["terminal_id"],
                "usedAt": now,
            }
        )

    def _handle_notifications_read(self, payload: dict | list | None) -> None:
        user = self._require_auth()
        if not user:
            return
        body = payload if isinstance(payload, dict) else {}
        notif_id = str(body.get("id") or "").strip()
        mark_all = bool(body.get("all"))
        with DB_LOCK, get_conn() as conn:
            if mark_all or not notif_id:
                conn.execute("UPDATE notifications SET read = 1 WHERE user_id = ?", (user["id"],))
            else:
                conn.execute("UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?", (notif_id, user["id"]))
            conn.commit()
        self._send_json({"ok": True})

    def _serve_static(self, req_path: str) -> None:
        clean = req_path.lstrip("/")
        target = (DIST_DIR / clean).resolve()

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
    print(f"[bagvoyage] Listening on http://{HOST}:{PORT} (api_only={API_ONLY}, db={DB_PATH})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
