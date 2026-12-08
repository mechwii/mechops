---
title: "Les pods en profondeur : cycle de vie, probes et ressources"
description: "Phases et conditions d'un pod, conteneurs multiples (init, sidecar, sidecars natifs), probes liveness, readiness et startup, requests et limits, classes QoS et restartPolicy."
track: kubernetes
order: 4
kind: lesson
level: fondamental
duration: 45
objectives:
  - "Interpréter la phase, les conditions et l'état des conteneurs d'un pod"
  - "Concevoir un pod multi-conteneurs avec init containers et sidecar natif"
  - "Configurer des probes liveness, readiness et startup adaptées à l'application"
  - "Dimensionner requests et limits et prédire la classe QoS obtenue"
prerequisites:
  - kubernetes/03-kubectl-api
sources:
  - title: "Kubernetes : les pods"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/pods/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Pod Lifecycle"
    url: "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/"
  - title: "Kubernetes Docs — Sidecar Containers"
    url: "https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/"
  - title: "Kubernetes Docs — Configure Liveness, Readiness and Startup Probes"
    url: "https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/"
  - title: "Kubernetes Docs — Pod Quality of Service Classes"
    url: "https://kubernetes.io/docs/concepts/workloads/pods/pod-qos/"
videos:
  - title: "Kubernetes : les probes (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+probes+liveness+readiness"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes requests and limits explained (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+requests+limits+qos+explained"
    lang: en
quiz:
  - q: "Une readiness probe échoue en continu sur un pod. Que se passe-t-il ?"
    options: ["Le conteneur est redémarré", "Le pod est retiré des endpoints du Service mais n'est pas redémarré", "Le pod est supprimé et recréé sur un autre nœud", "Rien"]
    answer: 1
    explain: "La readiness contrôle la réception de trafic. C'est la liveness qui provoque un redémarrage du conteneur."
  - q: "Un pod a un seul conteneur avec requests cpu 100m / memory 128Mi et limits cpu 500m / memory 128Mi. Quelle est sa classe QoS ?"
    options: ["Guaranteed", "Burstable", "BestEffort", "Critical"]
    answer: 1
    explain: "Guaranteed exige requests = limits pour le CPU ET la mémoire de tous les conteneurs. Ici le CPU diffère : le pod est Burstable."
  - q: "Que se passe-t-il quand un conteneur dépasse sa limite mémoire ?"
    options: ["Il est ralenti (throttling)", "Il est tué par l'OOM killer (exit code 137, raison OOMKilled)", "Le nœud lui donne plus de mémoire", "Le pod passe en Pending"]
    answer: 1
    explain: "La mémoire n'est pas compressible : au-delà de la limite, le noyau tue le processus. Le CPU, lui, est compressible : le dépassement se traduit par du throttling."
  - q: "Comment déclare-t-on un sidecar natif, démarré avant l'application et arrêté après elle ?"
    options: ["Un conteneur nommé sidecar dans containers", "Un init container avec restartPolicy: Always", "Une annotation sidecar.kubernetes.io/enabled", "Un second pod avec affinité"]
    answer: 1
    explain: "Depuis Kubernetes 1.29 (stable en 1.33), un init container avec restartPolicy: Always reste en vie pendant toute la vie du pod, démarre avant les conteneurs applicatifs et s'arrête après eux."
---

## Le problème : « mon pod est Running mais ça ne marche pas »

Un pod `Running` ne veut pas dire que l'application répond. Un pod `Ready` ne veut pas dire qu'elle ne va pas être tuée dans dix minutes par manque de mémoire. Et un pod qui redémarre en boucle peut cacher une probe trop agressive plutôt qu'un vrai bug. Comprendre le cycle de vie d'un pod, c'est la moitié du dépannage Kubernetes.

## Le pod, unité de base

Un **pod** est un groupe d'un ou plusieurs conteneurs qui partagent :

- le même **namespace réseau** (une IP, `localhost` commun, mêmes ports) ;
- des **volumes** déclarés au niveau du pod ;
- le même cycle de vie et le même nœud.

On ne crée presque jamais de pod directement : un Deployment, un StatefulSet ou un Job le fait pour toi. Mais c'est la spec du pod que tu écris dans leur `template`.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: relay
  labels:
    app.kubernetes.io/name: relay
spec:
  containers:
    - name: relay
      image: ghcr.io/<pseudo>/relay:1.0.0
      ports:
        - name: http
          containerPort: 8080
      env:
        - name: LOG_LEVEL
          value: info
```

## Phases, conditions et états

La **phase** (`status.phase`) est un résumé grossier :

| Phase | Signification |
|---|---|
| `Pending` | Accepté mais pas encore lancé : en attente de scheduling, de tirage d'image, d'un volume |
| `Running` | Lié à un nœud, au moins un conteneur tourne ou redémarre |
| `Succeeded` | Tous les conteneurs se sont terminés avec succès (Jobs) |
| `Failed` | Tous terminés, au moins un en échec |
| `Unknown` | Le nœud ne répond plus |

Les **conditions** sont plus précises : `PodScheduled`, `Initialized`, `ContainersReady`, `Ready`. Et chaque conteneur a un **état** : `Waiting` (avec une raison : `ContainerCreating`, `ImagePullBackOff`, `CrashLoopBackOff`), `Running` ou `Terminated` (avec un code de sortie).

```bash
kubectl get pod relay -o jsonpath='{.status.phase}{"\n"}'
kubectl get pod relay -o jsonpath='{range .status.conditions[*]}{.type}={.status}{"\n"}{end}'
kubectl get pod relay -o jsonpath='{.status.containerStatuses[0].lastState}'
```

> [!NOTE]
> La colonne STATUS de `kubectl get pods` n'est pas la phase : kubectl affiche la raison la plus parlante (`CrashLoopBackOff`, `Init:0/1`, `Terminating`). `CrashLoopBackOff` n'est pas une phase, c'est un conteneur en attente entre deux redémarrages, avec un délai qui double (10 s, 20 s, 40 s…) jusqu'à 5 minutes.

### restartPolicy

Définie au niveau du pod : `Always` (défaut, obligatoire dans un Deployment), `OnFailure` (Jobs), `Never`. Le **kubelet** redémarre le conteneur **sur place**, dans le même pod. Si le nœud meurt, c'est le contrôleur parent qui recrée un pod ailleurs.

### L'arrêt propre

À la suppression, le kubelet exécute le hook `preStop` s'il existe, envoie **SIGTERM** au processus principal, attend `terminationGracePeriodSeconds` (30 s par défaut), puis envoie **SIGKILL**. En parallèle, le pod est retiré des endpoints. Une application doit donc gérer SIGTERM pour finir ses requêtes en cours.

## Plusieurs conteneurs dans un pod

### Init containers

Ils s'exécutent **séquentiellement**, chacun jusqu'au bout, **avant** les conteneurs applicatifs. Usage typique : attendre une dépendance, appliquer une migration de schéma, préparer un fichier de config.

```yaml
spec:
  initContainers:
    - name: wait-db
      image: busybox:1.36
      command: ["sh", "-c", "until nc -z postgres 5432; do echo waiting db; sleep 2; done"]
  containers:
    - name: relay
      image: ghcr.io/<pseudo>/relay:1.0.0
```

Un init container en échec bloque le pod en `Init:CrashLoopBackOff`. Ses logs : `kubectl logs relay -c wait-db`.

### Sidecars

Un **sidecar** accompagne l'application pendant toute sa vie : proxy de service mesh, expéditeur de logs, rafraîchisseur de certificats. Historiquement, on l'ajoutait simplement dans `containers`, avec deux défauts : aucun ordre de démarrage garanti, et un Job ne se terminait jamais tant que le sidecar tournait.

Les **sidecars natifs** règlent ça : un init container avec `restartPolicy: Always`. Il démarre avant les conteneurs applicatifs, reste en vie, est redémarré s'il plante, et s'arrête **après** eux.

```yaml
spec:
  initContainers:
    - name: log-shipper
      image: busybox:1.36
      restartPolicy: Always          # c'est ce qui en fait un sidecar natif
      command: ["sh", "-c", "tail -F /var/log/app/app.log"]
      volumeMounts:
        - name: logs
          mountPath: /var/log/app
  containers:
    - name: app
      image: busybox:1.36
      command: ["sh", "-c", "while true; do date >> /var/log/app/app.log; sleep 5; done"]
      volumeMounts:
        - name: logs
          mountPath: /var/log/app
  volumes:
    - name: logs
      emptyDir: {}
```

## Les trois probes

Le kubelet interroge le conteneur avec un mécanisme au choix : `httpGet`, `tcpSocket`, `exec` ou `grpc`.

| Probe | Question posée | En cas d'échec |
|---|---|---|
| **startup** | L'application a-t-elle fini de démarrer ? | Redémarrage après `failureThreshold` échecs ; les autres probes sont suspendues tant qu'elle n'a pas réussi |
| **liveness** | Le processus est-il bloqué sans espoir ? | Redémarrage du conteneur |
| **readiness** | Peut-il recevoir du trafic maintenant ? | Retrait des endpoints du Service, pas de redémarrage |

Pour `relay`, `/healthz` dit « le processus répond » et `/readyz` dit « je peux servir, la base est joignable » :

```yaml
      startupProbe:
        httpGet: { path: /healthz, port: http }
        periodSeconds: 2
        failureThreshold: 30          # jusqu'à 60 s pour démarrer
      livenessProbe:
        httpGet: { path: /healthz, port: http }
        periodSeconds: 10
        timeoutSeconds: 2
        failureThreshold: 3
      readinessProbe:
        httpGet: { path: /readyz, port: http }
        periodSeconds: 5
        failureThreshold: 2
```

> [!CAUTION]
> Ne fais **jamais** dépendre la liveness d'une dépendance externe (base, API tierce). Si la base tombe, tous tes pods seront redémarrés en boucle sans que ça répare quoi que ce soit, et le retour de la base déclenchera une avalanche. La dépendance externe va dans la readiness, pas dans la liveness.

Autres pièges courants : une liveness sans startup probe sur une application Java lente (tuée avant d'avoir démarré), un `timeoutSeconds` de 1 s sous charge, ou une probe pointée sur un port que l'application n'écoute pas encore.

## Requests, limits et QoS

```yaml
      resources:
        requests:
          cpu: 100m        # 0,1 cœur réservé pour le scheduling
          memory: 128Mi
        limits:
          cpu: 500m        # au-delà : throttling
          memory: 256Mi    # au-delà : OOMKilled
```

- Les **requests** servent au **scheduler** : un nœud n'accepte un pod que si la somme des requests tient dans sa capacité allouable. Elles garantissent aussi une part de CPU sous contention.
- Les **limits** sont appliquées par le noyau via les **cgroups**. Le CPU est compressible (le conteneur est ralenti), la mémoire ne l'est pas (le conteneur est tué, `exit code 137`, raison `OOMKilled`).

Les unités : `1` CPU = un cœur, `100m` = un dixième. Mémoire en `Mi`/`Gi` (puissances de 2) ; attention, `M` vaut 10^6 octets et `m` (minuscule) signifierait des millièmes d'octet.

La combinaison donne une **classe QoS**, qui décide de l'ordre d'éviction quand le nœud manque de mémoire :

| Classe | Condition | Évincé |
|---|---|---|
| `Guaranteed` | Chaque conteneur a requests = limits en CPU et en mémoire | En dernier |
| `Burstable` | Au moins une request ou limit, sans être Guaranteed | Ensuite |
| `BestEffort` | Aucune request ni limit | En premier |

```bash
kubectl get pod relay -o jsonpath='{.status.qosClass}'
kubectl describe node mechops-worker | grep -A8 "Allocated resources"
```

> [!TIP]
> Pratique répandue : toujours fixer requests CPU et mémoire, une limit mémoire égale ou proche de la request, et pas de limit CPU (ou une limit généreuse) pour éviter un throttling invisible. Mesure avant de figer : `kubectl top pod` (avec metrics-server) ou tes métriques Prometheus.

## Le diagnostic en quatre commandes

```bash
kubectl get pod relay -o wide            # statut, redémarrages, nœud
kubectl describe pod relay               # conditions, état des conteneurs, Events en bas
kubectl logs relay --previous            # logs du conteneur AVANT son dernier crash
kubectl get events --field-selector involvedObject.name=relay
```

`--previous` est capital : sans lui, tu lis les logs du conteneur qui vient de redémarrer et qui n'a encore rien écrit.

## À retenir

- La phase est un résumé ; les conditions et l'état des conteneurs disent vraiment ce qui se passe.
- Init containers en séquence avant l'application ; sidecar natif = init container avec `restartPolicy: Always`.
- Startup protège les démarrages lents, liveness redémarre, readiness retire du trafic ; pas de dépendance externe en liveness.
- Requests pour le scheduling, limits pour le noyau ; mémoire dépassée = OOMKilled, CPU dépassé = throttling.
- La classe QoS (Guaranteed, Burstable, BestEffort) décide de l'ordre d'éviction.
