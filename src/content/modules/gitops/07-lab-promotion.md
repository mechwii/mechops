---
title: "Lab — Promotion dev vers prod par pull request avec ApplicationSet"
description: "Construire une chaîne de promotion complète : overlays Kustomize dev et prod, ApplicationSet, PR de mise à jour du tag ouverte par la CI de relay, puis promotion en prod par PR relue."
track: gitops
order: 7
kind: lab
level: expert
duration: 120
objectives:
  - "Restructurer relay-gitops en base et overlays dev et prod"
  - "Générer les Applications de chaque environnement avec un ApplicationSet"
  - "Faire ouvrir par la CI de relay une PR qui met à jour le tag de dev"
  - "Promouvoir en prod par une PR relue, puis revenir en arrière par un revert"
prerequisites:
  - "gitops/03-lab-argocd"
  - "gitops/04-argocd-multi-env"
  - "cicd/11-lab-release-auto"
environment:
  name: "Cluster kind mechops avec Argo CD + dépôts GitHub publics relay et relay-gitops"
  url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/"
  note: "Gratuit. Reprend le cluster et les dépôts du lab Argo CD. Un jeton GitHub à portée fine (un seul dépôt) est nécessaire pour l'écriture inter-dépôts."
tasks:
  - title: "Créer les overlays dev et prod et retirer l'ancienne Application"
  - title: "Déployer l'ApplicationSet et obtenir relay-dev et relay-prod Synced + Healthy"
  - title: "Ajouter une CI de rendu sur relay-gitops et protéger main"
  - title: "Créer le jeton GITOPS_TOKEN limité à relay-gitops"
  - title: "Ajouter à relay le job qui ouvre la PR de mise à jour de dev"
  - title: "Ajouter le workflow promote.yml qui ouvre la PR de promotion en prod"
  - title: "Dérouler le flux complet, puis un retour arrière par git revert"
quiz:
  - q: "Pourquoi la CI de relay a-t-elle besoin d'un jeton dédié plutôt que du GITHUB_TOKEN pour ouvrir la PR dans relay-gitops ?"
    options: ["Le GITHUB_TOKEN est trop lent", "Le GITHUB_TOKEN n'a de droits que sur le dépôt qui exécute le workflow", "Les PR exigent un mot de passe", "Argo CD l'exige"]
    answer: 1
    explain: "Le GITHUB_TOKEN est limité au dépôt courant. Pour écrire dans un autre dépôt, il faut un jeton à portée fine ou un jeton de GitHub App, limité à ce seul dépôt."
  - q: "Dans ce flux, qu'est-ce qui empêche un changement non relu d'arriver en production ?"
    options: ["La politique de synchronisation manuelle d'Argo CD", "La protection de branche et la revue de la PR qui modifie l'overlay prod dans relay-gitops", "Le registre GHCR", "Le cache de build"]
    answer: 1
    explain: "En GitOps, le point de contrôle est le merge dans le dépôt de configuration. Argo CD applique fidèlement ce que dit main."
  - q: "La promotion en prod copie le tag de dev au lieu de reconstruire une image. Quel principe est respecté ?"
    options: ["Fail fast", "Construire une seule fois, déployer partout : la prod reçoit exactement l'artefact testé en dev", "Idempotence du cache", "Trunk-based development"]
    answer: 1
    explain: "Le même digest circule de dev à prod. Reconstruire pour la prod produirait un artefact différent de celui qui a été validé."
sources:
  - title: "Argo CD — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/argocd/parcours/"
    author: "Stéphane Robert"
  - title: "Argo CD — Git generator"
    url: "https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Generators-Git/"
  - title: "peter-evans/create-pull-request"
    url: "https://github.com/peter-evans/create-pull-request"
  - title: "GitHub Docs — Managing your personal access tokens"
    url: "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens"
  - title: "OpenGitOps — Principles"
    url: "https://opengitops.dev/"
videos:
  - title: "Argo CD promotion environnements (recherche)"
    url: "https://www.youtube.com/results?search_query=argocd+promotion+environnements+kustomize+overlays"
    lang: fr
  - title: "GitOps environment promotion (search)"
    url: "https://www.youtube.com/results?search_query=gitops+environment+promotion+argocd+applicationset+pull+request"
    lang: en
---

## Contexte

C'est le lab qui assemble les deux pistes. À la fin, le chemin d'un changement sera entièrement automatisé et entièrement tracé :

```text
relay : PR mergée ─▶ image.yml : build, scan, push ghcr.io/<pseudo>/relay:sha-abc1234
                        └─▶ job bump-dev : PR dans relay-gitops « deploy sha-abc1234 to dev » (auto-merge)
relay-gitops : merge ─▶ Argo CD synchronise relay-dev
humain : « promote » ─▶ PR « promote sha-abc1234 to prod » ─▶ revue ─▶ merge ─▶ Argo CD synchronise relay-prod
```

Tu repars du cluster `mechops` (Argo CD installé) et du dépôt `relay-gitops` du lab Argo CD. Remplace partout `<ton-pseudo>` par ton pseudo GitHub en minuscules et `TAG` par une version publiée de ton image (par exemple `0.2.0`).

## Étape 1 — Base et overlays

Le tag d'image quitte la base pour vivre dans chaque overlay. Dans `relay-gitops`, supprime le bloc `images:` de `apps/relay/base/kustomization.yaml`, qui ne contient plus que :

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
```

Crée `apps/relay/overlays/dev/kustomization.yaml` :

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../../base
labels:
  - pairs:
      app.kubernetes.io/environment: dev
replicas:
  - name: relay
    count: 1
patches:
  - target:
      kind: Deployment
      name: relay
    patch: |-
      - op: replace
        path: /spec/template/spec/containers/0/env/0/value
        value: DEBUG
images:
  - name: ghcr.io/<ton-pseudo>/relay
    newTag: "TAG"
```

Et `apps/relay/overlays/prod/kustomization.yaml` :

```yaml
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
  - name: ghcr.io/<ton-pseudo>/relay
    newTag: "TAG"
```

Le patch JSON du dev remplace la valeur de `LOG_LEVEL` (première variable d'environnement de la base). Vérifie les rendus :

```bash
cd ~/code/relay-gitops
kubectl kustomize apps/relay/overlays/dev  | grep -E 'replicas|image:|value: DEBUG'
kubectl kustomize apps/relay/overlays/prod | grep -E 'replicas|image:'
```

Retire l'ancienne Application (son finalizer supprime aussi le namespace `relay` déployé au lab précédent) :

```bash
kubectl delete -f argocd/relay.yaml
git rm argocd/relay.yaml
```

## Étape 2 — L'ApplicationSet

Crée `argocd/appset-relay.yaml` :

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
    - git:
        repoURL: https://github.com/<ton-pseudo>/relay-gitops.git
        revision: main
        directories:
          - path: apps/relay/overlays/*
  template:
    metadata:
      name: "relay-{{.path.basename}}"
    spec:
      project: default
      source:
        repoURL: https://github.com/<ton-pseudo>/relay-gitops.git
        targetRevision: main
        path: "{{.path.path}}"
      destination:
        server: https://kubernetes.default.svc
        namespace: "relay-{{.path.basename}}"
      syncPolicy:
        automated:
          prune: true
          selfHeal: true
        syncOptions:
          - CreateNamespace=true
```

Les deux environnements sont en synchronisation automatique : le contrôle d'accès à la prod ne se fait pas dans Argo CD mais **au merge**, dans le dépôt. Commite, pousse, puis applique l'ApplicationSet (c'est la seule ressource appliquée à la main) :

```bash
git add -A
git commit -m "feat: split relay into dev and prod overlays with an ApplicationSet"
git push
kubectl apply -f argocd/appset-relay.yaml
argocd app list            # relay-dev et relay-prod
argocd app wait relay-dev relay-prod --sync --health --timeout 300
kubectl get pods -A -l app.kubernetes.io/name=relay
```

Tu dois voir un pod dans `relay-dev` et trois dans `relay-prod`.

## Étape 3 — Valider les manifestes avant le merge

Puisque tout ce qui est mergé est appliqué, `relay-gitops` a besoin de sa propre CI. Crée `.github/workflows/render.yml` :

```yaml
name: render

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  render:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
      - name: Rendu Kustomize de chaque overlay
        run: |
          set -euo pipefail
          for overlay in apps/relay/overlays/*/; do
            echo "::group::$overlay"
            kubectl kustomize "$overlay" > /dev/null
            kubectl kustomize "$overlay" | grep 'image:'
            echo "::endgroup::"
          done
```

`kubectl` est préinstallé sur les runners `ubuntu-latest`. Pousse, puis protège `main` dans *Settings → Branches* : PR obligatoire, check `render` requis, contournement interdit. Active aussi *Settings → General → Allow auto-merge*, utile pour dev.

> [!TIP]
> Dans une équipe, ajoute un fichier `.github/CODEOWNERS` contenant `apps/relay/overlays/prod/ @mon-org/sre` et coche *Require review from Code Owners* : toute modification de la prod exige alors l'approbation des SRE, tandis que dev reste en libre-service.

## Étape 4 — Un jeton limité à relay-gitops

Le `GITHUB_TOKEN` d'un workflow de `relay` n'a aucun droit sur `relay-gitops`. Crée un jeton à portée fine : *Settings (de ton compte) → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*.

- *Expiration* : 30 ou 90 jours (note la date pour le renouveler).
- *Repository access* : **Only select repositories** → `relay-gitops` uniquement.
- *Permissions* : **Contents : Read and write**, **Pull requests : Read and write**. Rien d'autre.

Copie le jeton et enregistre-le directement comme secret dans **les deux** dépôts, sans l'écrire dans un fichier :

```bash
gh secret set GITOPS_TOKEN --repo <ton-pseudo>/relay          # colle le jeton quand gh le demande
gh secret set GITOPS_TOKEN --repo <ton-pseudo>/relay-gitops
```

Les PR ouvertes avec ce jeton déclenchent normalement la CI `render`, contrairement à celles ouvertes avec un `GITHUB_TOKEN`.

> [!NOTE]
> En entreprise, on remplace ce jeton personnel par une GitHub App installée sur le seul dépôt de configuration (`actions/create-github-app-token`) : jetons d'une heure, identité de robot, pas de dépendance à un compte humain.

## Étape 5 — La CI de relay ouvre la PR de dev

Dans le dépôt `relay`, ajoute ce job à la fin de `.github/workflows/image.yml` (au même niveau que `build-scan-push`) :

```yaml
  bump-dev:
    needs: build-scan-push
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions: {}
    steps:
      - name: Tag de l'image publiée
        id: tag
        run: echo "tag=sha-${GITHUB_SHA::7}" >> "$GITHUB_OUTPUT"

      - uses: actions/checkout@v4
        with:
          repository: ${{ github.repository_owner }}/relay-gitops
          token: ${{ secrets.GITOPS_TOKEN }}
          path: gitops

      - name: Mise à jour du tag dans l'overlay dev
        env:
          TAG: ${{ steps.tag.outputs.tag }}
          IMAGE: ghcr.io/${{ github.repository }}
        run: |
          yq -i '(.images[] | select(.name == strenv(IMAGE))).newTag = strenv(TAG)' \
            gitops/apps/relay/overlays/dev/kustomization.yaml
          git -C gitops diff

      - name: Ouvrir la PR
        id: pr
        uses: peter-evans/create-pull-request@v7
        with:
          token: ${{ secrets.GITOPS_TOKEN }}
          path: gitops
          branch: bump/relay-dev
          base: main
          commit-message: "chore(dev): deploy relay ${{ steps.tag.outputs.tag }}"
          title: "chore(dev): deploy relay ${{ steps.tag.outputs.tag }}"
          body: |
            Image construite par ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
            Commit source : ${{ github.server_url }}/${{ github.repository }}/commit/${{ github.sha }}
          delete-branch: true

      - name: Auto-merge en dev
        if: steps.pr.outputs.pull-request-number != ''
        env:
          GH_TOKEN: ${{ secrets.GITOPS_TOKEN }}
        run: gh pr merge "${{ steps.pr.outputs.pull-request-number }}" --auto --squash --repo "${{ github.repository_owner }}/relay-gitops"
```

Ce qu'il faut comprendre :

- Le tag `sha-xxxxxxx` correspond exactement à celui que `metadata-action` (`type=sha`) a poussé dans le job précédent.
- `yq` (préinstallé sur les runners) modifie seulement le `newTag` de l'image visée, sans toucher au reste du fichier.
- Une branche fixe `bump/relay-dev` : si deux merges se suivent, la même PR est mise à jour au lieu d'en ouvrir deux.
- L'auto-merge attend que le check `render` passe, puis merge. Pour dev, c'est du déploiement continu.
- `permissions: {}` : ce job n'utilise pas le `GITHUB_TOKEN` du tout.

> [!IMPORTANT]
> Vérifie que `ghcr.io/${{ github.repository }}` correspond exactement au `name:` de l'image dans l'overlay (minuscules comprises), sinon `yq` ne trouve rien et la PR n'est pas créée.

## Étape 6 — Le workflow de promotion en prod

Dans `relay-gitops`, crée `.github/workflows/promote.yml` :

```yaml
name: promote

on:
  workflow_dispatch:

permissions: {}

jobs:
  promote:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          token: ${{ secrets.GITOPS_TOKEN }}

      - name: Copier le tag de dev vers prod
        id: copy
        run: |
          set -euo pipefail
          TAG=$(yq '.images[0].newTag' apps/relay/overlays/dev/kustomization.yaml)
          export TAG
          yq -i '.images[0].newTag = strenv(TAG)' apps/relay/overlays/prod/kustomization.yaml
          echo "tag=$TAG" >> "$GITHUB_OUTPUT"
          git diff

      - uses: peter-evans/create-pull-request@v7
        with:
          token: ${{ secrets.GITOPS_TOKEN }}
          branch: promote/relay-prod
          base: main
          commit-message: "chore(prod): promote relay ${{ steps.copy.outputs.tag }}"
          title: "chore(prod): promote relay ${{ steps.copy.outputs.tag }}"
          body: "Promotion en production de l'image déjà validée en dev. Relis le diff avant de merger."
          delete-branch: true
```

Livre ce workflow par une PR dans `relay-gitops` (la protection de branche l'exige), merge-la, et livre de même le changement d'`image.yml` dans `relay`.

## Étape 7 — Dérouler le flux complet

**1. Un changement dans relay.** Par exemple, ajoute une ligne au README, en PR au titre conventionnel :

```bash
cd ~/code/relay && git switch main && git pull
git switch -c docs/promotion
echo "Déployé en GitOps via relay-gitops." >> README.md
git commit -am "docs: mention GitOps deployment"
git push -u origin docs/promotion
gh pr create --fill && gh pr merge --squash --auto
```

**2. La CI construit et ouvre la PR de dev.** Suis `gh run watch` dans `relay`, puis :

```bash
gh pr list --repo <ton-pseudo>/relay-gitops --state all --limit 3
```

La PR `chore(dev): deploy relay sha-...` passe `render` puis se merge seule.

**3. Argo CD déploie en dev.**

```bash
argocd app get relay-dev --refresh
kubectl -n relay-dev port-forward svc/relay 8081:80 &
sleep 2; curl -s localhost:8081/; echo; kill %1
```

La version affichée est `sha-xxxxxxx` (le build de `main` passe ce tag à `APP_VERSION`). La prod, elle, est toujours en `TAG`.

**4. Promotion.**

```bash
gh workflow run promote.yml --repo <ton-pseudo>/relay-gitops
sleep 20
gh pr list --repo <ton-pseudo>/relay-gitops
gh pr diff <numéro> --repo <ton-pseudo>/relay-gitops     # une seule ligne : newTag de prod
gh pr merge <numéro> --squash --repo <ton-pseudo>/relay-gitops
argocd app get relay-prod --refresh
argocd app wait relay-prod --health --timeout 180
```

**5. Retour arrière.** Imagine que la nouvelle version pose problème en prod. Le rollback est un revert du commit de promotion, en PR :

```bash
cd ~/code/relay-gitops && git pull
git switch -c revert/prod
git revert --no-edit HEAD          # HEAD = le commit de promotion
git push -u origin revert/prod
gh pr create --fill && gh pr merge --squash --auto
argocd app get relay-prod --refresh
```

Après le merge, `relay-prod` revient à `TAG`, et l'historique Git raconte précisément l'incident : déploiement, promotion, retour arrière, avec auteur et horodatage.

## Vérification

```bash
# Les deux applications sont saines
argocd app list -o wide | grep relay-

# Les images déployées correspondent aux overlays
kubectl -n relay-dev  get deploy relay -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl -n relay-prod get deploy relay -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
yq '.images[0].newTag' ~/code/relay-gitops/apps/relay/overlays/*/kustomization.yaml

# L'historique du dépôt de configuration est le journal des déploiements
git -C ~/code/relay-gitops log --oneline -8
```

Les deux applications sont `Synced` et `Healthy`, chaque image correspond à son overlay, et le journal montre les commits `chore(dev): deploy`, `chore(prod): promote` puis le revert.

<details>
<summary>Dépannage : le job bump-dev ne crée pas de PR</summary>

1. `Bad credentials` ou `Resource not accessible` : le secret `GITOPS_TOKEN` est absent, expiré, ou le jeton n'a pas *Contents* et *Pull requests* en écriture sur `relay-gitops`.
2. Le log de `git diff` est vide : `yq` n'a pas trouvé l'image. Compare `IMAGE` et le `name:` de l'overlay (casse, préfixe `ghcr.io/`).
3. Le tag était déjà celui de l'overlay : rien à changer, donc pas de PR. C'est le comportement attendu.

</details>

<details>
<summary>Dépannage : l'auto-merge ne se déclenche pas</summary>

L'option *Allow auto-merge* doit être activée dans `relay-gitops`, et la branche `main` doit avoir au moins une règle de protection (sinon `gh pr merge --auto` échoue ou merge immédiatement selon les cas). Vérifie aussi que le check `render` tourne sur la PR : s'il ne démarre pas, la PR a probablement été créée avec un `GITHUB_TOKEN` au lieu du `GITOPS_TOKEN`.

</details>

<details>
<summary>Dépannage : ImagePullBackOff sur Mac Apple Silicon</summary>

Les images `sha-...` construites par la CI sont en `linux/amd64` seulement. Dans `image.yml`, ajoute `docker/setup-qemu-action@v3` avant Buildx et `platforms: linux/amd64,linux/arm64` sur la step **Build et push** (pas sur le build local de scan, qui doit rester mono-plateforme pour `load: true`). Les images publiées deviennent multi-architectures.

</details>

<details>
<summary>Solution : arborescence finale de relay-gitops</summary>

```text
relay-gitops/
├── .github/workflows/
│   ├── render.yml            CI de rendu, check requis
│   └── promote.yml           copie le tag dev vers prod et ouvre une PR
├── apps/relay/
│   ├── base/                 deployment, service, kustomization sans images
│   └── overlays/
│       ├── dev/              1 réplica, LOG_LEVEL=DEBUG, tag sha-...
│       └── prod/             3 réplicas, tag promu
└── argocd/
    └── appset-relay.yaml     générateur git sur apps/relay/overlays/*
```

Côté `relay`, `image.yml` contient `build-scan-push` puis `bump-dev`. Côté GitHub : `GITOPS_TOKEN` dans les deux dépôts, `main` de `relay-gitops` protégée avec `render` requis, auto-merge activé.

</details>

## Pour aller plus loin

- Ajoute un overlay `staging` : un dossier suffit pour que l'ApplicationSet crée `relay-staging`. Adapte `promote.yml` avec une entrée `workflow_dispatch` `from`/`to`.
- Remplace le jeton personnel par une GitHub App, et ajoute une notification Argo CD (Slack, ou statut de commit GitHub) à chaque synchronisation de `relay-prod`.
- Compare avec l'approche Flux : `ImagePolicy` et `ImageUpdateAutomation` sur l'overlay dev, PR de promotion inchangée pour la prod.
- Nettoyage : `kind delete cluster --name mechops`, et révoque le jeton `GITOPS_TOKEN` si tu n'en as plus besoin.
