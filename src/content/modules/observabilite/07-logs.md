---
title: "Logs : structurer, collecter et interroger"
description: "Logs structurés en JSON, niveaux de log, architecture Loki avec Promtail ou Alloy face à ELK et OpenSearch, bases de LogQL, et maîtrise de la rétention et des coûts."
track: observabilite
order: 7
kind: lesson
level: intermediaire
duration: 35
objectives:
  - "Produire des logs structurés exploitables et choisir le bon niveau"
  - "Comparer l'architecture de Loki à celle d'Elasticsearch ou OpenSearch"
  - "Écrire des requêtes LogQL de filtrage, de parsing et de métrique"
  - "Définir une stratégie de rétention et de réduction des coûts"
prerequisites:
  - observabilite/01-monitoring-observabilite
sources:
  - title: "Outils d'observabilité"
    url: "https://www.stephane-robert.info/docs/outils/observabilite/"
    author: "Stéphane Robert"
  - title: "Grafana Loki — Documentation"
    url: "https://grafana.com/docs/loki/latest/"
  - title: "LogQL — Log queries"
    url: "https://grafana.com/docs/loki/latest/query/log_queries/"
  - title: "Grafana Alloy"
    url: "https://grafana.com/docs/alloy/latest/"
videos:
  - title: "Loki et Grafana (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+loki+grafana"
    channel: "Xavki"
    lang: fr
  - title: "Grafana Loki explained (search)"
    url: "https://www.youtube.com/results?search_query=grafana+loki+logql+tutorial"
    lang: en
quiz:
  - q: "Pourquoi Loki est-il généralement moins coûteux qu'Elasticsearch pour stocker des logs ?"
    options: ["Il compresse mieux le JSON", "Il n'indexe que les labels, pas le contenu des lignes, et stocke les blocs compressés sur du stockage objet", "Il supprime les logs après une heure", "Il n'accepte que les logs d'erreur"]
    answer: 1
    explain: "L'index est minuscule et le stockage objet est bon marché. La contrepartie : une recherche plein texte parcourt les blocs, d'où l'importance de bien filtrer par labels."
  - q: "Quel label est une mauvaise idée dans Loki ?"
    options: ["service", "namespace", "trace_id", "env"]
    answer: 2
    explain: "Un trace_id unique par requête crée un flux par requête et fait exploser l'index. Il reste dans le contenu du log ou en métadonnées structurées."
  - q: "Que renvoie sum by (status) (count_over_time({service=\"relay\"} | json [5m])) ?"
    options: ["Les lignes de log de relay", "Le nombre de lignes de log sur 5 minutes, groupé par valeur du champ status extrait du JSON", "La latence moyenne", "Une erreur de syntaxe"]
    answer: 1
    explain: "count_over_time transforme un flux de logs en métrique. Le parser json extrait les champs, qui deviennent des labels utilisables dans by."
  - q: "En production, à quel niveau de log faut-il généralement tourner ?"
    options: ["DEBUG, pour tout avoir", "INFO ou WARN, avec la possibilité de passer en DEBUG temporairement sans redéployer", "ERROR uniquement", "Aucun log"]
    answer: 1
    explain: "DEBUG en continu coûte cher et noie l'information. Un niveau réglable par variable d'environnement ou endpoint d'admin permet d'enquêter sans redéployer."
---

## Le problème : des gigaoctets que personne ne sait lire

Une application en texte libre écrit des lignes comme `Error processing request for user bob`. Dix services, trois réplicas chacun, des formats différents : au premier incident, tu passes vingt minutes à écrire des `grep` et des `awk` sur des fichiers éparpillés. Et la facture du stockage grimpe chaque mois. Les logs sont le signal le plus riche, mais aussi le plus coûteux et le plus facile à mal utiliser.

## Des logs structurés

Un log structuré est un objet avec des champs nommés, le plus souvent en JSON, une ligne par événement :

```json
{"ts":"2026-03-04T10:12:01.532Z","level":"error","service":"relay","version":"1.4.0",
 "msg":"database query failed","route":"/api/notes","method":"POST","status":500,
 "duration_ms":5003,"error":"timeout","trace_id":"4bf92f3577b34da6a3ce929d0e0e4736"}
```

Avantages : chaque champ est filtrable et agrégeable sans regex fragile, le format est stable, et le `trace_id` relie la ligne à une trace. C'est ce que fait `relay` : logs JSON sur la sortie standard.

En Python, la bibliothèque standard suffit avec un formateur JSON (`python-json-logger`) ou `structlog`. Les règles :

- **un événement = une ligne**, écrite sur **stdout** dans un conteneur (le runtime s'occupe du reste) ;
- des noms de champs **constants** entre services (`service`, `level`, `msg`, `trace_id`) ;
- le message reste fixe, les variables vont dans des champs : `msg="order created", order_id=4521`, pas `msg="order 4521 created"`.

> [!CAUTION]
> Ne logue jamais de secret, de mot de passe, de jeton, de numéro de carte ni de données personnelles inutiles. Un log est copié, indexé, exporté, conservé des mois : c'est une fuite qui attend son heure, et un sujet RGPD. Masque ou filtre ces champs à la source.

## Les niveaux de log

| Niveau | Usage | En production |
|---|---|---|
| `DEBUG` | Détail pour le développeur | Désactivé, activable temporairement |
| `INFO` | Événements métier normaux (démarrage, commande créée) | Oui, avec modération |
| `WARNING` | Anomalie gérée (retry, valeur par défaut utilisée) | Oui |
| `ERROR` | Échec d'une opération, demande de l'attention | Oui |
| `CRITICAL` | Le service ne peut plus fonctionner | Oui |

Expose le niveau en configuration (`LOG_LEVEL` pour `relay`). Évite de loguer chaque requête réussie en `INFO` sur un service à fort trafic : la métrique `relay_http_requests_total` le fait pour quelques octets.

## Architecture de collecte

```text
 Conteneurs (stdout) ─▶ fichiers du runtime ─▶ agent de collecte ─▶ stockage ─▶ requêtes
                                              (Alloy, Promtail,     (Loki,       (Grafana,
                                               Fluent Bit, Vector,   OpenSearch)  Kibana)
                                               OTel Collector)
```

L'agent tourne sur chaque nœud (DaemonSet sur Kubernetes), lit les fichiers, ajoute des métadonnées (pod, namespace, conteneur) et envoie au stockage.

## Loki face à ELK et OpenSearch

| | Loki | Elasticsearch / OpenSearch |
|---|---|---|
| Index | Labels uniquement | Plein texte, tous les champs |
| Stockage | Blocs compressés sur stockage objet (S3, GCS, MinIO) ou disque | Index Lucene sur disques rapides |
| Coût | Faible | Élevé (RAM, disque, réplicas) |
| Recherche plein texte | Scan des blocs filtrés par labels | Très rapide |
| Analytique complexe | Limitée | Riche (agrégations, Kibana/Dashboards) |
| Licence | AGPLv3 | Elastic : multi-licences ; OpenSearch : Apache 2.0 |

**Loki** est conçu comme « Prometheus pour les logs » : mêmes labels, même modèle de flux, intégration native à Grafana. Il est idéal pour les logs d'exploitation. **Elasticsearch / OpenSearch** restent pertinents quand on a besoin de recherche plein texte rapide sur de gros volumes, ou d'analytique de sécurité (SIEM).

Côté agents, **Promtail** est l'agent historique de Loki, désormais en fin de vie au profit de **Grafana Alloy**, un collecteur unifié (logs, métriques, traces) compatible OpenTelemetry. Pour un nouveau projet, pars sur Alloy, ou sur le collecteur OpenTelemetry qui sait aussi envoyer vers Loki.

Exemple minimal d'Alloy qui lit les logs des conteneurs Docker et les envoie à Loki :

```hcl
discovery.docker "local" {
  host = "unix:///var/run/docker.sock"
}

discovery.relabel "containers" {
  targets = discovery.docker.local.targets
  rule {
    source_labels = ["__meta_docker_container_name"]
    regex         = "/(.*)"
    target_label  = "container"
  }
}

loki.source.docker "local" {
  host       = "unix:///var/run/docker.sock"
  targets    = discovery.relabel.containers.output
  forward_to = [loki.write.default.receiver]
}

loki.write "default" {
  endpoint {
    url = "http://loki:3100/loki/api/v1/push"
  }
}
```

## Les labels dans Loki

Chaque combinaison unique de labels forme un **flux** (*stream*). Comme pour Prometheus, la cardinalité est l'ennemi :

- bons labels : `service`, `namespace`, `env`, `cluster`, `container` ;
- mauvais labels : `trace_id`, `user_id`, `status`, `path`. Ces valeurs restent **dans la ligne**, et on les extrait à la requête avec un parser.

Loki 3 ajoute les **métadonnées structurées** : des paires clé-valeur attachées à chaque ligne sans être indexées, parfaites pour le `trace_id`.

## LogQL : les bases

Une requête commence toujours par un **sélecteur de flux**, puis enchaîne des filtres avec `|` :

```text
{service="relay"}                                   # tous les logs de relay
{service="relay"} |= "timeout"                      # lignes contenant « timeout »
{service="relay"} != "healthz"                      # sans les health checks
{service="relay"} |~ "(?i)error|exception"          # regex insensible à la casse
{service="relay"} | json | level="error"            # parser JSON puis filtrer sur un champ
{service="relay"} | json | status >= 500 and duration_ms > 1000
{service="relay"} | json | line_format "{{.method}} {{.route}} {{.status}}"
```

Ordre efficace : sélecteur le plus précis, puis filtres texte (`|=`, très rapides), puis parsing (`| json`, `| logfmt`), puis filtres sur champs.

LogQL sait aussi produire des **métriques à partir des logs** :

```text
sum by (level) (count_over_time({service="relay"} | json [5m]))     # volume par niveau
sum(rate({service="relay"} |= "error" [5m]))                        # erreurs/s
quantile_over_time(0.95, {service="relay"} | json | unwrap duration_ms [5m]) by (route)
```

Pratique pour un service non instrumenté, mais plus coûteux qu'une vraie métrique : si tu interroges souvent un calcul, ajoute la métrique dans le code.

## Rétention et coûts

Les logs représentent souvent la plus grosse ligne de la facture d'observabilité. Leviers par ordre d'efficacité :

1. **Ne pas produire** : supprimer les logs inutiles (health checks, requêtes réussies en masse), baisser le niveau.
2. **Filtrer à la collecte** : l'agent peut jeter des lignes (`drop`) ou échantillonner les logs de debug.
3. **Rétention différenciée** : 7 jours pour le debug, 30 jours pour l'applicatif, plus longtemps pour l'audit et la sécurité, selon tes obligations légales.
4. **Stockage objet** plutôt que disques rapides.

Dans Loki, la rétention est gérée par le *compactor* :

```yaml
compactor:
  retention_enabled: true
  delete_request_store: filesystem
limits_config:
  retention_period: 720h          # 30 jours par défaut
  retention_stream:
    - selector: '{env="dev"}'
      priority: 1
      period: 168h                # 7 jours pour la dev
```

> [!IMPORTANT]
> Les journaux de sécurité et d'audit ont souvent des durées de conservation imposées (recommandations ANSSI, exigences de conformité). Ne leur applique pas la même politique que les logs applicatifs, et stocke-les dans un système séparé, en écriture seule pour les équipes applicatives.

## À retenir

- Logs en JSON, une ligne par événement, sur stdout, avec des champs constants et un `trace_id`.
- Niveau réglable par configuration, `INFO` ou `WARNING` par défaut en production.
- Loki indexe seulement les labels : peu coûteux, mais les labels doivent rester à faible cardinalité.
- LogQL : sélecteur de flux, filtres texte, parser, filtres de champs, puis métriques si besoin.
- Le meilleur levier de coût est de ne pas produire les logs inutiles.
