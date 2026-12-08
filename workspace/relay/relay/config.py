"""Configuration lue depuis les variables d'environnement (Twelve-Factor)."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass

LOG_LEVELS = {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}


@dataclass(frozen=True)
class Settings:
    port: int = 8080
    app_version: str = "dev"
    database_url: str | None = None
    redis_url: str | None = None
    log_level: str = "INFO"

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> Settings:
        env = os.environ if env is None else env
        raw_port = env.get("PORT", "8080")
        try:
            port = int(raw_port)
        except ValueError as exc:
            raise ValueError(f"PORT doit être un entier, reçu {raw_port!r}") from exc
        if not 0 < port < 65536:
            raise ValueError(f"PORT hors limites : {port}")
        log_level = env.get("LOG_LEVEL", "INFO").upper()
        if log_level not in LOG_LEVELS:
            raise ValueError(f"LOG_LEVEL invalide : {log_level}")
        return cls(
            port=port,
            app_version=env.get("APP_VERSION", "dev"),
            database_url=env.get("DATABASE_URL") or None,
            redis_url=env.get("REDIS_URL") or None,
            log_level=log_level,
        )
