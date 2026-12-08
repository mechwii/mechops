---
title: "Lab — Construire, scanner et publier l'image relay sur GHCR"
description: "Construire l'image relay avec Buildx dans GitHub Actions, la taguer avec metadata-action (sha, semver, latest), la scanner avec Trivy et la pousser sur GHCR avec cache."
track: cicd
order: 6
kind: lab
level: intermediaire
duration: 75
objectives:
  - "Construire une image avec docker/build-push-action et un cache GitHub Actions"
  - "Générer des tags cohérents (sha, semver, latest) avec docker/metadata-action"
  - "Bloquer la publication d'une image vulnérable avec un scan Trivy"
  - "Publier sur GHCR avec le GITHUB_TOKEN et les bonnes permissions"
prerequisites:
  - "cicd/04-lab-premier-workflow"
  - "cicd/05-github-actions-avance"
environment:
  name: "GitHub Actions (dépôt public relay) + Docker en local"
  url: "https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry"
  note: "GHCR est gratuit pour les images publiques. Docker local sert seulement à vérifier l'image publiée."
tasks:
  - title: "Disposer d'un Dockerfile fonctionnel pour relay"
    detail: "docker build puis curl localhost:8080/healthz en local."
  - title: "Écrire le workflow image.yml : buildx, metadata, cache"
  - title: "Scanner l'image avec Trivy avant de la pousser"
  - title: "Pousser sur ghcr.io avec packages: write"
  - title: "Créer un tag v0.1.0 et obtenir les tags 0.1.0, 0.1 et latest"
  - title: "Rendre le paquet public et tirer l'image depuis ton poste"
quiz:
  - q: "Pourquoi construire une première fois avec load: true avant le scan, puis avec push: true ?"
    options: ["Pour doubler les minutes consommées", "Pour scanner l'image localement et ne la pousser que si le scan passe ; le cache rend le second build quasi instantané", "Parce que build-push-action ne sait pas pousser", "Pour changer de Dockerfile"]
    answer: 1
    explain: "On ne publie pas une image avant de l'avoir vérifiée. Grâce au cache BuildKit (type=gha), le second build réutilise toutes les couches."
  - q: "Quel tag produit « type=sha » de metadata-action par défaut pour le commit 3f9c2a1e... ?"
    options: ["3f9c2a1e (complet)", "sha-3f9c2a1", "latest", "v3f9c2a1"]
    answer: 1
    explain: "Par défaut le préfixe est sha- et le SHA est raccourci à 7 caractères. Le format est configurable (prefix, format=long)."
  - q: "Le push vers ghcr.io échoue avec « denied: installation not allowed to Write organization package ». Cause la plus probable ?"
    options: ["Trivy a bloqué", "Le job n'a pas la permission packages: write, ou le paquet existe déjà sans lien avec ce dépôt", "Le Dockerfile est invalide", "GHCR est payant"]
    answer: 1
    explain: "Le GITHUB_TOKEN doit avoir packages: write. Si un paquet du même nom a été créé autrement, il faut lui donner l'accès au dépôt dans ses Package settings."
sources:
  - title: "Les artefacts dans un pipeline"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/fondamentaux/artefacts/"
    author: "Stéphane Robert"
  - title: "GitHub Actions — le parcours"
    url: "https://www.stephane-robert.info/docs/pipeline-cicd/github/parcours/"
    author: "Stéphane Robert"
  - title: "Docker Docs — GitHub Actions"
    url: "https://docs.docker.com/build/ci/github-actions/"
  - title: "docker/metadata-action"
    url: "https://github.com/docker/metadata-action"
  - title: "GitHub Docs — Working with the Container registry"
    url: "https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry"
videos:
  - title: "GitHub Actions docker build push (recherche)"
    url: "https://www.youtube.com/results?search_query=github+actions+docker+build+push+ghcr"
    lang: en
  - title: "Trivy scan image (recherche)"
    url: "https://www.youtube.com/results?search_query=xavki+trivy"
    channel: "Xavki"
    lang: fr
---

## Contexte

`relay` a une CI verte. Il lui manque un **livrable** : une image de conteneur publiée, identifiée sans ambiguïté, et vérifiée avant publication. Tu vas écrire un workflow qui :

1. construit l'image avec Buildx et un cache persistant ;
2. calcule ses tags (`sha-xxxxxxx` sur chaque commit de `main`, `1.2.3`, `1.2` et `latest` sur un tag Git `v1.2.3`) ;
3. la scanne avec Trivy et **refuse de publier** si des vulnérabilités critiques corrigeables sont trouvées ;
4. la pousse sur `ghcr.io/<ton-pseudo>/relay`.

## Étape 1 — Un Dockerfile pour relay

Si ton dépôt a déjà un Dockerfile issu de la piste conteneurs, vérifie juste qu'il construit. Sinon, crée celui-ci à la racine :

```dockerfile
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY relay/ ./relay/

ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}

RUN useradd --uid 10001 --no-create-home relay
USER 10001

EXPOSE 8080
CMD ["python", "-m", "relay"]
```

Et un `.dockerignore` pour ne pas envoyer n'importe quoi dans le contexte :

```text
.git
.github
.venv
__pycache__
*.pyc
tests
```

Teste en local :

```bash
docker build -t relay:local --build-arg APP_VERSION=local .
docker run --rm -d -p 8080:8080 --name relay relay:local
curl -s localhost:8080/healthz && curl -s localhost:8080/
docker rm -f relay
```

Tu dois obtenir un JSON contenant `"version": "local"`. Commite le Dockerfile et le `.dockerignore`.

## Étape 2 — Récupérer le SHA de l'action Trivy

Les actions officielles de Docker et GitHub sont utilisées ici avec leur tag majeur (`@v4`, `@v6`). Pour l'action Trivy, tierce partie, on applique d'emblée la bonne pratique : **épingler par SHA de commit**. Ouvre <https://github.com/aquasecurity/trivy-action/releases>, note la dernière release, puis récupère le SHA correspondant :

```bash
git ls-remote --tags https://github.com/aquasecurity/trivy-action | tail -n 6
```

Chaque ligne est `<sha>  refs/tags/<version>`. Si une ligne se termine par `^{}`, c'est le SHA du commit pointé par un tag annoté : c'est celui-là qu'il faut prendre. Garde le SHA (40 caractères) et le nom de version pour l'étape suivante.

## Étape 3 — Le workflow image.yml

Crée `.github/workflows/image.yml` (remplace `<SHA_TRIVY>` et `<version>`) :

```yaml
name: image

on:
  push:
    branches: [main]
    tags: ["v*.*.*"]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: image-${{ github.ref }}
  cancel-in-progress: true

env:
  IMAGE: ghcr.io/${{ github.repository }}

jobs:
  build-scan-push:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4

      - name: Calcul des tags et labels
        id: meta
        uses: docker/metadata-action@v5
        with:
          images: ${{ env.IMAGE }}
          tags: |
            type=ref,event=pr
            type=sha
            type=semver,pattern={{version}}
            type=semver,pattern={{major}}.{{minor}}
            type=raw,value=latest,enable={{is_default_branch}}

      - uses: docker/setup-buildx-action@v3

      - name: Build local pour le scan
        uses: docker/build-push-action@v6
        with:
          context: .
          load: true
          tags: relay:scan
          build-args: APP_VERSION=${{ steps.meta.outputs.version }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

      - name: Scan Trivy
        uses: aquasecurity/trivy-action@<SHA_TRIVY>  # <version>
        with:
          image-ref: relay:scan
          format: table
          severity: CRITICAL,HIGH
          ignore-unfixed: true
          exit-code: "1"

      - name: Connexion à GHCR
        if: github.event_name != 'pull_request'
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Build et push
        uses: docker/build-push-action@v6
        with:
          context: .
          push: ${{ github.event_name != 'pull_request' }}
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          build-args: APP_VERSION=${{ steps.meta.outputs.version }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

Points clés :

- **Tags** : sur un push de `main`, tu obtiens `sha-xxxxxxx` et `latest` ; sur un tag `v0.1.0`, tu obtiens `0.1.0`, `0.1` et `sha-xxxxxxx` ; sur une PR, `pr-12` (construit et scanné, jamais poussé). `{{is_default_branch}}` évite qu'une branche quelconque écrase `latest`. Par défaut (`flavor: latest=auto`), metadata-action ajoute aussi `latest` lors d'un tag semver.
- **Labels** : metadata-action ajoute les labels OCI, dont `org.opencontainers.image.source`, qui **relie le paquet GHCR au dépôt**.
- **Cache** : `type=gha` stocke les couches BuildKit dans le cache Actions ; `mode=max` met aussi en cache les étapes intermédiaires. Le second build réutilise tout.
- **Scan avant push** : si Trivy sort en code 1, le job s'arrête et rien n'est publié.
- **Permissions** : seul ce job a `packages: write`.

> [!WARNING]
> Les noms d'images doivent être en minuscules. Si ton pseudo GitHub contient des majuscules, remplace `${{ github.repository }}` par `ghcr.io/<ton-pseudo-en-minuscules>/relay`.

Pousse :

```bash
git add .github/workflows/image.yml Dockerfile .dockerignore
git commit -m "ci: build, scan and push relay image to GHCR"
git push
gh run watch
```

## Étape 4 — Lire le scan

Ouvre le log de la step **Scan Trivy**. Il liste, par paquet, les CVE de sévérité HIGH ou CRITICAL pour lesquelles un correctif existe. Si le job échoue :

- mets à jour l'image de base (`python:3.12-slim` est reconstruite régulièrement, relance simplement le build) ;
- mets à jour la dépendance Python fautive dans `requirements.txt` ;
- en dernier recours, documente l'exception dans un fichier `.trivyignore` (une ligne par identifiant CVE, avec un commentaire qui justifie et date l'exception).

Le build-push-action v6 affiche aussi un **résumé de build** dans la page du run (durée, taux de cache). Relance le workflow (`gh workflow run image.yml`) et compare : la plupart des étapes doivent être marquées `CACHED`.

## Étape 5 — Publier une version

```bash
git switch main && git pull
git tag v0.1.0
git push origin v0.1.0
gh run watch
```

Un nouveau run démarre sur la référence `refs/tags/v0.1.0`. À la fin, va sur ton profil GitHub, onglet **Packages**, puis `relay` : tu dois voir les tags `0.1.0`, `0.1`, `latest` et `sha-xxxxxxx` pointant vers le même digest.

## Étape 6 — Rendre le paquet public et le tirer

Selon ton compte, le paquet peut être créé en privé. Dans la page du paquet : **Package settings → Danger Zone → Change visibility → Public**. Vérifie dans la même page, section *Manage Actions access*, que le dépôt `relay` y figure avec le rôle *Write* (c'est automatique quand le paquet a été créé par le workflow du dépôt).

Depuis ton poste, sans être connecté à GHCR :

```bash
docker logout ghcr.io 2>/dev/null
docker pull ghcr.io/<ton-pseudo>/relay:0.1.0
docker run --rm -d -p 8080:8080 --name relay ghcr.io/<ton-pseudo>/relay:0.1.0
curl -s localhost:8080/
docker rm -f relay
```

## Vérification

```bash
# Les quatre tags pointent vers le même digest
for t in 0.1.0 0.1 latest; do
  docker buildx imagetools inspect ghcr.io/<ton-pseudo>/relay:$t --format '{{json .Manifest.Digest}}'
done

# La version embarquée est bien celle du tag Git
docker run --rm -d -p 8080:8080 --name relay ghcr.io/<ton-pseudo>/relay:0.1.0
curl -s localhost:8080/ | grep -o '"version": *"[^"]*"'    # attendu : "version": "0.1.0"
docker rm -f relay

# Les labels OCI relient l'image au dépôt
docker inspect ghcr.io/<ton-pseudo>/relay:0.1.0 \
  --format '{{ index .Config.Labels "org.opencontainers.image.source" }}'
```

Les trois digests sont identiques, la version vaut `0.1.0`, et le label pointe vers `https://github.com/<ton-pseudo>/relay`.

<details>
<summary>Dépannage : « denied » ou « installation not allowed to Write » au push</summary>

1. Vérifie `permissions: packages: write` **au niveau du job** (un bloc au niveau du job remplace celui du workflow).
2. Si un paquet `relay` existait déjà (poussé à la main avec un token personnel), il n'est pas lié au dépôt : *Package settings → Manage Actions access → Add repository → relay (Write)*.
3. Vérifie que le nom de l'image est entièrement en minuscules.

</details>

<details>
<summary>Dépannage : le tag 0.1.0 n'est pas créé</summary>

`type=semver` ne réagit qu'aux événements de type **tag** dont le nom est un semver valide (`v0.1.0` ou `0.1.0`). Un tag `release-1` ou `v1` seul ne produit rien. Vérifie aussi que le filtre `on.push.tags` correspond (`v*.*.*`). Le run doit apparaître avec la référence du tag dans l'onglet Actions.

</details>

<details>
<summary>Solution : pourquoi pas un seul build avec push et scan après ?</summary>

C'est possible (scan de `ghcr.io/...:sha-xxxx` après le push), mais l'image vulnérable est alors déjà publique, et `latest` a déjà bougé. Construire avec `load: true`, scanner, puis pousser coûte quelques secondes grâce au cache et garantit qu'aucune image non conforme n'atteint le registre. Pour une image multi-architecture, `load: true` ne fonctionne pas avec plusieurs plateformes : on scanne alors l'image `linux/amd64` seule, ou on pousse vers un tag temporaire.

</details>

## Pour aller plus loin

- Construis pour `linux/amd64,linux/arm64` avec `docker/setup-qemu-action@v3` et `platforms:`.
- Publie le résultat Trivy au format SARIF dans l'onglet *Security* (`format: sarif` puis `github/codeql-action/upload-sarif@v3`, permission `security-events: write`).
- Génère un SBOM et une attestation de provenance (`provenance: mode=max`, `sbom: true` dans build-push-action), puis signe l'image avec Cosign : c'est le sujet de la piste DevSecOps.
