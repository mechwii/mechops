---
title: "Deployments et ReplicaSets : déployer sans couper le service"
description: "Comment un Deployment pilote des ReplicaSets, régler un rolling update avec maxSurge et maxUnavailable, suivre, historiser et annuler un rollout, et quand préférer la stratégie Recreate."
track: kubernetes
order: 5
kind: lesson
level: fondamental
duration: 35
objectives:
  - "Expliquer la relation Deployment, ReplicaSet et Pod et le rôle du pod-template-hash"
  - "Calculer le déroulé d'un rolling update à partir de maxSurge et maxUnavailable"
  - "Suivre, historiser, mettre en pause et annuler un rollout"
  - "Choisir entre RollingUpdate et Recreate selon l'application"
prerequisites:
  - kubernetes/04-pods
sources:
  - title: "Kubernetes : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/fondamentaux/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Deployments"
    url: "https://kubernetes.io/fr/docs/concepts/workloads/controllers/deployment/"
  - title: "Kubernetes Docs — ReplicaSet"
    url: "https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/"
  - title: "Kubernetes Docs — kubectl rollout"
    url: "https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/"
videos:
  - title: "Kubernetes Deployment et rolling update (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+deployment+rolling+update"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes Deployments explained (search)"
    url: "https://www.youtube.com/results?search_query=techworld+with+nana+kubernetes+deployment+tutorial"
    channel: "TechWorld with Nana"
    lang: en
quiz:
  - q: "Un Deployment de 4 réplicas a maxSurge: 1 et maxUnavailable: 0. Combien de pods au maximum pendant le rollout ?"
    options: ["4", "5", "6", "8"]
    answer: 1
    explain: "maxSurge autorise 1 pod au-dessus des 4 désirés, soit 5 au maximum. maxUnavailable: 0 impose de garder 4 pods prêts en permanence : chaque nouveau pod doit être Ready avant qu'un ancien soit supprimé."
  - q: "Quelle modification déclenche un nouveau rollout ?"
    options: ["Changer spec.replicas", "Changer une variable d'environnement dans spec.template", "Ajouter un label au Deployment lui-même", "Lancer kubectl scale"]
    answer: 1
    explain: "Seule une modification de spec.template change le pod-template-hash et crée un nouveau ReplicaSet. Le scaling modifie seulement le nombre de pods du ReplicaSet courant."
  - q: "Pourquoi choisir la stratégie Recreate ?"
    options: ["Pour aller plus vite", "Quand deux versions ne peuvent pas tourner en même temps, par exemple un volume RWO ou une migration de schéma incompatible", "Pour économiser des requests", "Elle est obligatoire avec un HPA"]
    answer: 1
    explain: "Recreate supprime tous les anciens pods avant de créer les nouveaux. Il y a une coupure, mais jamais deux versions simultanées."
  - q: "Que fait `kubectl rollout undo deployment/relay` ?"
    options: ["Supprime le Deployment", "Remet le template de la révision précédente, ce qui fait remonter l'ancien ReplicaSet", "Restaure etcd", "Redémarre les pods sans changer de version"]
    answer: 1
    explain: "Le rollback réapplique le template de l'ancienne révision. L'ancien ReplicaSet, conservé à 0 réplica, est simplement remis à l'échelle."
---

## Le problème : livrer sans casser

Tu as un pod `relay` en v1. Tu veux passer en v2. Supprimer le pod et en créer un nouveau, c'est une coupure. Lancer trois pods à la main, c'est trois pods qui ne seront jamais recréés s'ils meurent. Ce qu'il te faut : un objet qui maintient **N copies** d'un pod et sait passer d'une version à l'autre **progressivement**, avec retour arrière. C'est le Deployment.

## Trois étages : Deployment → ReplicaSet → Pods

- Le **ReplicaSet** garantit qu'un nombre donné de pods correspondant à un sélecteur existent. Il ne sait rien des versions.
- Le **Deployment** gère des ReplicaSets : un par version du template. Pour changer de version, il fait monter le nouveau ReplicaSet et descendre l'ancien.

```text
Deployment relay (replicas: 3, template v2)
 ├── ReplicaSet relay-6d8f7c9b5  (template v1)  replicas: 0   ← conservé pour rollback
 └── ReplicaSet relay-79c4d5f8d6 (template v2)  replicas: 3
       ├── Pod relay-79c4d5f8d6-a1b2c
       ├── Pod relay-79c4d5f8d6-d3e4f
       └── Pod relay-79c4d5f8d6-g5h6i
```

Le suffixe est le **pod-template-hash**, un hachage du template. Le Deployment ajoute ce label aux pods pour que chaque ReplicaSet ne compte que les siens.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  labels:
    app.kubernetes.io/name: relay
spec:
  replicas: 3
  revisionHistoryLimit: 5            # ReplicaSets anciens conservés (défaut 10)
  selector:
    matchLabels:
      app.kubernetes.io/name: relay  # immuable
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  minReadySeconds: 5                 # un pod doit rester Ready 5 s avant d'être compté disponible
  progressDeadlineSeconds: 300       # au-delà, le rollout est déclaré en échec
  template:
    metadata:
      labels:
        app.kubernetes.io/name: relay
    spec:
      containers:
        - name: relay
          image: ghcr.io/<pseudo>/relay:1.0.0
          ports:
            - name: http
              containerPort: 8080
          readinessProbe:
            httpGet: { path: /readyz, port: http }
```

```bash
kubectl get deploy,rs,pods -l app.kubernetes.io/name=relay
kubectl get pods --show-labels
```

> [!WARNING]
> Les labels de `spec.template.metadata.labels` doivent satisfaire `spec.selector`, sinon l'API refuse l'objet. Et deux Deployments dont les sélecteurs se chevauchent se battront pour les mêmes pods.

## Le rolling update en détail

Seule une modification de **`spec.template`** (image, variable d'environnement, ressources, labels du pod) déclenche un rollout. Modifier `replicas` ne fait que mettre à l'échelle.

Deux paramètres règlent l'allure, en nombre absolu ou en pourcentage de `replicas` (défaut : 25 % chacun) :

- **maxSurge** : combien de pods **en plus** du nombre désiré peuvent exister (arrondi au supérieur).
- **maxUnavailable** : combien de pods désirés peuvent être **indisponibles** (arrondi à l'inférieur).

Exemple avec 4 réplicas, `maxSurge: 1`, `maxUnavailable: 0` :

```text
étape  ancien RS  nouveau RS  total  prêts
  0       4          0          4      4
  1       4          1 (démarre)5      4    ← surge, on attend que le nouveau soit Ready
  2       3          1          4      4
  3       3          2 (démarre)5      4
  ...
  fin     0          4          4      4
```

| Réglage | Effet |
|---|---|
| `maxSurge: 1, maxUnavailable: 0` | Prudent, aucune perte de capacité, lent ; exige des ressources pour un pod de plus |
| `maxSurge: 0, maxUnavailable: 1` | Pas de ressources en plus, capacité réduite d'un pod pendant le rollout |
| `maxSurge: 100%, maxUnavailable: 0` | Double la flotte puis bascule : rapide, coûteux |

La **readiness probe** est le garde-fou : tant qu'un nouveau pod n'est pas Ready, le rollout n'avance pas. Une image cassée reste bloquée sur un seul pod au lieu de tout emporter. Sans readiness probe, un pod est Ready dès que son conteneur démarre, même si l'application plante une seconde plus tard.

## Piloter un rollout

```bash
# Déclencher (impératif ; en pratique : modifier le manifeste puis apply)
kubectl set image deployment/relay relay=ghcr.io/<pseudo>/relay:1.1.0
kubectl annotate deployment/relay kubernetes.io/change-cause="relay 1.1.0 : endpoint /api/notes paginé"

# Suivre : bloque jusqu'à la fin, code retour non nul en cas d'échec (idéal en CI)
kubectl rollout status deployment/relay --timeout=180s

# Historique et détail d'une révision
kubectl rollout history deployment/relay
kubectl rollout history deployment/relay --revision=2

# Retour arrière
kubectl rollout undo deployment/relay                  # révision précédente
kubectl rollout undo deployment/relay --to-revision=1

# Pause : regrouper plusieurs modifications en un seul rollout
kubectl rollout pause deployment/relay
kubectl set env deployment/relay LOG_LEVEL=debug
kubectl set resources deployment/relay -c relay --limits=memory=256Mi
kubectl rollout resume deployment/relay

# Redémarrer tous les pods sans changer de version (ex. après rotation d'un Secret)
kubectl rollout restart deployment/relay
```

`rollout restart` ajoute une annotation `kubectl.kubernetes.io/restartedAt` au template : c'est donc un vrai rollout, progressif, qui respecte la stratégie.

> [!NOTE]
> La colonne CHANGE-CAUSE de l'historique vient de l'annotation `kubernetes.io/change-cause` posée sur le Deployment. L'ancien flag `--record` est déprécié : pose l'annotation toi-même, ou laisse ton outil GitOps tracer les changements par commit.

### Détecter un rollout bloqué

Si aucun progrès n'est constaté pendant `progressDeadlineSeconds`, la condition `Progressing` passe à `False` avec la raison `ProgressDeadlineExceeded`. Kubernetes **ne fait pas de rollback automatique** : c'est à toi, ou à ton pipeline, d'agir.

```bash
kubectl get deploy relay -o jsonpath='{range .status.conditions[*]}{.type}={.status} {.reason}{"\n"}{end}'
```

## revisionHistoryLimit

Chaque rollout laisse l'ancien ReplicaSet à 0 réplica. Ce sont eux qui permettent `rollout undo`. `revisionHistoryLimit` borne leur nombre ; à 0, plus aucun rollback possible. Avec GitOps, l'historique de référence est dans Git, et une valeur de 3 à 5 suffit.

## La stratégie Recreate

```yaml
spec:
  strategy:
    type: Recreate
```

Tous les anciens pods sont supprimés, puis les nouveaux créés. Il y a une interruption, mais jamais deux versions en même temps. À utiliser quand :

- l'application monte un volume `ReadWriteOnce` qu'un seul pod peut attacher ;
- deux versions ne peuvent pas coexister (migration de schéma destructive, licence par instance) ;
- en dev, pour aller au plus simple.

## Au-delà du rolling update

Le Deployment ne sait faire que du rolling update ou du recreate. Les stratégies plus fines se construisent au-dessus :

- **Blue/green** : deux Deployments (`relay-blue`, `relay-green`) et on bascule le sélecteur du Service.
- **Canary** : une petite part du trafic vers la nouvelle version, via deux Deployments derrière le même Service (répartition grossière au prorata des pods) ou, mieux, une répartition pondérée par Gateway API ou un service mesh.
- **Progressive delivery** : Argo Rollouts ou Flagger automatisent canary et analyse des métriques, avec rollback automatique.

## Pièges fréquents

- Utiliser le tag `latest` : le template ne change pas, donc pas de rollout, et deux nœuds peuvent exécuter deux images différentes. Utilise un tag immuable ou un digest.
- Fixer `replicas` dans le manifeste alors qu'un HPA gère le Deployment : chaque apply écrase le scaling.
- Oublier que modifier un ConfigMap monté **ne redémarre pas** les pods : il faut un `rollout restart` ou un hachage de la config dans une annotation du template (ce que font les charts Helm).

## À retenir

- Un Deployment gère un ReplicaSet par version du template ; seul un changement de `spec.template` déclenche un rollout.
- `maxSurge` et `maxUnavailable` règlent le compromis vitesse, capacité et coût ; la readiness probe protège le rollout.
- `rollout status` dans la CI, `rollout undo` pour revenir, `rollout restart` pour relancer sans changer de version.
- `revisionHistoryLimit` conserve les anciens ReplicaSets qui rendent le rollback possible.
- Recreate quand deux versions ne peuvent pas cohabiter ; canary et blue/green se construisent au-dessus.
