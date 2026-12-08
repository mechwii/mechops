---
title: "Monitoring et observabilité : poser les bonnes questions à un système"
description: "Ce qui sépare la supervision classique de l'observabilité : inconnues connues et inconnues, métriques, logs, traces, profils, événements et premier contact avec la cardinalité."
track: observabilite
order: 1
kind: lesson
level: fondamental
duration: 25
objectives:
  - "Distinguer monitoring et observabilité à partir du type de question posée"
  - "Décrire le rôle des métriques, des logs, des traces et des profils"
  - "Choisir le bon signal pour diagnostiquer un symptôme donné"
  - "Expliquer ce qu'est la cardinalité et pourquoi elle coûte cher"
prerequisites:
  - demarrer/01-culture-devops
sources:
  - title: "Parcours Observabilité"
    url: "https://www.stephane-robert.info/docs/observabilite/parcours/"
    author: "Stéphane Robert"
  - title: "Outils d'observabilité"
    url: "https://www.stephane-robert.info/docs/outils/observabilite/"
    author: "Stéphane Robert"
  - title: "OpenTelemetry — Observability primer"
    url: "https://opentelemetry.io/docs/concepts/observability-primer/"
  - title: "Google SRE Book — Monitoring Distributed Systems"
    url: "https://sre.google/sre-book/monitoring-distributed-systems/"
videos:
  - title: "Observabilité vs monitoring (recherche)"
    url: "https://www.youtube.com/results?search_query=observabilit%C3%A9+vs+monitoring+devops"
    lang: fr
  - title: "Monitoring vs Observability (search)"
    url: "https://www.youtube.com/results?search_query=monitoring+vs+observability+explained"
    lang: en
quiz:
  - q: "Un utilisateur se plaint qu'une requête précise a pris 8 secondes, alors que la latence moyenne est normale. Quel signal t'aide le plus à comprendre pourquoi ?"
    options: ["Une métrique de CPU agrégée sur l'hôte", "La trace distribuée de cette requête", "Le nombre total de requêtes par minute", "Le taux d'erreurs global"]
    answer: 1
    explain: "Les métriques agrégées lissent les cas individuels. Une trace montre le chemin exact de la requête et le temps passé dans chaque appel (base, service tiers, file d'attente)."
  - q: "Pourquoi ajouter un label user_id à une métrique Prometheus est-il une mauvaise idée ?"
    options: ["Prometheus refuse les labels numériques", "Chaque valeur distincte crée une nouvelle série temporelle, ce qui fait exploser la mémoire et le stockage", "Les labels ne peuvent contenir que des lettres", "Cela empêche d'utiliser rate()"]
    answer: 1
    explain: "Chaque combinaison unique de labels est une série. Avec des centaines de milliers d'utilisateurs, la base de séries temporelles sature. Ce type d'information va dans les logs ou les traces."
  - q: "Quelle affirmation décrit le mieux l'observabilité ?"
    options: ["Avoir des dashboards pour chaque serveur", "Pouvoir répondre à des questions nouvelles sur le système sans redéployer de code", "Recevoir une alerte quand le disque est plein", "Collecter tous les logs dans un seul outil"]
    answer: 1
    explain: "L'observabilité mesure la capacité à explorer des comportements imprévus à partir des signaux déjà émis. Le monitoring répond à des questions décidées à l'avance."
---

## Le problème : « tout est vert, mais ça ne marche pas »

Scénario classique : un client appelle, le paiement échoue. Tu ouvres le dashboard. CPU à 30 %, mémoire stable, tous les health checks sont verts, aucune alerte. Pourtant le problème est réel. Il ne touche que les clients d'un certain pays, utilisant une certaine version de l'app mobile, quand le service de paiement répond lentement.

La supervision traditionnelle n'a rien vu, parce qu'elle répond uniquement aux questions qu'on lui a posées à l'avance : « le disque est-il plein ? », « le processus tourne-t-il ? ». Dans un système distribué composé de dizaines de services, la plupart des pannes sont des combinaisons que personne n'avait imaginées.

## Monitoring vs observabilité

| | Monitoring | Observabilité |
|---|---|---|
| Question | Connue à l'avance | Découverte pendant l'enquête |
| Exemple | « Le taux d'erreurs dépasse-t-il 1 % ? » | « Pourquoi seules les requêtes de ce client échouent-elles ? » |
| Forme | Seuils, dashboards, alertes | Exploration, corrélation, découpage par dimension |
| Type d'inconnue | *Known unknowns* | *Unknown unknowns* |

Les **inconnues connues** (*known unknowns*) sont les risques que tu anticipes : saturation disque, service arrêté, certificat expiré. Tu écris une règle, tu reçois une alerte. Les **inconnues inconnues** (*unknown unknowns*) sont tout le reste : l'interaction imprévue entre un cache, un timeout et une nouvelle version de dépendance.

Le terme vient de la théorie du contrôle : un système est observable si on peut déduire son état interne à partir de ses sorties. Appliqué au logiciel, cela signifie que ton application doit **émettre assez de signaux riches** pour que tu puisses répondre à n'importe quelle question sans ajouter de code et redéployer.

> [!IMPORTANT]
> L'observabilité ne remplace pas le monitoring. Tu gardes des alertes sur des symptômes connus. L'observabilité, c'est ce qui te permet de trouver la cause une fois l'alerte reçue.

## Les signaux : métriques, logs, traces, profils

On parle souvent des « trois piliers ». Le modèle actuel, porté notamment par OpenTelemetry, en compte au moins quatre.

### Métriques

Des valeurs numériques agrégées dans le temps : nombre de requêtes, latence, mémoire utilisée. Une métrique est **bon marché** : quelques octets par échantillon, quelle que soit la quantité de trafic. Elle est idéale pour les tendances, les dashboards et les alertes. Sa limite : elle perd le détail individuel.

```text
relay_http_requests_total{method="GET", status="200"}  15234
relay_http_requests_total{method="GET", status="500"}     12
```

### Logs

Des événements horodatés produits par l'application : « commande 4521 créée », « connexion refusée à la base ». Ils portent le contexte exact (identifiants, messages d'erreur, paramètres). Leur coût croît avec le trafic. Un log structuré en JSON est requêtable, un log en texte libre l'est beaucoup moins.

```json
{"ts":"2026-03-04T10:12:01Z","level":"error","msg":"db timeout","route":"/api/notes","duration_ms":5003,"trace_id":"4bf92f3577b34da6a3ce929d0e0e4736"}
```

### Traces

Une trace suit **une requête** à travers tous les services qu'elle traverse. Elle est composée de *spans*, chacun représentant une opération (appel HTTP, requête SQL) avec son début, sa durée et ses attributs. C'est le seul signal qui montre **où** le temps est passé dans un système distribué.

```text
GET /checkout                    ████████████████████████ 820 ms
 ├─ auth.verify                  ██ 40 ms
 ├─ cart.load (SQL)              ████ 110 ms
 └─ payment.charge (HTTP)            ████████████████ 640 ms  ← le coupable
```

### Profils

Le *continuous profiling* échantillonne en permanence où le CPU et la mémoire sont consommés, au niveau de la **fonction**. Une trace te dit que le span `render` dure 300 ms ; un profil te dit que 80 % de ce temps est passé dans une fonction de sérialisation JSON. Outils : Grafana Pyroscope, Parca, et le signal *profiles* en cours de stabilisation dans OpenTelemetry.

### Et les événements ?

Un **événement** est un fait ponctuel significatif : un déploiement, un changement de configuration, une bascule de base. Superposés à un graphe (annotations Grafana), ils répondent à la question la plus rentable de tout diagnostic : **« qu'est-ce qui a changé ? »**. Une grande partie des incidents suit un changement.

## Quel signal pour quelle question ?

| Question | Signal |
|---|---|
| Le service est-il en bonne santé en ce moment ? | Métriques |
| Depuis quand la latence augmente-t-elle ? | Métriques |
| Quelle erreur exacte a reçu ce client ? | Logs |
| Pourquoi cette requête précise est-elle lente ? | Traces |
| Quelle fonction consomme le CPU ? | Profils |
| Le problème a-t-il commencé après la release ? | Événements + métriques |

La force vient de la **corrélation** : partir d'une alerte (métrique), sauter vers les traces lentes de la même période, puis vers les logs de la trace fautive grâce au `trace_id`. C'est exactement le parcours que tu monteras dans le lab OpenTelemetry de cette piste.

```text
 Alerte (métrique) ──▶ exemplaire / traces lentes ──▶ span fautif ──▶ logs du trace_id
      « quoi ? »             « où ? »                    « pourquoi ? »
```

## Premier contact avec la cardinalité

La **cardinalité** est le nombre de valeurs distinctes d'une dimension. Dans une base de séries temporelles comme Prometheus, chaque combinaison unique de labels crée une **série** distincte, avec son coût en mémoire et en index.

```text
relay_http_requests_total{method, route, status}
  method  : 4 valeurs   (GET, POST, PUT, DELETE)
  route   : 10 valeurs
  status  : 8 valeurs
  → au pire 4 × 10 × 8 = 320 séries        acceptable

+ label user_id : 200 000 valeurs
  → 64 000 000 séries                       la base tombe
```

Règle pratique :

- **faible cardinalité** (méthode, route normalisée, code HTTP, région) : en labels de métriques ;
- **haute cardinalité** (ID utilisateur, ID de commande, URL brute, adresse IP) : dans les logs et les attributs de traces, qui sont conçus pour ça.

> [!WARNING]
> Le piège le plus courant : utiliser le chemin brut comme label (`/api/notes/1234`, `/api/notes/1235`...). Il faut le chemin **normalisé** (`/api/notes/{id}`), sinon chaque identifiant crée une série.

Les outils récents (Honeycomb, ClickHouse, certains backends OpenTelemetry) acceptent mieux la haute cardinalité en stockant des événements larges plutôt que des séries pré-agrégées. Le compromis change, pas la question : **chaque dimension a un coût**, et tu dois savoir où tu la stockes.

## Ce que ça change pour toi

En tant qu'ingénieur DevOps, ton rôle est double :

1. **Rendre les applications observables** : exiger des logs structurés, des métriques exposées sur `/metrics`, une instrumentation OpenTelemetry. L'app fil rouge `relay` expose déjà ses métriques HTTP au format Prometheus et écrit des logs JSON.
2. **Construire la plateforme** qui collecte, stocke et relie ces signaux : Prometheus, Grafana, Loki, Tempo, un collecteur OpenTelemetry. C'est le programme des leçons et des labs qui suivent.

## À retenir

- Le monitoring répond à des questions connues d'avance, l'observabilité permet d'explorer les inconnues.
- Métriques pour les tendances et l'alerte, logs pour le détail, traces pour le chemin d'une requête, profils pour le code.
- Les événements (déploiements, changements) répondent à « qu'est-ce qui a changé ? ».
- La valeur vient de la corrélation entre signaux, notamment via le `trace_id`.
- Chaque label multiplie les séries : garde la haute cardinalité hors des métriques.
