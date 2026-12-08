---
title: "Placement et autoscaling : où tournent les pods et combien"
description: "nodeSelector, affinités et anti-affinités, taints et tolerations, topology spread, PriorityClass, PodDisruptionBudget, puis HPA avec metrics-server, VPA, Cluster Autoscaler et Karpenter."
track: kubernetes
order: 15
kind: lesson
level: avance
duration: 45
objectives:
  - "Contraindre ou orienter le placement avec nodeSelector, affinités et topology spread"
  - "Réserver des nœuds avec taints et tolerations"
  - "Protéger la disponibilité pendant les maintenances avec un PodDisruptionBudget"
  - "Configurer un HPA autoscaling/v2 sur le CPU avec un comportement de descente maîtrisé"
  - "Situer VPA, Cluster Autoscaler et Karpenter dans une stratégie d'élasticité"
prerequisites:
  - kubernetes/14-namespaces-quotas
sources:
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Assigning Pods to Nodes"
    url: "https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/"
  - title: "Kubernetes Docs — Taints and Tolerations"
    url: "https://kubernetes.io/fr/docs/concepts/scheduling-eviction/taint-and-toleration/"
  - title: "Kubernetes Docs — Horizontal Pod Autoscaling"
    url: "https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/"
  - title: "Kubernetes Docs — Pod Topology Spread Constraints"
    url: "https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/"
videos:
  - title: "Kubernetes taints, tolerations et affinités (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+taints+tolerations+affinity"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes HPA tutorial (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+horizontal+pod+autoscaler+metrics+server+tutorial"
    lang: en
quiz:
  - q: "Un nœud porte la taint `gpu=true:NoSchedule`. Un pod a la toleration correspondante. Ira-t-il forcément sur ce nœud ?"
    options: ["Oui, toujours", "Non : une toleration autorise le nœud mais n'y attire pas ; il faut aussi un nodeSelector ou une affinité", "Non, les tolerations sont ignorées", "Oui, si le nœud a de la place"]
    answer: 1
    explain: "Taint = repousser ceux qui ne tolèrent pas. Toleration = lever l'interdiction. Pour réserver ET cibler des nœuds, on combine taint + toleration + nodeSelector/affinité."
  - q: "Ton HPA affiche `<unknown>/70%` pour la cible CPU. Causes probables ?"
    options: ["Le Deployment a trop de réplicas", "metrics-server absent ou en erreur, ou des pods sans requests CPU", "Le HPA est en autoscaling/v2", "La cible est trop haute"]
    answer: 1
    explain: "L'utilisation en pourcentage se calcule par rapport aux requests. Sans metrics-server ou sans requests, le HPA ne peut rien calculer."
  - q: "Un PDB a minAvailable: 2 sur un Deployment de 2 réplicas. Que se passe-t-il au `kubectl drain` d'un nœud qui porte un de ces pods ?"
    options: ["Le drain réussit immédiatement", "L'éviction est refusée en boucle : aucun pod ne peut jamais être évincé volontairement", "Le PDB est ignoré", "Le Deployment passe à 3 réplicas automatiquement"]
    answer: 1
    explain: "Évincer un pod ferait passer la disponibilité à 1 < 2 : l'API d'éviction refuse. Un PDB doit toujours laisser au moins une perturbation possible (minAvailable < replicas)."
  - q: "Que fait le Cluster Autoscaler quand des pods restent Pending faute de ressources ?"
    options: ["Il augmente les limits des pods", "Il ajoute des nœuds au groupe de nœuds adéquat chez le fournisseur", "Il supprime des pods moins prioritaires", "Il augmente le nombre de réplicas"]
    answer: 1
    explain: "Il réagit aux pods non planifiables en ajoutant des nœuds, et retire les nœuds sous-utilisés dont les pods peuvent être replacés ailleurs."
---

## Le problème : le scheduler fait au mieux, pas au mieux pour toi

Par défaut, le scheduler place un pod sur n'importe quel nœud qui a assez de ressources. Résultat possible : tes 3 réplicas de `relay` sur le même nœud (une panne = coupure totale), un batch qui écrase la base, des nœuds GPU coûteux occupés par des pods ordinaires. Et quand la charge double à 18 h, rien ne bouge. Cette leçon couvre les deux leviers : **orienter le placement** et **adapter la capacité**.

## Orienter le placement

### nodeSelector

Le plus simple : le pod n'ira que sur des nœuds portant ces labels.

```bash
kubectl label node mechops-worker2 disktype=ssd
```

```yaml
spec:
  nodeSelector:
    disktype: ssd
```

### Affinité de nœud

Plus expressive : opérateurs (`In`, `NotIn`, `Exists`, `Gt`…) et préférences pondérées.

```yaml
spec:
  affinity:
    nodeAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        nodeSelectorTerms:
          - matchExpressions:
              - key: kubernetes.io/arch
                operator: In
                values: ["amd64", "arm64"]
      preferredDuringSchedulingIgnoredDuringExecution:
        - weight: 80
          preference:
            matchExpressions:
              - key: disktype
                operator: In
                values: ["ssd"]
```

`IgnoredDuringExecution` : si le label disparaît du nœud plus tard, le pod n'est pas expulsé.

### Affinité et anti-affinité de pods

On place un pod **par rapport à d'autres pods**, à l'échelle d'un domaine de topologie (`topologyKey` : nœud, zone…).

```yaml
spec:
  affinity:
    podAntiAffinity:            # pas deux pods relay sur le même nœud (si possible)
      preferredDuringSchedulingIgnoredDuringExecution:
        - weight: 100
          podAffinityTerm:
            topologyKey: kubernetes.io/hostname
            labelSelector:
              matchLabels:
                app.kubernetes.io/name: relay
    podAffinity:                # près du cache redis, dans la même zone
      preferredDuringSchedulingIgnoredDuringExecution:
        - weight: 50
          podAffinityTerm:
            topologyKey: topology.kubernetes.io/zone
            labelSelector:
              matchLabels:
                app.kubernetes.io/name: redis
```

> [!WARNING]
> Une anti-affinité **required** sur `kubernetes.io/hostname` avec 3 réplicas et 2 workers laisse un pod `Pending` pour toujours, et bloque les rolling updates avec `maxSurge`. Préfère `preferred`, ou mieux, les topology spread constraints.

### Topology spread constraints

La manière moderne de **répartir** uniformément :

```yaml
spec:
  topologySpreadConstraints:
    - maxSkew: 1                              # écart max entre domaines
      topologyKey: topology.kubernetes.io/zone
      whenUnsatisfiable: DoNotSchedule
      labelSelector:
        matchLabels:
          app.kubernetes.io/name: relay
    - maxSkew: 1
      topologyKey: kubernetes.io/hostname
      whenUnsatisfiable: ScheduleAnyway       # préférence, pas obligation
      labelSelector:
        matchLabels:
          app.kubernetes.io/name: relay
```

Avec 6 réplicas sur 3 zones et `maxSkew: 1`, tu obtiens 2-2-2 : une répartition 3-2-1 est refusée, car l'écart entre la zone la plus chargée et la moins chargée serait de 2.

## Repousser : taints et tolerations

Une **taint** sur un nœud repousse tous les pods qui ne la **tolèrent** pas.

```bash
kubectl taint nodes mechops-worker2 dedicated=data:NoSchedule
kubectl describe node mechops-worker2 | grep Taints
kubectl taint nodes mechops-worker2 dedicated=data:NoSchedule-     # retirer
```

```yaml
spec:
  tolerations:
    - key: dedicated
      operator: Equal
      value: data
      effect: NoSchedule
  nodeSelector:
    dedicated: data          # le label correspondant, pour cibler ET pas seulement tolérer
```

| Effet | Nouveaux pods | Pods déjà présents |
|---|---|---|
| `NoSchedule` | Refusés | Restent |
| `PreferNoSchedule` | Évités si possible | Restent |
| `NoExecute` | Refusés | Expulsés (après `tolerationSeconds` s'il est fixé) |

Kubernetes pose lui-même des taints : `node-role.kubernetes.io/control-plane`, `node.kubernetes.io/not-ready`, `node.kubernetes.io/unreachable` (NoExecute, tolérée 300 s par défaut : d'où les ~5 minutes avant qu'un pod quitte un nœud mort), `node.kubernetes.io/disk-pressure`, `memory-pressure`.

`kubectl cordon` rend un nœud non planifiable (taint `unschedulable`), `kubectl drain` le vide en évinçant ses pods dans le respect des PDB :

```bash
kubectl drain mechops-worker --ignore-daemonsets --delete-emptydir-data
kubectl uncordon mechops-worker
```

## Priorité et préemption

```yaml
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: business-critical
value: 100000
globalDefault: false
preemptionPolicy: PreemptLowerPriority
description: "API exposées aux clients"
```

```yaml
spec:
  priorityClassName: business-critical
```

Quand un pod prioritaire ne trouve pas de place, le scheduler peut **préempter** (supprimer) des pods de priorité plus basse. Les classes système `system-cluster-critical` et `system-node-critical` sont réservées aux composants vitaux. Limite l'usage des classes hautes par une ResourceQuota à `scopeSelector`, sinon tout le monde se déclarera critique.

## PodDisruptionBudget

Un PDB protège contre les **perturbations volontaires** (drain, mise à jour des nœuds, Cluster Autoscaler qui réduit), pas contre les pannes.

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: relay
  namespace: relay
spec:
  minAvailable: 2            # ou maxUnavailable: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: relay
```

```bash
kubectl get pdb -n relay      # ALLOWED DISRUPTIONS doit être >= 1
```

> [!CAUTION]
> Un PDB qui n'autorise aucune perturbation (`minAvailable` égal au nombre de réplicas, ou `maxUnavailable: 0`) bloque indéfiniment les drains et les mises à jour de nœuds. Préfère `maxUnavailable: 1`, qui reste valable quand le nombre de réplicas change.

## Autoscaling horizontal : HPA

Le **HorizontalPodAutoscaler** ajuste `replicas` selon une métrique. Pour le CPU et la mémoire, il lit l'API `metrics.k8s.io` fournie par **metrics-server** (absent de kind, présent dans k3s) :

```bash
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm upgrade --install metrics-server metrics-server/metrics-server -n kube-system \
  --set 'args={--kubelet-insecure-tls}'          # kind : certificats kubelet auto-signés
kubectl top nodes
kubectl top pods -n relay
```

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: relay
  namespace: relay
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: relay
  minReplicas: 3
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70       # % des requests CPU
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 0
      policies:
        - type: Percent
          value: 100                   # doubler au plus toutes les 30 s
          periodSeconds: 30
    scaleDown:
      stabilizationWindowSeconds: 300  # attendre 5 min de calme avant de réduire
      policies:
        - type: Pods
          value: 1
          periodSeconds: 60
```

La formule : `désiré = ceil(actuel × valeur_mesurée / cible)`. Avec 3 pods à 140 % de leurs requests pour une cible de 70 %, le HPA vise 6 pods.

```bash
kubectl get hpa -n relay -w
kubectl describe hpa relay -n relay      # conditions AbleToScale, ScalingActive, ScalingLimited
```

Pour scaler sur des métriques applicatives (requêtes par seconde, longueur de file), il faut un adaptateur : **prometheus-adapter** (types `Pods` ou `Object`) ou **KEDA**, qui sait aussi descendre à zéro et scaler sur des sources externes (Kafka, RabbitMQ, SQS, cron).

> [!IMPORTANT]
> Sans requests CPU sur les pods, l'utilisation en pourcentage est incalculable : le HPA affiche `<unknown>`. Et ne fixe pas `replicas` dans le manifeste du Deployment géré par un HPA.

## Autoscaling vertical : VPA

Le **VerticalPodAutoscaler** (projet `kubernetes/autoscaler`, à installer) observe la consommation réelle et recommande ou applique de nouvelles requests. Modes : `Off` (recommandation seule, le plus utile pour dimensionner), `Initial` (à la création des pods), `Recreate` (évince pour appliquer). Les versions récentes de Kubernetes permettent de redimensionner un pod **sur place** (*in-place resize*), ce qui ouvre la voie à des mises à jour sans redémarrage. Ne combine pas VPA et HPA sur la même métrique CPU ou mémoire.

## Autoscaling des nœuds

| Outil | Principe |
|---|---|
| **Cluster Autoscaler** | Ajoute des nœuds à un groupe prédéfini (ASG, pool de nœuds) quand des pods sont `Pending` faute de place ; retire les nœuds sous-utilisés dont les pods peuvent être replacés. Supporte la plupart des clouds. |
| **Karpenter** | Provisionne directement des instances adaptées aux pods en attente (taille, architecture, spot ou à la demande) sans groupes prédéfinis, et consolide activement. Né chez AWS, désormais projet du SIG Autoscaling, avec des fournisseurs pour d'autres clouds. |

La chaîne complète : la charge monte → le HPA crée des pods → certains restent `Pending` → l'autoscaler de nœuds ajoute de la capacité → les pods démarrent. La descente suit le chemin inverse, freinée par les PDB et la fenêtre de stabilisation.

## À retenir

- nodeSelector et affinité de nœud ciblent, taints et tolerations repoussent ; pour réserver des nœuds, combine les deux.
- Topology spread constraints répartissent les réplicas entre nœuds et zones ; préfère-les aux anti-affinités `required`.
- PodDisruptionBudget avec `maxUnavailable: 1` protège les maintenances sans les bloquer.
- HPA `autoscaling/v2` : requests obligatoires, metrics-server, `behavior` pour éviter le yo-yo ; KEDA pour les métriques métier.
- VPA dimensionne, Cluster Autoscaler ou Karpenter ajoutent des nœuds quand les pods restent Pending.
