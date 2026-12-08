---
title: "Namespaces, ResourceQuota et LimitRange : partager un cluster"
description: "Ce qu'isole un namespace et ce qu'il n'isole pas, plafonner la consommation d'une équipe avec ResourceQuota, imposer des valeurs par défaut avec LimitRange, et les bases du multi-tenant."
track: kubernetes
order: 14
kind: lesson
level: avance
duration: 35
objectives:
  - "Expliquer ce que délimite un namespace et ce qui reste global au cluster"
  - "Écrire une ResourceQuota de calcul, de stockage et de nombre d'objets"
  - "Imposer requests et limits par défaut avec une LimitRange"
  - "Concevoir un découpage multi-équipes avec RBAC, quotas et NetworkPolicies"
prerequisites:
  - kubernetes/12-workloads
sources:
  - title: "Kubernetes : opérer un cluster"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/operer/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — Namespaces"
    url: "https://kubernetes.io/fr/docs/concepts/overview/working-with-objects/namespaces/"
  - title: "Kubernetes Docs — Resource Quotas"
    url: "https://kubernetes.io/docs/concepts/policy/resource-quotas/"
  - title: "Kubernetes Docs — Limit Ranges"
    url: "https://kubernetes.io/docs/concepts/policy/limit-range/"
  - title: "Kubernetes Docs — Multi-tenancy"
    url: "https://kubernetes.io/docs/concepts/security/multi-tenancy/"
videos:
  - title: "Kubernetes namespaces et quotas (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubernetes+namespace+resourcequota"
    channel: "Xavki"
    lang: fr
  - title: "Kubernetes ResourceQuota and LimitRange (search)"
    url: "https://www.youtube.com/results?search_query=kubernetes+resourcequota+limitrange+tutorial"
    lang: en
quiz:
  - q: "Un namespace a une ResourceQuota sur requests.cpu. Tu crées un pod sans requests. Que se passe-t-il ?"
    options: ["Il est créé avec 0 CPU", "Il est refusé à l'admission, sauf si une LimitRange lui donne des valeurs par défaut", "Il reste Pending", "La quota est ignorée"]
    answer: 1
    explain: "Dès qu'une quota porte sur une ressource de calcul, chaque pod doit déclarer cette ressource. Une LimitRange avec defaultRequest comble l'oubli automatiquement."
  - q: "Lequel de ces objets n'appartient à AUCUN namespace ?"
    options: ["Service", "PersistentVolumeClaim", "PersistentVolume", "Role"]
    answer: 2
    explain: "Les PV, Nodes, StorageClasses, ClusterRoles, CRD et Namespaces eux-mêmes sont des ressources de niveau cluster. `kubectl api-resources --namespaced=false` les liste."
  - q: "Deux pods de namespaces différents peuvent-ils communiquer par défaut ?"
    options: ["Non, les namespaces isolent le réseau", "Oui, rien ne les en empêche tant qu'aucune NetworkPolicy ne le restreint", "Seulement via un Ingress", "Seulement s'ils ont le même ServiceAccount"]
    answer: 1
    explain: "Un namespace est une frontière de nommage et d'autorisation, pas une frontière réseau. L'isolation réseau exige des NetworkPolicies et un CNI qui les applique."
---

## Le problème : un cluster, plusieurs équipes

Un cluster coûte cher à opérer : on veut le mutualiser entre `relay`, l'équipe data et les environnements de recette. Sans garde-fous, l'équipe data lance un Job de 40 pods à 4 Go, épuise les nœuds, et `relay` ne peut plus redémarrer un seul pod. Ou quelqu'un supprime un Deployment qui ne lui appartient pas. Il faut **découper**, **plafonner** et **cloisonner**.

## Le namespace : une frontière de nommage et de droits

```bash
kubectl get namespaces
kubectl create namespace team-relay
kubectl get all -n kube-system
kubectl api-resources --namespaced=true | head
kubectl api-resources --namespaced=false
```

Ce qu'un namespace **délimite** :

- les **noms** : deux Deployments `api` peuvent coexister dans deux namespaces ;
- la portée du **RBAC** : un `Role` et un `RoleBinding` ne donnent des droits que dans leur namespace ;
- les **quotas** et **LimitRanges** ;
- le niveau de **Pod Security Admission** (label du namespace) ;
- la cible par défaut des **NetworkPolicies** ;
- la suppression en cascade : `kubectl delete namespace x` supprime tout ce qu'il contient.

Ce qu'il **n'isole pas** :

- le **réseau** : tout pod joint tout pod, quel que soit le namespace, sauf NetworkPolicy ;
- les **nœuds** : les pods de toutes les équipes partagent les mêmes noyaux ;
- les ressources de niveau cluster : Nodes, PV, StorageClasses, ClusterRoles, CRD.

Les namespaces livrés d'office : `default` (à ne pas utiliser pour de vraies charges), `kube-system` (composants du cluster), `kube-public` (lisible par tous), `kube-node-lease` (battements de cœur des nœuds).

> [!TIP]
> Étiquette tes namespaces : `team`, `env`, `cost-center`. Les NetworkPolicies (`namespaceSelector`), les politiques Kyverno, les Gateways (`allowedRoutes`) et les outils de coûts s'appuient sur ces labels. Le label `kubernetes.io/metadata.name` est posé automatiquement avec le nom du namespace.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: team-relay
  labels:
    team: relay
    env: staging
    pod-security.kubernetes.io/enforce: baseline
```

## ResourceQuota : plafonner un namespace

Une ResourceQuota limite la **somme** consommée par tous les objets du namespace. Elle est vérifiée à l'**admission** : un objet qui ferait dépasser le plafond est refusé immédiatement.

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: compute
  namespace: team-relay
spec:
  hard:
    requests.cpu: "4"
    requests.memory: 8Gi
    limits.memory: 12Gi
    pods: "30"
---
apiVersion: v1
kind: ResourceQuota
metadata:
  name: objects-and-storage
  namespace: team-relay
spec:
  hard:
    persistentvolumeclaims: "10"
    requests.storage: 50Gi
    standard.storageclass.storage.k8s.io/requests.storage: 20Gi   # par StorageClass
    services.loadbalancers: "0"                                     # pas de LB facturé
    services.nodeports: "0"
    count/deployments.apps: "20"
    count/secrets: "50"
```

```bash
kubectl describe resourcequota -n team-relay
# Name: compute
# Resource         Used   Hard
# --------         ----   ----
# pods             4      30
# requests.cpu     400m   4
```

Les **scopes** affinent la cible : `scopes: ["BestEffort"]` ne compte que les pods sans requests, et un `scopeSelector` sur `PriorityClass` permet, par exemple, de n'autoriser des pods de haute priorité que dans certains namespaces.

> [!WARNING]
> Dès qu'une quota porte sur `requests.cpu` ou `limits.memory`, **tout pod** du namespace doit déclarer ces valeurs, sinon il est refusé : `failed quota: compute: must specify limits.memory`. Attention aux charts Helm tiers qui n'en mettent pas. D'où le duo avec LimitRange.

Point important : la quota agit sur les **objets Pod**. Un Deployment refusé par la quota est bien créé ; c'est son ReplicaSet qui n'arrive pas à créer les pods. L'erreur est donc dans les événements du ReplicaSet, pas dans la sortie de `kubectl apply` :

```bash
kubectl get events -n team-relay --field-selector reason=FailedCreate
kubectl describe rs -n team-relay -l app.kubernetes.io/name=relay | grep -A3 Events
```

## LimitRange : des valeurs par défaut et des bornes

Une LimitRange agit **par objet** (conteneur, pod, PVC) : elle injecte des valeurs par défaut et refuse les valeurs hors bornes.

```yaml
apiVersion: v1
kind: LimitRange
metadata:
  name: defaults
  namespace: team-relay
spec:
  limits:
    - type: Container
      defaultRequest:          # request appliquée si absente
        cpu: 50m
        memory: 64Mi
      default:                 # limit appliquée si absente
        memory: 256Mi
      min:
        memory: 32Mi
      max:
        cpu: "2"
        memory: 2Gi
      maxLimitRequestRatio:
        memory: "2"            # limit au plus 2 fois la request
    - type: PersistentVolumeClaim
      min:
        storage: 1Gi
      max:
        storage: 20Gi
```

```bash
kubectl run nolimits --image=nginx:alpine -n team-relay
kubectl get pod nolimits -n team-relay -o jsonpath='{.spec.containers[0].resources}'; echo
# {"limits":{"memory":"256Mi"},"requests":{"cpu":"50m","memory":"64Mi"}}
```

Les valeurs sont injectées à la création du pod : modifier une LimitRange ne touche pas les pods existants.

| | ResourceQuota | LimitRange |
|---|---|---|
| Portée | Somme sur le namespace | Chaque conteneur, pod ou PVC |
| Effet | Refus au-delà du total | Valeurs par défaut, min, max, ratio |
| Question | « Combien l'équipe peut-elle consommer ? » | « Quelle taille pour un conteneur ? » |

## Multi-tenant : assembler les briques

Le **multi-tenant souple** (équipes de la même entreprise, qui se font raisonnablement confiance) se construit namespace par namespace :

1. **Un namespace par équipe et par environnement** (`relay-staging`, `relay-prod`), avec des labels.
2. **RBAC** : un RoleBinding vers le ClusterRole `edit` pour le groupe de l'équipe dans ses namespaces, rien ailleurs.
3. **ResourceQuota + LimitRange** dans chaque namespace.
4. **NetworkPolicy** de refus par défaut, puis ouvertures explicites.
5. **Pod Security Admission** au niveau `restricted` (ou `baseline` au minimum).
6. Politiques complémentaires (Kyverno, OPA Gatekeeper) : registres autorisés, labels obligatoires.

Pour du **multi-tenant dur** (clients externes non fiables), le partage du noyau reste un risque : on passe à un cluster par client, à des **clusters virtuels** (vCluster : un control plane par tenant dans un namespace hôte), ou à des runtimes isolés (gVisor, Kata Containers). Les outils comme Capsule ou les *Hierarchical Namespaces* automatisent la création de namespaces préconfigurés par équipe.

> [!NOTE]
> Un namespace bloqué en `Terminating` attend presque toujours la levée d'un **finalizer** sur un objet qu'il contient, souvent une ressource dont le contrôleur ou l'API (CRD, APIService) a été supprimé avant. `kubectl get namespace x -o yaml` montre la condition qui bloque. Retirer un finalizer à la main est un dernier recours : cela peut laisser des ressources externes orphelines.

## À retenir

- Un namespace délimite noms, RBAC, quotas et politiques ; il n'isole ni le réseau ni les nœuds.
- ResourceQuota plafonne la somme d'un namespace à l'admission ; les refus apparaissent dans les événements du ReplicaSet.
- LimitRange fixe défauts et bornes par conteneur ; indispensable dès qu'une quota porte sur CPU ou mémoire.
- Multi-tenant souple = namespace + RBAC + quotas + NetworkPolicy + Pod Security ; multi-tenant dur = clusters ou clusters virtuels séparés.
