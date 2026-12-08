---
title: "Lab — Construire l'application fil rouge relay"
description: "Écrire pas à pas relay, l'API Flask qui servira dans tous les labs suivants : endpoints de santé, notes, configuration par variables d'environnement, logs JSON, métriques Prometheus et tests pytest."
track: dev
order: 9
kind: lab
level: avance
duration: 120
objectives:
  - "Implémenter une API Flask conforme à une spécification avec une fabrique d'application"
  - "Configurer l'application uniquement par variables d'environnement et échouer tôt si elles sont invalides"
  - "Émettre des logs JSON structurés et des métriques Prometheus à faible cardinalité"
  - "Séparer liveness et readiness et dégrader proprement quand une dépendance manque"
  - "Tester l'API avec pytest, la comparer à la référence et la publier sur GitHub"
prerequisites:
  - dev/06-tests-qualite
  - git/05-collaboration-github
environment:
  name: "Ton poste (macOS, Linux ou WSL2) avec Python 3.10 ou plus récent, Git et un compte GitHub"
  note: "Gratuit. Aucune base de données requise : sans DATABASE_URL, relay stocke les notes en mémoire. PostgreSQL et Redis seront branchés dans la piste Docker."
tasks:
  - title: "Initialiser le dépôt relay et son environnement virtuel"
  - title: "Écrire la configuration et les logs JSON"
  - title: "Écrire le stockage des notes (mémoire, PostgreSQL et Redis facultatifs)"
  - title: "Écrire l'application, les métriques et le point d'entrée python -m relay"
  - title: "Tester à la main avec curl, puis avec pytest (couverture d'au moins 80 %)"
  - title: "Comparer ton code avec la référence workspace/relay"
  - title: "Pousser le projet dans ton dépôt GitHub relay"
quiz:
  - q: "Pourquoi /healthz ne vérifie-t-il pas la base de données alors que /readyz le fait ?"
    options: ["Par oubli", "Parce qu'une base indisponible ne justifie pas de redémarrer le processus : elle doit seulement le retirer du trafic", "Parce que /healthz est plus lent", "Parce que Kubernetes l'interdit"]
    answer: 1
    explain: "La liveness répond à « le processus est-il vivant ? » (sinon on le redémarre), la readiness à « peut-il servir du trafic ? » (sinon on l'écarte du load balancer). Mélanger les deux provoque des redémarrages en cascade."
  - q: "Pourquoi le label endpoint des métriques utilise-t-il la règle de routage plutôt que le chemin brut ?"
    options: ["Pour la lisibilité", "Pour éviter une explosion de cardinalité : chaque chemin distinct créerait une nouvelle série temporelle", "Parce que Flask ne fournit pas le chemin", "Parce que Prometheus refuse les slashs"]
    answer: 1
    explain: "Un scanner qui appelle des milliers d'URL inexistantes créerait des milliers de séries. Avec la règle (ou unmatched), le nombre de séries reste borné."
  - q: "Quel est l'intérêt d'une fabrique create_app(settings, store) plutôt qu'une variable app globale ?"
    options: ["Aucun", "Pouvoir créer des instances isolées avec une configuration et des doublures différentes, notamment dans les tests", "Accélérer Flask", "Éviter d'importer Flask"]
    answer: 1
    explain: "Chaque test crée son application avec un MemoryStore neuf ou un stockage en panne simulé, sans variable globale partagée."
  - q: "Pourquoi les logs sont-ils écrits en JSON sur stdout plutôt que dans un fichier ?"
    options: ["Parce que les fichiers sont interdits", "Parce que la plateforme (Docker, Kubernetes, systemd) collecte stdout, et que le JSON se parse et s'indexe sans regex", "Pour économiser de la place", "Parce que Flask l'impose"]
    answer: 1
    explain: "C'est un principe Twelve-Factor : l'application émet un flux d'événements, l'environnement d'exécution se charge de les router et de les stocker."
sources:
  - title: "Développer pour les Ops"
    url: "https://www.stephane-robert.info/docs/developper/parcours/"
    author: "Stéphane Robert"
  - title: "Flask — Application factories"
    url: "https://flask.palletsprojects.com/en/stable/patterns/appfactories/"
  - title: "prometheus_client (Python)"
    url: "https://prometheus.github.io/client_python/"
  - title: "Prometheus — Metric and label naming"
    url: "https://prometheus.io/docs/practices/naming/"
  - title: "The Twelve-Factor App"
    url: "https://12factor.net/fr/"
videos:
  - title: "Flask API REST tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=flask+api+rest+tutoriel+fran%C3%A7ais"
    lang: fr
  - title: "Prometheus Python client instrumentation (search)"
    url: "https://www.youtube.com/results?search_query=prometheus+python+client+flask+metrics"
    lang: en
---

## Contexte

Tous les labs suivants de MechOps déploient **la même application** : `relay`. Tu vas la conteneuriser, la livrer par CI/CD, la déployer sur Kubernetes, l'observer et la sécuriser. Autant qu'elle soit **à toi** : tu l'écris ici, fichier par fichier, en comprenant chaque choix.

La spécification à respecter :

| Élément | Comportement attendu |
|---|---|
| `GET /` | JSON `{service, version, hostname}` (+ `visits` si `REDIS_URL` est défini) |
| `GET /healthz` | Liveness : `{"status": "ok"}`, toujours 200 si le processus répond |
| `GET /readyz` | Readiness : vérifie la base si elle est configurée, 200 ou 503 |
| `GET /api/notes` | Liste des notes (JSON) |
| `POST /api/notes` | Crée une note à partir de `{"text": "..."}`, 201 ou 400 |
| `GET /metrics` | Métriques Prometheus `relay_http_requests_total` et `relay_http_request_duration_seconds` |
| Stockage | PostgreSQL si `DATABASE_URL` est défini, sinon en mémoire |
| Variables | `PORT` (8080 par défaut), `APP_VERSION`, `DATABASE_URL`, `REDIS_URL`, `LOG_LEVEL` |
| Logs | JSON sur stdout, une ligne par événement |
| Lancement | `pip install -r requirements.txt && python -m relay` |

L'arborescence finale :

```text
relay/
├── relay/
│   ├── __init__.py      # create_app : routes, métriques, logs d'accès
│   ├── __main__.py      # python -m relay
│   ├── config.py        # Settings depuis l'environnement
│   ├── logs.py          # formateur JSON
│   ├── metrics.py       # compteur et histogramme Prometheus
│   └── store.py         # MemoryStore, PostgresStore, RedisVisits
├── tests/
│   ├── conftest.py
│   └── test_app.py
├── pyproject.toml
├── requirements.txt
├── requirements-dev.txt
└── .gitignore
```

## Étape 1 — Initialiser le projet

```bash
mkdir -p ~/code/relay/relay ~/code/relay/tests && cd ~/code/relay
git init
python3 -m venv .venv
source .venv/bin/activate

cat > requirements.txt <<'EOF'
flask>=3.0
prometheus-client>=0.20
psycopg[binary]>=3.1
redis>=5.0
gunicorn>=22.0
EOF

cat > requirements-dev.txt <<'EOF'
-r requirements.txt
pytest>=8.0
pytest-cov>=5.0
coverage>=7.0
ruff>=0.6
EOF

cat > pyproject.toml <<'EOF'
[tool.pytest.ini_options]
testpaths = ["tests"]
pythonpath = ["."]
addopts = "-ra"

[tool.ruff]
line-length = 100

[tool.ruff.lint]
select = ["E", "F", "I", "B", "UP"]
ignore = ["UP017"]
EOF

printf '.venv/\n__pycache__/\n.pytest_cache/\n.ruff_cache/\n.coverage\n.env\n' > .gitignore
pip install -r requirements-dev.txt
```

> [!NOTE]
> `psycopg` (pilote PostgreSQL) et `redis` sont installés dès maintenant mais **importés uniquement si** `DATABASE_URL` ou `REDIS_URL` sont définis. L'application fonctionne sans eux. `gunicorn`, le serveur de production, servira dans l'image Docker de la piste suivante.

## Étape 2 — La configuration

Toute la configuration vient de l'environnement, comme le recommande la méthode Twelve-Factor. Elle est **validée au démarrage** : un `PORT=abc` doit faire échouer le lancement avec un message clair, pas produire un comportement étrange plus tard.

```python
# relay/config.py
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
```

`frozen=True` rend la configuration immuable une fois chargée. `from_env` accepte un dictionnaire en paramètre : les tests pourront lui passer `{"PORT": "abc"}` sans toucher au vrai environnement.

## Étape 3 — Les logs JSON

Un log d'accès lisible par un humain (`GET /api/notes 200`) devient pénible à exploiter à grande échelle. En JSON, chaque champ est indexable par Loki ou Elasticsearch, et tu pourras filtrer par `status` ou `duration_ms` sans expression régulière.

```python
# relay/logs.py
"""Logs JSON sur stdout : une ligne par événement, prête pour Loki ou Elasticsearch."""

from __future__ import annotations

import json
import logging
import sys
from datetime import datetime, timezone

# Attributs standard d'un LogRecord : tout le reste vient de extra={...}
_STANDARD = set(vars(logging.LogRecord("", 0, "", 0, "", (), None))) | {"message", "asctime"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(
                timespec="milliseconds"
            ),
            "level": record.levelname.lower(),
            "logger": record.name,
            "msg": record.getMessage(),
        }
        for key, value in vars(record).items():
            if key not in _STANDARD and not key.startswith("_"):
                payload[key] = value
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False, default=str)


def setup_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)
    # Le serveur de développement de Flask a ses propres logs d'accès : on garde les nôtres
    logging.getLogger("werkzeug").setLevel(logging.WARNING)
```

Le formateur ajoute automatiquement au JSON tout ce qui est passé via `extra={...}` : c'est ce qui permet d'écrire `log.info("request", extra={"status": 200})`.

## Étape 4 — Le stockage

```python
# relay/store.py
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
```

Points importants :

- `Store` est un **protocole** : tout objet qui fournit `kind`, `add`, `list` et `ping` convient. Les tests en profiteront pour injecter un stockage en panne ;
- `MemoryStore` utilise un **verrou** : le serveur peut traiter plusieurs requêtes en parallèle (threads), et l'incrément d'identifiant doit rester atomique ;
- `PostgresStore` crée la table `notes` **au démarrage** (`init_schema`, appelé par `create_app`). Si la base n'est pas encore joignable, l'application démarre quand même et retente au premier accès. Les requêtes sont **paramétrées** (`%s`), jamais de f-string dans du SQL ;
- les imports de `psycopg` et `redis` sont **paresseux** : ils n'ont lieu que si la fonctionnalité est configurée.

> [!WARNING]
> Le stockage en mémoire est propre à chaque processus. Avec deux répliques derrière un load balancer, chacune aura ses propres notes. C'est précisément pour cela que la piste Docker branchera PostgreSQL : un bon exemple de pourquoi une application doit être *stateless*.

## Étape 5 — Les métriques et l'application

Les métriques sont déclarées **une seule fois par processus**, au niveau du module :

```python
# relay/metrics.py
"""Métriques Prometheus. Définies une seule fois par processus, au niveau du module."""

from prometheus_client import Counter, Histogram

REQUESTS = Counter(
    "relay_http_requests_total",
    "Nombre de requêtes HTTP traitées",
    ["method", "endpoint", "status"],
)
LATENCY = Histogram(
    "relay_http_request_duration_seconds",
    "Durée de traitement des requêtes HTTP en secondes",
    ["method", "endpoint"],
)
```

Puis la fabrique d'application, cœur de `relay` :

```python
# relay/__init__.py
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
```

Ce qu'il faut comprendre :

- `before_request` et `after_request` encadrent **chaque** requête : mesure de durée, métriques, log d'accès. Les endpoints restent courts ;
- le label `endpoint` vaut la **règle de routage** (`/api/notes`), ou `unmatched` pour les 404. Un label construit sur le chemin brut ferait exploser le nombre de séries Prometheus ;
- `/healthz`, `/readyz` et `/metrics` sont journalisés en `DEBUG` : ils sont appelés toutes les quelques secondes par les sondes et noieraient les vrais logs ;
- le gestionnaire `HTTPException` renvoie des erreurs **JSON** (404, 405) au lieu de pages HTML ;
- au démarrage, `store.init_schema()` prépare le stockage ; un échec est journalisé mais ne bloque pas le lancement, c'est `/readyz` qui signalera le problème par un 503 ;
- Redis est **facultatif** : s'il tombe, `/` répond quand même, sans le champ `visits`, et un avertissement est journalisé.

Enfin le point d'entrée :

```python
# relay/__main__.py
"""Point d'entrée : python -m relay"""

from relay import create_app
from relay.config import Settings


def main() -> None:
    settings = Settings.from_env()
    app = create_app(settings)
    # Serveur de développement de Flask : suffisant en local, remplacé par gunicorn en production
    app.run(host="0.0.0.0", port=settings.port)


if __name__ == "__main__":
    main()
```

## Étape 6 — Lancer et tester à la main

```bash
cd ~/code/relay && source .venv/bin/activate
APP_VERSION=0.1.0 python -m relay
```

Dans un **second terminal** :

```bash
curl -s localhost:8080/ | jq
curl -s localhost:8080/healthz
curl -s localhost:8080/readyz
curl -s -X POST localhost:8080/api/notes -H 'Content-Type: application/json' -d '{"text": "première note"}' | jq
curl -s localhost:8080/api/notes | jq
curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8080/api/notes -d 'pas du json'   # 400
curl -s localhost:8080/inexistant                                                           # {"error":"Not Found"}
curl -s localhost:8080/metrics | grep '^relay_http_requests_total'
```

```text
relay_http_requests_total{endpoint="/",method="GET",status="200"} 1.0
relay_http_requests_total{endpoint="/api/notes",method="POST",status="201"} 1.0
relay_http_requests_total{endpoint="unmatched",method="GET",status="404"} 1.0
...
```

Dans le premier terminal, observe les logs JSON :

```text
{"ts": "2026-12-08T09:12:01.512+00:00", "level": "info", "logger": "relay", "msg": "request", "method": "POST", "path": "/api/notes", "status": 201, "duration_ms": 0.31}
```

Teste aussi les variables d'environnement et l'échec rapide :

```bash
PORT=9090 LOG_LEVEL=debug python -m relay        # écoute sur 9090, logs des sondes visibles
PORT=abc python -m relay                         # ValueError: PORT doit être un entier
```

> [!NOTE]
> Les deux lignes `* Serving Flask app` et l'avertissement « development server » viennent du serveur intégré de Flask, pas de ton code. En production, `relay` tournera derrière **gunicorn** (`gunicorn -b 0.0.0.0:8080 'relay:create_app()'`), ce que tu mettras en place dans la piste Docker.

Arrête le serveur avec `Ctrl+C` : les notes disparaissent, puisqu'elles sont en mémoire.

## Étape 7 — Les tests

Les fixtures partagées créent une application neuve, avec un stockage neuf, pour chaque test :

```python
# tests/conftest.py
import pytest

from relay import create_app
from relay.config import Settings
from relay.store import MemoryStore


@pytest.fixture
def app():
    return create_app(Settings(app_version="test"), store=MemoryStore())


@pytest.fixture
def client(app):
    return app.test_client()
```

```python
# tests/test_app.py
import json
import logging

import pytest
from prometheus_client import REGISTRY

from relay import create_app
from relay.config import Settings
from relay.logs import JsonFormatter
from relay.store import MemoryStore


def test_index(client):
    body = client.get("/").get_json()
    assert body["service"] == "relay"
    assert body["version"] == "test"
    assert body["hostname"]
    assert "visits" not in body


def test_index_with_visits():
    class FakeVisits:
        count = 0

        def incr(self):
            self.count += 1
            return self.count

    app = create_app(Settings(), store=MemoryStore(), visits=FakeVisits())
    client = app.test_client()
    client.get("/")
    assert client.get("/").get_json()["visits"] == 2


def test_healthz(client):
    resp = client.get("/healthz")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ok"}


def test_readyz_memory(client):
    resp = client.get("/readyz")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ready", "store": "memory"}


def test_readyz_store_down():
    class BrokenStore(MemoryStore):
        kind = "postgres"

        def ping(self):
            raise ConnectionError("connection refused")

    client = create_app(Settings(), store=BrokenStore()).test_client()
    resp = client.get("/readyz")
    assert resp.status_code == 503
    assert resp.get_json()["status"] == "unavailable"


def test_notes_roundtrip(client):
    assert client.get("/api/notes").get_json() == []
    resp = client.post("/api/notes", json={"text": "  première note  "})
    assert resp.status_code == 201
    note = resp.get_json()
    assert note["id"] == 1
    assert note["text"] == "première note"
    assert client.get("/api/notes").get_json() == [note]


@pytest.mark.parametrize(
    "payload",
    [None, {}, {"text": ""}, {"text": "   "}, {"text": 42}, ["text"], {"text": "x" * 501}],
)
def test_notes_rejects_invalid(client, payload):
    if payload is None:
        resp = client.post("/api/notes", data="pas du json", content_type="text/plain")
    else:
        resp = client.post("/api/notes", json=payload)
    assert resp.status_code == 400
    assert "error" in resp.get_json()


def test_unknown_route_is_json_404(client):
    resp = client.get("/nope")
    assert resp.status_code == 404
    assert resp.get_json() == {"error": "Not Found"}


def test_metrics_count_requests(client):
    labels = {"method": "GET", "endpoint": "/healthz", "status": "200"}
    before = REGISTRY.get_sample_value("relay_http_requests_total", labels) or 0
    client.get("/healthz")
    client.get("/healthz")
    assert REGISTRY.get_sample_value("relay_http_requests_total", labels) == before + 2

    resp = client.get("/metrics")
    assert resp.status_code == 200
    assert resp.content_type.startswith("text/plain")
    text = resp.get_data(as_text=True)
    assert "relay_http_requests_total" in text
    assert "relay_http_request_duration_seconds_bucket" in text


def test_metrics_use_route_not_raw_path(client):
    client.get("/nope/123")
    labels = {"method": "GET", "endpoint": "unmatched", "status": "404"}
    assert REGISTRY.get_sample_value("relay_http_requests_total", labels) >= 1


def test_settings_defaults():
    s = Settings.from_env({})
    assert (s.port, s.app_version, s.database_url, s.log_level) == (8080, "dev", None, "INFO")


@pytest.mark.parametrize("env", [{"PORT": "abc"}, {"PORT": "70000"}, {"LOG_LEVEL": "verbose"}])
def test_settings_invalid(env):
    with pytest.raises(ValueError):
        Settings.from_env(env)


def test_json_formatter_includes_extra_fields():
    record = logging.LogRecord("relay", logging.INFO, __file__, 1, "request", (), None)
    record.status = 200
    line = json.loads(JsonFormatter().format(record))
    assert line["level"] == "info"
    assert line["msg"] == "request"
    assert line["status"] == 200
    assert "ts" in line


def test_schema_initialised_at_startup():
    class SpyStore(MemoryStore):
        initialised = False

        def init_schema(self):
            self.initialised = True

    store = SpyStore()
    create_app(Settings(), store=store)
    assert store.initialised


def test_startup_survives_unreachable_database():
    class DownStore(MemoryStore):
        kind = "postgres"

        def init_schema(self):
            raise ConnectionError("db not ready")

        def ping(self):
            raise ConnectionError("db not ready")

    client = create_app(Settings(), store=DownStore()).test_client()
    assert client.get("/healthz").status_code == 200
    assert client.get("/readyz").status_code == 503
```

```bash
pytest -v
pytest --cov=relay --cov-report=term-missing --cov-fail-under=80
ruff check . && ruff format --check .
```

Tu dois obtenir **23 tests verts** et une couverture totale d'environ 80 % ou plus. Les lignes non couvertes sont `__main__.py` et `PostgresStore` / `RedisVisits`, qui seront testés en intégration avec de vrais conteneurs dans la piste Docker.

> [!TIP]
> Les métriques Prometheus sont globales au processus et s'accumulent d'un test à l'autre. C'est pourquoi `test_metrics_count_requests` mesure une **différence** (`before + 2`) au lieu d'une valeur absolue.

Premier commit :

```bash
git add .
git status --short                  # ni .venv/ ni __pycache__/
git commit -m "feat: relay API with notes, health checks, JSON logs and metrics"
```

## Étape 8 — Comparer avec la référence

La version de référence vit dans le dépôt du site MechOps (`mechwii/mechops` sur GitHub), sous `workspace/relay`. Elle contient en plus un `Dockerfile` et un `README.md` que tu écriras toi-même dans la piste Docker. Récupère **uniquement ce dossier** grâce au clone partiel et au sparse-checkout vus dans la piste Git :

```bash
cd ~/code
git clone --depth 1 --filter=blob:none --sparse https://github.com/mechwii/mechops.git mechops-ref
cd mechops-ref && git sparse-checkout set workspace/relay && cd ..
ls mechops-ref/workspace/relay

diff -ru --exclude=.venv --exclude=__pycache__ --exclude=.pytest_cache --exclude=.git --exclude=Dockerfile \
  --exclude=.dockerignore --exclude=README.md mechops-ref/workspace/relay relay | less
```

Ne cherche pas l'identité ligne à ligne : vérifie que **le contrat** est le même (routes, codes HTTP, champs JSON, noms des métriques, variables d'environnement). Pour chaque différence, demande-toi laquelle des deux versions est la plus robuste, et pourquoi. Tu peux aussi lancer les deux applications sur des ports différents et comparer leurs réponses :

```bash
for path in / /healthz /readyz /api/notes; do
  diff <(curl -s "localhost:8080$path" | jq -S 'del(.hostname)') \
       <(curl -s "localhost:8081$path" | jq -S 'del(.hostname)') && echo "$path identique"
done
```

> [!IMPORTANT]
> Si la référence évolue (nouvel endpoint, nouvelle métrique utilisée par un lab ultérieur), c'est elle qui fait foi pour la suite du parcours. Reporte les changements dans ta version par un commit dédié.

## Étape 9 — Publier sur GitHub

Crée le dépôt `relay` sur GitHub et pousse. Avec la CLI GitHub :

```bash
cd ~/code/relay
gh repo create relay --public --source=. --remote=origin --push
```

Ou à la main : crée un dépôt public vide nommé `relay` dans l'interface de GitHub (sans README), puis :

```bash
git branch -M main
git remote add origin git@github.com:<ton-pseudo>/relay.git
git push -u origin main
```

Ajoute un `README.md` minimal qui documente le contrat, en commit séparé :

```bash
cat > README.md <<'EOF'
# relay

Petite API Flask, fil rouge du parcours MechOps.

## Lancer

    python3 -m venv .venv && . .venv/bin/activate
    pip install -r requirements.txt
    python -m relay

## Configuration

| Variable | Défaut | Rôle |
|---|---|---|
| PORT | 8080 | Port d'écoute |
| APP_VERSION | dev | Version renvoyée par GET / |
| DATABASE_URL | (vide) | PostgreSQL ; sinon stockage en mémoire |
| REDIS_URL | (vide) | Compteur de visites facultatif |
| LOG_LEVEL | INFO | Niveau de log |

## Endpoints

GET / · GET /healthz · GET /readyz · GET|POST /api/notes · GET /metrics
EOF
git add README.md && git commit -m "docs: document configuration and endpoints" && git push
```

## Vérification

```bash
cd ~/code/relay && source .venv/bin/activate
pytest -q                                                    # 23 passed
pytest -q --cov=relay --cov-fail-under=80                    # Required test coverage of 80% reached
ruff check . && echo "lint OK"
python -c "from relay.config import Settings; print(Settings.from_env({}))"
(APP_VERSION=check python -m relay >/tmp/relay.log 2>&1 &) ; sleep 2
curl -s localhost:8080/ | jq -e '.service == "relay" and .version == "check"'
curl -s -o /dev/null -w '%{http_code}\n' localhost:8080/readyz          # 200
curl -s localhost:8080/metrics | grep -c '^relay_http_request'           # au moins 1
head -1 /tmp/relay.log | jq .msg                                        # "relay prête"
pkill -f "python -m relay"
git log --oneline | head -3
git remote -v                                                # origin pointe vers <ton-pseudo>/relay
```

<details>
<summary>Dépannage : l'installation de psycopg[binary] échoue</summary>

Il arrive qu'aucune roue binaire n'existe encore pour une version très récente de Python ou une architecture rare. Pour ce lab, tu peux commenter les lignes `psycopg[binary]` et `redis` de `requirements.txt` : grâce aux imports paresseux, `relay` fonctionne sans eux tant que `DATABASE_URL` et `REDIS_URL` ne sont pas définis. Sinon, utilise une version de Python plus ancienne d'un cran avec `uv python install 3.12` et recrée le venv.

</details>

<details>
<summary>Dépannage : « Address already in use » au lancement</summary>

Un autre processus écoute déjà sur 8080 (souvent une instance précédente de relay). Trouve-le avec `lsof -i :8080` (ou `ss -ltnp | grep 8080` sous Linux), arrête-le, ou lance relay sur un autre port avec `PORT=8081 python -m relay`.

</details>

<details>
<summary>Dépannage : les métriques sont dupliquées ou « Duplicated timeseries in CollectorRegistry »</summary>

Les métriques doivent être créées **une seule fois** par processus. Si tu les as déclarées dans `create_app`, chaque appel (donc chaque test) tente de les réenregistrer. Garde-les au niveau du module `relay/metrics.py`, comme dans le lab.

</details>

<details>
<summary>Solution : ajouter un endpoint DELETE /api/notes/&lt;id&gt;</summary>

Ajoute une méthode `delete(note_id) -> bool` aux stockages (pour `MemoryStore`, retire l'élément de la liste sous verrou ; pour `PostgresStore`, `DELETE FROM notes WHERE id = %s` et teste `cursor.rowcount`), puis la route :

```python
@app.delete("/api/notes/<int:note_id>")
def delete_note(note_id: int):
    if not store.delete(note_id):
        return jsonify(error="note introuvable"), 404
    return "", 204
```

Le convertisseur `<int:...>` renvoie automatiquement 404 pour un identifiant non numérique, et la règle `/api/notes/<int:note_id>` garde la cardinalité des métriques bornée. Ajoute deux tests : suppression réussie puis 404 sur une seconde suppression.

</details>

## Pour aller plus loin

- Ajoute le `Makefile` de la leçon sur les task runners (`make install`, `make test`, `make run`) : il resservira tel quel en CI.
- Ajoute un `.pre-commit-config.yaml` avec ruff et les hooks de base, et active-le (`pre-commit install`).
- Lance un PostgreSQL jetable pour tester `PostgresStore` dès maintenant : `docker run --rm -d --name pg -e POSTGRES_PASSWORD=relay -p 5432:5432 postgres:16`, puis `DATABASE_URL=postgresql://postgres:relay@localhost:5432/postgres python -m relay`. Arrête la base avec `docker stop pg`.
