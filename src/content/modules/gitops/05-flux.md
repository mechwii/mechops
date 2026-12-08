---
title: "Flux : la boîte à outils GitOps et sa comparaison avec Argo CD"
description: "Comprendre Flux : source, kustomize, helm et notification controllers, bootstrap sur GitHub, automatisation des mises à jour d'images, et choisir entre Flux et Argo CD."
track: gitops
order: 5
kind: lesson
level: avance
duration: 35
objectives:
  - "Décrire le rôle de chaque contrôleur Flux et des ressources associées"
  - "Amorcer un cluster avec flux bootstrap github"
  - "Déployer une application avec GitRepository, Kustomization et HelmRelease"
  - "Mettre en place l'automatisation des tags d'image et comparer Flux à Argo CD"
prerequisites:
  - "gitops/02-argocd"
sources:
  - title: "Flux CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/fluxcd/parcours/"
    author: "Stéphane Robert"
  - title: "Flux — Get started"
    url: "https://fluxcd.io/flux/get-started/"
  - title: "Flux — Components"
    url: "https://fluxcd.io/flux/components/"
  - title: "Flux — Automate image updates to Git"
    url: "https://fluxcd.io/flux/guides/image-update/"
videos:
  - title: "Flux CD tutoriel (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+fluxcd"
    channel: "Xavki"
    lang: fr
  - title: "Flux CD getting started (search)"
    url: "https://www.youtube.com/results?search_query=fluxcd+v2+getting+started+bootstrap"
    lang: en
quiz:
  - q: "Quel contrôleur Flux récupère le contenu d'un dépôt Git et le met à disposition des autres ?"
    options: ["kustomize-controller", "source-controller", "helm-controller", "notification-controller"]
    answer: 1
    explain: "Le source-controller gère GitRepository, OCIRepository, HelmRepository et Bucket. Il produit une archive (artifact) que kustomize-controller et helm-controller consomment."
  - q: "Que fait « flux bootstrap github » ?"
    options: ["Il crée un cluster sur GitHub", "Il installe Flux dans le cluster, commite ses manifestes dans un dépôt GitHub et configure Flux pour se gérer lui-même depuis ce dépôt", "Il installe Argo CD", "Il crée une GitHub Action"]
    answer: 1
    explain: "Après le bootstrap, Flux est lui-même géré en GitOps : une mise à jour de Flux est un commit dans le dossier flux-system."
  - q: "Quelle différence d'approche majeure entre l'automatisation d'images de Flux et une PR ouverte par la CI ?"
    options: ["Aucune", "Flux scanne le registre et commite lui-même le nouveau tag dans Git selon une politique (semver, regex) ; la CI, elle, pousse un changement après le build", "Flux modifie le cluster sans passer par Git", "La CI ne peut pas modifier Git"]
    answer: 1
    explain: "image-reflector-controller lit les tags, ImagePolicy choisit le bon, image-automation-controller écrit le commit. Git reste la source de vérité dans les deux cas."
---

## Le problème de départ

Argo CD n'est pas le seul outil GitOps diplômé de la CNCF. **Flux**, créé par Weaveworks (l'entreprise qui a inventé le terme GitOps), est l'autre référence. Sa philosophie diffère : pas d'interface centrale ni de serveur d'API, mais un ensemble de contrôleurs Kubernetes spécialisés, pilotés uniquement par des ressources personnalisées. Tu le rencontreras souvent, notamment dans les plateformes construites « tout en CRD » et dans des distributions comme celles des fournisseurs cloud.

## Les contrôleurs

Flux, c'est le **GitOps Toolkit** : des contrôleurs indépendants qui coopèrent via des ressources.

| Contrôleur | Ressources | Rôle |
|---|---|---|
| source-controller | `GitRepository`, `OCIRepository`, `HelmRepository`, `HelmChart`, `Bucket` | Récupère les sources, vérifie leur intégrité (et leur signature), produit une archive versionnée |
| kustomize-controller | `Kustomization` (Flux) | Rend avec Kustomize et applique les manifestes d'une source, gère prune, santé, dépendances, déchiffrement SOPS |
| helm-controller | `HelmRelease` | Installe et met à jour des charts Helm de façon déclarative, avec tests et rollback |
| notification-controller | `Provider`, `Alert`, `Receiver` | Envoie des événements (Slack, Teams, statut de commit GitHub) et reçoit des webhooks |
| image-reflector-controller | `ImageRepository`, `ImagePolicy` | Scanne les tags d'un registre et sélectionne le plus récent selon une politique |
| image-automation-controller | `ImageUpdateAutomation` | Écrit dans Git les nouveaux tags sélectionnés |

```text
GitRepository ──artefact──▶ Kustomization ──apply──▶ cluster
HelmRepository ─▶ HelmChart ─▶ HelmRelease ──helm upgrade──▶ cluster
ImageRepository ─▶ ImagePolicy ─▶ ImageUpdateAutomation ──commit──▶ Git
```

> [!WARNING]
> Ne confonds pas la `Kustomization` de Flux (`kustomize.toolkit.fluxcd.io`, une ressource du cluster qui dit « applique ce dossier de cette source ») avec le fichier `kustomization.yaml` de Kustomize (`kustomize.config.k8s.io`, qui décrit comment assembler des manifestes). Les deux cohabitent souvent dans le même dépôt.

## Bootstrap

La CLI `flux` vérifie les prérequis, installe les contrôleurs, et surtout configure Flux pour qu'il **se gère lui-même** depuis Git :

```bash
flux check --pre
export GITHUB_TOKEN=<jeton personnel à portée limitée>
flux bootstrap github \
  --owner=<ton-pseudo> \
  --repository=fleet-infra \
  --branch=main \
  --path=./clusters/kind-mechops \
  --personal
```

La commande crée le dépôt s'il n'existe pas, y commite `clusters/kind-mechops/flux-system/` (les manifestes de Flux, un `GitRepository` et une `Kustomization` pointant sur ce dossier), ajoute une clé de déploiement en lecture seule au dépôt, puis installe le tout. Désormais, tout fichier ajouté sous `clusters/kind-mechops/` est appliqué, et mettre à jour Flux revient à relancer le bootstrap avec une nouvelle version de la CLI, qui commite les nouveaux manifestes.

```bash
flux get all -A                 # état de toutes les ressources Flux
flux logs --level=error
```

## Déployer relay avec Flux

Deux ressources suffisent : une source et une Kustomization. On peut les générer avec la CLI (`--export` écrit le YAML au lieu de l'appliquer, pour le commiter) :

```bash
flux create source git relay-gitops \
  --url=https://github.com/<ton-pseudo>/relay-gitops \
  --branch=main --interval=1m --export > clusters/kind-mechops/relay-source.yaml

flux create kustomization relay \
  --source=GitRepository/relay-gitops \
  --path=./apps/relay/overlays/dev \
  --target-namespace=relay-dev \
  --prune=true --wait=true --interval=10m \
  --export > clusters/kind-mechops/relay-kustomization.yaml
```

Le résultat, à commiter :

```yaml
apiVersion: source.toolkit.fluxcd.io/v1
kind: GitRepository
metadata:
  name: relay-gitops
  namespace: flux-system
spec:
  interval: 1m
  url: https://github.com/<ton-pseudo>/relay-gitops
  ref:
    branch: main
---
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: relay
  namespace: flux-system
spec:
  interval: 10m
  sourceRef:
    kind: GitRepository
    name: relay-gitops
  path: ./apps/relay/overlays/dev
  targetNamespace: relay-dev
  prune: true
  wait: true
  timeout: 3m
```

Le namespace cible doit exister : ajoute un manifeste `Namespace` dans le dépôt (Flux n'a pas d'équivalent direct de `CreateNamespace=true`). Les `Kustomization` peuvent dépendre les unes des autres (`dependsOn`) : l'infrastructure (CRD, ingress, cert-manager) avant les applications. La dérive est corrigée à chaque `interval`, ce qui joue le rôle du self-heal d'Argo CD ; `flux reconcile kustomization relay --with-source` force une réconciliation immédiate, et `flux suspend` / `flux resume` la mettent en pause.

## Helm avec Flux

```yaml
apiVersion: source.toolkit.fluxcd.io/v1
kind: HelmRepository
metadata:
  name: podinfo
  namespace: flux-system
spec:
  interval: 1h
  url: https://stefanprodan.github.io/podinfo
---
apiVersion: helm.toolkit.fluxcd.io/v2
kind: HelmRelease
metadata:
  name: podinfo
  namespace: flux-system
spec:
  interval: 10m
  targetNamespace: demo
  install:
    createNamespace: true
  chart:
    spec:
      chart: podinfo
      version: "6.x"
      sourceRef:
        kind: HelmRepository
        name: podinfo
  values:
    replicaCount: 2
  upgrade:
    remediation:
      retries: 3        # rollback Helm si la mise à jour échoue
```

Différence notable avec Argo CD : Flux utilise réellement Helm (`helm list` voit la release, les hooks Helm s'exécutent), alors qu'Argo CD fait un `helm template` puis applique les manifestes lui-même.

## Automatiser les mises à jour d'images

Flux peut surveiller le registre et commiter lui-même le nouveau tag. Il faut installer les contrôleurs d'image (`--components-extra=image-reflector-controller,image-automation-controller` au bootstrap), puis :

```yaml
apiVersion: image.toolkit.fluxcd.io/v1beta2
kind: ImageRepository
metadata:
  name: relay
  namespace: flux-system
spec:
  image: ghcr.io/<ton-pseudo>/relay
  interval: 5m
---
apiVersion: image.toolkit.fluxcd.io/v1beta2
kind: ImagePolicy
metadata:
  name: relay
  namespace: flux-system
spec:
  imageRepositoryRef:
    name: relay
  policy:
    semver:
      range: ">=0.1.0 <1.0.0"
---
apiVersion: image.toolkit.fluxcd.io/v1beta2
kind: ImageUpdateAutomation
metadata:
  name: relay
  namespace: flux-system
spec:
  interval: 30m
  sourceRef:
    kind: GitRepository
    name: relay-gitops
  git:
    checkout:
      ref: { branch: main }
    commit:
      author: { name: fluxbot, email: fluxbot@users.noreply.github.com }
      messageTemplate: "chore: update relay image"
    push:
      branch: main
  update:
    path: ./apps/relay/overlays/dev
    strategy: Setters
```

Dans le `kustomization.yaml` de l'overlay, un **marqueur** indique où écrire :

```yaml
images:
  - name: ghcr.io/<ton-pseudo>/relay
    newTag: "0.2.0" # {"$imagepolicy": "flux-system:relay:tag"}
```

> [!NOTE]
> Selon ta version de Flux, ces API d'image sont servies en `v1beta2` ou en `v1` (passées en version stable dans les versions récentes). `kubectl api-resources --api-group=image.toolkit.fluxcd.io` te dit lesquelles ton cluster connaît. Pour écrire dans Git, la clé de déploiement du `GitRepository` doit avoir les droits en écriture, ou il faut pousser vers une branche dédiée (`push.branch`) et ouvrir une PR.

## Flux ou Argo CD ?

| Critère | Argo CD | Flux |
|---|---|---|
| Interface | Interface web riche, intégrée | Pas d'UI native (CLI, tableaux de bord tiers comme Headlamp ou Weave GitOps) |
| Modèle | Serveur central + CRD `Application` | Contrôleurs indépendants, tout en CRD |
| Multi-cluster | Une instance pilote plusieurs clusters (hub) | Généralement une instance par cluster |
| Multi-tenant | AppProjects + RBAC propre à Argo CD | RBAC Kubernetes natif, impersonation de comptes de service |
| Helm | Rendu `helm template`, appliqué par Argo CD | Vraies releases Helm |
| Mise à jour d'images | Argo CD Image Updater (projet séparé) | Contrôleurs intégrés |
| Secrets SOPS | Via plugin (KSOPS, CMP) | Natif dans `Kustomization` |
| Courbe d'apprentissage | Douce grâce à l'UI | Plus abrupte, très « Kubernetes natif » |

En pratique : Argo CD séduit les équipes qui veulent de la visibilité et un point de contrôle central pour plusieurs clusters ; Flux séduit les plateformes qui veulent tout exprimer en CRD, un agent léger par cluster et une intégration Helm et SOPS native. Les deux respectent les principes OpenGitOps ; maîtriser l'un rend l'autre facile à apprendre.

## À retenir

- Flux = source-controller, kustomize-controller, helm-controller, notification-controller, plus deux contrôleurs d'images optionnels.
- `flux bootstrap github` installe Flux et le fait se gérer lui-même depuis un dossier du dépôt.
- `GitRepository` + `Kustomization` (Flux) déploient un dossier ; `HelmRepository` + `HelmRelease` déploient un chart via Helm.
- L'automatisation d'images scanne le registre, choisit un tag selon une politique et le commite dans Git.
- Argo CD pour l'UI et le pilotage centralisé, Flux pour le tout-CRD et l'intégration Helm/SOPS native.
