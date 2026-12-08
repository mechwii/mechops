---
title: "Prometheus : architecture, scrape et exporteurs"
description: "Comment Prometheus collecte et stocke les métriques : modèle pull, scrape_configs, service discovery, exporteurs node, blackbox et postgres, TSDB, rétention et passage à l'échelle avec Thanos, Mimir ou VictoriaMetrics."
track: observabilite
order: 3
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Expliquer le modèle pull et ses conséquences opérationnelles"
  - "Écrire une configuration de scrape avec relabeling et service discovery"
  - "Choisir l'exporteur adapté pour un hôte, un endpoint HTTP ou une base PostgreSQL"
  - "Dimensionner la rétention locale et choisir une solution de stockage long terme"
prerequisites:
  - observabilite/02-metriques
sources:
  - title: "Lab Prometheus"
    url: "https://www.stephane-robert.info/docs/observabilite/labs/02-prometheus/"
    author: "Stéphane Robert"
  - title: "Prometheus — Configuration"
    url: "https://prometheus.io/docs/prometheus/latest/configuration/configuration/"
  - title: "Prometheus — Storage"
    url: "https://prometheus.io/docs/prometheus/latest/storage/"
  - title: "Prometheus — Exporters and integrations"
    url: "https://prometheus.io/docs/instrumenting/exporters/"
videos:
  - title: "Prometheus en français (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+prometheus"
    channel: "Xavki"
    lang: fr
  - title: "Prometheus monitoring explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+prometheus+explained"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Quel avantage direct apporte le modèle pull de Prometheus ?"
    options: ["Il traverse plus facilement les pare-feu", "Une cible qui ne répond plus est détectée immédiatement grâce à la métrique up", "Il supporte mieux les jobs de quelques secondes", "Il évite d'avoir à configurer les cibles"]
    answer: 1
    explain: "Prometheus sait quelles cibles il doit interroger. Si une cible ne répond pas, up vaut 0. En push, un silence peut signifier « tout va bien » ou « tout est mort »."
  - q: "Pour vérifier qu'une URL publique répond en HTTPS avec un certificat valide, quel exporteur utiliser ?"
    options: ["node_exporter", "blackbox_exporter", "postgres_exporter", "pushgateway"]
    answer: 1
    explain: "Le blackbox_exporter sonde des endpoints de l'extérieur (HTTP, TCP, ICMP, DNS) et expose notamment probe_success et la date d'expiration du certificat."
  - q: "Dans un relabel_config, que fait l'action keep ?"
    options: ["Elle garde le label et supprime la cible", "Elle conserve uniquement les cibles dont le label source correspond à la regex", "Elle fige la valeur d'un label", "Elle conserve les métriques en mémoire"]
    answer: 1
    explain: "keep filtre les cibles découvertes : seules celles dont les source_labels matchent la regex sont scrapées. drop fait l'inverse."
  - q: "Tu dois garder deux ans de métriques de vingt clusters avec une vue globale. Que choisis-tu ?"
    options: ["Augmenter --storage.tsdb.retention.time à 2y sur chaque Prometheus", "Remote write vers Mimir ou VictoriaMetrics, ou Thanos avec stockage objet", "Fédérer toutes les séries brutes dans un Prometheus central", "Exporter les métriques en CSV chaque nuit"]
    answer: 1
    explain: "Le stockage local n'est ni répliqué ni conçu pour des années. Un backend long terme sur stockage objet apporte rétention, vue globale et haute disponibilité."
---

## Le problème : collecter des métriques à grande échelle

Tu as des dizaines de serveurs, des conteneurs qui naissent et meurent toutes les minutes, des bases de données et des endpoints publics. Il te faut un système qui sache **quoi** interroger, **à quelle fréquence**, qui stocke efficacement des millions d'échantillons et qui permette de les interroger. C'est le rôle de Prometheus, projet diplômé de la CNCF et standard de fait des métriques cloud native.

## L'architecture en une image

```text
                ┌──────────────── Prometheus ───────────────┐
 Cibles         │  Service discovery ─▶ Scrape ─▶ TSDB      │
 /metrics  ◀────┤        (fichiers, DNS, K8s, Consul...)    │──▶ Grafana (PromQL)
 exporteurs     │  Rule engine (recording + alerting) ──────┼──▶ Alertmanager ─▶ mail, Slack...
                └──────────────────────┬────────────────────┘
                                       └──▶ remote_write ─▶ Mimir / Thanos / VictoriaMetrics
```

Un binaire unique en Go, une base de séries temporelles (TSDB) locale, un langage de requête (PromQL), un moteur de règles. L'envoi des notifications est délégué à **Alertmanager**.

## Le modèle pull

Prometheus **va chercher** les métriques : toutes les `scrape_interval` secondes, il fait un `GET /metrics` sur chaque cible, qui répond en texte brut.

Avantages :

- Prometheus sait quelles cibles doivent exister. Pour chaque cible, il crée la série `up` (1 si le scrape a réussi, 0 sinon). Une panne totale se voit donc immédiatement.
- Tu peux interroger `/metrics` à la main avec `curl` pour déboguer.
- La cible n'a pas besoin de connaître l'adresse du serveur de supervision.

Limites : Prometheus doit **joindre** la cible (réseau, pare-feu), et un job batch de dix secondes risque de finir avant d'être scrapé. Pour ce dernier cas, il existe la **Pushgateway**, à réserver strictement aux jobs batch : elle garde la dernière valeur poussée indéfiniment et masque donc la disparition d'une cible.

> [!NOTE]
> Prometheus accepte aussi la réception OTLP (métriques OpenTelemetry poussées) et le remote write entrant, derrière des options dédiées. Le pull reste le mode nominal.

## La configuration de scrape

```yaml
global:
  scrape_interval: 15s        # fréquence par défaut
  evaluation_interval: 15s    # fréquence d'évaluation des règles

rule_files:
  - /etc/prometheus/rules/*.yml

alerting:
  alertmanagers:
    - static_configs:
        - targets: ["alertmanager:9093"]

scrape_configs:
  - job_name: prometheus
    static_configs:
      - targets: ["localhost:9090"]

  - job_name: relay
    metrics_path: /metrics     # valeur par défaut
    static_configs:
      - targets: ["relay:8080"]
        labels:
          env: lab
```

Chaque échantillon reçoit automatiquement deux labels : `job` (le `job_name`) et `instance` (l'adresse de la cible). Après modification, vérifie le fichier avant de recharger :

```bash
promtool check config prometheus.yml
curl -X POST http://localhost:9090/-/reload   # nécessite --web.enable-lifecycle
```

## Service discovery et relabeling

Écrire les cibles en dur ne tient pas dans un environnement dynamique. Prometheus intègre des mécanismes de découverte : `file_sd_configs` (un fichier JSON/YAML généré par un outil), `dns_sd_configs`, `kubernetes_sd_configs`, `consul_sd_configs`, `ec2_sd_configs` et bien d'autres.

La découverte produit des cibles avec des **métadonnées** (labels préfixés `__meta_`). Le **relabeling** transforme ces métadonnées avant le scrape : filtrer, renommer, construire l'adresse.

```yaml
  - job_name: kubernetes-pods
    kubernetes_sd_configs:
      - role: pod
    relabel_configs:
      # Ne scraper que les pods annotés prometheus.io/scrape: "true"
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_scrape]
        action: keep
        regex: "true"
      # Recopier le namespace et le nom du pod en labels lisibles
      - source_labels: [__meta_kubernetes_namespace]
        target_label: namespace
      - source_labels: [__meta_kubernetes_pod_name]
        target_label: pod
```

À distinguer : `relabel_configs` agit **sur les cibles avant le scrape**, `metric_relabel_configs` agit **sur les séries après le scrape** (utile pour supprimer une métrique trop coûteuse avec `action: drop`).

> [!TIP]
> Sur Kubernetes, l'opérateur Prometheus remplace cette configuration manuelle par des objets `ServiceMonitor` et `PodMonitor`. Tu le verras dans le dernier lab de la piste.

## Les exporteurs

Un **exporteur** traduit l'état d'un système qui ne parle pas Prometheus en métriques.

| Exporteur | Port | Ce qu'il expose |
|---|---|---|
| `node_exporter` | 9100 | CPU, mémoire, disques, systèmes de fichiers, réseau d'un hôte Linux |
| `blackbox_exporter` | 9115 | Sondes HTTP, TCP, ICMP, DNS vues de l'extérieur |
| `postgres_exporter` | 9187 | Connexions, transactions, verrous, réplication PostgreSQL |
| `cAdvisor` | 8080 | Consommation par conteneur |
| `kube-state-metrics` | 8080 | État des objets Kubernetes (deployments, pods...) |

Le **blackbox_exporter** a un fonctionnement particulier : Prometheus lui passe la cible à sonder en paramètre. On utilise le relabeling pour réécrire l'adresse :

```yaml
  - job_name: blackbox-http
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets: ["http://relay:8080/healthz"]
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target      # ?target=http://relay:8080/healthz
      - source_labels: [__param_target]
        target_label: instance            # label lisible
      - target_label: __address__
        replacement: blackbox:9115        # on scrape en réalité l'exporteur
```

Les séries clés sont `probe_success`, `probe_duration_seconds`, `probe_http_status_code` et `probe_ssl_earliest_cert_expiry` (pour alerter avant l'expiration d'un certificat).

Pour PostgreSQL, `postgres_exporter` se configure via la variable `DATA_SOURCE_NAME` ; crée-lui un rôle dédié avec le rôle prédéfini `pg_monitor` plutôt que d'utiliser un superutilisateur.

## La TSDB et la rétention

Prometheus écrit les échantillons dans un **WAL** (journal), les garde en mémoire dans un bloc *head*, puis les compacte toutes les deux heures dans des **blocs** immuables sur disque. La compression est très efficace : de l'ordre de 1 à 2 octets par échantillon.

Estimation rapide de l'espace disque :

```text
disque ≈ rétention (s) × échantillons ingérés/s × ~2 octets
ex. 100 000 séries scrapées toutes les 15 s → ~6 700 échantillons/s
    15 jours → 1 296 000 s × 6 700 × 2 ≈ 17 Go
```

Options principales :

```bash
prometheus \
  --storage.tsdb.path=/prometheus \
  --storage.tsdb.retention.time=15d \
  --storage.tsdb.retention.size=40GB \
  --web.enable-lifecycle
```

> [!WARNING]
> Le stockage local n'est **ni répliqué ni clusterisé**. Si le disque meurt, l'historique disparaît. Pour la haute disponibilité, on fait tourner deux Prometheus identiques, et on confie le long terme à un autre système.

## Passer à l'échelle : fédération et remote write

**Fédération** : un Prometheus central scrape l'endpoint `/federate` d'autres Prometheus en sélectionnant quelques séries (souvent des *recording rules* déjà agrégées). Pratique pour une vue globale légère, inadaptée pour recopier toutes les séries brutes.

**Remote write** : chaque Prometheus envoie en continu ses échantillons vers un backend compatible :

```yaml
remote_write:
  - url: http://mimir:9009/api/v1/push
    queue_config:
      max_samples_per_send: 2000
```

| Solution | Principe | Points forts |
|---|---|---|
| **Thanos** | Sidecar à côté de Prometheus, envoie les blocs vers S3/GCS, requêteur global | S'ajoute à l'existant, déduplication des paires HA |
| **Grafana Mimir** | Backend multi-tenant alimenté par remote write, stockage objet | Très grande échelle, multi-tenant natif |
| **VictoriaMetrics** | Base compatible PromQL (MetricsQL), mono-nœud ou cluster | Très économe en ressources, simple à opérer |

Tous trois sont open source et gratuits en auto-hébergement. Pour un homelab ou une petite infra, un Prometheus seul avec 15 à 30 jours de rétention suffit largement.

## À retenir

- Prometheus scrape des endpoints `/metrics` (pull) et la série `up` révèle les cibles injoignables.
- `relabel_configs` agit sur les cibles avant scrape, `metric_relabel_configs` sur les séries après.
- node_exporter pour l'hôte, blackbox pour la vue extérieure, postgres_exporter pour la base.
- La TSDB locale est performante mais ni répliquée ni faite pour des années.
- Pour le long terme et la vue globale : remote write vers Mimir ou VictoriaMetrics, ou Thanos.
