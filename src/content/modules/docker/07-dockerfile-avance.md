---
title: "Dockerfile avancé : multi-stage, cache, images minimales et multi-arch"
description: "Réduire taille et temps de build : multi-stage, ordre des couches, cache mounts et secrets BuildKit, choix de la base (slim, alpine, distroless, Chainguard) et images multi-architecture avec buildx."
track: docker
order: 7
kind: lesson
level: intermediaire
duration: 45
objectives:
  - "Écrire un build multi-stage qui sépare outillage de build et runtime"
  - "Accélérer les builds avec l'ordre des couches et les cache mounts BuildKit"
  - "Injecter un secret au build sans le laisser dans l'image"
  - "Choisir une image de base selon des critères de taille, de compatibilité et de sécurité"
  - "Construire et publier une image amd64 et arm64 avec buildx"
prerequisites:
  - "docker/06-lab-conteneuriser-relay"
sources:
  - title: "Écrire un Dockerfile"
    url: "https://www.stephane-robert.info/docs/conteneurs/images-conteneurs/ecrire-dockerfile/"
    author: "Stéphane Robert"
  - title: "Docker Docs — Multi-stage builds"
    url: "https://docs.docker.com/build/building/multi-stage/"
  - title: "Docker Docs — Optimize cache usage"
    url: "https://docs.docker.com/build/cache/optimize/"
  - title: "Docker Docs — Multi-platform builds"
    url: "https://docs.docker.com/build/building/multi-platform/"
  - title: "Distroless images (Google)"
    url: "https://github.com/GoogleContainerTools/distroless"
videos:
  - title: "Docker multi-stage build (recherche)"
    url: "https://www.youtube.com/results?search_query=docker+multi-stage+build+optimiser+image"
    lang: fr
  - title: "Docker buildx multi-platform (search)"
    url: "https://www.youtube.com/results?search_query=docker+buildx+multi+platform+build"
    lang: en
quiz:
  - q: "Dans un build multi-stage, que contient l'image finale ?"
    options: ["Toutes les couches de toutes les étapes", "Uniquement les couches de la dernière étape (ou de --target), plus ce qui a été copié avec COPY --from", "Seulement le code source", "L'étape la plus légère"]
    answer: 1
    explain: "Les étapes intermédiaires servent au build et sont jetées. Le compilateur, les en-têtes et les caches n'arrivent jamais dans l'image finale."
  - q: "Quel est l'avantage de RUN --mount=type=cache,target=/root/.cache/pip ?"
    options: ["Le cache pip est inclus dans l'image pour la rendre plus rapide", "Le cache persiste entre deux builds sur la même machine sans jamais entrer dans une couche de l'image", "Il chiffre les dépendances", "Il remplace requirements.txt"]
    answer: 1
    explain: "Le cache mount est un répertoire géré par BuildKit, monté pendant le RUN seulement. Les téléchargements sont réutilisés même quand la couche est invalidée."
  - q: "Quel est le principal risque d'une image distroless en exploitation ?"
    options: ["Elle est plus grosse", "Il n'y a ni shell ni gestionnaire de paquets : docker exec sh est impossible, il faut d'autres méthodes de débogage", "Elle ne supporte pas Python", "Elle tourne forcément en root"]
    answer: 1
    explain: "C'est aussi sa force : moins de binaires, moins de CVE et moins d'outils pour un attaquant. On débogue avec la variante :debug, docker debug ou un conteneur partageant les namespaces."
  - q: "Pourquoi utiliser FROM --platform=$BUILDPLATFORM dans l'étape de compilation d'un programme Go multi-arch ?"
    options: ["Pour compiler nativement sur l'architecture du builder et cross-compiler vers $TARGETARCH, au lieu d'émuler", "Parce que Go ne supporte pas arm64", "Pour réduire la taille de l'image", "C'est obligatoire avec buildx"]
    answer: 0
    explain: "L'émulation QEMU est souvent 5 à 20 fois plus lente. Go cross-compile nativement avec GOOS/GOARCH : l'étape de build tourne sur l'architecture de la machine."
---

## Le problème de départ

L'image `relay:dev` du lab précédent pèse quelques centaines de Mo. Une image Go naïve basée sur `golang` dépasse 800 Mo pour un binaire de 15 Mo. Chaque Mo est téléchargé par chaque nœud, à chaque déploiement, et chaque paquet inutile est une CVE potentielle dans le rapport de scan. Les builds en CI prennent 6 minutes parce que les dépendances sont retéléchargées à chaque commit. Tout cela se corrige dans le Dockerfile.

## Le build multi-stage

Idée : une première étape contient tout l'outillage (compilateurs, en-têtes, gestionnaire de paquets), une seconde ne reçoit que le résultat.

```dockerfile
# syntax=docker/dockerfile:1

# ---------- étape 1 : construire l'environnement virtuel ----------
FROM python:3.12-slim AS builder
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt

# ---------- étape 2 : runtime ----------
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/opt/venv/bin:$PATH"
RUN useradd --system --uid 10001 --no-create-home relay
COPY --from=builder /opt/venv /opt/venv
WORKDIR /app
COPY --chown=10001:10001 relay/ ./relay/
USER 10001
EXPOSE 8080
CMD ["python", "-m", "relay"]
```

Le gain est modeste pour du Python pur (même base des deux côtés), mais devient énorme si une dépendance compile une extension C : `build-essential` et `libpq-dev` restent dans l'étape `builder`. Le venv est copié **au même chemin** (`/opt/venv`) car ses scripts contiennent des chemins absolus.

Pour un langage compilé, la différence est spectaculaire :

```dockerfile
# syntax=docker/dockerfile:1
FROM golang:1.23 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY . .
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/app ./cmd/app

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/app /app
ENTRYPOINT ["/app"]
```

Résultat : une image de l'ordre de 15 à 20 Mo, sans shell, qui tourne en non root.

Outils utiles autour des étapes :

```bash
docker build --target builder -t relay:builder .   # s'arrêter à une étape (débogage, tests)
docker build --target runtime -t relay:slim .
```

Une étape `test` placée entre les deux (`FROM builder AS test` puis `RUN pytest`) permet de faire échouer le build si les tests échouent, sans embarquer pytest dans l'image finale.

## L'ordre des couches et le cache

BuildKit réutilise une couche tant que l'instruction et ses entrées sont identiques. Dès qu'une couche est invalidée, **toutes les suivantes** sont reconstruites. D'où la règle : du plus stable au plus volatil.

```text
 FROM base             ← change rarement (mise à jour de sécurité)
 RUN apt-get install   ← change rarement
 COPY requirements.txt ← change parfois
 RUN pip install       ← rejoué seulement si requirements.txt change
 COPY code             ← change à chaque commit
```

Pièges qui cassent le cache sans prévenir :

- `ARG BUILD_DATE` ou `ARG GIT_SHA` déclaré tôt et utilisé dans un `RUN` : sa valeur change à chaque build. Déclare-les le plus bas possible, juste avant leur usage (souvent un `LABEL` final).
- `COPY . .` qui embarque `.git` : chaque commit modifie le contexte.
- Un `RUN apt-get update` seul sur sa ligne, mis en cache depuis des mois (problème inverse : le cache est trop vieux).

## BuildKit : cache mounts et secrets

BuildKit est le moteur de build par défaut de Docker. Il apporte des montages temporaires pendant un `RUN` :

| Montage | Usage |
|---|---|
| `--mount=type=cache,target=...` | Caches de gestionnaires de paquets (pip, npm, go, apt) conservés entre builds |
| `--mount=type=secret,id=...` | Fichier secret disponible pendant le `RUN`, jamais écrit dans une couche |
| `--mount=type=ssh` | Agent SSH de l'hôte, pour cloner un dépôt privé |
| `--mount=type=bind,source=...` | Lire des fichiers du contexte sans les copier dans l'image |

Exemple de secret, pour un index PyPI privé :

```dockerfile
RUN --mount=type=secret,id=pip_conf,target=/etc/pip.conf \
    pip install -r requirements.txt
```

```bash
docker build --secret id=pip_conf,src=$HOME/.config/pip/pip.conf -t relay:dev .
docker history --no-trunc relay:dev | grep -c pip.conf    # le contenu n'apparaît nulle part
```

Pour apt, conserve le cache en désactivant le nettoyage automatique de l'image Debian :

```dockerfile
RUN rm -f /etc/apt/apt.conf.d/docker-clean
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends libpq5
```

En CI, le cache local disparaît à chaque job. On l'exporte vers un registre ou le cache de la plateforme :

```bash
docker buildx build \
  --cache-from type=registry,ref=ghcr.io/<pseudo>/relay:buildcache \
  --cache-to type=registry,ref=ghcr.io/<pseudo>/relay:buildcache,mode=max \
  -t ghcr.io/<pseudo>/relay:sha-abc1234 --push .
# Sur GitHub Actions : --cache-from type=gha --cache-to type=gha,mode=max
```

## Le .dockerignore

Il réduit le contexte envoyé au builder, accélère le build, évite d'invalider le cache, et surtout empêche des fichiers sensibles d'entrer dans l'image. La syntaxe ressemble à `.gitignore`, avec `!` pour réinclure. Une approche robuste est la liste blanche :

```text
*
!requirements.txt
!relay/
relay/**/__pycache__
```

## Choisir son image de base

| Base | Taille indicative | libc | Shell et paquets | À retenir |
|---|---|---|---|---|
| `python:3.12` (Debian complet) | ~1 Go | glibc | Oui, outils de build inclus | Pour l'étape de build seulement |
| `python:3.12-slim` | ~150 Mo | glibc | Oui (apt) | Le bon défaut, compatible avec toutes les roues pip |
| `python:3.12-alpine` | ~50 Mo | musl | Oui (apk) | Certaines roues binaires absentes : compilation lente ; comportements DNS et locale différents |
| `gcr.io/distroless/python3-debian12` | ~50 Mo | glibc | Non | Pas de shell ; version de Python imposée par la distribution |
| `gcr.io/distroless/static-debian12` | ~2 Mo | aucune | Non | Binaires statiques (Go, Rust) |
| `cgr.dev/chainguard/python` | Réduite | glibc (Wolfi) | Non (variante `-dev` avec) | Mises à jour très fréquentes, peu de CVE ; seules certaines versions sont gratuites |
| `scratch` | 0 | aucune | Non | Binaire statique + certificats CA copiés à la main |

Les tailles varient selon les versions : mesure toujours toi-même avec `docker image ls`. Critères de choix : compatibilité de ton application (glibc contre musl), surface d'attaque (nombre de paquets donc de CVE), capacité à déboguer, et rythme de mise à jour de l'éditeur.

> [!TIP]
> Une image sans shell se débogue sans toucher à l'image : `docker run -it --rm --pid container:relay --network container:relay nicolaka/netshoot` partage les namespaces PID et réseau du conteneur cible. Docker Desktop propose aussi `docker debug`.

## Images multi-architecture avec buildx

Les Mac Apple Silicon, les serveurs Graviton et les Raspberry Pi sont en arm64, la plupart des CI en amd64. Une image multi-arch publie les deux sous un seul tag (un index OCI).

```bash
docker buildx ls
# Sur Linux sans Docker Desktop, installe l'émulation QEMU (une fois) :
docker run --privileged --rm tonistiigi/binfmt --install arm64,amd64
docker buildx create --name multi --driver docker-container --use
docker buildx build --platform linux/amd64,linux/arm64 \
  -t ghcr.io/<pseudo>/relay:0.2.0 --push .
docker buildx imagetools inspect ghcr.io/<pseudo>/relay:0.2.0
```

Le `--push` est nécessaire avec le magasin d'images classique de Docker, qui ne sait pas stocker un index multi-plateforme en local (le *containerd image store* le permet).

Pour les langages qui cross-compilent, évite l'émulation dans l'étape de build :

```dockerfile
FROM --platform=$BUILDPLATFORM golang:1.23 AS build
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -o /out/app ./cmd/app
```

## Checklist d'optimisation de taille

1. Multi-stage : rien de l'outillage de build dans l'image finale.
2. Base `-slim` ou distroless ; `--no-install-recommends` pour apt.
3. Nettoyage dans la même instruction que l'installation, ou cache mount.
4. `--no-cache-dir` pour pip quand il n'y a pas de cache mount.
5. `.dockerignore` strict.
6. Vérifier avec `dive` qu'aucune couche ne contient de fichiers écrasés plus loin.

## À retenir

- Le multi-stage sépare construction et exécution : seul le résultat atteint l'image finale.
- Ordonne du plus stable au plus volatil ; un `ARG` changeant placé trop tôt détruit le cache.
- Les cache mounts BuildKit accélèrent les builds sans grossir l'image ; les secret mounts gardent les secrets hors des couches.
- `slim` est le bon défaut, distroless et Chainguard réduisent la surface d'attaque au prix du débogage.
- `docker buildx build --platform linux/amd64,linux/arm64 --push` publie une image multi-architecture.
