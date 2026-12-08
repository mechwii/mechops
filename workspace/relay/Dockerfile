# syntax=docker/dockerfile:1

# --- Étape 1 : dépendances dans un venv isolé -------------------------------
FROM python:3.15-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt .
RUN pip install -r requirements.txt

# --- Étape 2 : image d'exécution minimale ------------------------------------
FROM python:3.15-slim AS runtime

ARG APP_VERSION=dev
LABEL org.opencontainers.image.title="relay" \
      org.opencontainers.image.description="API fil rouge du parcours MechOps" \
      org.opencontainers.image.version="${APP_VERSION}"

ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_VERSION=${APP_VERSION} \
    PORT=8080

RUN groupadd --system --gid 10001 relay \
 && useradd --system --uid 10001 --gid relay --no-create-home --shell /usr/sbin/nologin relay

WORKDIR /app
COPY --from=build /opt/venv /opt/venv
COPY relay/ ./relay/

USER 10001:10001
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8080') + '/healthz', timeout=2)" || exit 1

# Un seul worker : le stockage mémoire et les métriques sont propres au processus.
# Les threads suffisent pour la concurrence de cette petite API.
CMD ["sh", "-c", "exec gunicorn --bind 0.0.0.0:${PORT} --workers 1 --threads 4 'relay:create_app()'"]
