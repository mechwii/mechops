# relay

Petite API Python (Flask), application fil rouge du parcours **MechOps**. Elle est volontairement
simple, mais se comporte comme un vrai service : configuration par variables d'environnement,
sondes de santé, logs JSON, métriques Prometheus et tests automatisés.

## Endpoints

| Méthode | Chemin | Réponse |
|---|---|---|
| `GET` | `/` | `{"service": "relay", "version": "...", "hostname": "..."}` (+ `visits` si `REDIS_URL` est défini) |
| `GET` | `/healthz` | Liveness : `{"status": "ok"}`, 200 tant que le processus répond |
| `GET` | `/readyz` | Readiness : 200 `{"status": "ready", "store": "..."}` si le stockage répond, 503 sinon |
| `GET` | `/api/notes` | Liste JSON des notes : `[{"id": 1, "text": "...", "created_at": "..."}]` |
| `POST` | `/api/notes` | Corps `{"text": "..."}` (500 caractères max) : 201 et la note créée, 400 si invalide |
| `GET` | `/metrics` | Métriques Prometheus `relay_http_requests_total` et `relay_http_request_duration_seconds` |

Les erreurs sont renvoyées en JSON : `{"error": "..."}`.

## Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `8080` | Port d'écoute (sur `0.0.0.0`) |
| `APP_VERSION` | `dev` | Version renvoyée par `GET /` |
| `DATABASE_URL` | vide | URL PostgreSQL (`postgresql://user:mdp@hote:5432/base`). Si vide : stockage en mémoire |
| `REDIS_URL` | vide | URL Redis (`redis://hote:6379/0`) pour le compteur de visites facultatif |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR` ou `CRITICAL` |

Une valeur invalide (`PORT=abc`, `LOG_LEVEL=verbose`) fait échouer le démarrage avec un message clair.

Avec `DATABASE_URL`, la table `notes` est créée automatiquement au démarrage. Si la base n'est pas
encore joignable, l'application démarre quand même : `/readyz` renvoie 503 et la création est
retentée au premier accès, jusqu'à ce que la base réponde.

## Lancer en local

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python -m relay                       # écoute sur 0.0.0.0:8080
curl -s localhost:8080/
curl -s -X POST localhost:8080/api/notes -H 'Content-Type: application/json' -d '{"text": "bonjour"}'
```

`python -m relay` utilise le serveur de développement de Flask. L'image Docker utilise gunicorn.

## Tester

```bash
pip install -r requirements-dev.txt
pytest --cov=relay --cov-report=term-missing
ruff check . && ruff format --check .
```

## Image Docker

```bash
docker build --build-arg APP_VERSION=1.0.0 -t relay:1.0.0 .
docker run --rm -p 8080:8080 relay:1.0.0
docker inspect --format '{{.State.Health.Status}}' <conteneur>    # healthy après quelques secondes
```

L'image est construite en deux étapes sur `python:3.12-slim`, tourne avec un utilisateur non root
(UID 10001) et déclare un `HEALTHCHECK` sur `/healthz`. Elle lance gunicorn avec un seul worker et
quatre threads : le stockage en mémoire et les métriques sont propres à chaque processus.

## Logs

Une ligne JSON par événement sur stdout, par exemple :

```json
{"ts": "2026-12-08T09:12:01.512+00:00", "level": "info", "logger": "relay", "msg": "request", "method": "POST", "path": "/api/notes", "status": 201, "duration_ms": 0.31}
```

Les requêtes vers `/healthz`, `/readyz` et `/metrics` ne sont journalisées qu'au niveau `DEBUG`.
