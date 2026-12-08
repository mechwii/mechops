---
title: "Multi-cluster, Cluster API et Crossplane"
description: "Pourquoi et comment opérer plusieurs clusters, gérer leur cycle de vie avec Cluster API, offrir de l'infrastructure en libre-service avec les compositions Crossplane et piloter une flotte en GitOps."
track: plateforme
order: 6
kind: lesson
level: expert
duration: 45
objectives:
  - "Justifier un découpage multi-cluster et choisir un modèle de répartition"
  - "Décrire les objets de Cluster API et le rôle du cluster de management"
  - "Concevoir une API d'infrastructure avec une XRD et une composition Crossplane"
  - "Déployer sur une flotte de clusters avec un ApplicationSet Argo CD"
prerequisites:
  - "plateforme/05-kubernetes-ha-production"
sources:
  - title: "Cloud native : le parcours"
    url: "https://www.stephane-robert.info/docs/conteneurs/cloud-native/parcours/"
    author: "Stéphane Robert"
  - title: "Crossplane — Documentation"
    url: "https://docs.crossplane.io/"
  - title: "Crossplane — site officiel"
    url: "https://www.crossplane.io/"
  - title: "Cluster API — The Cluster API Book"
    url: "https://cluster-api.sigs.k8s.io/"
  - title: "Argo CD — ApplicationSet"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/"
videos:
  - title: "Crossplane explained (search)"
    url: "https://www.youtube.com/results?search_query=crossplane+compositions+explained+tutorial"
    lang: en
  - title: "Cluster API tutorial (search)"
    url: "https://www.youtube.com/results?search_query=cluster+api+kubernetes+clusterctl+tutorial"
    lang: en
  - title: "Crossplane en français (recherche)"
    url: "https://www.youtube.com/results?search_query=crossplane+kubernetes+fran%C3%A7ais"
    lang: fr
quiz:
  - q: "Dans Cluster API, où vivent les objets Cluster, MachineDeployment et KubeadmControlPlane ?"
    options: ["Dans chaque cluster de charge de travail", "Dans un cluster de management, qui crée et gère les clusters de charge de travail", "Dans etcd du cloud provider", "Dans un fichier Terraform"]
    answer: 1
    explain: "Cluster API applique le modèle des contrôleurs Kubernetes aux clusters eux-mêmes : un cluster de management réconcilie des objets qui décrivent d'autres clusters."
  - q: "Quel est le rôle d'une XRD (CompositeResourceDefinition) dans Crossplane ?"
    options: ["Installer un provider", "Définir le schéma d'une nouvelle API de plateforme (par exemple une base PostgreSQL abstraite) que les équipes consomment", "Stocker les identifiants cloud", "Remplacer le scheduler"]
    answer: 1
    explain: "La XRD définit l'API (champs, validation). La composition décrit comment la réaliser avec des ressources managées concrètes. Les équipes ne voient que l'API simplifiée."
  - q: "Quel avantage principal Crossplane a-t-il sur Terraform pour l'infrastructure en libre-service ?"
    options: ["Il est plus rapide à installer", "La réconciliation est continue : la dérive est corrigée en permanence et l'interface est l'API Kubernetes, avec son RBAC et le GitOps", "Il ne nécessite pas de credentials cloud", "Il ne supporte qu'AWS"]
    answer: 1
    explain: "Terraform converge quand on lance apply. Crossplane est un ensemble de contrôleurs qui réconcilient en continu, et ses objets se gèrent comme n'importe quelle ressource Kubernetes."
  - q: "Quand préférer plusieurs clusters plutôt qu'un gros cluster multi-namespaces ?"
    options: ["Toujours, c'est plus moderne", "Quand l'isolation forte, la réduction du rayon d'impact, la localisation des données ou des cycles de mise à jour différents l'exigent", "Jamais, un cluster suffit toujours", "Quand on a plus de 10 pods"]
    answer: 1
    explain: "Chaque cluster a un coût d'exploitation. On découpe pour des raisons précises : sécurité, conformité, régions, blast radius, équipes indépendantes."
---

## Le problème : un cluster ne suffit plus

Au début, un cluster. Puis la prod est séparée de la préprod. Puis une deuxième région pour la latence et la reprise d'activité. Puis un cluster dédié pour un client qui exige l'isolation de ses données, un autre en périphérie (*edge*) dans un entrepôt. Tu te retrouves avec quinze clusters, chacun installé un peu différemment, des versions qui divergent, et des équipes qui ouvrent un ticket pour obtenir une base de données. Il faut industrialiser **la création des clusters**, **l'infrastructure qu'on y consomme** et **le déploiement sur la flotte**.

## Pourquoi plusieurs clusters

| Motif | Exemple |
|---|---|
| Rayon d'impact | Une mise à jour ratée ou une erreur d'admin ne touche qu'un cluster |
| Isolation forte | Données de santé, client exigeant, équipes non fiables entre elles |
| Géographie | Latence, souveraineté des données, reprise après sinistre |
| Cycles de vie | Tester une version de Kubernetes sur un cluster avant les autres |
| Limites techniques | Taille d'etcd, nombre de nœuds, CIDR épuisé |

Le coût est réel : chaque cluster ajoute un control plane, des mises à jour, de la supervision, des add-ons à maintenir. Un namespace bien isolé (RBAC, NetworkPolicy, quotas, Pod Security) suffit souvent pour séparer des équipes.

Les modèles de répartition courants :

- **Par environnement** : dev, staging, prod. Le plus fréquent.
- **Répliqué** : les mêmes applications dans chaque région, derrière un DNS ou load balancer global.
- **Par service ou par équipe** : chaque domaine a ses clusters.
- **Hub and spoke** : un cluster de management central (Argo CD, Cluster API, Crossplane, supervision) pilote des clusters de charge de travail.

Pour faire communiquer des services entre clusters : DNS et load balancer global pour le trafic entrant, **Cilium Cluster Mesh** ou un mesh multi-cluster Istio pour le trafic est-ouest, et l'API **Multi-Cluster Services** (`ServiceExport`, `ServiceImport`) qui standardise l'exposition d'un service à d'autres clusters.

## Cluster API : des clusters déclaratifs

**Cluster API** (CAPI, projet Kubernetes SIG Cluster Lifecycle) gère des clusters comme des objets Kubernetes. Un **cluster de management** exécute des contrôleurs qui créent machines, control planes et réseaux chez un fournisseur d'infrastructure (AWS, Azure, OpenStack, vSphere, Proxmox, Hetzner, ou Docker pour les tests).

```text
Cluster de management
 ├── Cluster "prod-eu"              → réseau, endpoint d'API
 │    ├── KubeadmControlPlane (3)    → VM control plane + kubeadm
 │    └── MachineDeployment (5)      → MachineSet → Machine → VM worker
 └── Cluster "staging"
```

| Objet | Rôle |
|---|---|
| `Cluster` | Le cluster et ses références à l'infra et au control plane |
| `KubeadmControlPlane` | Les nœuds de control plane, leur version, leur mise à jour progressive |
| `MachineDeployment` | Un pool de workers, comme un Deployment pour des machines |
| `Machine` | Une machine individuelle |
| `*MachineTemplate` | Le gabarit propre au fournisseur (taille de VM, image) |

```bash
# Lab local : fournisseur Docker (CAPD) sur un cluster kind de management
kind create cluster --name mgmt --config kind-capd.yaml    # monte le socket Docker
clusterctl init --infrastructure docker
clusterctl generate cluster demo --flavor development \
  --kubernetes-version v1.33.0 --control-plane-machine-count 1 --worker-machine-count 2 > demo.yaml
kubectl apply -f demo.yaml
clusterctl describe cluster demo
clusterctl get kubeconfig demo > demo.kubeconfig
```

Mettre à jour un cluster revient à changer `spec.version` du `KubeadmControlPlane` puis le template des `MachineDeployment` : CAPI remplace les machines une par une (*immutable infrastructure*), plutôt que de les mettre à jour en place. Le cluster de management devient critique : sauvegarde-le (`clusterctl move` permet aussi de déplacer ses objets vers un autre cluster).

## Crossplane : l'infrastructure comme API de plateforme

Crossplane (projet CNCF) transforme un cluster Kubernetes en **plan de contrôle d'infrastructure**. Trois niveaux :

1. **Providers** : des contrôleurs qui savent piloter une API externe (AWS, GCP, Azure, Scaleway, Kubernetes, Helm, GitHub…).
2. **Managed resources** : une ressource externe représentée en Kubernetes, par exemple une instance RDS. Crossplane la réconcilie en continu : si quelqu'un modifie la base dans la console cloud, Crossplane la remet à l'état déclaré.
3. **Compositions** : l'abstraction de plateforme. Tu définis ta propre API (`PostgreSQLInstance` avec trois paramètres), et la composition traduit chaque demande en ressources concrètes (instance, sous-réseau, groupe de sécurité, secret de connexion).

### Définir l'API : la XRD

```yaml
apiVersion: apiextensions.crossplane.io/v1
kind: CompositeResourceDefinition
metadata:
  name: xpostgresqlinstances.platform.mechops.dev
spec:
  group: platform.mechops.dev
  names:
    kind: XPostgreSQLInstance
    plural: xpostgresqlinstances
  claimNames:
    kind: PostgreSQLInstance
    plural: postgresqlinstances
  versions:
    - name: v1alpha1
      served: true
      referenceable: true
      schema:
        openAPIV3Schema:
          type: object
          properties:
            spec:
              type: object
              properties:
                parameters:
                  type: object
                  properties:
                    size:
                      type: string
                      enum: [small, medium, large]
                    storageGB:
                      type: integer
                      minimum: 10
                      maximum: 500
                  required: [size]
```

### La réaliser : la composition

Les compositions récentes s'écrivent en **pipeline de fonctions**. La fonction `function-patch-and-transform` reprend le modèle classique de base + patches :

```yaml
apiVersion: apiextensions.crossplane.io/v1
kind: Composition
metadata:
  name: postgresql-aws
  labels:
    provider: aws
spec:
  compositeTypeRef:
    apiVersion: platform.mechops.dev/v1alpha1
    kind: XPostgreSQLInstance
  mode: Pipeline
  pipeline:
    - step: ressources
      functionRef:
        name: function-patch-and-transform
      input:
        apiVersion: pt.fn.crossplane.io/v1beta1
        kind: Resources
        resources:
          - name: rds
            base:
              apiVersion: rds.aws.upbound.io/v1beta1
              kind: Instance
              spec:
                forProvider:
                  region: eu-west-3
                  engine: postgres
                  instanceClass: db.t3.micro
                  allocatedStorage: 20
                  skipFinalSnapshot: true
                  autoGeneratePassword: true
                  passwordSecretRef:
                    namespace: crossplane-system
                    key: password
                writeConnectionSecretToRef:
                  namespace: crossplane-system
            patches:
              - type: FromCompositeFieldPath
                fromFieldPath: spec.parameters.storageGB
                toFieldPath: spec.forProvider.allocatedStorage
              - type: FromCompositeFieldPath
                fromFieldPath: spec.parameters.size
                toFieldPath: spec.forProvider.instanceClass
                transforms:
                  - type: map
                    map:
                      small: db.t3.micro
                      medium: db.t3.medium
                      large: db.m6g.large
```

Les champs exacts d'une ressource managée dépendent de la version du provider : vérifie-les dans sa documentation. Une équipe produit n'écrit ensuite que ceci, dans son namespace :

```yaml
apiVersion: platform.mechops.dev/v1alpha1
kind: PostgreSQLInstance
metadata:
  name: relay-db
  namespace: relay
spec:
  parameters:
    size: small
    storageGB: 20
  writeConnectionSecretToRef:
    name: relay-db-conn
```

Elle obtient une base conforme aux règles de la plateforme (chiffrement, sauvegardes, réseau privé), sans connaître AWS. Une autre composition (label `provider: scaleway`) peut réaliser **la même API** chez un autre fournisseur : c'est la portabilité au niveau de la plateforme, pas des ressources.

> [!NOTE]
> Crossplane v2 fait évoluer ce modèle : les ressources composites peuvent être directement *namespacées*, ce qui rend les *claims* facultatifs, et les compositions peuvent assembler n'importe quelle ressource Kubernetes. Les XRD `v1` avec `claimNames` restent supportées ; vérifie le modèle recommandé par la documentation de ta version.

| | Terraform / OpenTofu | Crossplane |
|---|---|---|
| Exécution | Ponctuelle (`plan`/`apply`) | Réconciliation continue |
| État | Fichier de state | Objets Kubernetes (etcd) |
| Interface pour les équipes | Modules, PR sur un dépôt | API Kubernetes, RBAC, GitOps |
| Correction de dérive | Au prochain `apply` | Automatique |
| Courbe d'apprentissage | Plus douce | Exige de maîtriser Kubernetes et les contrôleurs |

Les deux cohabitent souvent : Terraform pour le socle (comptes, réseaux, clusters de management), Crossplane pour le libre-service des équipes.

## Gérer une flotte en GitOps

Créer des clusters ne suffit pas : il faut y déployer les mêmes add-ons (cert-manager, supervision, politiques) et les applications. Avec Argo CD, un **ApplicationSet** génère une Application par cluster enregistré :

```yaml
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: socle-plateforme
  namespace: argocd
spec:
  goTemplate: true
  generators:
    - clusters:
        selector:
          matchLabels:
            env: prod
  template:
    metadata:
      name: "socle-{{ .name }}"
    spec:
      project: plateforme
      source:
        repoURL: https://github.com/<pseudo>/homelab.git
        targetRevision: main
        path: "socle/overlays/{{ index .metadata.labels \"region\" }}"
      destination:
        server: "{{ .server }}"
        namespace: socle
      syncPolicy:
        automated:
          prune: true
          selfHeal: true
        syncOptions: [CreateNamespace=true]
```

Un nouveau cluster enregistré dans Argo CD avec le label `env: prod` reçoit automatiquement son socle. Les générateurs `git`, `matrix` et `merge` permettent des combinaisons plus fines (cluster × application). Alternatives : Flux avec Kustomizations par cluster, Rancher Fleet, Open Cluster Management ou Karmada pour la planification multi-cluster.

> [!TIP]
> Le trio Cluster API + Crossplane + Argo CD dans un cluster de management forme le cœur de beaucoup de plateformes internes : un cluster de plus devient un fichier YAML dans une pull request.

## À retenir

- Plusieurs clusters pour des raisons précises (rayon d'impact, isolation, géographie, cycles de vie), pas par défaut.
- Cluster API gère des clusters comme des objets Kubernetes, depuis un cluster de management à protéger.
- Crossplane : providers, ressources managées réconciliées en continu, et compositions qui exposent une API de plateforme simple.
- Une même XRD peut être réalisée par plusieurs compositions, chez plusieurs fournisseurs.
- Les ApplicationSets Argo CD déploient socle et applications sur toute la flotte à partir des labels de cluster.
