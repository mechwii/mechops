---
title: "Traces distribuées et OpenTelemetry"
description: "Suivre une requête à travers plusieurs services : traces et spans, propagation de contexte W3C traceparent, architecture OpenTelemetry (API, SDK, Collector), échantillonnage, et backends Tempo et Jaeger."
track: observabilite
order: 8
kind: lesson
level: avance
duration: 40
objectives:
  - "Décrire la structure d'une trace, d'un span et de ses attributs"
  - "Expliquer la propagation de contexte avec l'en-tête W3C traceparent"
  - "Distinguer API, SDK, instrumentation automatique et Collector OpenTelemetry"
  - "Choisir une stratégie d'échantillonnage et un backend de traces"
prerequisites:
  - observabilite/07-logs
sources:
  - title: "Parcours Observabilité"
    url: "https://www.stephane-robert.info/docs/observabilite/parcours/"
    author: "Stéphane Robert"
  - title: "OpenTelemetry — Concepts"
    url: "https://opentelemetry.io/docs/concepts/"
  - title: "W3C Trace Context"
    url: "https://www.w3.org/TR/trace-context/"
  - title: "OpenTelemetry — Collector"
    url: "https://opentelemetry.io/docs/collector/"
  - title: "Grafana Tempo — Documentation"
    url: "https://grafana.com/docs/tempo/latest/"
videos:
  - title: "OpenTelemetry en français (recherche)"
    url: "https://www.youtube.com/results?search_query=opentelemetry+tracing+fran%C3%A7ais"
    lang: fr
  - title: "OpenTelemetry explained (search)"
    url: "https://www.youtube.com/results?search_query=opentelemetry+explained+traces+collector"
    lang: en
quiz:
  - q: "Dans l'en-tête traceparent 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01, que représente 00f067aa0ba902b7 ?"
    options: ["L'identifiant de la trace", "L'identifiant du span parent, c'est-à-dire de l'appelant", "La version du protocole", "Le flag d'échantillonnage"]
    answer: 1
    explain: "Le format est version-trace_id-parent_id-flags. Le service appelé crée son propre span en déclarant celui-ci comme parent."
  - q: "Quel est le rôle principal du Collector OpenTelemetry ?"
    options: ["Instrumenter le code", "Recevoir, traiter (batch, filtrage, enrichissement, échantillonnage) et exporter la télémétrie vers un ou plusieurs backends", "Stocker les traces à long terme", "Remplacer Grafana"]
    answer: 1
    explain: "Le Collector découple les applications des backends : elles envoient en OTLP au Collector, qui route vers Tempo, Jaeger, Loki ou un SaaS sans toucher au code."
  - q: "Pourquoi le tail sampling est-il plus difficile à opérer que le head sampling ?"
    options: ["Il n'est pas supporté par OpenTelemetry", "Il faut conserver tous les spans d'une trace en mémoire jusqu'à sa fin, et que tous arrivent sur la même instance de Collector", "Il échantillonne au hasard", "Il nécessite un SaaS"]
    answer: 1
    explain: "La décision se prend une fois la trace complète, ce qui demande de la mémoire et un routage par trace_id (load balancing exporter) entre plusieurs Collectors."
  - q: "Un service reçoit une requête mais ses spans apparaissent comme une nouvelle trace séparée. Cause la plus probable ?"
    options: ["Le backend est plein", "Le contexte n'est pas propagé : l'en-tête traceparent n'est pas transmis ou pas extrait", "Le service est trop rapide", "Le span est trop long"]
    answer: 1
    explain: "Sans propagation, chaque service démarre une trace racine. Il faut que le client HTTP injecte l'en-tête et que le serveur l'extraie, ce que font les instrumentations."
---

## Le problème : où sont passées les 800 millisecondes ?

Une requête utilisateur traverse une passerelle, un service d'authentification, l'API, une base et un service de paiement externe. Elle prend 800 ms. Les métriques de chaque service disent « latence normale ». Les logs de chaque service sont séparés. Personne ne voit l'ensemble. La **trace distribuée** reconstitue le chemin complet d'une requête, service par service, avec le temps passé à chaque étape.

## Traces et spans

Une **trace** est l'arbre des opérations déclenchées par une requête. Chaque nœud est un **span** :

```text
trace_id = 4bf92f3577b34da6a3ce929d0e0e4736
│
├─ span A  gateway   POST /checkout           0 ──────────────────────── 820 ms
│   ├─ span B  auth   verify_token               5 ── 45
│   └─ span C  api    POST /orders                 50 ───────────────── 815
│       ├─ span D  api    SELECT cart (SQL)           60 ── 170
│       └─ span E  api    HTTP payment.charge             175 ───────── 810
```

Un span contient :

- un **nom** (`POST /orders`, `SELECT cart`) et un **type** (*kind* : server, client, internal, producer, consumer) ;
- un `trace_id` commun et un `span_id` propre, plus le `parent_span_id` ;
- un début, une durée et un **statut** (OK, ERROR) ;
- des **attributs** : `http.request.method`, `http.response.status_code`, `db.system`, `server.address`... Leurs noms sont normalisés par les **conventions sémantiques** OpenTelemetry ;
- des **événements** horodatés (une exception par exemple) et des **liens** vers d'autres traces (utile pour les traitements asynchrones).

Les attributs de span acceptent la haute cardinalité : identifiant utilisateur, numéro de commande. C'est là qu'ils ont leur place, pas dans les labels de métriques.

## La propagation de contexte

Pour qu'un service sache qu'il participe à une trace existante, l'appelant doit lui transmettre le contexte. Le standard est la recommandation **W3C Trace Context**, avec l'en-tête HTTP `traceparent` :

```text
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             │  │                                │                └ flags (01 = échantillonné)
             │  │                                └ parent span id (16 hex)
             │  └ trace id (32 hex)
             └ version
```

Un second en-tête, `tracestate`, porte des données propres aux fournisseurs. Pour transporter des valeurs métier (identifiant de locataire, par exemple), on utilise le **baggage** (en-tête `baggage`), à manier avec prudence : il voyage vers tous les services en aval, y compris externes.

Le mécanisme se répète à chaque saut : le client HTTP **injecte** l'en-tête, le serveur l'**extrait**, crée un span enfant, et le contexte est conservé dans le thread ou la tâche asynchrone courante. Pour une file de messages (Kafka, RabbitMQ), le contexte voyage dans les en-têtes du message.

> [!WARNING]
> Une passerelle, un proxy ou un service non instrumenté qui ne relaie pas `traceparent` coupe la trace en deux. C'est la première chose à vérifier quand une trace semble incomplète.

## OpenTelemetry : le standard

OpenTelemetry (OTel), projet de la CNCF né de la fusion d'OpenTracing et d'OpenCensus, fournit un standard **neutre vis-à-vis des fournisseurs** pour produire et transporter traces, métriques, logs et, plus récemment, profils.

| Composant | Rôle |
|---|---|
| **API** | Interfaces que le code (ou les bibliothèques) appelle pour créer des spans et des métriques. Sans SDK, elle ne fait rien (no-op). |
| **SDK** | Implémentation : échantillonnage, traitement par lots, export. Configuré par l'application. |
| **Instrumentation** | Bibliothèques qui instrumentent automatiquement Flask, Django, requests, psycopg, Redis, gRPC... |
| **OTLP** | Protocole de transport (gRPC sur le port 4317, HTTP sur 4318). |
| **Collector** | Agent ou passerelle qui reçoit, traite et exporte. |
| **Conventions sémantiques** | Noms d'attributs et de métriques standardisés. |

### Instrumentation automatique et manuelle

En Python, l'**instrumentation zéro-code** se fait sans toucher au code de l'application :

```bash
pip install opentelemetry-distro opentelemetry-exporter-otlp
opentelemetry-bootstrap -a install          # installe les instrumentations des bibliothèques détectées

export OTEL_SERVICE_NAME=relay
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317
export OTEL_TRACES_EXPORTER=otlp
export OTEL_METRICS_EXPORTER=none
opentelemetry-instrument python -m relay
```

Chaque requête Flask, chaque appel SQL et chaque requête HTTP sortante devient un span. Pour la logique métier, on ajoute des spans manuels avec l'API :

```python
from opentelemetry import trace

tracer = trace.get_tracer("relay.notes")

def create_note(text: str):
    with tracer.start_as_current_span("notes.create") as span:
        span.set_attribute("note.length", len(text))
        try:
            return repository.insert(text)
        except Exception as exc:
            span.record_exception(exc)
            span.set_status(trace.Status(trace.StatusCode.ERROR))
            raise
```

### Le Collector

```text
 Apps ──OTLP──▶ ┌───────────── Collector ─────────────┐ ──▶ Tempo / Jaeger (traces)
                │ receivers ─▶ processors ─▶ exporters │ ──▶ Loki (logs)
                │  otlp        memory_limiter  otlp    │ ──▶ Prometheus (métriques)
                │  prometheus  batch           otlphttp│
                │  filelog     attributes      debug   │
                └──────────────────────────────────────┘
```

Le fichier de configuration déclare des **receivers**, des **processors**, des **exporters**, puis les assemble en **pipelines** par signal :

```yaml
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
    limit_mib: 400
  batch: {}
exporters:
  otlp/tempo:
    endpoint: tempo:4317
    tls:
      insecure: true
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [otlp/tempo]
```

Deux modes de déploiement : **agent** (un Collector par nœud, proche des applications) et **gateway** (un pool central qui applique les politiques communes). On combine souvent les deux. La distribution `contrib` contient la majorité des composants ; en production, on peut construire une distribution sur mesure avec l'outil `ocb`.

## L'échantillonnage

Tracer 100 % des requêtes d'un service à 10 000 req/s coûte très cher. Deux familles :

- **Head sampling** : décision au début de la trace, propagée dans le flag de `traceparent` (par exemple `parentbased_traceidratio` à 10 %). Simple et peu coûteux, mais aveugle : on jette aussi des traces d'erreur.
- **Tail sampling** : décision dans le Collector une fois la trace terminée. On garde 100 % des erreurs et des requêtes lentes, 5 % du reste. Plus pertinent, mais demande de la mémoire et un routage cohérent par `trace_id` entre Collectors.

```bash
export OTEL_TRACES_SAMPLER=parentbased_traceidratio
export OTEL_TRACES_SAMPLER_ARG=0.1
```

## Les backends

| Backend | Stockage | Points forts |
|---|---|---|
| **Grafana Tempo** | Stockage objet, index minimal par trace_id | Peu coûteux, TraceQL, intégration Grafana (logs, métriques, profils) |
| **Jaeger** | Cassandra, Elasticsearch/OpenSearch, Badger, mémoire | Projet CNCF historique, interface dédiée, v2 basée sur le Collector OTel |
| **Zipkin** | Divers | Ancien et simple |
| SaaS | Honeycomb, Datadog, Grafana Cloud... | Pas d'exploitation, coût à l'usage |

Avec Tempo, le langage **TraceQL** interroge les spans par attributs :

```text
{ resource.service.name = "relay" && span.http.response.status_code >= 500 }
{ resource.service.name = "relay" && duration > 500ms }
```

## Relier les signaux

La puissance d'OpenTelemetry vient de la **corrélation** :

- les logs portent le `trace_id` et le `span_id` du contexte courant ;
- les histogrammes Prometheus peuvent porter des **exemplars**, des `trace_id` d'exemple attachés à un bucket : d'un pic de latence, tu sautes à une trace réelle ;
- le Collector peut générer des métriques RED à partir des spans (connecteur `spanmetrics`).

C'est exactement ce que tu vas assembler dans le lab suivant.

## À retenir

- Une trace est un arbre de spans partageant un `trace_id` ; les attributs acceptent la haute cardinalité.
- La propagation repose sur l'en-tête W3C `traceparent`, injecté par l'appelant et extrait par l'appelé.
- OpenTelemetry sépare API, SDK, instrumentation, protocole OTLP et Collector.
- Head sampling simple, tail sampling pertinent mais plus coûteux à opérer.
- Tempo et Jaeger stockent les traces ; la valeur vient de la corrélation avec logs et métriques.
