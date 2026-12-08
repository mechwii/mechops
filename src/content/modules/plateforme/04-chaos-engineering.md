---
title: "Chaos engineering : casser exprès pour ne plus casser par surprise"
description: "Les principes du chaos engineering, l'état stable mesuré par des SLI, la maîtrise du rayon d'impact, l'organisation d'un game day, et des expériences concrètes avec Chaos Mesh et LitmusChaos."
track: plateforme
order: 4
kind: lesson
level: expert
duration: 45
objectives:
  - "Énoncer les principes du chaos engineering et formuler une hypothèse falsifiable"
  - "Définir un état stable à partir de SLI Prometheus et des conditions d'arrêt"
  - "Concevoir une expérience à rayon d'impact maîtrisé avec Chaos Mesh ou LitmusChaos"
  - "Organiser un game day et transformer ses résultats en améliorations"
prerequisites:
  - "plateforme/03-operators-crd"
sources:
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Principles of Chaos Engineering"
    url: "https://principlesofchaos.org/"
  - title: "Chaos Mesh — Documentation"
    url: "https://chaos-mesh.org/docs/"
  - title: "LitmusChaos — Documentation"
    url: "https://docs.litmuschaos.io/"
videos:
  - title: "Chaos engineering Kubernetes (recherche)"
    url: "https://www.youtube.com/results?search_query=chaos+engineering+kubernetes+chaos+mesh+d%C3%A9mo"
    lang: fr
  - title: "Chaos Mesh and Litmus tutorial (search)"
    url: "https://www.youtube.com/results?search_query=chaos+mesh+litmuschaos+kubernetes+tutorial"
    lang: en
quiz:
  - q: "Laquelle de ces hypothèses est bien formulée pour une expérience de chaos ?"
    options: ["« On va voir ce qui se passe si on tue des pods »", "« Si un pod relay sur trois est tué, le taux de succès des requêtes reste au-dessus de 99,5 % et la latence p99 sous 300 ms »", "« Kubernetes est résilient »", "« Le service ne doit jamais tomber »"]
    answer: 1
    explain: "Une hypothèse utile porte sur l'état stable mesurable (SLI), précise la perturbation et peut être réfutée par les chiffres. Les autres formulations ne permettent pas de conclure."
  - q: "Pourquoi commencer une expérience avec mode: one plutôt que mode: all ?"
    options: ["mode: all n'existe pas", "Pour limiter le rayon d'impact : une seule cible touchée, on élargit seulement si l'hypothèse tient", "Pour aller plus vite", "Parce que Chaos Mesh l'impose"]
    answer: 1
    explain: "Minimiser le rayon d'impact est un principe fondateur. On commence petit (une réplique, un namespace de préproduction), puis on augmente progressivement."
  - q: "Pendant une expérience, le taux d'erreur dépasse la condition d'arrêt définie. Que faire ?"
    options: ["Continuer pour collecter plus de données", "Arrêter immédiatement l'expérience, restaurer, et analyser : l'hypothèse est réfutée, c'est un résultat", "Augmenter les ressources et relancer", "Désactiver les alertes"]
    answer: 1
    explain: "La condition d'arrêt protège les utilisateurs. Une hypothèse réfutée est une faiblesse découverte avant un vrai incident : c'est exactement ce qu'on cherchait."
  - q: "Dans LitmusChaos, à quoi sert une probe (httpProbe, promProbe) ?"
    options: ["À installer l'agent", "À vérifier automatiquement l'état stable avant, pendant et après l'injection, pour décider du verdict", "À injecter la panne", "À planifier l'expérience"]
    answer: 1
    explain: "Les probes encodent l'hypothèse : un endpoint doit répondre, une requête PromQL doit rester sous un seuil. Le ChaosResult conclut Pass ou Fail selon elles."
---

## Le problème : la résilience supposée

Ton déploiement `relay` a trois réplicas, une readiness probe, un PodDisruptionBudget et un HPA. Sur le papier, il survit à tout. En pratique, personne n'a jamais vérifié ce qui se passe quand un nœud disparaît pendant un pic de charge, quand PostgreSQL répond en 2 secondes au lieu de 5 ms, ou quand le DNS du cluster flanche. Tu le découvriras pendant un incident, à 3 h du matin, ou tu le découvres maintenant, de jour, de façon contrôlée.

Le **chaos engineering** est la discipline qui consiste à **expérimenter sur un système pour gagner confiance dans sa capacité à résister à des conditions turbulentes**. Ce n'est pas « casser des choses au hasard » : c'est une démarche scientifique, avec hypothèse, mesure et conclusion.

## Les principes

Le texte de référence, *Principles of Chaos Engineering*, issu du travail de Netflix (Chaos Monkey), pose cinq idées :

1. **Construire une hypothèse autour de l'état stable** : on mesure ce que voit l'utilisateur (débit, taux de succès, latence), pas l'état interne (CPU d'un pod).
2. **Faire varier des événements du monde réel** : panne de nœud, latence réseau, disque plein, dépendance lente, horloge décalée.
3. **Expérimenter en production** : c'est là que vivent le vrai trafic et la vraie configuration. Mais on n'y arrive qu'après avoir mûri en préproduction.
4. **Automatiser les expériences en continu** : une expérience réussie une fois peut échouer après le prochain changement.
5. **Minimiser le rayon d'impact** : commencer très petit, avoir un bouton d'arrêt, élargir progressivement.

## L'état stable : mesurer avant de casser

Sans observabilité, pas de chaos engineering : tu ne saurais pas conclure. L'état stable s'exprime avec les SLI de ton service. Pour `relay`, qui expose `relay_http_requests_total` et `relay_http_request_duration_seconds` :

```text
# Taux de succès sur 1 minute (adapte le nom du label de statut à l'instrumentation réelle)
sum(rate(relay_http_requests_total{status!~"5.."}[1m]))
  /
sum(rate(relay_http_requests_total[1m]))

# Latence p99
histogram_quantile(0.99, sum by (le) (rate(relay_http_request_duration_seconds_bucket[1m])))
```

Et un trafic de fond réaliste pendant l'expérience, sinon les métriques sont vides. Un générateur comme `k6` ou une simple boucle `hey` suffit en préproduction.

## Anatomie d'une expérience

| Élément | Exemple pour relay |
|---|---|
| Hypothèse | Si un pod relay sur trois est tué toutes les 30 s pendant 5 min, le taux de succès reste > 99,5 % et le p99 < 300 ms |
| Perturbation | `PodChaos` action `pod-kill`, `mode: one` |
| Périmètre | Namespace `relay-staging`, label `app.kubernetes.io/name=relay` |
| Durée | 5 minutes |
| Conditions d'arrêt | Taux de succès < 98 % pendant 1 min, ou alerte SLO déclenchée |
| Retour arrière | Supprimer l'objet de chaos ; vérifier le retour à l'état stable |
| Observateurs | Dashboard Grafana relay, logs, événements Kubernetes |

Note les résultats **avant** de lancer ce que tu crois qu'il va se passer : c'est l'écart entre prédiction et réalité qui t'apprend quelque chose.

## Chaos Mesh

Chaos Mesh (projet CNCF) s'installe par Helm et décrit chaque perturbation comme une ressource Kubernetes (des CRD, donc versionnables et déployables en GitOps). Un tableau de bord web permet aussi de les créer et de les suivre.

```bash
helm repo add chaos-mesh https://charts.chaos-mesh.org
helm install chaos-mesh chaos-mesh/chaos-mesh -n chaos-mesh --create-namespace \
  --set chaosDaemon.runtime=containerd \
  --set chaosDaemon.socketPath=/run/k3s/containerd/containerd.sock   # chemin propre à k3s
```

Tuer un pod :

```yaml
apiVersion: chaos-mesh.org/v1alpha1
kind: PodChaos
metadata:
  name: relay-pod-kill
  namespace: relay-staging
spec:
  action: pod-kill
  mode: one
  selector:
    namespaces: [relay-staging]
    labelSelectors:
      app.kubernetes.io/name: relay
```

Ajouter de la latence vers PostgreSQL :

```yaml
apiVersion: chaos-mesh.org/v1alpha1
kind: NetworkChaos
metadata:
  name: relay-db-latency
  namespace: relay-staging
spec:
  action: delay
  mode: all
  selector:
    namespaces: [relay-staging]
    labelSelectors:
      app.kubernetes.io/name: relay
  direction: to
  target:
    mode: all
    selector:
      namespaces: [relay-staging]
      labelSelectors:
        cnpg.io/cluster: relay-db
  delay:
    latency: "200ms"
    jitter: "50ms"
    correlation: "25"
  duration: "5m"
```

D'autres types couvrent le stress CPU et mémoire (`StressChaos`), les pannes d'I/O (`IOChaos`), le décalage d'horloge (`TimeChaos`), les erreurs DNS (`DNSChaos`) et les pannes HTTP ciblées (`HTTPChaos`). Les objets `Schedule` rejouent une expérience périodiquement, et `Workflow` enchaîne plusieurs perturbations.

> [!WARNING]
> Le démon de Chaos Mesh tourne en privilégié sur chaque nœud pour manipuler réseau et processus. Restreins qui peut créer ses ressources (RBAC, namespaces autorisés via les annotations de Chaos Mesh) : c'est un outil qui peut mettre un cluster par terre.

## LitmusChaos

LitmusChaos (projet CNCF) propose un portail, le **ChaosCenter**, et un catalogue d'expériences prêtes à l'emploi (ChaosHub). Ses objets principaux :

- `ChaosExperiment` : la définition d'une perturbation (`pod-delete`, `pod-network-latency`, `node-drain`…).
- `ChaosEngine` : l'application d'une expérience à une cible, avec ses paramètres.
- `ChaosResult` : le verdict, `Pass` ou `Fail`.

```yaml
apiVersion: litmuschaos.io/v1alpha1
kind: ChaosEngine
metadata:
  name: relay-pod-delete
  namespace: relay-staging
spec:
  engineState: active
  appinfo:
    appns: relay-staging
    applabel: app.kubernetes.io/name=relay
    appkind: deployment
  chaosServiceAccount: litmus-admin
  experiments:
    - name: pod-delete
      spec:
        components:
          env:
            - name: TOTAL_CHAOS_DURATION
              value: "300"
            - name: CHAOS_INTERVAL
              value: "30"
        probe:
          - name: relay-disponible
            type: httpProbe
            mode: Continuous
            httpProbe/inputs:
              url: http://relay.relay-staging.svc:8080/healthz
              method:
                get:
                  criteria: ==
                  responseCode: "200"
            runProperties:
              probeTimeout: 2s
              interval: 5s
              retry: 1
```

Le point fort de Litmus est cette notion de **probe** : l'hypothèse est codée dans l'expérience, et le verdict est automatique. Une `promProbe` peut évaluer directement ta requête PromQL de taux de succès.

| | Chaos Mesh | LitmusChaos |
|---|---|---|
| Modèle | Une CRD par type de perturbation | Experiment + Engine + Result |
| Vérification de l'hypothèse | Externe (dashboards, alertes) | Intégrée (probes) |
| Interface | Dashboard | ChaosCenter (multi-cluster, équipes) |
| Points forts | Large palette de pannes bas niveau | Catalogue, verdicts, orchestration |

## Le game day

Un **game day** est une séance planifiée où l'équipe exécute des expériences ensemble. Il teste autant les humains que la technique : alertes, runbooks, astreinte, communication.

1. **Préparer** : choisir 2 ou 3 scénarios, écrire hypothèses et conditions d'arrêt, prévenir les équipes concernées, vérifier que les dashboards et le trafic de fond sont prêts.
2. **Rôles** : un maître du jeu qui injecte, des opérateurs qui réagissent comme en incident réel (sans connaître le scénario, si possible), un scribe qui chronomètre.
3. **Exécuter** : une expérience à la fois, retour à l'état stable vérifié entre chaque.
4. **Débriefer** à chaud, sans recherche de coupable : qu'a-t-on observé, l'alerte est-elle arrivée, le runbook était-il juste, combien de temps pour détecter et rétablir ?
5. **Agir** : chaque faiblesse devient un ticket avec un responsable. L'expérience entre ensuite dans la suite automatisée.

## Des expériences qui trouvent souvent quelque chose

| Perturbation | Ce qu'elle révèle souvent |
|---|---|
| Tuer un pod | Readiness absente, pas de `preStop`, connexions coupées net |
| Drainer un nœud | PDB absent ou trop strict, réplicas sur le même nœud (pas d'anti-affinité) |
| Latence vers la base | Timeouts absents ou trop longs, pools de connexions saturés, retries en cascade |
| Panne DNS | Pas de cache, erreurs mal gérées au démarrage |
| Stress CPU | Limites CPU qui étranglent, HPA trop lent |
| Disque plein | Logs non rotés, application qui plante au lieu de dégrader |
| Décalage d'horloge | Jetons JWT et certificats rejetés |

> [!IMPORTANT]
> Prérequis non négociables avant toute expérience en production : SLO et alertes en place, retour arrière testé, accord des responsables du service, et expérience déjà réussie en préproduction.

## À retenir

- Le chaos engineering est expérimental : hypothèse sur l'état stable, perturbation réaliste, mesure, conclusion.
- L'état stable se mesure côté utilisateur (taux de succès, latence) avec un trafic de fond.
- Rayon d'impact minimal, conditions d'arrêt écrites, élargissement progressif.
- Chaos Mesh offre une large palette de pannes en CRD ; Litmus intègre la vérification par probes.
- Un game day teste aussi les humains et les runbooks ; chaque faiblesse trouvée devient une action suivie.
