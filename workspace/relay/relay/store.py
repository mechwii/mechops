"""Stockage des notes : en mémoire par défaut, PostgreSQL si DATABASE_URL est défini."""

from __future__ import annotations

import threading
from datetime import datetime, timezone
from typing import Protocol


class Store(Protocol):
    kind: str

    def add(self, text: str) -> dict: ...

    def list(self) -> list[dict]: ...

    def ping(self) -> None: ...

    def init_schema(self) -> None: ...


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class MemoryStore:
    """Notes en mémoire : perdues au redémarrage, propres à chaque processus."""

    kind = "memory"

    def __init__(self) -> None:
        self._notes: list[dict] = []
        self._next_id = 1
        self._lock = threading.Lock()

    def add(self, text: str) -> dict:
        with self._lock:
            note = {"id": self._next_id, "text": text, "created_at": _now()}
            self._next_id += 1
            self._notes.append(note)
            return dict(note)

    def list(self) -> list[dict]:
        with self._lock:
            return [dict(n) for n in self._notes]

    def ping(self) -> None:
        return None

    def init_schema(self) -> None:
        return None


SCHEMA = """
CREATE TABLE IF NOT EXISTS notes (
    id SERIAL PRIMARY KEY,
    text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
)
"""


class PostgresStore:
    """Notes dans PostgreSQL. Une connexion courte par opération : simple et suffisant ici."""

    kind = "postgres"

    def __init__(self, dsn: str) -> None:
        import psycopg  # import paresseux : inutile sans DATABASE_URL

        self._psycopg = psycopg
        self._dsn = dsn
        self._schema_ready = False

    def init_schema(self) -> None:
        """Crée la table notes si besoin. Appelé au démarrage, puis retenté tant qu'il échoue."""
        with self._psycopg.connect(self._dsn, connect_timeout=3) as conn:
            conn.execute(SCHEMA)
        self._schema_ready = True

    def _connect(self):
        if not self._schema_ready:
            self.init_schema()
        return self._psycopg.connect(self._dsn, connect_timeout=3)

    @staticmethod
    def _row(row) -> dict:
        return {"id": row[0], "text": row[1], "created_at": row[2].isoformat(timespec="seconds")}

    def add(self, text: str) -> dict:
        with self._connect() as conn:
            row = conn.execute(
                "INSERT INTO notes (text) VALUES (%s) RETURNING id, text, created_at", (text,)
            ).fetchone()
        return self._row(row)

    def list(self) -> list[dict]:
        with self._connect() as conn:
            rows = conn.execute("SELECT id, text, created_at FROM notes ORDER BY id").fetchall()
        return [self._row(r) for r in rows]

    def ping(self) -> None:
        with self._connect() as conn:
            conn.execute("SELECT 1")


class RedisVisits:
    """Compteur de visites facultatif, partagé entre toutes les répliques."""

    def __init__(self, url: str) -> None:
        import redis  # import paresseux : inutile sans REDIS_URL

        self._client = redis.Redis.from_url(url, socket_timeout=2)

    def incr(self) -> int:
        return int(self._client.incr("relay:visits"))


def make_store(database_url: str | None) -> Store:
    return PostgresStore(database_url) if database_url else MemoryStore()
