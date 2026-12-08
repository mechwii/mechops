"""relay : petite API de démonstration, fil rouge de MechOps."""

from __future__ import annotations

import logging
import socket
import time

from flask import Flask, Response, g, jsonify, request
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from werkzeug.exceptions import HTTPException

from relay.config import Settings
from relay.logs import setup_logging
from relay.metrics import LATENCY, REQUESTS
from relay.store import RedisVisits, Store, make_store

MAX_NOTE_LENGTH = 500
QUIET_PATHS = {"/healthz", "/readyz", "/metrics"}

log = logging.getLogger("relay")


def create_app(
    settings: Settings | None = None,
    store: Store | None = None,
    visits: RedisVisits | None = None,
) -> Flask:
    """Fabrique de l'application. Les paramètres permettent d'injecter des doublures en test."""
    settings = settings or Settings.from_env()
    setup_logging(settings.log_level)
    store = store or make_store(settings.database_url)
    try:
        store.init_schema()  # crée la table notes au démarrage si PostgreSQL est configuré
    except Exception as exc:  # base pas encore prête : /readyz renverra 503 et on retentera
        log.warning("initialisation du stockage reportée", extra={"error": str(exc)})
    if visits is None and settings.redis_url:
        visits = RedisVisits(settings.redis_url)

    app = Flask(__name__)
    hostname = socket.gethostname()

    @app.before_request
    def start_timer() -> None:
        g.start = time.perf_counter()

    @app.after_request
    def observe(response: Response) -> Response:
        elapsed = time.perf_counter() - g.get("start", time.perf_counter())
        # La règle de routage (/api/notes) et non le chemin brut : cardinalité maîtrisée
        endpoint = request.url_rule.rule if request.url_rule else "unmatched"
        LATENCY.labels(request.method, endpoint).observe(elapsed)
        REQUESTS.labels(request.method, endpoint, str(response.status_code)).inc()
        level = logging.DEBUG if request.path in QUIET_PATHS else logging.INFO
        log.log(
            level,
            "request",
            extra={
                "method": request.method,
                "path": request.path,
                "status": response.status_code,
                "duration_ms": round(elapsed * 1000, 2),
            },
        )
        return response

    @app.errorhandler(HTTPException)
    def http_error(exc: HTTPException):
        return jsonify(error=exc.name), exc.code

    @app.get("/")
    def index():
        body = {"service": "relay", "version": settings.app_version, "hostname": hostname}
        if visits is not None:
            try:
                body["visits"] = visits.incr()
            except Exception:  # Redis est facultatif : on dégrade sans échouer
                log.warning("compteur de visites indisponible", exc_info=True)
        return jsonify(body)

    @app.get("/healthz")
    def healthz():
        return jsonify(status="ok")

    @app.get("/readyz")
    def readyz():
        try:
            store.ping()
        except Exception as exc:
            log.error("stockage indisponible", extra={"store": store.kind, "error": str(exc)})
            return jsonify(status="unavailable", store=store.kind), 503
        return jsonify(status="ready", store=store.kind)

    @app.get("/api/notes")
    def list_notes():
        return jsonify(store.list())

    @app.post("/api/notes")
    def create_note():
        data = request.get_json(silent=True)
        text = data.get("text") if isinstance(data, dict) else None
        if not isinstance(text, str) or not text.strip():
            return jsonify(error="le champ 'text' (chaîne non vide) est requis"), 400
        if len(text) > MAX_NOTE_LENGTH:
            return jsonify(error=f"'text' dépasse {MAX_NOTE_LENGTH} caractères"), 400
        note = store.add(text.strip())
        log.info("note créée", extra={"note_id": note["id"]})
        return jsonify(note), 201

    @app.get("/metrics")
    def metrics():
        return Response(generate_latest(), mimetype=CONTENT_TYPE_LATEST)

    log.info(
        "relay prête",
        extra={"version": settings.app_version, "store": store.kind, "visits": visits is not None},
    )
    return app
