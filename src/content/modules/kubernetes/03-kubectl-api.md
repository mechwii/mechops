---
title: "L'API Kubernetes et kubectl : ressources, verbes et manifestes"
description: "Groupes, versions et ressources de l'API, verbes kubectl, sorties yaml et jsonpath, kubectl explain, génération de manifestes en dry-run, labels, annotations, apply et server-side apply."
track: kubernetes
order: 3
kind: lesson
level: fondamental
duration: 40
objectives:
  - "Lire un manifeste en identifiant apiVersion, kind, metadata, spec et status"
  - "Retrouver la structure d'un champ avec kubectl explain et api-resources"
  - "Générer un manifeste propre avec --dry-run=client -o yaml"
  - "Filtrer des objets avec des sélecteurs de labels et extraire des valeurs en jsonpath"
  - "Choisir entre create, apply et server-side apply"
prerequisites:
  - kubernetes/02-lab-cluster-local
sources:
  - title: "Kubernetes : les fondamentaux"
    url: "https://www.stephane-robert.info/docs/conteneurs/orchestrateurs/kubernetes/fondamentaux/"
    author: "Stéphane Robert"
  - title: "Kubernetes Docs — kubectl Quick Reference"
    url: "https://kubernetes.io/docs/reference/kubectl/quick-reference/"
  - title: "Kubernetes Docs — Labels et sélecteurs"
    url: "https://kubernetes.io/fr/docs/concepts/overview/working-with-objects/labels/"
  - title: "Kubernetes Docs — Server-Side Apply"
    url: "https://kubernetes.io/docs/reference/using-api/server-side-apply/"
  - title: "Kubernetes Docs — JSONPath Support"
    url: "https://kubernetes.io/docs/reference/kubectl/jsonpath/"
videos:
  - title: "kubectl : les commandes essentielles (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+kubectl+commandes"
    channel: "Xavki"
    lang: fr
  - title: "kubectl tips for CKA (search)"
    url: "https://www.youtube.com/results?search_query=kodekloud+kubectl+imperative+commands+cka"
    channel: "KodeKloud"
    lang: en
quiz:
  - q: "Dans `apiVersion: apps/v1`, que désigne `apps` ?"
    options: ["Le namespace", "Le groupe d'API", "Le nom de la ressource", "Le contrôleur"]
    answer: 1
    explain: "L'apiVersion est de la forme groupe/version. Le groupe core (Pod, Service, ConfigMap) n'a pas de préfixe : on écrit simplement v1."
  - q: "Quelle commande produit un manifeste de Deployment sans rien créer dans le cluster ?"
    options: ["kubectl get deploy relay -o yaml", "kubectl create deployment relay --image=relay:1.0.0 --dry-run=client -o yaml", "kubectl apply --dry-run -f -", "kubectl explain deployment"]
    answer: 1
    explain: "--dry-run=client construit l'objet localement et -o yaml l'imprime. get -o yaml exige que l'objet existe et inclut status et des champs gérés par le serveur."
  - q: "Que sélectionne `-l 'app=relay,tier in (api,worker),!canary'` ?"
    options: ["Les objets avec app=relay OU tier api/worker", "Les objets avec app=relay ET tier valant api ou worker ET sans label canary", "Une erreur de syntaxe", "Les objets dont le nom contient relay"]
    answer: 1
    explain: "Les virgules sont des ET logiques. `in` accepte une liste de valeurs, et `!clé` exige l'absence du label."
  - q: "Quel est l'avantage principal du server-side apply sur le apply classique ?"
    options: ["Il est plus rapide à taper", "Le serveur suit quel gestionnaire possède chaque champ et signale les conflits", "Il ne nécessite pas de manifeste", "Il contourne RBAC"]
    answer: 1
    explain: "Avec SSA, l'API server enregistre les managedFields : si deux outils (toi et un HPA, par exemple) veulent posséder le même champ, il y a conflit explicite au lieu d'un écrasement silencieux."
---

## Le problème : kubectl n'est qu'un client HTTP

Débutant, on retient des commandes par cœur. Puis vient le jour où il faut écrire un `PodDisruptionBudget` ou une `NetworkPolicy` dont on ne connaît pas la structure, et la page de doc n'est pas sous la main. Le déclic, c'est de comprendre que **kubectl n'est qu'un client REST** pour une API auto-documentée. Une fois ce modèle acquis, tu sais retrouver n'importe quel champ en trente secondes, ce qui fait toute la différence à l'examen CKA.

```bash
# Voir les requêtes HTTP que kubectl envoie réellement
kubectl get pods -v=6
# GET https://127.0.0.1:43123/api/v1/namespaces/default/pods?limit=500 200 OK
```

## Groupes, versions, ressources

Chaque type d'objet vit dans un **groupe** d'API, à une **version** donnée :

| apiVersion | Exemples de kind |
|---|---|
| `v1` (groupe core) | Pod, Service, ConfigMap, Secret, Namespace, PersistentVolumeClaim |
| `apps/v1` | Deployment, StatefulSet, DaemonSet, ReplicaSet |
| `batch/v1` | Job, CronJob |
| `networking.k8s.io/v1` | Ingress, NetworkPolicy, IngressClass |
| `autoscaling/v2` | HorizontalPodAutoscaler |
| `rbac.authorization.k8s.io/v1` | Role, ClusterRole, RoleBinding |
| `gateway.networking.k8s.io/v1` | Gateway, HTTPRoute (CRD à installer) |

Les versions suivent un cycle `v1alpha1` → `v1beta1` → `v1`. Une version alpha est désactivée par défaut ; une beta peut encore changer ; une version stable est garantie. Les versions obsolètes finissent par être **supprimées** : `extensions/v1beta1` pour les Ingress a disparu en 1.22, ce qui a cassé beaucoup de charts Helm.

```bash
kubectl api-versions                       # tous les groupes/versions servis
kubectl api-resources                      # noms, noms courts, namespaced ou non, kind
kubectl api-resources --namespaced=false   # ressources au niveau cluster (nodes, pv, clusterroles...)
kubectl api-resources -o wide | grep -w deployments   # verbes autorisés sur la ressource
```

Le **kind** (`Deployment`) est le type d'objet ; la **ressource** (`deployments`) est le chemin d'URL. Les noms courts (`deploy`, `svc`, `cm`, `pvc`, `sa`, `netpol`) font gagner un temps précieux.

## Anatomie d'un objet

Tout objet a la même ossature :

```yaml
apiVersion: apps/v1          # groupe/version
kind: Deployment             # type
metadata:                    # identité et méta-données
  name: relay
  namespace: lab
  labels:
    app.kubernetes.io/name: relay
  annotations:
    team: platform
spec:                        # état désiré, écrit par toi
  replicas: 2
status:                      # état observé, écrit par les contrôleurs (ne l'écris jamais)
  readyReplicas: 2
```

Le couple `namespace` + `kind` + `name` est unique. `metadata.uid` identifie une instance précise : supprime et recrée un pod du même nom, l'UID change.

## kubectl explain : la doc embarquée

```bash
kubectl explain deployment.spec.strategy
kubectl explain pod.spec.containers.livenessProbe --recursive | head -40
kubectl explain ingress --api-version=networking.k8s.io/v1
```

`explain` lit le schéma OpenAPI publié par **ton** cluster : il est donc toujours à jour, CRD comprises (`kubectl explain httproute.spec.rules` une fois Gateway API installée).

## Les verbes kubectl

| Famille | Commandes |
|---|---|
| Lire | `get`, `describe`, `logs`, `events`, `top`, `explain` |
| Créer / modifier | `create`, `apply`, `edit`, `patch`, `set image`, `scale`, `label`, `annotate` |
| Supprimer | `delete` |
| Déboguer | `exec`, `port-forward`, `debug`, `cp`, `auth can-i` |
| Déploiements | `rollout status|history|undo|restart` |

Quelques formes à connaître par cœur :

```bash
kubectl get pods -A -o wide                    # tous les namespaces, avec IP et nœud
kubectl get deploy,svc,cm -n lab               # plusieurs types d'un coup
kubectl get pods -w                            # suivre les changements
kubectl describe pod relay-7c9f-abcde          # détails + événements récents en bas
kubectl get events -n lab --sort-by=.lastTimestamp
kubectl logs deploy/relay -f --tail=50         # logs d'un pod du Deployment
kubectl exec -it relay-7c9f-abcde -- sh
kubectl port-forward svc/relay 8080:80
```

## Formats de sortie : yaml, jsonpath, custom-columns

```bash
kubectl get pod relay-7c9f-abcde -o yaml       # l'objet complet, status compris
kubectl get pods -o name                       # pod/relay-..., pratique dans les scripts

# jsonpath : extraire une valeur précise
kubectl get pod relay-7c9f-abcde -o jsonpath='{.status.podIP}'
kubectl get nodes -o jsonpath='{.items[*].status.addresses[?(@.type=="InternalIP")].address}'
kubectl get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.spec.nodeName}{"\n"}{end}'

# custom-columns : un tableau sur mesure
kubectl get pods -o custom-columns='NOM:.metadata.name,IMAGE:.spec.containers[0].image,NODE:.spec.nodeName'

# Tri
kubectl get pods --sort-by=.metadata.creationTimestamp
```

> [!TIP]
> Les questions CKA du type « écris dans /opt/answer.txt le nom des nœuds qui… » se règlent en une ligne de jsonpath. Si l'expression devient complexe, `-o json | jq` est plus lisible, mais jq n'est pas garanti dans tous les environnements.

## Générer des manifestes plutôt que les écrire

Écrire du YAML de zéro est lent et source de fautes d'indentation. Fais générer le squelette :

```bash
kubectl create deployment relay --image=ghcr.io/<pseudo>/relay:1.0.0 --replicas=3 --port=8080 \
  --dry-run=client -o yaml > relay-deploy.yaml

kubectl run debug --image=busybox:1.36 --restart=Never --dry-run=client -o yaml -- sleep 3600
kubectl create service clusterip relay --tcp=80:8080 --dry-run=client -o yaml
kubectl expose deployment relay --port=80 --target-port=8080 --dry-run=client -o yaml
kubectl create configmap relay-config --from-literal=LOG_LEVEL=info --dry-run=client -o yaml
kubectl create secret generic db --from-literal=password=change-me --dry-run=client -o yaml
kubectl create job once --image=busybox:1.36 --dry-run=client -o yaml -- echo hello
kubectl create cronjob tick --image=busybox:1.36 --schedule='*/5 * * * *' --dry-run=client -o yaml -- date
kubectl create role reader --verb=get,list --resource=pods --dry-run=client -o yaml
```

Puis édite le fichier pour ajouter ce que la commande ne sait pas exprimer (probes, ressources, volumes).

`--dry-run=server` va plus loin : la requête traverse l'authentification, l'admission et la validation du serveur sans rien persister. Utile pour tester qu'une politique Kyverno ou un quota refuserait l'objet.

```bash
kubectl apply -f relay-deploy.yaml --dry-run=server
kubectl diff -f relay-deploy.yaml          # ce qui changerait réellement
```

## Labels, sélecteurs et annotations

Les **labels** sont des paires clé-valeur courtes qui servent à **sélectionner**. Tout Kubernetes repose dessus : un Service trouve ses pods par labels, un Deployment reconnaît ses pods par labels, une NetworkPolicy cible des pods par labels.

```bash
kubectl label pod debug env=dev
kubectl label pod debug env=prod --overwrite
kubectl label pod debug env-                   # supprimer le label
kubectl get pods -l app=relay
kubectl get pods -l 'env in (dev,staging),!canary'
kubectl get pods -L app,env                    # labels en colonnes
```

Utilise les labels recommandés : `app.kubernetes.io/name`, `app.kubernetes.io/instance`, `app.kubernetes.io/version`, `app.kubernetes.io/component`, `app.kubernetes.io/part-of`, `app.kubernetes.io/managed-by`. Les outils (Helm, Argo CD, tableaux de bord) les comprennent.

Les **annotations** stockent des informations non sélectionnables, parfois longues : configuration d'un contrôleur (`nginx.ingress.kubernetes.io/...`), cause d'un déploiement (`kubernetes.io/change-cause`), commit Git, contact d'équipe.

> [!WARNING]
> Le `selector` d'un Deployment est **immuable**. Choisis-le minimal et stable (`app.kubernetes.io/name: relay`), et ne mets jamais la version dedans, sinon chaque montée de version exigerait de supprimer le Deployment.

## Impératif ou déclaratif

| Style | Exemple | Usage |
|---|---|---|
| Impératif | `kubectl create deploy`, `scale`, `set image` | Exploration, dépannage, examen |
| Déclaratif | `kubectl apply -f dossier/` | Tout ce qui va en production, versionné dans Git |

`kubectl create -f` échoue si l'objet existe ; `kubectl apply -f` crée ou met à jour. Apply classique (côté client) mémorise la dernière configuration appliquée dans l'annotation `kubectl.kubernetes.io/last-applied-configuration` et calcule un *three-way merge* entre ce fichier, l'état actuel et ta nouvelle version.

### Server-side apply

Avec `--server-side`, le calcul se fait dans l'API server, qui suit pour **chaque champ** quel *field manager* le possède (`metadata.managedFields`) :

```bash
kubectl apply --server-side -f relay-deploy.yaml
kubectl get deploy relay -o yaml --show-managed-fields | less
```

Si un autre gestionnaire possède déjà un champ que tu modifies (par exemple un HPA qui gère `replicas`), tu obtiens un **conflit explicite** au lieu d'un écrasement silencieux. Tu peux alors retirer le champ de ton manifeste ou forcer avec `--force-conflicts`. Les outils GitOps (Argo CD, Flux) s'appuient de plus en plus sur ce mécanisme.

> [!TIP]
> Un manifeste versionné ne doit pas fixer `replicas` si un HPA gère le Deployment : sinon chaque `apply` ramène le nombre de pods à la valeur du fichier.

## À retenir

- `apiVersion` = groupe/version ; `kubectl api-resources` et `kubectl explain` documentent ton cluster réel.
- Génère tes manifestes avec `--dry-run=client -o yaml`, valide-les avec `--dry-run=server` et `kubectl diff`.
- Les labels servent à sélectionner, les annotations à décrire ; le selector d'un Deployment est immuable.
- jsonpath et custom-columns extraient exactement l'information demandée.
- En production, tout passe par `apply` depuis Git ; le server-side apply rend la propriété des champs explicite.
