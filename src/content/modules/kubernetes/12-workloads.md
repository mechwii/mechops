---
title: "StatefulSet, DaemonSet, Job et CronJob : le bon contrôleur pour chaque charge"
description: "Identité stable et volumeClaimTemplates des StatefulSets, un pod par nœud avec les DaemonSets, traitements finis avec Job et planifiés avec CronJob, et une grille pour choisir le bon contrôleur."
track: kubernetes
order: 12
kind: lesson
level: intermediaire
duration: 40
objectives:
  - "Expliquer les garanties d'un StatefulSet : nom, DNS, volume et ordre"
  - "Déployer un agent sur chaque nœud avec un DaemonSet, y compris le control plane"
  - "Configurer un Job avec parallélisme, reprises et nettoyage automatique"
  - "Écrire un CronJob robuste avec politique de concurrence et fuseau horaire"
  - "Choisir le contrôleur adapté à une charge donnée"
prerequisites:
  - kubernetes/11-stockage
sources:
  - title: "Kubernetes : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/fondamentaux/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — StatefulSets"
    url: "https://kubernetes.io/fr/docs/concepts/workloads/controllers/statefulset/"
  - title: "Kubernetes Docs — DaemonSet"
    url: "https://kubernetes.io/docs/concepts/workloads/controllers/daemonset/"
  - title: "Kubernetes Docs — Jobs"
    url: "https://kubernetes.io/docs/concepts/workloads/controllers/job/"
  - title: "Kubernetes Docs — CronJob"
    url: "https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/"
videos:
  - title: "Kubernetes StatefulSet (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+statefulset"
    channel: "Xavki"
    lang: fr
  - title: "StatefulSet vs Deployment vs DaemonSet (search)"
    url: "https://www.youtube.com/results?search_query=statefulset+vs+deployment+vs+daemonset+kubernetes"
    lang: en
quiz:
  - q: "Le pod `postgres-1` d'un StatefulSet est supprimé. Que se passe-t-il ?"
    options: ["Un pod postgres-3 est créé avec un nouveau volume", "Un pod postgres-1 est recréé et rattaché au même PVC data-postgres-1", "Le StatefulSet passe à 2 réplicas", "Tous les pods redémarrent"]
    answer: 1
    explain: "Un StatefulSet garantit une identité stable : même nom ordinal, même nom DNS, même PVC issu de volumeClaimTemplates."
  - q: "Tu réduis un StatefulSet de 3 à 1 réplica. Que deviennent les PVC des pods supprimés ?"
    options: ["Ils sont supprimés automatiquement", "Ils sont conservés par défaut, pour que les données soient retrouvées si on remonte", "Ils sont fusionnés", "Ils passent en lecture seule"]
    answer: 1
    explain: "Par défaut, persistentVolumeClaimRetentionPolicy conserve les PVC à la réduction comme à la suppression. On peut choisir Delete explicitement."
  - q: "Ton CronJob de sauvegarde dure parfois plus longtemps que son intervalle. Quel réglage évite deux sauvegardes simultanées ?"
    options: ["restartPolicy: Never", "concurrencyPolicy: Forbid", "parallelism: 1", "suspend: true"]
    answer: 1
    explain: "Forbid saute l'exécution suivante si la précédente tourne encore. Replace tuerait la précédente, Allow (défaut) les laisse se chevaucher."
  - q: "Quelle charge relève d'un DaemonSet ?"
    options: ["Une API web à 5 réplicas", "Un collecteur de logs qui doit lire les fichiers de chaque nœud", "Une migration de base unique", "Une base de données répliquée"]
    answer: 1
    explain: "Un DaemonSet place exactement un pod par nœud éligible, et en ajoute un automatiquement sur chaque nouveau nœud : idéal pour les agents (logs, métriques, CNI, CSI)."
---

## Le problème : tout n'est pas une API sans état

Le Deployment suppose des pods **interchangeables** : n'importe lequel peut être tué, remplacé, déplacé. Ça colle à `relay`. Mais :

- une base de données répliquée a besoin que `postgres-0` reste `postgres-0`, avec **ses** données ;
- un collecteur de logs doit tourner **sur chaque nœud**, pas « 3 copies quelque part » ;
- une migration de schéma doit s'exécuter **une fois jusqu'au bout**, puis s'arrêter ;
- une sauvegarde doit tourner **chaque nuit à 2 h**.

Kubernetes a un contrôleur pour chacun de ces cas.

## StatefulSet : l'identité stable

```yaml
apiVersion: v1
kind: Service
metadata:
  name: postgres
spec:
  clusterIP: None                        # Service headless obligatoire
  selector:
    app.kubernetes.io/name: postgres
  ports:
    - name: pg
      port: 5432
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
spec:
  serviceName: postgres                  # lie les noms DNS des pods au Service headless
  replicas: 3
  selector:
    matchLabels:
      app.kubernetes.io/name: postgres
  template:
    metadata:
      labels:
        app.kubernetes.io/name: postgres
    spec:
      containers:
        - name: postgres
          image: postgres:17
          env:
            - name: POSTGRES_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: postgres-auth     # Secret à créer au préalable
                  key: password
            - name: PGDATA
              value: /var/lib/postgresql/data/pgdata
          ports:
            - name: pg
              containerPort: 5432
          volumeMounts:
            - name: data
              mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:                  # un PVC PAR pod
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 1Gi
```

Les garanties :

| Garantie | Concrètement |
|---|---|
| Nom stable | `postgres-0`, `postgres-1`, `postgres-2` (ordinal), jamais de suffixe aléatoire |
| DNS stable | `postgres-0.postgres.<ns>.svc.cluster.local` résout toujours vers le pod courant |
| Stockage stable | PVC `data-postgres-0`, `data-postgres-1`… : un pod recréé retrouve **son** volume |
| Ordre | Création 0 → 1 → 2 (chacun attend que le précédent soit Ready), suppression dans l'ordre inverse |

Les réglages utiles :

- `podManagementPolicy: Parallel` lève la contrainte d'ordre au démarrage (utile quand l'application gère elle-même son cluster).
- `updateStrategy.rollingUpdate.partition: 2` ne met à jour que les pods d'ordinal ≥ 2 : un canary naturel pour une base.
- `persistentVolumeClaimRetentionPolicy` (`whenDeleted`, `whenScaled` : `Retain` par défaut, ou `Delete`).

> [!IMPORTANT]
> Un StatefulSet ne transforme pas PostgreSQL en cluster répliqué. Il fournit des identités et des volumes stables ; la réplication, l'élection du primaire et le basculement restent le travail de l'application ou d'un **operator** (CloudNativePG, Zalando Postgres Operator, Percona). En production, préfère un operator ou un service managé à un StatefulSet écrit à la main.

## DaemonSet : un pod par nœud

```yaml
apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: node-agent
  namespace: kube-system
spec:
  selector:
    matchLabels:
      app.kubernetes.io/name: node-agent
  updateStrategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 1
  template:
    metadata:
      labels:
        app.kubernetes.io/name: node-agent
    spec:
      tolerations:                        # tourner aussi sur le control plane
        - key: node-role.kubernetes.io/control-plane
          operator: Exists
          effect: NoSchedule
      containers:
        - name: agent
          image: busybox:1.36
          command: ["sh", "-c", "while true; do ls /host/var/log | wc -l; sleep 60; done"]
          resources:
            requests: { cpu: 10m, memory: 16Mi }
            limits: { memory: 32Mi }
          volumeMounts:
            - name: varlog
              mountPath: /host/var/log
              readOnly: true
      volumes:
        - name: varlog
          hostPath:
            path: /var/log
```

Chaque nœud éligible reçoit un pod, et chaque nouveau nœud en reçoit un automatiquement. Un `nodeSelector` ou une affinité restreint l'ensemble des nœuds. Exemples réels : kube-proxy, les CNI (Calico, Cilium), les pilotes CSI côté nœud, Fluent Bit, Promtail ou Alloy, le node-exporter de Prometheus.

```bash
kubectl get daemonsets -A
kubectl get pods -n kube-system -l app.kubernetes.io/name=node-agent -o wide
```

## Job : aller jusqu'au bout

Un Job crée des pods jusqu'à obtenir le nombre de succès voulu.

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: relay-migrate
spec:
  completions: 1                 # succès requis
  parallelism: 1                 # pods simultanés
  backoffLimit: 3                # échecs tolérés avant d'abandonner
  activeDeadlineSeconds: 600     # durée maximale totale
  ttlSecondsAfterFinished: 3600  # suppression automatique 1 h après la fin
  template:
    spec:
      restartPolicy: Never       # Never ou OnFailure, jamais Always
      containers:
        - name: migrate
          image: ghcr.io/<pseudo>/relay:1.1.0
          command: ["python", "-c", "print('migration du schéma...')"]
```

- `restartPolicy: OnFailure` redémarre le conteneur dans le même pod ; `Never` crée un nouveau pod à chaque échec (plus facile à déboguer : les pods en échec restent visibles).
- `completions: 10` + `parallelism: 3` traite 10 unités de travail, 3 à la fois.
- `completionMode: Indexed` donne à chaque pod un index (`JOB_COMPLETION_INDEX`) pour se répartir les données.
- `podFailurePolicy` distingue les échecs à réessayer de ceux à abandonner immédiatement (selon le code de sortie).

```bash
kubectl create job hello --image=busybox:1.36 -- sh -c 'echo bonjour; sleep 5'
kubectl get jobs -w
kubectl logs job/hello
kubectl wait --for=condition=complete job/hello --timeout=60s
```

## CronJob : la planification

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: relay-cleanup
spec:
  schedule: "0 2 * * *"                 # minute heure jour-du-mois mois jour-de-semaine
  timeZone: "Europe/Paris"              # sinon le fuseau du kube-controller-manager (souvent UTC)
  concurrencyPolicy: Forbid             # Allow (défaut) | Forbid | Replace
  startingDeadlineSeconds: 300          # rattrapage toléré si le créneau a été manqué
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 2
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: cleanup
              image: busybox:1.36
              command: ["sh", "-c", "date; echo nettoyage"]
```

```bash
kubectl get cronjobs
kubectl create job --from=cronjob/relay-cleanup cleanup-manual   # déclencher maintenant
kubectl patch cronjob relay-cleanup -p '{"spec":{"suspend":true}}'
```

> [!WARNING]
> Un CronJob peut, dans de rares cas, créer deux Jobs pour un même créneau ou en sauter un. Les traitements doivent être **idempotents** : relancer la sauvegarde ou le nettoyage deux fois ne doit rien casser.

## Choisir

| Besoin | Contrôleur |
|---|---|
| Service sans état, réplicas interchangeables | Deployment |
| Identité réseau ou stockage propre à chaque réplica | StatefulSet (ou un operator) |
| Un agent par nœud | DaemonSet |
| Traitement fini, exécuté une fois | Job |
| Traitement fini, récurrent | CronJob |
| Pod unique de débogage | Pod nu (jamais en production) |

Et pour les cas complexes (base répliquée, broker de messages, moteur de recherche), un **operator** combine ces briques avec la logique métier de l'application.

## À retenir

- StatefulSet = nom ordinal, DNS via Service headless, un PVC par pod, ordre de création ; la réplication reste à la charge de l'application.
- DaemonSet = un pod par nœud éligible, tolérations pour inclure le control plane.
- Job = des pods jusqu'au succès ; `backoffLimit`, `activeDeadlineSeconds`, `ttlSecondsAfterFinished` évitent les fuites.
- CronJob = Job planifié ; fixe `timeZone`, `concurrencyPolicy: Forbid` et rends le traitement idempotent.
- `kubectl create job --from=cronjob/...` teste un CronJob sans attendre le créneau.
