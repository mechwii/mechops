---
title: "Lab — Superviser relay avec Prometheus et Grafana"
description: "Monter en Docker Compose une stack complète autour de relay : Prometheus, node_exporter, blackbox_exporter et Grafana provisionné avec sa datasource et un dashboard RED, puis générer du trafic et des pannes."
track: observabilite
order: 5
kind: lab
level: intermediaire
duration: 90
objectives:
  - "Déployer Prometheus, des exporteurs et Grafana avec Docker Compose"
  - "Configurer le scrape de relay, de node_exporter et des sondes blackbox"
  - "Provisionner une datasource et un dashboard Grafana en code"
  - "Lire un dashboard RED pendant une montée de charge et une panne"
prerequisites:
  - observabilite/04-promql
environment:
  name: "Docker et Docker Compose sur ton poste"
  url: "https://docs.docker.com/compose/install/"
  note: "Gratuit. Environ 1,5 Go de RAM libre. Fonctionne sous Linux, macOS et Windows + WSL2. Alternative : Codespaces ou Play with Docker."
tasks:
  - title: "Récupérer relay et le conteneuriser"
    detail: "Le dossier obs-lab/relay contient le code et un Dockerfile."
  - title: "Écrire prometheus.yml avec les jobs relay, node et blackbox"
  - title: "Provisionner la datasource et le dashboard Grafana"
  - title: "Démarrer la stack et vérifier que toutes les cibles sont UP"
  - title: "Générer du trafic avec une boucle curl et lire les panels RED"
  - title: "Provoquer une panne de la base et observer erreurs et sondes"
  - title: "Pousser le dossier obs-lab dans devops-journey"
quiz:
  - q: "Dans l'onglet Targets de Prometheus, la cible blackbox est UP mais probe_success vaut 0. Que faut-il en conclure ?"
    options: ["Prometheus ne joint pas l'exporteur", "L'exporteur répond, mais la sonde vers relay échoue", "Le dashboard est mal provisionné", "Le scrape_interval est trop court"]
    answer: 1
    explain: "up concerne le scrape de l'exporteur lui-même. probe_success est le résultat de la sonde qu'il a effectuée vers la cible passée en paramètre."
  - q: "Pourquoi provisionner Grafana par fichiers plutôt que cliquer dans l'interface ?"
    options: ["L'interface est payante", "La configuration est versionnée, reproductible et survit à la destruction du conteneur", "Grafana ne sait pas sauvegarder ses dashboards", "C'est obligatoire pour PromQL"]
    answer: 1
    explain: "C'est le principe de l'infrastructure as code appliqué à l'observabilité : un docker compose up recrée exactement le même Grafana."
  - q: "Ton panel d'erreurs affiche « No data » alors que relay tourne. Quelle cause est la plus probable ?"
    options: ["Aucune requête 5xx n'a encore été comptée, donc la série filtrée n'existe pas", "Grafana est hors ligne", "Prometheus ne supporte pas les regex", "Le counter est remis à zéro"]
    answer: 0
    explain: "Une série n'existe qu'après la première occurrence de sa combinaison de labels. Pas de 5xx, pas de série, donc pas de donnée. Ajouter « or vector(0) » permet d'afficher 0."
sources:
  - title: "Lab Prometheus"
    url: "https://www.stephane-robert.info/docs/observabilite/labs/02-prometheus/"
    author: "Stéphane Robert"
  - title: "Grafana — Provisioning"
    url: "https://grafana.com/docs/grafana/latest/administration/provisioning/"
  - title: "Prometheus — Getting started"
    url: "https://prometheus.io/docs/prometheus/latest/getting_started/"
  - title: "blackbox_exporter"
    url: "https://github.com/prometheus/blackbox_exporter"
videos:
  - title: "Prometheus Grafana docker compose (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+prometheus+grafana+docker+compose"
    channel: "Xavki"
    lang: fr
  - title: "Prometheus and Grafana with Docker Compose (search)"
    url: "https://www.youtube.com/results?search_query=prometheus+grafana+docker+compose+tutorial"
    lang: en
---

## Contexte

`relay` expose déjà ses métriques sur `/metrics`. Personne ne les regarde encore. Dans ce lab, tu montes la stack de supervision la plus répandue du marché, entièrement décrite en fichiers :

```text
                 ┌────────────── réseau compose ───────────────┐
  boucle curl ──▶│ relay:8080 ──▶ db (PostgreSQL)              │
                 │    ▲ /metrics                               │
                 │    │                                        │
                 │ prometheus:9090 ──scrape──▶ node-exporter:9100
                 │    │         └──scrape──▶ blackbox:9115 ──sonde──▶ relay /healthz
                 │    ▼                                        │
                 │ grafana:3000 (datasource + dashboard provisionnés)
                 └─────────────────────────────────────────────┘
```

À la fin, un `docker compose up -d` suffit à recréer l'ensemble, dashboard compris.

> [!NOTE]
> Les versions d'images indiquées sont celles avec lesquelles le lab a été écrit. Des versions plus récentes fonctionnent en général : si tu montes de version, relis les notes de version.

## Étape 1 — Préparer le dossier et relay

```bash
mkdir -p ~/code/devops-journey/obs-lab && cd ~/code/devops-journey/obs-lab
git clone --depth 1 https://github.com/mechwii/mechops.git /tmp/mechops
cp -r /tmp/mechops/workspace/relay ./relay
mkdir -p prometheus blackbox grafana/provisioning/datasources grafana/provisioning/dashboards grafana/dashboards
```

Si tu as déjà écrit un Dockerfile pour `relay` dans la piste Docker, copie-le dans `relay/`. Sinon, utilise celui-ci :

```dockerfile
# relay/Dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV PORT=8080
EXPOSE 8080
USER 1000
CMD ["python", "-m", "relay"]
```

Vérifie les noms et labels réels des métriques avant d'écrire les requêtes :

```bash
cd relay && docker build -t relay:lab . && cd ..
docker run --rm -d --name relay-test -p 8080:8080 relay:lab
curl -s localhost:8080/ ; echo
curl -s localhost:8080/metrics | grep '^relay_' | head
docker rm -f relay-test
```

> [!IMPORTANT]
> Ce lab suppose les labels `method`, `route` et `status` sur `relay_http_requests_total`, et `method`, `route` sur l'histogramme. Si ta version de `relay` utilise d'autres noms (par exemple `path` ou `code`), remplace-les partout dans les fichiers ci-dessous.

## Étape 2 — La configuration Prometheus

```yaml
# prometheus/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

rule_files:
  - /etc/prometheus/rules.yml

scrape_configs:
  - job_name: prometheus
    static_configs:
      - targets: ["localhost:9090"]

  - job_name: relay
    static_configs:
      - targets: ["relay:8080"]
        labels:
          env: lab

  - job_name: node
    static_configs:
      - targets: ["node-exporter:9100"]

  - job_name: blackbox-http
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets:
          - http://relay:8080/healthz
          - http://relay:8080/readyz
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: blackbox:9115
```

Ajoute les recording rules RED vues dans la leçon PromQL :

```yaml
# prometheus/rules.yml
groups:
  - name: relay-red
    rules:
      - record: job:relay_http_requests:rate5m
        expr: sum by (job) (rate(relay_http_requests_total[5m]))
      - record: job:relay_http_error_ratio:rate5m
        expr: |
          sum by (job) (rate(relay_http_requests_total{status=~"5.."}[5m]))
          / sum by (job) (rate(relay_http_requests_total[5m]))
```

Et le module de sonde du blackbox exporter :

```yaml
# blackbox/blackbox.yml
modules:
  http_2xx:
    prober: http
    timeout: 5s
    http:
      method: GET
      valid_status_codes: []      # vide = 2xx
      preferred_ip_protocol: ip4
```

Valide la syntaxe sans rien installer, grâce à l'image Prometheus qui contient `promtool` :

```bash
docker run --rm -v "$PWD/prometheus:/cfg" --entrypoint promtool prom/prometheus:v3.1.0 check config /cfg/prometheus.yml
```

> [!NOTE]
> La commande signale que `/etc/prometheus/rules.yml` est introuvable car le chemin diffère dans ce conteneur de test. Lance aussi `... check rules /cfg/rules.yml` pour valider les règles.

## Étape 3 — Provisionner Grafana

La datasource, avec un `uid` fixe pour que le dashboard puisse la référencer :

```yaml
# grafana/provisioning/datasources/prometheus.yml
apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    uid: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    jsonData:
      timeInterval: 15s
```

Le fournisseur de dashboards, qui charge tous les JSON d'un dossier :

```yaml
# grafana/provisioning/dashboards/provider.yml
apiVersion: 1
providers:
  - name: mechops
    folder: MechOps
    type: file
    disableDeletion: false
    allowUiUpdates: true
    options:
      path: /var/lib/grafana/dashboards
```

Le dashboard RED, avec quatre panels :

```json
{
  "uid": "relay-red",
  "title": "relay — RED",
  "schemaVersion": 39,
  "version": 1,
  "refresh": "10s",
  "time": { "from": "now-30m", "to": "now" },
  "tags": ["relay", "red"],
  "panels": [
    {
      "id": 1, "type": "timeseries", "title": "Rate — requêtes/s par route",
      "gridPos": { "h": 8, "w": 12, "x": 0, "y": 0 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": { "defaults": { "unit": "reqps" }, "overrides": [] },
      "targets": [
        { "refId": "A", "legendFormat": "{{route}}",
          "expr": "sum by (route) (rate(relay_http_requests_total[$__rate_interval]))" }
      ]
    },
    {
      "id": 2, "type": "timeseries", "title": "Errors — % de réponses 5xx",
      "gridPos": { "h": 8, "w": 12, "x": 12, "y": 0 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": { "defaults": { "unit": "percent", "min": 0 }, "overrides": [] },
      "targets": [
        { "refId": "A", "legendFormat": "erreurs",
          "expr": "100 * (sum(rate(relay_http_requests_total{status=~\"5..\"}[$__rate_interval])) or vector(0)) / sum(rate(relay_http_requests_total[$__rate_interval]))" }
      ]
    },
    {
      "id": 3, "type": "timeseries", "title": "Duration — latence p50 / p95 / p99",
      "gridPos": { "h": 8, "w": 12, "x": 0, "y": 8 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": { "defaults": { "unit": "s" }, "overrides": [] },
      "targets": [
        { "refId": "A", "legendFormat": "p50",
          "expr": "histogram_quantile(0.50, sum by (le) (rate(relay_http_request_duration_seconds_bucket[$__rate_interval])))" },
        { "refId": "B", "legendFormat": "p95",
          "expr": "histogram_quantile(0.95, sum by (le) (rate(relay_http_request_duration_seconds_bucket[$__rate_interval])))" },
        { "refId": "C", "legendFormat": "p99",
          "expr": "histogram_quantile(0.99, sum by (le) (rate(relay_http_request_duration_seconds_bucket[$__rate_interval])))" }
      ]
    },
    {
      "id": 4, "type": "stat", "title": "Sondes blackbox",
      "gridPos": { "h": 4, "w": 6, "x": 12, "y": 8 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": {
        "defaults": {
          "mappings": [
            { "type": "value", "options": { "0": { "text": "DOWN", "color": "red" }, "1": { "text": "UP", "color": "green" } } }
          ],
          "thresholds": { "mode": "absolute", "steps": [ { "color": "red", "value": null }, { "color": "green", "value": 1 } ] }
        },
        "overrides": []
      },
      "options": { "colorMode": "background", "reduceOptions": { "calcs": ["lastNotNull"] } },
      "targets": [
        { "refId": "A", "legendFormat": "{{instance}}", "expr": "probe_success{job=\"blackbox-http\"}" }
      ]
    },
    {
      "id": 5, "type": "timeseries", "title": "Hôte — CPU utilisé (%)",
      "gridPos": { "h": 4, "w": 6, "x": 18, "y": 8 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "fieldConfig": { "defaults": { "unit": "percent", "min": 0, "max": 100 }, "overrides": [] },
      "targets": [
        { "refId": "A", "legendFormat": "cpu",
          "expr": "100 * (1 - avg(rate(node_cpu_seconds_total{mode=\"idle\"}[$__rate_interval])))" }
      ]
    },
    {
      "id": 6, "type": "stat", "title": "Instances relay UP",
      "gridPos": { "h": 4, "w": 12, "x": 12, "y": 12 },
      "datasource": { "type": "prometheus", "uid": "prometheus" },
      "options": { "reduceOptions": { "calcs": ["lastNotNull"] } },
      "targets": [ { "refId": "A", "expr": "sum(up{job=\"relay\"})" } ]
    }
  ]
}
```

Enregistre-le dans `grafana/dashboards/relay-red.json`. Le `or vector(0)` du panel d'erreurs affiche 0 tant qu'aucune 5xx n'existe, au lieu de « No data ».

## Étape 4 — Le fichier Compose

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
    build: ./relay
    image: relay:lab
    environment:
      APP_VERSION: lab-obs
      LOG_LEVEL: INFO
      DATABASE_URL: postgresql://relay:relay-lab-only@db:5432/relay
    ports: ["8080:8080"]
    depends_on:
      db:
        condition: service_healthy

  prometheus:
    image: prom/prometheus:v3.1.0
    command:
      - --config.file=/etc/prometheus/prometheus.yml
      - --storage.tsdb.retention.time=7d
      - --web.enable-lifecycle
    volumes:
      - ./prometheus/prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - ./prometheus/rules.yml:/etc/prometheus/rules.yml:ro
      - prom-data:/prometheus
    ports: ["9090:9090"]

  node-exporter:
    image: prom/node-exporter:v1.8.2
    # Sur un vrai serveur Linux, on l'installe plutôt en service systemd,
    # ou on monte /proc et /sys de l'hôte (--path.procfs, --path.sysfs).
    ports: ["9100:9100"]

  blackbox:
    image: prom/blackbox-exporter:v0.25.0
    command: ["--config.file=/etc/blackbox/blackbox.yml"]
    volumes:
      - ./blackbox/blackbox.yml:/etc/blackbox/blackbox.yml:ro
    ports: ["9115:9115"]

  grafana:
    image: grafana/grafana:11.4.0
    environment:
      GF_SECURITY_ADMIN_USER: admin
      GF_SECURITY_ADMIN_PASSWORD: admin-lab-only
      GF_USERS_ALLOW_SIGN_UP: "false"
    volumes:
      - ./grafana/provisioning:/etc/grafana/provisioning:ro
      - ./grafana/dashboards:/var/lib/grafana/dashboards:ro
      - grafana-data:/var/lib/grafana
    ports: ["3000:3000"]
    depends_on: [prometheus]

volumes:
  prom-data:
  grafana-data:
```

> [!CAUTION]
> Les mots de passe ci-dessus ne servent qu'à ce lab local. Ne publie jamais ces ports sur Internet, et n'utilise jamais ce genre de valeur ailleurs. La gestion propre des secrets est traitée dans la piste DevSecOps.

## Étape 5 — Démarrer et contrôler les cibles

```bash
docker compose up -d --build
docker compose ps
```

Ouvre http://localhost:9090/targets : les quatre jobs doivent être **UP**. En ligne de commande :

```bash
curl -s 'http://localhost:9090/api/v1/query?query=up' | python3 -m json.tool | grep -E '"job"|"value"' -A1
```

Puis ouvre http://localhost:3000 (identifiants `admin` / `admin-lab-only`), menu *Dashboards → MechOps → relay — RED*.

## Étape 6 — Générer de la charge

Dans un second terminal, lance une boucle qui mélange lectures, écritures et requêtes vers une route inexistante :

```bash
while true; do
  curl -s -o /dev/null localhost:8080/
  curl -s -o /dev/null localhost:8080/api/notes
  curl -s -o /dev/null -X POST -H 'Content-Type: application/json' \
       -d "{\"text\":\"note $(date +%s)\"}" localhost:8080/api/notes
  curl -s -o /dev/null localhost:8080/does-not-exist
  sleep 0.2
done
```

Laisse tourner deux minutes. Le panel *Rate* doit monter autour de 15 à 20 requêtes/s réparties par route, et la latence doit se stabiliser.

> [!TIP]
> Pour une charge plus réaliste, `hey` ou `oha` envoient des milliers de requêtes en parallèle : `docker run --rm --network host williamyeh/hey -z 60s -c 20 http://localhost:8080/api/notes` (sous Linux ; sous macOS, vise `host.docker.internal`).

## Étape 7 — Provoquer une panne

Garde la boucle active et arrête la base :

```bash
docker compose stop db
```

Observe pendant deux à trois minutes :

- le panel *Errors* grimpe (les appels à `/api/notes` échouent) ;
- la sonde `/readyz` passe à **DOWN** alors que `/healthz` reste **UP** : c'est exactement la différence entre liveness et readiness ;
- `relay` lui-même reste UP dans Prometheus.

Puis relance la base (`docker compose start db`) et vérifie le retour à la normale. Enfin, arrête `relay` lui-même (`docker compose stop relay`) : cette fois `up{job="relay"}` tombe à 0 et toutes les sondes passent DOWN.

## Vérification

```bash
# 1. Toutes les cibles UP (attendu : 5 lignes avec la valeur 1)
curl -s 'http://localhost:9090/api/v1/query?query=up' | grep -o '"value":\[[^]]*\]'

# 2. La recording rule produit des données
curl -s 'http://localhost:9090/api/v1/query?query=job:relay_http_requests:rate5m' | grep -o '"value":\[[^]]*\]'

# 3. Le dashboard est provisionné
curl -s -u admin:admin-lab-only 'http://localhost:3000/api/search?query=relay' | grep -o '"title":"[^"]*"'

# 4. Sonde readyz réussie quand la base tourne
curl -s 'http://localhost:9090/api/v1/query?query=probe_success' | grep -o '"instance":"[^"]*"\|"value":\[[^]]*\]'
```

Pousse ensuite ton travail (sans le dossier `relay/` s'il est déjà versionné ailleurs) :

```bash
cd ~/code/devops-journey && git add obs-lab && git commit -m "obs: prometheus + grafana stack for relay" && git push
```

<details>
<summary>Dépannage : la cible relay est DOWN avec « connection refused »</summary>

1. `docker compose logs relay` : l'application a-t-elle démarré ? Une erreur de connexion à la base au démarrage est fréquente si la base n'était pas prête.
2. Vérifie que `relay` écoute sur `0.0.0.0` et non `127.0.0.1` dans le conteneur : `docker compose exec relay python -c "import urllib.request;print(urllib.request.urlopen('http://localhost:8080/healthz').status)"`.
3. Dans `prometheus.yml`, la cible est le **nom du service** Compose (`relay:8080`), pas `localhost`.

</details>

<details>
<summary>Dépannage : les POST sur /api/notes renvoient 500 même avec la base active</summary>

Ta version de `relay` attend peut-être que la table existe. Lis `docker compose logs relay` et le README de `workspace/relay`. À défaut, retire `DATABASE_URL` de l'environnement de `relay` : les notes sont alors stockées en mémoire, et tu provoqueras la panne de l'étape 7 en arrêtant `relay` plutôt que la base.

</details>

<details>
<summary>Dépannage : le dashboard n'apparaît pas dans Grafana</summary>

`docker compose logs grafana | grep -i provision` affiche les erreurs de chargement. Les causes habituelles : JSON invalide (vérifie avec `python3 -m json.tool grafana/dashboards/relay-red.json`), mauvais chemin dans `provider.yml`, ou datasource avec un autre `uid` que `prometheus`.

</details>

<details>
<summary>Solution : requête pour le taux d'erreurs par route</summary>

```text
100 * sum by (route) (rate(relay_http_requests_total{status=~"5.."}[$__rate_interval]))
    / sum by (route) (rate(relay_http_requests_total[$__rate_interval]))
```

Ajoute-la comme second panel d'erreurs, en légende `{{route}}`. Elle montre que seules les routes qui touchent la base échouent pendant la panne.

</details>

## Pour aller plus loin

- Ajoute `postgres_exporter` (`quay.io/prometheuscommunity/postgres-exporter`) avec un rôle `pg_monitor`, et un panel « connexions actives ».
- Importe le dashboard communautaire *Node Exporter Full* (ID 1860) via *Dashboards → Import*.
- Ajoute une annotation de déploiement : modifie `APP_VERSION`, redéploie, et affiche `changes(process_start_time_seconds{job="relay"}[5m])`.
- Garde cette stack : la leçon suivante y ajoute Alertmanager.
- Nettoyage : `docker compose down -v`.
