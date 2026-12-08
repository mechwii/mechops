---
title: "PromQL : interroger et agréger ses métriques"
description: "Sélecteurs, vecteurs instantanés et intervalles, rate, irate et increase, agrégations by et without, histogram_quantile, recording rules et requêtes RED prêtes à l'emploi pour l'app relay."
track: observabilite
order: 4
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Écrire des sélecteurs avec matchers d'égalité et regex"
  - "Calculer un débit avec rate et expliquer la différence avec irate et increase"
  - "Agréger par dimension avec sum by et calculer un ratio d'erreurs"
  - "Estimer un percentile de latence avec histogram_quantile"
  - "Factoriser des requêtes coûteuses en recording rules"
prerequisites:
  - observabilite/03-prometheus
sources:
  - title: "PromQL"
    url: "https://www.stephane-robert.info/docs/outils/observabilite/metriques/prometheus/promql/"
    author: "Stéphane Robert"
  - title: "Prometheus — Querying basics"
    url: "https://prometheus.io/docs/prometheus/latest/querying/basics/"
  - title: "Prometheus — Query functions"
    url: "https://prometheus.io/docs/prometheus/latest/querying/functions/"
  - title: "Prometheus — Recording rules"
    url: "https://prometheus.io/docs/prometheus/latest/configuration/recording_rules/"
videos:
  - title: "PromQL tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+promql"
    channel: "Xavki"
    lang: fr
  - title: "PromQL for beginners (search)"
    url: "https://www.youtube.com/results?search_query=promql+tutorial+rate+histogram_quantile"
    lang: en
quiz:
  - q: "Pourquoi écrire sum(rate(x_total[5m])) et non rate(sum(x_total)[5m]) ?"
    options: ["C'est une question de style", "rate doit s'appliquer aux counters bruts de chaque série pour détecter correctement leurs remises à zéro, avant toute agrégation", "sum ne fonctionne pas sur des vecteurs instantanés", "La seconde forme est plus rapide"]
    answer: 1
    explain: "Si une instance redémarre, son counter retombe à zéro. rate le détecte série par série. Une fois sommé, la chute ressemble à une vraie baisse et le résultat devient faux."
  - q: "Que retourne increase(relay_http_requests_total[1h]) ?"
    options: ["Le nombre de requêtes par seconde sur la dernière heure", "Une estimation du nombre de requêtes sur la dernière heure, par série", "La valeur maximale du counter", "Le nombre de redémarrages"]
    answer: 1
    explain: "increase est équivalent à rate multiplié par la durée de la fenêtre. Il peut renvoyer des décimales à cause de l'extrapolation."
  - q: "Dans histogram_quantile(0.95, sum by (le) (rate(x_bucket[5m]))), pourquoi garder le label le ?"
    options: ["Il est optionnel", "histogram_quantile a besoin des bornes des buckets pour interpoler le quantile", "Pour filtrer les erreurs", "Pour trier le résultat"]
    answer: 1
    explain: "Si tu agrèges sans conserver le, tous les buckets sont fusionnés et la fonction n'a plus rien à interpoler."
  - q: "Quand préférer irate à rate ?"
    options: ["Pour les alertes, car il est plus stable", "Pour des graphes très réactifs sur des counters à évolution rapide, jamais pour les alertes", "Pour les gauges", "Pour calculer un SLO sur 30 jours"]
    answer: 1
    explain: "irate n'utilise que les deux derniers points : très réactif mais bruité. Pour les alertes et les SLO, rate lisse sur la fenêtre."
---

## Le problème : des millions de points, une question précise

Prometheus stocke des séries. Tes questions, elles, sont du type : « combien de requêtes par seconde reçoit `relay` ? », « quelle part échoue ? », « quel est le p99 de latence par route ? ». PromQL est le langage qui fait le pont. Il est déroutant au début parce qu'il manipule des **vecteurs de séries**, pas des lignes de tableau. Une fois le modèle compris, tout devient régulier.

## Les types de résultats

- **Vecteur instantané** : une valeur par série, à un instant. `up` en est un.
- **Vecteur d'intervalle** : une liste de valeurs par série sur une fenêtre. `up[5m]`. On ne peut pas le tracer directement, il sert d'entrée à une fonction.
- **Scalaire** : un nombre seul (`0.99`).

## Sélecteurs

```text
relay_http_requests_total                                   # toutes les séries de ce nom
relay_http_requests_total{job="relay"}                      # égalité
relay_http_requests_total{status!="200"}                    # différence
relay_http_requests_total{status=~"5.."}                    # regex (ancrée)
relay_http_requests_total{route!~"/healthz|/metrics"}       # regex négative
relay_http_requests_total{job="relay"}[5m]                  # vecteur d'intervalle
relay_http_requests_total offset 1d                         # même requête, il y a 24 h
```

Les regex PromQL sont **ancrées** : `status=~"5.."` correspond à `503`, pas à `1503`.

## Les counters : rate, irate, increase

Un counter brut ne se lit pas. On calcule sa dérivée.

| Fonction | Ce qu'elle calcule | Usage |
|---|---|---|
| `rate(x[5m])` | Débit moyen par seconde sur 5 min | Dashboards, alertes, SLO |
| `irate(x[5m])` | Débit entre les **deux derniers** points | Graphes très réactifs |
| `increase(x[1h])` | Augmentation totale sur la fenêtre | « Combien de requêtes cette heure-ci ? » |

Les trois gèrent les remises à zéro (redémarrage du processus). Règles d'usage :

- La fenêtre doit contenir **au moins quatre scrapes** : avec un `scrape_interval` de 15 s, `[1m]` est un minimum, `[5m]` un bon défaut.
- **Toujours `rate` puis agréger**, jamais l'inverse.
- `rate` ne s'applique qu'aux counters. Sur une gauge, utilise `deriv()` ou `delta()`.

> [!TIP]
> Dans Grafana, la variable `$__rate_interval` choisit automatiquement une fenêtre adaptée à l'intervalle de scrape et au zoom. Utilise-la dans tes panels : `rate(x[$__rate_interval])`.

## Agréger

Les opérateurs d'agrégation réduisent un vecteur en regroupant par labels :

```text
sum(rate(relay_http_requests_total[5m]))                         # total du service
sum by (route) (rate(relay_http_requests_total[5m]))             # par route
sum without (instance, pod) (rate(relay_http_requests_total[5m])) # tout sauf ces labels
topk(5, sum by (route) (rate(relay_http_requests_total[5m])))    # 5 routes les plus sollicitées
count(up{job="relay"} == 1)                                      # instances vivantes
avg by (instance) (rate(node_cpu_seconds_total{mode!="idle"}[5m]))  # CPU par machine
```

Autres opérateurs : `min`, `max`, `avg`, `count`, `quantile`, `bottomk`, `count_values`, `stddev`.

## Opérations entre vecteurs

Les opérateurs arithmétiques s'appliquent série par série, en appariant les **labels identiques** :

```text
# Taux d'erreurs (ratio entre 0 et 1)
sum(rate(relay_http_requests_total{status=~"5.."}[5m]))
/
sum(rate(relay_http_requests_total[5m]))
```

Si les labels ne correspondent pas exactement, utilise `on()` ou `ignoring()`, et `group_left` pour une jointure plusieurs-à-un, typiquement pour enrichir avec une métrique `_info` :

```text
sum by (instance) (rate(relay_http_requests_total[5m]))
  * on (instance) group_left (version) relay_build_info
```

Les comparaisons filtrent : `up == 0` ne renvoie que les cibles tombées, ce qui est la base de toute règle d'alerte.

> [!WARNING]
> Une division par une série absente ne renvoie rien, pas zéro. Un service sans trafic a donc un « taux d'erreurs » vide. C'est souvent ce que tu veux, mais pense-y quand une alerte ne se déclenche pas.

## Histogrammes et percentiles

```text
histogram_quantile(
  0.95,
  sum by (le) (rate(relay_http_request_duration_seconds_bucket[5m]))
)
```

Trois étapes : `rate` sur chaque bucket, `sum by (le)` pour agréger les instances en **conservant les bornes**, puis interpolation du 95e percentile. Pour un p95 par route : `sum by (le, route) (...)`.

Le résultat est une **estimation** : Prometheus interpole linéairement à l'intérieur du bucket. Si tes buckets sont 0.1 et 0.5, un p95 de « 0.32 » signifie seulement « entre 0.1 et 0.5 ».

Deux autres requêtes utiles sur un histogramme :

```text
# Latence moyenne
sum(rate(relay_http_request_duration_seconds_sum[5m]))
/ sum(rate(relay_http_request_duration_seconds_count[5m]))

# Part des requêtes servies en moins de 300 ms (exact si un bucket vaut 0.3)
sum(rate(relay_http_request_duration_seconds_bucket{le="0.3"}[5m]))
/ sum(rate(relay_http_request_duration_seconds_count[5m]))
```

La seconde est la base d'un SLI de latence : on la retrouvera dans la leçon sur les SLO.

## Fonctions utiles au quotidien

```text
absent(up{job="relay"})                         # 1 si aucune série : le job a disparu
predict_linear(node_filesystem_avail_bytes[6h], 4*3600) < 0   # disque plein dans 4 h ?
max_over_time(relay_http_requests_in_flight[10m])             # pic sur 10 min
changes(process_start_time_seconds[1h])                       # nombre de redémarrages
time() - process_start_time_seconds                           # uptime en secondes
```

## Recording rules

Une requête lourde (p99 par route sur 50 instances) recalculée à chaque rafraîchissement de dashboard coûte cher. Une **recording rule** la calcule à chaque `evaluation_interval` et stocke le résultat comme une nouvelle série.

```yaml
# rules/relay-recording.yml
groups:
  - name: relay-red
    interval: 30s
    rules:
      - record: job:relay_http_requests:rate5m
        expr: sum by (job) (rate(relay_http_requests_total[5m]))

      - record: job:relay_http_errors:rate5m
        expr: sum by (job) (rate(relay_http_requests_total{status=~"5.."}[5m]))

      - record: job:relay_http_error_ratio:rate5m
        expr: job:relay_http_errors:rate5m / job:relay_http_requests:rate5m

      - record: job_route:relay_http_duration_seconds:p95_5m
        expr: |
          histogram_quantile(0.95,
            sum by (job, route, le) (rate(relay_http_request_duration_seconds_bucket[5m])))
```

La convention de nommage `niveau:métrique:opérations` indique les labels conservés, la métrique source et le calcul. Vérifie avant de charger :

```bash
promtool check rules rules/relay-recording.yml
```

## Les requêtes RED de référence

| Panel | Requête |
|---|---|
| Rate | `sum by (route) (rate(relay_http_requests_total[$__rate_interval]))` |
| Errors (%) | `100 * sum(rate(relay_http_requests_total{status=~"5.."}[$__rate_interval])) / sum(rate(relay_http_requests_total[$__rate_interval]))` |
| Duration p50/p95/p99 | `histogram_quantile(0.99, sum by (le) (rate(relay_http_request_duration_seconds_bucket[$__rate_interval])))` |
| Disponibilité | `avg_over_time(up{job="relay"}[5m])` |

Tu les utiliseras dans le lab suivant pour construire ton dashboard.

> [!NOTE]
> Ces exemples supposent que `relay` étiquette ses métriques avec `method`, `route` et `status`. Vérifie les noms réels avec `curl -s localhost:8080/metrics | grep relay_` et adapte-les.

## À retenir

- Un sélecteur filtre par labels, `[5m]` transforme un vecteur instantané en intervalle.
- `rate` pour les counters, toujours avant l'agrégation ; `irate` seulement pour des graphes réactifs.
- `sum by (...)` garde les dimensions utiles, les opérateurs binaires apparient les labels.
- `histogram_quantile` exige de conserver `le` et renvoie une estimation dépendante des buckets.
- Les recording rules précalculent les requêtes coûteuses et stabilisent alertes et dashboards.
