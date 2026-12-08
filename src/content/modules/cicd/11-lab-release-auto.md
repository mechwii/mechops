---
title: "Lab — Releases automatiques de relay avec release-please"
description: "Mettre en place release-please sur relay : Conventional Commits, PR de release avec changelog, tag et GitHub Release automatiques, puis image GHCR taguée avec la version."
track: cicd
order: 11
kind: lab
level: avance
duration: 75
objectives:
  - "Configurer release-please en mode manifest sur un dépôt existant"
  - "Faire respecter les Conventional Commits par le squash merge"
  - "Publier l'image correspondant à chaque release dans le même workflow"
  - "Contourner la limite des événements créés par le GITHUB_TOKEN"
prerequisites:
  - "cicd/06-lab-build-push-ghcr"
  - "cicd/10-versioning-releases"
environment:
  name: "GitHub Actions sur ton dépôt public relay"
  url: "https://github.com/googleapis/release-please-action"
  note: "Gratuit. Il faut avoir terminé le lab GHCR (workflow image.yml et tag v0.1.0)."
tasks:
  - title: "Régler le dépôt : squash merge, titre de PR, Actions autorisées à créer des PR"
  - title: "Créer la GitHub Release v0.1.0 qui sert de point de départ"
  - title: "Ajouter release-please-config.json et .release-please-manifest.json"
  - title: "Écrire release.yml : release-please puis publication de l'image"
  - title: "Merger une PR feat et une PR docs, observer la PR de release"
  - title: "Merger la PR de release et vérifier tag, release, changelog et image 0.2.0"
quiz:
  - q: "Pourquoi l'image est-elle construite dans release.yml et non par image.yml sur le tag ?"
    options: ["Parce que image.yml ne sait pas lire les tags", "Parce qu'un tag créé avec le GITHUB_TOKEN ne déclenche pas d'autre workflow", "Pour consommer plus de minutes", "Parce que release-please l'exige"]
    answer: 1
    explain: "GitHub ne déclenche pas de workflow sur des événements produits par le GITHUB_TOKEN (hors workflow_dispatch et repository_dispatch), pour éviter les boucles."
  - q: "Après deux PR « feat » et une PR « docs » mergées depuis 0.1.0, quelle version propose la PR de release ?"
    options: ["0.1.1", "0.2.0", "0.3.0", "1.0.0"]
    answer: 1
    explain: "Les feat regroupés depuis la dernière release donnent un seul incrément MINEUR. docs n'a pas d'effet. Une seule release regroupe tous les changements."
  - q: "Les checks lint et test ne tournent pas sur la PR de release. Pourquoi ?"
    options: ["release-please désactive la CI", "La PR a été créée et mise à jour avec le GITHUB_TOKEN, ce qui ne déclenche pas l'événement pull_request", "Les fichiers JSON ne sont pas testables", "La branche est protégée"]
    answer: 1
    explain: "Même règle anti-boucle. Fermer puis rouvrir la PR à la main déclenche la CI ; la solution durable est un jeton de GitHub App."
sources:
  - title: "GitHub Actions — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/github/parcours/"
    author: "Stéphane Robert"
  - title: "release-please-action"
    url: "https://github.com/googleapis/release-please-action"
  - title: "release-please — manifest releaser"
    url: "https://github.com/googleapis/release-please/blob/main/docs/manifest-releaser.md"
  - title: "GitHub Docs — Triggering a workflow from a workflow"
    url: "https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/triggering-a-workflow#triggering-a-workflow-from-a-workflow"
videos:
  - title: "release-please tutorial (search)"
    url: "https://www.youtube.com/results?search_query=release-please+github+action+tutorial"
    lang: en
  - title: "Conventional commits (recherche)"
    url: "https://www.youtube.com/results?search_query=conventional+commits+explication"
    lang: fr
---

## Contexte

Jusqu'ici, tu publies une version de `relay` en créant un tag à la main. Tu vas confier ce travail à **release-please** : il lit les messages de commit de `main`, tient à jour une PR de release (avec le `CHANGELOG.md` et le numéro de version calculé), et, quand tu la merges, crée le tag et la GitHub Release. Dans la foulée, le même workflow construit et pousse l'image `ghcr.io/<ton-pseudo>/relay:<version>`.

```text
PR feat ──merge──▶ main ──▶ release.yml : release-please met à jour la PR « release 0.2.0 »
PR docs ──merge──▶ main ──▶ release.yml : la PR de release s'enrichit (version inchangée)
PR de release ──merge──▶ main ──▶ release.yml : tag v0.2.0 + GitHub Release
                                               └──▶ job publish-image : relay:0.2.0, 0.2, latest
```

## Étape 1 — Régler le dépôt

Dans *Settings → General → Pull Requests* :

- décoche **Allow merge commits** et **Allow rebase merging**, garde **Allow squash merging** ;
- dans la liste de squash, choisis **Default to pull request title** (ou *Pull request title and description*).

Ainsi, chaque PR devient **un** commit sur `main` dont le message est le titre de la PR. Il suffit que le titre soit conventionnel.

Dans *Settings → Actions → General → Workflow permissions*, coche **Allow GitHub Actions to create and approve pull requests**. Sans ce réglage, release-please ne peut pas ouvrir sa PR.

## Étape 2 — Le point de départ v0.1.0

Le lab GHCR a créé le tag `v0.1.0`. Donne-lui une GitHub Release : release-please s'en sert pour savoir où commence la prochaine version.

```bash
cd ~/code/relay
git switch main && git pull
gh release create v0.1.0 --title "v0.1.0" --notes "Première version publiée."
gh release list
```

## Étape 3 — La configuration release-please

Crée `release-please-config.json` à la racine :

```json
{
  "$schema": "https://raw.githubusercontent.com/googleapis/release-please/main/schemas/config.json",
  "release-type": "simple",
  "include-component-in-tag": false,
  "bump-minor-pre-major": true,
  "packages": {
    ".": {
      "package-name": "relay",
      "changelog-path": "CHANGELOG.md"
    }
  }
}
```

Et `.release-please-manifest.json`, qui mémorise la version courante :

```json
{
  ".": "0.1.0"
}
```

- `release-type: simple` : le type le plus générique ; release-please tient la version dans `version.txt` et le changelog dans `CHANGELOG.md`.
- `include-component-in-tag: false` : les tags restent de la forme `v0.2.0` (et non `relay-v0.2.0`), cohérents avec ton tag existant.
- `bump-minor-pre-major: true` : tant que tu es en 0.x, une rupture (`feat!`) incrémente le MINEUR au lieu de passer en 1.0.0. Le passage en 1.0.0 sera une décision consciente.

## Étape 4 — Le workflow release.yml

Crée `.github/workflows/release.yml` :

```yaml
name: release

on:
  push:
    branches: [main]

permissions: {}

concurrency:
  group: release
  cancel-in-progress: false

jobs:
  release-please:
    runs-on: ubuntu-latest
    permissions:
      contents: write          # tag, release, commit du changelog sur la branche de release
      pull-requests: write     # ouvrir et mettre à jour la PR de release
    outputs:
      release_created: ${{ steps.rp.outputs.release_created }}
      tag_name: ${{ steps.rp.outputs.tag_name }}
      version: ${{ steps.rp.outputs.version }}
    steps:
      - id: rp
        uses: googleapis/release-please-action@v4
        with:
          config-file: release-please-config.json
          manifest-file: .release-please-manifest.json

  publish-image:
    needs: release-please
    if: needs.release-please.outputs.release_created == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ needs.release-please.outputs.tag_name }}

      - id: meta
        uses: docker/metadata-action@v5
        with:
          images: ghcr.io/${{ github.repository }}
          tags: |
            type=semver,pattern={{version}},value=${{ needs.release-please.outputs.tag_name }}
            type=semver,pattern={{major}}.{{minor}},value=${{ needs.release-please.outputs.tag_name }}
            type=raw,value=latest

      - uses: docker/setup-buildx-action@v3

      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          build-args: APP_VERSION=${{ needs.release-please.outputs.version }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

Lis-le attentivement :

- Le job `release-please` tourne à chaque push sur `main`. La plupart du temps il met juste à jour la PR de release ; quand c'est la PR de release qui vient d'être mergée, il crée le tag et la release, et `release_created` vaut `true`.
- `publish-image` ne tourne que dans ce dernier cas, sur le **commit tagué**, et passe la version à `APP_VERSION`.
- `value=` force metadata-action à calculer les tags semver à partir du nom du tag, puisque l'événement est un push de branche et non de tag.

> [!IMPORTANT]
> Pourquoi ne pas laisser `image.yml` réagir au tag `v0.2.0` ? Parce que ce tag est créé avec le `GITHUB_TOKEN`, et qu'un événement produit par ce jeton **ne déclenche aucun autre workflow**. La publication doit donc vivre dans le workflow qui crée la release.

## Étape 5 — Clarifier les rôles avec image.yml

Désormais, `release.yml` est le seul à produire les tags de version et `latest`. Dans `.github/workflows/image.yml`, retire le déclencheur `tags` et la ligne `latest` :

```yaml
on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:
# ...
          tags: |
            type=ref,event=pr
            type=sha
```

`image.yml` continue de produire une image `sha-xxxxxxx` par commit de `main` (utile pour un environnement de dev, comme tu le verras en GitOps). Livre tout cela dans une PR au titre conventionnel :

```bash
git switch -c ci/release-please
git add release-please-config.json .release-please-manifest.json .github/workflows/
git commit -m "ci: automate releases with release-please"
git push -u origin ci/release-please
gh pr create --title "ci: automate releases with release-please" --body "Mise en place de release-please."
```

Attends la CI verte, puis merge en squash (`gh pr merge --squash --delete-branch`). Le premier run de `release.yml` démarre : comme `ci:` ne déclenche aucune version, aucune PR de release n'est ouverte pour l'instant.

## Étape 6 — Produire des changements

Une fonctionnalité réelle : un `HEALTHCHECK` dans l'image. Ajoute ces lignes au Dockerfile, juste avant `CMD` (l'image slim n'a pas `curl`, on utilise Python) :

```dockerfile
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2)" || exit 1
```

```bash
git switch main && git pull
git switch -c feat/healthcheck
git commit -am "feat(docker): add container healthcheck"
git push -u origin feat/healthcheck
gh pr create --title "feat(docker): add container healthcheck" --body "Healthcheck sur /healthz."
```

Merge-la (squash) une fois la CI verte. Puis une PR de documentation :

```bash
git switch main && git pull
git switch -c docs/release
printf "\n## Releases\n\nLes versions sont publiées par release-please à partir des Conventional Commits.\n" >> README.md
git commit -am "docs: explain release process"
git push -u origin docs/release
gh pr create --title "docs: explain release process" --body "Doc du processus de release."
```

Merge-la aussi. Ouvre l'onglet *Pull requests* : release-please a ouvert une PR **chore(main): release 0.2.0**. Lis son contenu : `CHANGELOG.md` avec une section *Features*, `version.txt` à `0.2.0`, et le manifest mis à jour.

## Étape 7 — Débloquer la CI de la PR de release et la merger

Comme cette PR a été créée par le `GITHUB_TOKEN`, les workflows `ci` et `image` ne s'y sont pas déclenchés, et ta protection de branche bloque le merge. Ferme puis rouvre la PR : la réouverture, faite par toi, déclenche la CI.

```bash
gh pr list --label "autorelease: pending"
gh pr close <numéro> && gh pr reopen <numéro>
gh pr checks <numéro> --watch
gh pr merge <numéro> --squash
```

Suis ensuite le workflow `release` :

```bash
gh run watch
```

Le job `release-please` crée `v0.2.0`, puis `publish-image` pousse l'image.

## Vérification

```bash
git pull --tags
git tag --list 'v*'                          # attendu : v0.1.0 et v0.2.0
gh release view v0.2.0                       # notes contenant « add container healthcheck »
cat version.txt                              # attendu : 0.2.0
head -n 15 CHANGELOG.md

docker pull ghcr.io/<ton-pseudo>/relay:0.2.0
docker run --rm -d -p 8080:8080 --name relay ghcr.io/<ton-pseudo>/relay:0.2.0
sleep 35
docker inspect --format '{{.State.Health.Status}}' relay   # attendu : healthy
curl -s localhost:8080/                                     # "version": "0.2.0"
docker rm -f relay
```

Le tag, la release, le changelog, l'image et la version exposée par l'API racontent tous la même histoire : **0.2.0**.

<details>
<summary>Dépannage : « GitHub Actions is not permitted to create or approve pull requests »</summary>

Active *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*. Si le dépôt appartient à une organisation, le réglage doit aussi être autorisé au niveau de l'organisation. Relance ensuite le dernier run de `release` (`gh run rerun <id>`).

</details>

<details>
<summary>Dépannage : release-please propose 1.0.0 ou embarque tout l'historique</summary>

release-please n'a pas trouvé la release de départ. Vérifie que la GitHub Release `v0.1.0` existe (pas seulement le tag), que `include-component-in-tag` vaut `false`, et que le manifest contient `0.1.0`. Ferme la PR de release erronée, supprime sa branche (`release-please--branches--main`) et relance le workflow.

</details>

<details>
<summary>Solution durable : un jeton de GitHub App au lieu du close/reopen</summary>

Crée une GitHub App personnelle (permissions *Contents* et *Pull requests* en écriture), installe-la sur `relay`, stocke son identifiant en variable `RELEASE_APP_ID` et sa clé privée en secret `RELEASE_APP_KEY`. Dans le job `release-please`, génère un jeton avec `actions/create-github-app-token@v1` (entrées `app-id` et `private-key`) et passe-le à release-please via `token:`. Les PR et tags créés avec ce jeton déclenchent normalement les autres workflows. Préfère une App à un jeton personnel : ses droits sont limités au dépôt et ses jetons expirent en une heure.

</details>

## Pour aller plus loin

- Ajoute un check du titre de PR (par exemple `amannn/action-semantic-pull-request`, épinglé par SHA) et rends-le obligatoire.
- Attache un SBOM à chaque release dans `publish-image` (`gh release upload`).
- Teste une rupture : une PR `feat!: ...` doit, grâce à `bump-minor-pre-major`, proposer 0.3.0 et non 1.0.0.
