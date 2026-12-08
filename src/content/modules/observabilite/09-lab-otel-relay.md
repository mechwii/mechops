---
title: "Lab — Tracer relay avec OpenTelemetry, Tempo et Loki"
description: "Instrumenter relay sans modifier son code grâce à l'auto-instrumentation Python, router traces et logs via un Collector OpenTelemetry vers Tempo et Loki, puis naviguer des logs aux traces dans Grafana."
track: observabilite
order: 9
kind: lab
level: avance
duration: 120
objectives:
  - "Instrumenter une application Flask avec l'auto-instrumentation OpenTelemetry"
  - "Configurer un Collector OpenTelemetry avec pipelines traces et logs"
  - "Stocker les traces dans Tempo et les logs dans Loki via OTLP"
  - "Corréler logs et traces dans Grafana à partir du trace_id"
  - "Suivre une trace imposée de bout en bout grâce à l'en-tête traceparent"
prerequisites:
  - observabilite/08-traces-opentelemetry
  - observabilite/05-lab-prometheus-grafana
environment:
  name: "Docker et Docker Compose sur ton poste"
  url: "https://docs.docker.com/compose/install/"
  note: "Gratuit. Prévois environ 2 Go de RAM libre. Linux, macOS ou Windows + WSL2."
tasks:
  - title: "Construire une image relay instrumentée avec opentelemetry-instrument"
  - title: "Écrire la configuration du Collector (traces vers Tempo, logs vers Loki)"
  - title: "Configurer Tempo et Loki en mode monolithique"
  - title: "Provisionner Grafana avec les datasources Tempo et Loki reliées entre elles"
  - title: "Démarrer la stack et générer des requêtes"
  - title: "Retrouver une trace par un traceparent imposé et via TraceQL"
  - title: "Naviguer d'un log d'erreur vers sa trace, et d'une trace vers ses logs"
quiz:
  - q: "Pourquoi relay envoie-t-il au Collector plutôt que directement à Tempo et Loki ?"
    options: ["Tempo n'accepte pas OTLP", "Pour découpler l'application des backends : batch, limites mémoire, enrichissement et changement de destination sans toucher à l'app", "Parce que Python ne parle pas gRPC", "Pour chiffrer les données"]
    answer: 1
    explain: "Tempo et Loki acceptent OTLP, mais le Collector centralise la politique (échantillonnage, filtrage, routage). Changer de backend devient une modification de configuration."
  - q: "Dans Loki, où se trouve le trace_id des logs envoyés en OTLP ?"
    options: ["Dans un label indexé", "Dans les métadonnées structurées de chaque ligne, non indexées", "Dans le nom du flux", "Il est perdu"]
    answer: 1
    explain: "Loki 3 range trace_id et span_id en métadonnées structurées : filtrables avec | trace_id=\"...\" sans faire exploser la cardinalité de l'index."
  - q: "Ta requête avec un traceparent imposé n'apparaît pas dans Tempo. Que vérifies-tu en premier ?"
    options: ["La version de Grafana", "Les logs du Collector (exporter debug) pour voir si des spans arrivent, puis les erreurs d'export vers Tempo", "Le dashboard RED", "La rétention de Loki"]
    answer: 1
    explain: "On remonte la chaîne : l'app envoie-t-elle des spans au Collector ? Le Collector les exporte-t-il sans erreur ? Tempo les a-t-il ingérés ?"
sources:
  - title: "Parcours Observabilité"
    url: "https://www.stephane-robert.info/docs/observabilite/parcours/"
    author: "Stéphane Robert"
  - title: "OpenTelemetry — Python zero-code instrumentation"
    url: "https://opentelemetry.io/docs/zero-code/python/"
  - title: "Loki — Ingesting logs with OpenTelemetry"
    url: "https://grafana.com/docs/loki/latest/send-data/otel/"
  - title: "Grafana — Tempo data source, trace to logs"
    url: "https://grafana.com/docs/grafana/latest/datasources/tempo/configure-tempo-data-source/"
videos:
  - title: "OpenTelemetry Python Grafana Tempo (recherche)"
    url: "https://www.youtube.com/results?search_query=opentelemetry+python+grafana+tempo+loki"
    lang: en
  - title: "Tracing avec OpenTelemetry (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+opentelemetry"
    channel: "Xavki"
    lang: fr
---

## Contexte

Le dashboard RED du lab précédent te dit **qu'il y a** des erreurs et de la latence. Il ne te dit pas **pourquoi** une requête précise est lente. Dans ce lab, tu instrumentes `relay` avec OpenTelemetry sans modifier une ligne de son code, et tu montes la chaîne complète :

```text
 relay (opentelemetry-instrument)
   │ OTLP gRPC :4317 (traces + logs)
   ▼
 otel-collector ── traces ──▶ tempo:4317      ┐
                 └─ logs ───▶ loki:3100/otlp   ├──▶ grafana:3000
                                               ┘   logs ⇄ traces
 relay ──SQL──▶ db (PostgreSQL)
```

> [!NOTE]
> Les versions d'images indiquées sont celles avec lesquelles le lab a été écrit. Si tu changes de version majeure (Tempo, Loki), relis les notes de migration : leurs formats de configuration évoluent.

## Étape 1 — Une image relay instrumentée

```bash
mkdir -p ~/code/devops-journey/otel-lab && cd ~/code/devops-journey/otel-lab
git clone --depth 1 https://github.com/mechwii/mechops.git /tmp/mechops 2>/dev/null || true
cp -r /tmp/mechops/workspace/relay ./relay
mkdir -p collector tempo loki grafana/provisioning/datasources
```

Crée un Dockerfile dédié, à côté de celui de production :

```dockerfile
# relay/Dockerfile.otel
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
 && pip install --no-cache-dir opentelemetry-distro opentelemetry-exporter-otlp \
 && opentelemetry-bootstrap -a install
COPY . .
ENV PORT=8080
EXPOSE 8080
USER 1000
CMD ["opentelemetry-instrument", "python", "-m", "relay"]
```

`opentelemetry-bootstrap` inspecte les paquets installés (Flask, pilote PostgreSQL, Redis, requests...) et installe les instrumentations correspondantes. `opentelemetry-instrument` les active au démarrage, puis lance `relay`.

> [!WARNING]
> L'auto-instrumentation ne fonctionne pas avec le rechargement automatique de Flask en mode debug (le processus est relancé sans instrumentation). `relay` lancé par `python -m relay` ne doit pas activer le reloader.

## Étape 2 — Le Collector

```yaml
# collector/config.yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318

processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 256
  batch:
    timeout: 2s
  resource:
    attributes:
      - key: collector.name
        value: lab-collector
        action: upsert

exporters:
  otlp/tempo:
    endpoint: tempo:4317
    tls:
      insecure: true
  otlphttp/loki:
    endpoint: http://loki:3100/otlp
  debug:
    verbosity: basic

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, resource, batch]
      exporters: [otlp/tempo, debug]
    logs:
      receivers: [otlp]
      processors: [memory_limiter, resource, batch]
      exporters: [otlphttp/loki, debug]
```

L'exporteur `debug` écrit un résumé de chaque lot dans les logs du Collector : c'est ton outil de diagnostic n° 1.

## Étape 3 — Tempo et Loki

```yaml
# tempo/tempo.yaml
stream_over_http_enabled: true
server:
  http_listen_port: 3200
distributor:
  receivers:
    otlp:
      protocols:
        grpc:
          endpoint: 0.0.0.0:4317
ingester:
  max_block_duration: 5m
compactor:
  compaction:
    block_retention: 24h
storage:
  trace:
    backend: local
    wal:
      path: /tmp/tempo/wal
    local:
      path: /tmp/tempo/blocks
```

```yaml
# loki/loki.yaml
auth_enabled: false
server:
  http_listen_port: 3100
common:
  instance_addr: 127.0.0.1
  path_prefix: /tmp/loki
  storage:
    filesystem:
      chunks_directory: /tmp/loki/chunks
      rules_directory: /tmp/loki/rules
  replication_factor: 1
  ring:
    kvstore:
      store: inmemory
schema_config:
  configs:
    - from: 2024-01-01
      store: tsdb
      object_store: filesystem
      schema: v13
      index:
        prefix: index_
        period: 24h
limits_config:
  allow_structured_metadata: true
  retention_period: 72h
```

Le schéma `v13` avec l'index `tsdb` est requis pour les métadonnées structurées, où Loki range le `trace_id` des logs OTLP. Les chemins sous `/tmp` évitent les problèmes de droits des images qui tournent en utilisateur non root ; les données sont perdues à la suppression des conteneurs, ce qui convient pour un lab.

## Étape 4 — Grafana et la corrélation

```yaml
# grafana/provisioning/datasources/datasources.yml
apiVersion: 1
datasources:
  - name: Tempo
    type: tempo
    uid: tempo
    access: proxy
    url: http://tempo:3200
    jsonData:
      tracesToLogsV2:
        datasourceUid: loki
        spanStartTimeShift: "-5m"
        spanEndTimeShift: "5m"
        customQuery: true
        query: '{service_name="relay"} | trace_id="$${__trace.traceId}"'

  - name: Loki
    type: loki
    uid: loki
    access: proxy
    url: http://loki:3100
    isDefault: true
    jsonData:
      derivedFields:
        - name: TraceID
          matcherType: label
          matcherRegex: trace_id
          datasourceUid: tempo
          url: "$${__value.raw}"
          urlDisplayLabel: "Voir la trace"
```

Deux liens sont créés :

- **Tempo → Loki** : depuis un span, le bouton *Logs for this span* lance la requête LogQL filtrée sur le `trace_id`.
- **Loki → Tempo** : le champ dérivé lit la métadonnée `trace_id` de chaque ligne et ajoute un lien vers la trace.

> [!IMPORTANT]
> Dans les fichiers de provisioning, Grafana remplace `$VAR` par des variables d'environnement. Le double `$$` produit un `$` littéral : c'est indispensable pour les variables de Grafana comme `${__trace.traceId}`.

## Étape 5 — Le fichier Compose

```yaml
# compose.yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: relay
      POSTGRES_PASSWORD: relay-lab-only
      POSTGRES_DB: relay
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U relay"]
      interval: 5s
      retries: 10

  relay:
    build:
      context: ./relay
      dockerfile: Dockerfile.otel
    image: relay:otel
    environment:
      APP_VERSION: lab-otel
      LOG_LEVEL: INFO
      DATABASE_URL: postgresql://relay:relay-lab-only@db:5432/relay
      OTEL_SERVICE_NAME: relay
      OTEL_RESOURCE_ATTRIBUTES: deployment.environment=lab,service.version=lab-otel
      OTEL_EXPORTER_OTLP_ENDPOINT: http://otel-collector:4317
      OTEL_EXPORTER_OTLP_PROTOCOL: grpc
      OTEL_TRACES_EXPORTER: otlp
      OTEL_METRICS_EXPORTER: none
      OTEL_LOGS_EXPORTER: otlp
      OTEL_PYTHON_LOGGING_AUTO_INSTRUMENTATION_ENABLED: "true"
      OTEL_PYTHON_EXCLUDED_URLS: "healthz,metrics"
    ports: ["8080:8080"]
    depends_on:
      db:
        condition: service_healthy
      otel-collector:
        condition: service_started

  otel-collector:
    image: otel/opentelemetry-collector-contrib:0.116.0
    command: ["--config=/etc/otelcol/config.yaml"]
    volumes:
      - ./collector/config.yaml:/etc/otelcol/config.yaml:ro
    depends_on: [tempo, loki]

  tempo:
    image: grafana/tempo:2.6.1
    command: ["-config.file=/etc/tempo/tempo.yaml"]
    volumes:
      - ./tempo/tempo.yaml:/etc/tempo/tempo.yaml:ro
    ports: ["3200:3200"]

  loki:
    image: grafana/loki:3.3.2
    command: ["-config.file=/etc/loki/loki.yaml"]
    volumes:
      - ./loki/loki.yaml:/etc/loki/loki.yaml:ro
    ports: ["3100:3100"]

  grafana:
    image: grafana/grafana:11.4.0
    environment:
      GF_SECURITY_ADMIN_USER: admin
      GF_SECURITY_ADMIN_PASSWORD: admin-lab-only
    volumes:
      - ./grafana/provisioning:/etc/grafana/provisioning:ro
    ports: ["3000:3000"]
    depends_on: [tempo, loki]
```

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f otel-collector     # Ctrl+C pour quitter
```

## Étape 6 — Générer des requêtes et imposer une trace

Envoie un peu de trafic :

```bash
for i in $(seq 1 30); do
  curl -s -o /dev/null localhost:8080/
  curl -s -o /dev/null localhost:8080/api/notes
  curl -s -o /dev/null -X POST -H 'Content-Type: application/json' \
       -d "{\"text\":\"note $i\"}" localhost:8080/api/notes
done
```

Les logs du Collector doivent afficher des lignes du type `Traces ... spans: N` et `Logs ... log records: N`.

Maintenant, joue le rôle d'un service appelant : génère toi-même un contexte et transmets-le dans `traceparent`. L'instrumentation Flask va **continuer ta trace** au lieu d'en créer une.

```bash
TRACE_ID=$(openssl rand -hex 16)
PARENT_ID=$(openssl rand -hex 8)
echo "trace_id = $TRACE_ID"
curl -s -H "traceparent: 00-${TRACE_ID}-${PARENT_ID}-01" localhost:8080/api/notes ; echo
sleep 15
curl -s "localhost:3200/api/traces/${TRACE_ID}" | python3 -m json.tool | grep -E '"name"|"stringValue"' | head -20
```

Tu dois voir le span serveur `GET /api/notes` et, en dessous, le span de la requête SQL.

## Étape 7 — Explorer dans Grafana

Ouvre http://localhost:3000 → *Explore*.

1. Datasource **Tempo**, onglet *TraceQL* : `{ resource.service.name = "relay" }`. Clique une trace : l'arbre de spans s'affiche avec la durée de chaque étape. Ouvre le span SQL et lis ses attributs (`db.system`, `db.statement`).
2. Sur un span, clique **Logs for this span** : Grafana bascule sur Loki avec la requête filtrée sur ce `trace_id`.
3. Datasource **Loki** : `{service_name="relay"}`. Déplie une ligne : le champ `trace_id` apparaît avec le bouton **Voir la trace**.
4. Provoque des erreurs : `docker compose stop db`, relance la boucle de l'étape 6, puis cherche `{ resource.service.name = "relay" && status = error }` dans Tempo. Remonte jusqu'aux logs d'erreur de la même requête. Relance la base ensuite : `docker compose start db`.

## Vérification

```bash
# 1. Le Collector reçoit et exporte sans erreur (aucune ligne attendue)
docker compose logs otel-collector | grep -i "error" | grep -v "debug"

# 2. La trace imposée existe dans Tempo (attendu : HTTP 200)
curl -s -o /dev/null -w "%{http_code}\n" "localhost:3200/api/traces/${TRACE_ID}"

# 3. Loki contient des logs de relay
curl -s -G localhost:3100/loki/api/v1/query_range \
  --data-urlencode 'query={service_name="relay"}' --data-urlencode 'limit=3' | grep -o '"service_name":"[^"]*"' | head -1

# 4. Au moins une ligne de log porte le trace_id imposé
curl -s -G localhost:3100/loki/api/v1/query_range \
  --data-urlencode "query={service_name=\"relay\"} | trace_id=\"${TRACE_ID}\"" | grep -c "${TRACE_ID}"
```

Le test 4 ne réussit que si `relay` émet au moins un log pendant la requête. Si ce n'est pas le cas, passe `LOG_LEVEL` à `DEBUG` ou utilise une route qui logue (création de note).

Pousse la configuration (sans `relay/` si elle est déjà versionnée ailleurs) :

```bash
cd ~/code/devops-journey && git add otel-lab && git commit -m "obs: otel collector, tempo and loki for relay" && git push
```

<details>
<summary>Dépannage : aucun span dans les logs du Collector</summary>

1. `docker compose exec relay env | grep OTEL` : les variables sont-elles bien présentes ?
2. `docker compose logs relay` : une erreur `StatusCode.UNAVAILABLE` signifie que le Collector n'est pas joignable sur `otel-collector:4317`.
3. Vérifie que les instrumentations sont installées : `docker compose exec relay pip list | grep opentelemetry-instrumentation`. Tu dois voir au moins `...-flask`.
4. Si `relay` démarre son serveur d'une façon que l'instrumentation automatique ne détecte pas, teste avec `OTEL_LOG_LEVEL=debug` pour lire les messages du SDK.

</details>

<details>
<summary>Dépannage : Tempo renvoie 404 pour la trace</summary>

Attends 15 à 30 secondes : le batch du SDK, celui du Collector et l'ingestion de Tempo s'additionnent. Vérifie ensuite que le flag de fin du `traceparent` vaut bien `01` (échantillonné). Avec `00`, l'application respecte la décision de ne pas tracer.

</details>

<details>
<summary>Dépannage : Loki refuse les logs (erreur 400 dans le Collector)</summary>

Le message mentionne généralement les métadonnées structurées. Vérifie `allow_structured_metadata: true` et le schéma `v13` avec `store: tsdb` dans `loki.yaml`, puis `docker compose restart loki`.

</details>

<details>
<summary>Solution : ajouter un span métier sans auto-instrumentation</summary>

Dans le code de la route de création de note :

```python
from opentelemetry import trace
tracer = trace.get_tracer("relay.notes")

with tracer.start_as_current_span("notes.validate") as span:
    span.set_attribute("note.length", len(payload.get("text", "")))
    # validation existante
```

Reconstruis l'image (`docker compose up -d --build relay`) : le span `notes.validate` apparaît entre le span HTTP et le span SQL.

</details>

## Pour aller plus loin

- Ajoute le connecteur `spanmetrics` au Collector et un exporteur `prometheus` : tu obtiens des métriques RED dérivées des traces, à scraper avec le Prometheus du lab précédent.
- Active le *service graph* de Tempo (`metrics_generator`) pour visualiser la carte des dépendances.
- Remplace le head sampling par un `tail_sampling` dans le Collector : 100 % des traces en erreur, 10 % des autres.
- Fusionne ce lab avec le lab Prometheus en une seule stack, et ajoute les exemplars sur l'histogramme de latence.
- Nettoyage : `docker compose down -v`.
