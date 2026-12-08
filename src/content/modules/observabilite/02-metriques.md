---
title: "Les métriques : types, labels et méthodes USE et RED"
description: "Counter, gauge, histogram et summary, l'art de choisir ses labels sans exploser la cardinalité, puis les méthodes USE, RED et les quatre signaux d'or pour savoir quoi mesurer."
track: observabilite
order: 2
kind: lesson
level: fondamental
duration: 30
objectives:
  - "Choisir le bon type de métrique pour une mesure donnée"
  - "Concevoir des labels utiles en maîtrisant la cardinalité"
  - "Appliquer la méthode USE à une ressource et la méthode RED à un service"
  - "Citer les quatre signaux d'or et leur correspondance avec RED"
prerequisites:
  - observabilite/01-monitoring-observabilite
sources:
  - title: "Parcours Observabilité"
    url: "https://www.stephane-robert.info/docs/observabilite/parcours/"
    author: "Stéphane Robert"
  - title: "Prometheus — Metric types"
    url: "https://prometheus.io/docs/concepts/metric_types/"
  - title: "Prometheus — Metric and label naming"
    url: "https://prometheus.io/docs/practices/naming/"
  - title: "Google SRE Book — The Four Golden Signals"
    url: "https://sre.google/sre-book/monitoring-distributed-systems/"
videos:
  - title: "Types de métriques Prometheus (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+prometheus+m%C3%A9triques+counter+gauge"
    channel: "Xavki"
    lang: fr
  - title: "RED and USE methods (search)"
    url: "https://www.youtube.com/results?search_query=RED+USE+method+monitoring"
    lang: en
quiz:
  - q: "Tu veux mesurer le nombre de connexions actuellement ouvertes vers la base. Quel type ?"
    options: ["Counter", "Gauge", "Histogram", "Summary"]
    answer: 1
    explain: "Le nombre de connexions monte et descend : c'est une gauge. Un counter ne fait que croître (ou revenir à zéro au redémarrage)."
  - q: "Pourquoi préférer un histogram à un summary pour la latence d'un service déployé en 10 réplicas ?"
    options: ["Le summary ne mesure pas les durées", "Les quantiles d'un summary ne s'agrègent pas entre instances, alors que les buckets d'un histogram s'additionnent", "L'histogram est plus précis à 100 %", "Le summary est déprécié"]
    answer: 1
    explain: "On ne peut pas faire la moyenne de p99 calculés séparément. Les buckets d'histogrammes sont des counters qu'on additionne, puis histogram_quantile calcule le quantile global."
  - q: "La méthode USE s'applique surtout..."
    options: ["Aux endpoints d'une API", "Aux ressources : CPU, mémoire, disque, réseau", "Aux pipelines CI", "Aux logs applicatifs"]
    answer: 1
    explain: "USE (Utilization, Saturation, Errors) est pensée pour les ressources. RED (Rate, Errors, Duration) est pensée pour les services qui traitent des requêtes."
  - q: "Lequel de ces noms respecte les conventions Prometheus ?"
    options: ["relayRequestsCount", "relay_http_requests_total", "relay-http-requests", "RelayHttpRequestsMs"]
    answer: 1
    explain: "Snake case, préfixe applicatif, unité de base, et suffixe _total pour un counter."
---

## Le problème : mesurer, oui, mais quoi ?

Un exporteur Node expose plus de mille séries par machine. Un cluster Kubernetes en génère des centaines de milliers. Si tu affiches tout, tu ne vois rien. Il te faut deux choses : comprendre **ce que représente** chaque métrique (son type) et avoir une **méthode** pour décider lesquelles regarder en premier.

## Anatomie d'une métrique Prometheus

```text
relay_http_requests_total{method="GET", route="/api/notes", status="200"}  1527  @1741084321
└──────── nom ──────────┘ └──────────────── labels ─────────────────────┘  valeur  horodatage
```

Le **nom** dit ce qu'on mesure, les **labels** donnent les dimensions, et chaque combinaison nom + labels forme une **série temporelle**. Les conventions de nommage comptent :

- `snake_case`, préfixé par le domaine (`relay_`, `node_`, `http_`) ;
- unité de base dans le nom : `_seconds`, `_bytes`, jamais `_ms` ni `_kb` ;
- `_total` pour un counter ;
- `_info` pour une métrique constante à 1 qui porte des métadonnées (version, commit).

## Les quatre types

### Counter

Une valeur qui **ne fait qu'augmenter**, et revient à zéro quand le processus redémarre. Exemples : requêtes traitées, octets envoyés, erreurs. La valeur brute n'a aucun intérêt (« 1 527 requêtes depuis le démarrage ») : on regarde toujours sa **vitesse** avec `rate()`, qui gère les remises à zéro.

### Gauge

Une valeur qui **monte et descend** : mémoire utilisée, température, connexions ouvertes, taille d'une file d'attente. On la lit directement, ou on l'agrège (`avg`, `max`).

### Histogram

Il répartit les observations dans des **buckets** cumulatifs. Pour une latence, il produit :

```text
relay_http_request_duration_seconds_bucket{le="0.05"}   900
relay_http_request_duration_seconds_bucket{le="0.1"}    970
relay_http_request_duration_seconds_bucket{le="0.5"}    995
relay_http_request_duration_seconds_bucket{le="+Inf"}  1000
relay_http_request_duration_seconds_sum                 41.7
relay_http_request_duration_seconds_count              1000
```

Lecture : 900 requêtes ont pris 50 ms ou moins, 970 ont pris 100 ms ou moins, etc. Avec `_sum / _count` tu obtiens la moyenne, et avec `histogram_quantile()` une estimation du p95 ou du p99. Les buckets sont des counters : ils **s'additionnent entre instances**, ce qui rend les quantiles calculables à l'échelle d'un service entier.

> [!TIP]
> Choisis tes buckets autour de ton objectif. Si ton SLO dit « 99 % des requêtes en moins de 300 ms », il te faut un bucket à exactement `0.3`. Sinon tu ne pourras pas compter précisément les requêtes conformes.

Prometheus propose aussi les **native histograms**, à buckets exponentiels automatiques, plus précis et moins coûteux. Ils sont stables dans les versions récentes, mais les histogrammes classiques restent la norme dans la plupart des bibliothèques.

### Summary

Le client calcule lui-même les quantiles (p50, p90, p99) sur une fenêtre glissante. C'est précis pour **une** instance, mais **impossible à agréger** : la moyenne de dix p99 n'est pas le p99 global. En pratique, préfère l'histogram, sauf cas très particulier.

| Type | Évolution | Lecture typique | Exemple |
|---|---|---|---|
| Counter | Croît | `rate()` | requêtes, erreurs |
| Gauge | Monte/descend | valeur, `avg`, `max` | mémoire, file d'attente |
| Histogram | Buckets cumulés | `histogram_quantile()` | latence, taille de payload |
| Summary | Quantiles précalculés | lecture directe | latence d'un batch unique |

## Labels et cardinalité

Les labels transforment une métrique en tableau multidimensionnel. Bien choisis, ils permettent de répondre à « quelle route est lente ? » ou « quelle instance renvoie des 500 ? ». Mal choisis, ils tuent ta base.

Le nombre de séries d'une métrique est au pire le **produit** des cardinalités de ses labels. Règles :

- Un label doit avoir un **ensemble de valeurs borné et petit** (quelques dizaines au plus).
- Normalise : `route="/api/notes/{id}"`, pas l'URL brute ; `status="5xx"` ou le code exact, mais jamais le message d'erreur.
- Jamais d'identifiant utilisateur, d'e-mail, d'IP client, d'ID de requête ou d'horodatage en label.
- Ne duplique pas une information que Prometheus ajoute déjà (`instance`, `job`).

Pour vérifier en direct quelles métriques coûtent le plus, cette requête PromQL liste les dix noms qui ont le plus de séries :

```text
topk(10, count by (__name__) ({__name__=~".+"}))
```

Le Prometheus UI propose aussi une page *TSDB Status* qui affiche les labels à plus forte cardinalité.

## Instrumenter du code : un exemple Python

La bibliothèque officielle `prometheus_client` rend tout cela concret. Voici l'esprit de ce que fait `relay` :

```python
from prometheus_client import Counter, Histogram, Gauge

REQUESTS = Counter(
    "relay_http_requests_total", "Requêtes HTTP traitées",
    ["method", "route", "status"],
)
LATENCY = Histogram(
    "relay_http_request_duration_seconds", "Durée des requêtes HTTP",
    ["method", "route"],
    buckets=(0.01, 0.025, 0.05, 0.1, 0.3, 0.5, 1, 2.5, 5),
)
IN_FLIGHT = Gauge("relay_http_requests_in_flight", "Requêtes en cours")

def handle(method, route):
    IN_FLIGHT.inc()
    with LATENCY.labels(method, route).time():
        status = process()            # ta logique
    REQUESTS.labels(method, route, status).inc()
    IN_FLIGHT.dec()
```

## Quoi mesurer : trois méthodes complémentaires

### USE, pour les ressources

Proposée par Brendan Gregg. Pour **chaque ressource** (CPU, mémoire, disque, interface réseau, pool de connexions) :

- **Utilization** : part du temps où la ressource est occupée (CPU à 70 %).
- **Saturation** : travail en attente qu'elle ne peut pas absorber (load average supérieur au nombre de cœurs, file d'I/O, swap).
- **Errors** : erreurs matérielles ou système (erreurs disque, paquets rejetés).

La saturation est le signal le plus souvent oublié, et le plus prédictif : un disque à 60 % d'utilisation avec une file d'attente qui grossit est déjà un problème.

### RED, pour les services

Proposée par Tom Wilkie. Pour **chaque service** qui reçoit des requêtes :

- **Rate** : requêtes par seconde.
- **Errors** : requêtes en échec par seconde (ou en proportion).
- **Duration** : distribution de la latence (p50, p95, p99).

RED est simple, uniforme et colle à l'expérience utilisateur. Si tous tes services ont le même dashboard RED, n'importe qui dans l'équipe peut lire n'importe quel service.

### Les quatre signaux d'or (SRE Google)

| Signal d'or | Équivalent | Remarque |
|---|---|---|
| Latency | Duration | Sépare la latence des succès de celle des erreurs : une erreur rapide fausse la moyenne |
| Traffic | Rate | Requêtes/s, sessions, transactions selon le service |
| Errors | Errors | Inclut les erreurs implicites (200 avec un mauvais contenu, réponse trop lente) |
| Saturation | USE | À quel point le service est « plein » : CPU, mémoire, file, pool |

En résumé : **RED pour savoir si les utilisateurs souffrent, USE pour comprendre quelle ressource les fait souffrir**.

> [!WARNING]
> N'utilise jamais la moyenne seule pour la latence. Une moyenne de 120 ms peut cacher 2 % de requêtes à 5 secondes. Regarde toujours des percentiles élevés (p95, p99).

## À retenir

- Counter pour ce qui s'accumule (lu avec `rate()`), gauge pour un niveau, histogram pour une distribution.
- Préfère l'histogram au summary : ses buckets s'agrègent entre instances.
- Chaque label multiplie les séries : valeurs bornées, routes normalisées, aucun identifiant.
- USE pour les ressources, RED pour les services, les signaux d'or font la synthèse.
- La latence se lit en percentiles, jamais en moyenne seule.
