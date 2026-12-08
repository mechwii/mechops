---
title: "Argo CD multi-environnements : app of apps, ApplicationSets et overlays"
description: "Passer d'une application à une flotte : app of apps, ApplicationSets (générateurs git, list, cluster), overlays Kustomize dev, staging et prod, projets et RBAC Argo CD."
track: gitops
order: 4
kind: lesson
level: avance
duration: 40
objectives:
  - "Amorcer tout un cluster avec une application racine (app of apps)"
  - "Générer des Applications avec les générateurs git, list et cluster"
  - "Structurer des overlays Kustomize par environnement"
  - "Cloisonner équipes et environnements avec AppProjects et RBAC"
prerequisites:
  - "gitops/03-lab-argocd"
sources:
  - title: "Argo CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/argocd/parcours/"
    author: "Stéphane Robert"
  - title: "Argo CD — Cluster bootstrapping (app of apps)"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/cluster-bootstrapping/"
  - title: "Argo CD — Generators (ApplicationSet)"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Generators/"
  - title: "Argo CD — Projects"
    url: "https://argo-cd.readthedocs.io/en/stable/user-guide/projects/"
  - title: "Argo CD — RBAC configuration"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/rbac/"
videos:
  - title: "Argo CD ApplicationSet (recherche)"
    url: "https://www.youtube.com/results?search_query=argocd+applicationset+tutoriel"
    lang: fr
  - title: "Argo CD ApplicationSets and app of apps (search)"
    url: "https://www.youtube.com/results?search_query=argocd+applicationset+app+of+apps+kustomize+overlays"
    lang: en
quiz:
  - q: "Avec un générateur git « directories: apps/relay/overlays/* », que se passe-t-il quand tu ajoutes un dossier overlays/staging ?"
    options: ["Rien tant que tu n'as pas créé l'Application à la main", "L'ApplicationSet génère automatiquement une Application relay-staging", "Argo CD supprime les autres environnements", "Il faut redémarrer le contrôleur"]
    answer: 1
    explain: "Chaque dossier correspondant au motif produit un jeu de paramètres, donc une Application. Ajouter un environnement devient un simple commit."
  - q: "Quel est l'intérêt d'un AppProject restrictif plutôt que le projet default ?"
    options: ["Il accélère la synchronisation", "Il limite les dépôts sources, les clusters et namespaces de destination et les types de ressources qu'une équipe peut déployer", "Il chiffre les secrets", "Il est obligatoire pour Kustomize"]
    answer: 1
    explain: "Le projet default autorise tout. Un AppProject est une frontière : sans lui, une Application d'équipe pourrait déployer un ClusterRole ou viser un autre namespace."
  - q: "Pourquoi préférer des overlays par dossier à des branches dev/staging/prod ?"
    options: ["Les branches ne sont pas supportées par Argo CD", "Les différences entre environnements restent visibles dans un seul commit, et la promotion est une PR lisible au lieu d'un merge de branches qui divergent", "Les dossiers sont plus rapides à cloner", "Aucune raison"]
    answer: 1
    explain: "Les branches d'environnement accumulent des divergences et rendent les merges risqués. Les overlays rendent chaque différence explicite et relisible."
---

## Le problème de départ

Une application dans un cluster, c'est le lab précédent. La réalité, c'est dix services, trois environnements (dev, staging, prod), parfois plusieurs clusters, et plusieurs équipes qui ne doivent pas se marcher dessus. Écrire et appliquer à la main trente objets `Application` ne tient pas. Argo CD propose trois outils pour passer à l'échelle : l'application racine (*app of apps*), les **ApplicationSets**, et les **projets** avec leur RBAC. Côté manifestes, Kustomize gère les différences entre environnements.

## Overlays Kustomize par environnement

La base contient ce qui est commun ; chaque overlay ne décrit que ses différences :

```text
apps/relay/
├── base/
│   ├── deployment.yaml
│   ├── service.yaml
│   └── kustomization.yaml
└── overlays/
    ├── dev/
    │   └── kustomization.yaml      tag sha-xxxxxxx, 1 réplica, LOG_LEVEL=DEBUG
    ├── staging/
    │   └── kustomization.yaml      tag 0.3.0-rc.1, 2 réplicas
    └── prod/
        ├── kustomization.yaml      tag 0.2.0, 3 réplicas
        └── resources-patch.yaml    limites mémoire plus hautes
```

```yaml
# apps/relay/overlays/prod/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../../base
labels:
  - pairs:
      app.kubernetes.io/environment: prod
replicas:
  - name: relay
    count: 3
images:
  - name: ghcr.io/mon-pseudo/relay
    newTag: "0.2.0"
patches:
  - path: resources-patch.yaml
    target:
      kind: Deployment
      name: relay
```

Avec cette structure, `git diff` entre deux overlays montre exactement ce qui distingue la prod du dev, et `kubectl kustomize apps/relay/overlays/prod` donne le rendu final avant tout merge. Valide ce rendu en CI (par exemple avec `kubeconform`) pour ne jamais merger un overlay cassé.

> [!TIP]
> Garde le namespace hors de la base et laisse l'`Application` (ou l'overlay) le fixer. La même base peut alors être déployée dans `relay-dev` et `relay-prod` sans duplication.

## App of apps : amorcer un cluster

Dans le lab précédent, tu as appliqué l'Application à la main. Avec dix applications, on crée **une application racine** dont la source est un dossier contenant d'autres `Application` :

```text
relay-gitops/
├── argocd/
│   ├── root.yaml            ← la seule ressource appliquée à la main
│   └── apps/
│       ├── relay.yaml
│       ├── monitoring.yaml
│       └── ingress-nginx.yaml
```

```yaml
# argocd/root.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: root
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/mon-pseudo/relay-gitops.git
    targetRevision: main
    path: argocd/apps
  destination:
    server: https://kubernetes.default.svc
    namespace: argocd
  syncPolicy:
    automated: { prune: true, selfHeal: true }
```

Ajouter une application = ajouter un fichier dans `argocd/apps/` et merger. Reconstruire un cluster = installer Argo CD puis appliquer `root.yaml`. Les sync waves sur les Applications enfants ordonnent le démarrage (par exemple le contrôleur d'ingress et cert-manager avant les applications).

## ApplicationSets : générer des Applications

L'app of apps impose d'écrire chaque Application. Quand elles se ressemblent toutes (un service, plusieurs environnements ; ou un service, plusieurs clusters), un **ApplicationSet** les génère à partir d'un modèle et d'un **générateur** qui produit des jeux de paramètres.

### Générateur list

Les valeurs sont écrites en dur. Simple et explicite :

```yaml
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: relay
  namespace: argocd
spec:
  goTemplate: true
  goTemplateOptions: ["missingkey=error"]
  generators:
    - list:
        elements:
          - env: dev
            autoSync: "true"
          - env: prod
            autoSync: "false"
  template:
    metadata:
      name: "relay-{{.env}}"
    spec:
      project: relay
      source:
        repoURL: https://github.com/mon-pseudo/relay-gitops.git
        targetRevision: main
        path: "apps/relay/overlays/{{.env}}"
      destination:
        server: https://kubernetes.default.svc
        namespace: "relay-{{.env}}"
      syncPolicy:
        syncOptions: [CreateNamespace=true]
```

### Générateur git

Les paramètres viennent du dépôt lui-même : un dossier ou un fichier par élément.

```yaml
  generators:
    - git:
        repoURL: https://github.com/mon-pseudo/relay-gitops.git
        revision: main
        directories:
          - path: apps/relay/overlays/*
  template:
    metadata:
      name: "relay-{{.path.basename}}"
    spec:
      source:
        path: "{{.path.path}}"
      destination:
        namespace: "relay-{{.path.basename}}"
      # ...
```

Ajouter `overlays/staging/` crée l'Application `relay-staging` ; supprimer le dossier supprime l'Application (et, selon la politique, ses ressources). La variante `files:` lit des fichiers JSON ou YAML (`config.json` par environnement) dont les clés deviennent des paramètres.

### Générateur cluster

Il produit un élément par cluster enregistré dans Argo CD, filtrable par labels : idéal pour déployer un même socle (monitoring, politiques) sur toute une flotte.

```yaml
  generators:
    - clusters:
        selector:
          matchLabels:
            env: prod
  template:
    metadata:
      name: "monitoring-{{.name}}"
    spec:
      destination:
        server: "{{.server}}"
        namespace: monitoring
      # ...
```

Les générateurs se combinent avec `matrix` (produit cartésien, par exemple chaque service sur chaque cluster) et `merge`. D'autres générateurs existent : `pullRequest` (un environnement éphémère par PR ouverte), `scmProvider` (un élément par dépôt d'une organisation).

> [!WARNING]
> Un ApplicationSet possède les Applications qu'il génère. Une erreur de motif (un `*` mal placé) peut supprimer des Applications en production. Utilise `goTemplateOptions: ["missingkey=error"]`, relis les PR qui touchent aux ApplicationSets, et envisage `spec.syncPolicy.preserveResourcesOnDeletion: true` pour que la suppression d'une Application générée ne supprime pas les ressources du cluster.

Une politique différente par environnement (auto-sync en dev, synchronisation manuelle en prod) s'exprime avec `templatePatch`, ou plus simplement avec deux ApplicationSets distincts.

## Projets : des frontières

Un **AppProject** définit ce que les Applications qui lui appartiennent ont le droit de faire :

```yaml
apiVersion: argoproj.io/v1alpha1
kind: AppProject
metadata:
  name: relay
  namespace: argocd
spec:
  description: "Équipe relay"
  sourceRepos:
    - https://github.com/mon-pseudo/relay-gitops.git
  destinations:
    - server: https://kubernetes.default.svc
      namespace: "relay-*"
  clusterResourceWhitelist: []          # aucune ressource de niveau cluster
  namespaceResourceBlacklist:
    - group: ""
      kind: ResourceQuota               # les quotas restent gérés par la plateforme
  roles:
    - name: deployer
      policies:
        - p, proj:relay:deployer, applications, sync, relay/*, allow
        - p, proj:relay:deployer, applications, get, relay/*, allow
```

Le projet `default` autorise tous les dépôts, toutes les destinations et toutes les ressources : il convient à un lab, pas à une plateforme partagée. Les projets peuvent aussi définir des **fenêtres de synchronisation** (`syncWindows`), par exemple interdire les synchronisations automatiques en prod le vendredi après 16 h.

## RBAC

Le RBAC global se configure dans la ConfigMap `argocd-rbac-cm`, avec une syntaxe proche de Casbin :

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: argocd-rbac-cm
  namespace: argocd
data:
  policy.default: role:readonly
  policy.csv: |
    p, role:relay-dev, applications, *, relay/relay-dev, allow
    p, role:relay-dev, applications, get, relay/*, allow
    p, role:relay-ops, applications, *, relay/*, allow
    g, mon-org:relay-devs, role:relay-dev
    g, mon-org:sre, role:relay-ops
```

Les lignes `g` associent des groupes issus du SSO (équipes GitHub via Dex, groupes OIDC) à des rôles. Ici, les développeurs ont tous les droits sur `relay-dev` et la lecture ailleurs ; les SRE gèrent toutes les applications du projet. Teste une politique avant de la déployer avec `argocd admin settings rbac can role:relay-dev sync applications relay/relay-prod --policy-file policy.csv`.

Rappelle-toi que dans un modèle GitOps, **le vrai contrôle d'accès à la production est la protection de branche** du dépôt de configuration : qui peut merger dans `apps/relay/overlays/prod` décide de ce qui tourne. Un fichier `CODEOWNERS` qui exige la revue de l'équipe SRE sur ce dossier vaut souvent plus que des droits de synchronisation dans l'interface.

## À retenir

- Base Kustomize commune et un overlay par environnement : les différences sont explicites et la promotion devient une PR.
- L'app of apps amorce un cluster avec une seule ressource appliquée à la main.
- Les ApplicationSets génèrent des Applications : `list` (explicite), `git` (un dossier par environnement), `cluster` (une flotte).
- Les AppProjects bornent dépôts, destinations et types de ressources ; le projet `default` ne convient pas en production partagée.
- RBAC Argo CD + protection de branche et CODEOWNERS sur le dépôt de configuration contrôlent qui change la prod.
